import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  isRecord,
  MIGRATIONS,
  migrateAppState,
  migrateV12ToV13,
} from "../src/lib/migrations";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import { buildStarterCapsule } from "../src/lib/seeding";
import {
  clearSavedAppState,
  createDefaultState,
  importStateJson,
  LEGACY_STORAGE_KEY,
  loadAppState,
  STORAGE_KEY,
  validateAppState,
} from "../src/lib/storage";
import {
  DEFAULT_SEARCH_ENGINE,
  DEFAULT_WARDROBE_TRACK,
  SCHEMA_VERSION,
  SOCK_GARMENT_TYPES,
} from "../src/types/wardrobe";

const ROOT_DIR = resolve(".");
const STORAGE_FIXTURES_DIR = join(ROOT_DIR, "tests", "fixtures", "storage");

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

describe("schema migration invariants", () => {
  it("uses a versionless STORAGE_KEY", () => {
    expect(STORAGE_KEY).toBe("lesswear:state");
  });

  it("registers a migration function for every prior schema version", () => {
    for (let v = 1; v < SCHEMA_VERSION; v += 1) {
      expect(Object.hasOwn(MIGRATIONS, v)).toBe(true);
      expect(typeof MIGRATIONS[v]).toBe("function");
    }
  });

  it("provides at least one storage fixture for every schema version from 1 to SCHEMA_VERSION", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    expect(statSync(STORAGE_FIXTURES_DIR).isDirectory()).toBe(true);

    const files = readdirSync(STORAGE_FIXTURES_DIR);
    for (let v = 1; v <= SCHEMA_VERSION; v += 1) {
      const prefix = `v${v}-`;
      const hasFixture = files.some(
        (file) => file.startsWith(prefix) && file.endsWith(".json"),
      );
      expect(
        hasFixture,
        `Missing storage fixture matching ${prefix}*.json in tests/fixtures/storage`,
      ).toBe(true);
    }
  });

  it("migrates and validates every versioned storage fixture to SCHEMA_VERSION", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    for (const file of fixtureFiles) {
      const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
      const parsed: unknown = JSON.parse(raw);

      const migrated = migrateAppState(parsed);
      expect(migrated.ok, `${file} failed migrateAppState`).toBe(true);
      if (migrated.ok) {
        expect(migrated.toVersion, `${file} toVersion`).toBe(SCHEMA_VERSION);
        const validated = validateAppState(migrated.data);
        expect(validated.ok, `${file} failed validateAppState`).toBe(true);
      }

      const imported = importStateJson(raw);
      expect(imported.ok, `${file} failed importStateJson`).toBe(true);
      if (imported.ok) {
        expect(imported.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );
      }
    }
  });

  it("deletes sockRules from every migrated fixture payload, carrying non-empty notes to legacySockNotes (#109)", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    // Class-level migration hygiene: sockRules never survives a migration
    // to the current schema — the key is deleted even when its text was
    // empty, so no dead field lingers in the raw payload. Non-empty text
    // without captured legacySockNotes must arrive as legacySockNotes.
    const violations: string[] = [];
    for (const file of fixtureFiles) {
      const parsed: unknown = JSON.parse(
        readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
      );
      // The migration is pure: snapshot DEEPLY (shallow copies share nested
      // records, hiding in-place mutation), compare even when no longer a
      // record, and collect failures instead of aborting the sweep early.
      const originalProfile =
        isRecord(parsed) && isRecord(parsed.profile)
          ? (JSON.parse(JSON.stringify(parsed.profile)) as Record<
              string,
              unknown
            >)
          : undefined;
      const migrated = migrateAppState(parsed);
      if (!migrated.ok) {
        violations.push(`${file}: migration failed: ${migrated.error}`);
        continue;
      }
      // The migration is pure: the input profile must survive byte-for-byte.
      // Compare against the post-call value even when it is no longer a
      // record (a mutation could delete or replace the key), and collect
      // failures with the other fixture violations instead of aborting the
      // sweep on the first mutated profile.
      if (originalProfile) {
        const profileAfter = isRecord(parsed) ? parsed.profile : undefined;
        if (JSON.stringify(profileAfter) !== JSON.stringify(originalProfile)) {
          violations.push(`${file}: migrateAppState mutated its input`);
        }
      }
      const profile = migrated.data.profile;
      if (!isRecord(profile)) {
        violations.push(`${file}: migrated profile is not a record`);
        continue;
      }
      if (Object.hasOwn(profile, "sockRules")) {
        violations.push(
          `${file}: sockRules survived migration to v${migrated.toVersion}`,
        );
      }

      const sourceProfile = originalProfile;
      if (!sourceProfile) {
        continue;
      }
      const carriedNotes =
        typeof sourceProfile.sockRules === "string" &&
        sourceProfile.sockRules.length > 0;
      const hadLegacyNotes =
        typeof sourceProfile.legacySockNotes === "string" &&
        sourceProfile.legacySockNotes.length > 0;
      if (carriedNotes && !hadLegacyNotes) {
        if (profile.legacySockNotes !== sourceProfile.sockRules) {
          violations.push(
            `${file}: non-empty sockRules not carried to legacySockNotes`,
          );
        }
      }
      // Archived notes that already existed must survive migration — with
      // the one legitimate change: when a distinct v7 sockRules note also
      // exists, both texts are retained (existing first, v7 appended on a
      // new line). Identical texts must not duplicate.
      const incomingNotes =
        typeof sourceProfile.sockRules === "string" &&
        sourceProfile.sockRules.length > 0
          ? sourceProfile.sockRules
          : null;
      if (hadLegacyNotes && incomingNotes !== null) {
        const existingNotes = sourceProfile.legacySockNotes;
        if (typeof existingNotes === "string") {
          const expectedCombined =
            existingNotes === incomingNotes
              ? existingNotes
              : `${existingNotes}\n${incomingNotes}`;
          if (profile.legacySockNotes !== expectedCombined) {
            violations.push(
              `${file}: existing legacySockNotes and v7 sockRules not retained together`,
            );
          }
        }
      } else if (
        hadLegacyNotes &&
        profile.legacySockNotes !== sourceProfile.legacySockNotes
      ) {
        violations.push(
          `${file}: existing legacySockNotes changed during migration`,
        );
      }
      if (
        Object.hasOwn(sourceProfile, "sockRules") &&
        !carriedNotes &&
        !hadLegacyNotes &&
        Object.hasOwn(profile, "legacySockNotes")
      ) {
        violations.push(
          `${file}: empty or non-string sockRules promoted a legacySockNotes key`,
        );
      }
      // Stray quantity fields on legacy non-sock items are stripped by the
      // tolerant v7→v8 step (a hand-edited v7 belt carrying targetCount must
      // still pass the strict v8 non-sock contract). Sock groups are the
      // exception: their quantity keys are the contract itself and must
      // survive every step — including the v8→v9 rename, which remaps v8
      // sock garmentTypes to their v9 names. Current-version fixtures take
      // no steps, so only check archives that actually migrated.
      const sourceItems = isRecord(parsed) ? parsed.items : undefined;
      if (migrated.migrated && Array.isArray(sourceItems)) {
        for (const [index, sourceItem] of sourceItems.entries()) {
          if (!isRecord(sourceItem)) {
            continue;
          }
          const migratedItem = (
            migrated.data.items as readonly Record<string, unknown>[]
          )[index];
          if (!isRecord(migratedItem)) {
            continue;
          }
          const migratedIsSockGroup =
            typeof migratedItem.garmentType === "string" &&
            SOCK_GARMENT_TYPES.includes(
              migratedItem.garmentType as (typeof SOCK_GARMENT_TYPES)[number],
            );
          for (const key of [
            "ownedCount",
            "targetCount",
            "targetEdited",
            "notesEdited",
          ]) {
            if (
              Object.hasOwn(sourceItem, key) &&
              Object.hasOwn(migratedItem, key) &&
              !migratedIsSockGroup
            ) {
              violations.push(
                `${file}: stray ${key} on a legacy item survived migration`,
              );
            }
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("retains BOTH distinct sock notes across the v7 migration and strips junk legacy values (#109)", () => {
    // A v7 backup can carry an existing archive note AND a v7 sockRules
    // note: distinct texts join (existing first), identical texts do not
    // duplicate. A junk (non-string) legacy value with no valid text to
    // carry is removed so the strict v8 validator accepts the archive.
    const makeV7State = (
      legacySockNotes: unknown,
      sockRules: string,
    ): Record<string, unknown> => ({
      schemaVersion: 7,
      seeded: true,
      items: [],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
        ...(legacySockNotes === undefined ? {} : { legacySockNotes }),
        sockRules,
      },
    });

    const distinct = migrateAppState(
      makeV7State("Archived merino preference", "Wool only in winter"),
    );
    expect(distinct.ok).toBe(true);
    if (distinct.ok) {
      const profile = distinct.data.profile as Record<string, unknown>;
      expect(profile.legacySockNotes).toBe(
        "Archived merino preference\nWool only in winter",
      );
      expect(Object.hasOwn(profile, "sockRules")).toBe(false);
    }

    const identical = migrateAppState(
      makeV7State("Wool only in winter", "Wool only in winter"),
    );
    expect(identical.ok).toBe(true);
    if (identical.ok) {
      const profile = identical.data.profile as Record<string, unknown>;
      expect(profile.legacySockNotes).toBe("Wool only in winter");
    }

    const junkLegacy = migrateAppState(makeV7State(42, ""));
    expect(junkLegacy.ok).toBe(true);
    if (junkLegacy.ok) {
      const profile = junkLegacy.data.profile as Record<string, unknown>;
      expect(Object.hasOwn(profile, "legacySockNotes")).toBe(false);
      expect(Object.hasOwn(profile, "sockRules")).toBe(false);
      // The tolerated archive passes the strict v8 validator.
      expect(validateAppState(junkLegacy.data).ok).toBe(true);
    }
  });

  it("loads and migrates v1 fixtures from LEGACY_STORAGE_KEY read-only and clears both keys", () => {
    expect(LEGACY_STORAGE_KEY).toBe("lesswear:state:v1");
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);

    const v1Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v1-.*\.json$/.test(file))
      .sort();
    expect(v1Fixtures.length).toBeGreaterThan(0);

    try {
      for (const file of v1Fixtures) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        window.localStorage.setItem(LEGACY_STORAGE_KEY, raw);

        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );

        const imported = importStateJson(raw);
        expect(imported.ok, `${file} failed importStateJson`).toBe(true);
        if (imported.ok) {
          expect(loaded.state, `${file} loaded state`).toEqual(imported.state);
        }

        expect(
          window.localStorage.getItem(LEGACY_STORAGE_KEY),
          `${file} mutated LEGACY_STORAGE_KEY`,
        ).toBe(raw);
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} unexpectedly wrote STORAGE_KEY`,
        ).toBeNull();
      }

      window.localStorage.setItem(STORAGE_KEY, "{corrupt");
      window.localStorage.setItem(LEGACY_STORAGE_KEY, "{corrupt-v1");
      expect(clearSavedAppState()).toEqual({ ok: true });
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    } finally {
      window.localStorage.clear();
    }
  });

  it("loads every versioned fixture via loadAppState from STORAGE_KEY without mutating storage or migration input", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    try {
      for (const file of fixtureFiles) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        const parsed: unknown = JSON.parse(raw);
        const snapshot = structuredClone(parsed);

        const migrated = migrateAppState(parsed);
        expect(migrated.ok, `${file} failed migrateAppState`).toBe(true);
        expect(parsed, `${file} mutated input in migrateAppState`).toEqual(
          snapshot,
        );

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} mutated STORAGE_KEY`,
        ).toBe(raw);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("produces identical migrated state from loadAppState and importStateJson across all versioned storage fixtures", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    try {
      for (const file of fixtureFiles) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        const imported = importStateJson(raw);
        expect(imported.ok, `${file} failed importStateJson`).toBe(true);
        if (!imported.ok) {
          continue;
        }

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state, `${file} loadAppState vs importStateJson`).toEqual(
          imported.state,
        );
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} mutated STORAGE_KEY`,
        ).toBe(raw);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("upgrades legacy v3 state with 4-tier starterRoutine and full optional profile fields through migrateAppState, importStateJson, and loadAppState read-only", () => {
    const items = buildStarterCapsule("mid-cool").slice(0, 3);
    const guideAnswers = Object.freeze({
      skinDepth: "medium-tan",
      hairColor: "medium-brown",
      eyeColor: "soft-muted",
      undertone: "neutral",
      blackWhiteTest: "unsure",
      colorAppetite: "balanced",
    });
    const categorySizes = Object.freeze({
      "Base Tops": "M",
      Bottoms: "32×30",
      "Layers & Outerwear": "40R",
      Shoes: "10D",
    });
    const v3FullState = Object.freeze({
      schemaVersion: 3,
      seeded: true,
      items: Object.freeze(items.map((item) => Object.freeze({ ...item }))),
      profile: Object.freeze({
        activePaletteId: "mid-cool",
        colorAppetite: "balanced",
        paletteVibrancy: "vivid",
        paletteHarmony: "contrast",
        paletteGuideAnswers: guideAnswers,
        categorySizes,
        sizingNotes: "40R jacket",
        sockRules: "Over-the-calf charcoal",
        customRules: "Natural fibers",
        starterRoutine: Object.freeze({
          coverage: Object.freeze({
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
          }),
          climate: "four-season",
        }),
      }),
    });

    const snapshot = structuredClone(v3FullState);
    const migrated = migrateAppState(v3FullState);
    expect(v3FullState).toEqual(snapshot);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(3);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
      expect(migrated.migrated).toBe(true);
    }

    const raw = JSON.stringify(v3FullState);
    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (!imported.ok) {
      return;
    }
    expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(imported.state.items).toEqual(items);
    expect(imported.state.profile.paletteVibrancy).toBe("vivid");
    expect(imported.state.profile.paletteHarmony).toBe("contrast");
    expect(imported.state.profile.paletteGuideAnswers).toEqual(guideAnswers);
    expect(imported.state.profile.categorySizes).toEqual(categorySizes);
    expect(imported.state.profile.starterRoutine?.coverage.formal).toBe(
      "never",
    );

    try {
      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(loaded.state).toEqual(imported.state);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    } finally {
      window.localStorage.clear();
    }
  });

  it("preserves populated v4 state with 5-tier starterRoutine, formalwear items, and full optional profile fields through migrateAppState, importStateJson, and loadAppState read-only", () => {
    const formalRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "rarely",
      },
      climate: "four-season",
    } as const;
    const formalItems = buildStarterCapsule("mid-cool", formalRoutine);
    // The v4→current chain strips stray quantity keys (v7→v8) and renames v8
    // sock types (v8→v9), so the round-trip below is only sound because a
    // no-everyday/no-business-casual capsule mints no sock groups and no
    // quantity keys. Pinned so a future seeding change fails this premise
    // instead of surfacing as a baffling items mismatch below.
    expect(
      formalItems.some((item) =>
        (SOCK_GARMENT_TYPES as readonly string[]).includes(item.garmentType),
      ),
    ).toBe(false);
    expect(
      formalItems.some((item) =>
        ["ownedCount", "targetCount", "targetEdited", "notesEdited"].some(
          (key) => Object.hasOwn(item, key),
        ),
      ),
    ).toBe(false);
    const guideAnswers = Object.freeze({
      skinDepth: "fair",
      hairColor: "dark-black",
      eyeColor: "dark-brown",
      undertone: "cool",
      blackWhiteTest: "sharp",
      colorAppetite: "balanced",
    });
    const categorySizes = Object.freeze({
      "Base Tops": "15.5/34",
      Bottoms: "32×30",
      "Layers & Outerwear": "40R",
      Shoes: "10D",
    });
    const v4FullState = Object.freeze({
      schemaVersion: 4,
      seeded: true,
      items: Object.freeze(
        formalItems.map((item) => Object.freeze({ ...item })),
      ),
      profile: Object.freeze({
        activePaletteId: "mid-cool",
        colorAppetite: "balanced",
        paletteVibrancy: "rich",
        paletteHarmony: "tonal",
        paletteGuideAnswers: guideAnswers,
        categorySizes,
        sizingNotes: "40R suit, 15.5/34 dress shirt",
        sockRules: "Over-the-calf charcoal merino",
        customRules: "Natural fibers only",
        starterRoutine: Object.freeze({
          coverage: Object.freeze({ ...formalRoutine.coverage }),
          climate: formalRoutine.climate,
        }),
      }),
    });

    const snapshot = structuredClone(v4FullState);
    const migrated = migrateAppState(v4FullState);
    expect(v4FullState).toEqual(snapshot);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(4);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
    }

    const raw = JSON.stringify(v4FullState);
    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (!imported.ok) {
      return;
    }
    expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(imported.state.items).toEqual(formalItems);
    expect(imported.state.profile.paletteVibrancy).toBe("rich");
    expect(imported.state.profile.paletteHarmony).toBe("tonal");
    expect(imported.state.profile.paletteGuideAnswers).toEqual(guideAnswers);
    expect(imported.state.profile.categorySizes).toEqual(categorySizes);
    expect(imported.state.profile.starterRoutine?.coverage.formal).toBe(
      "rarely",
    );

    try {
      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(loaded.state).toEqual(imported.state);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    } finally {
      window.localStorage.clear();
    }
  });

  it("normalizes ignored or invalid legacy wardrobeTrack values across pre-v5 fixtures while keeping v5 validation strict", () => {
    const preV5Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v[1-4]-.*\.json$/.test(file))
      .sort();
    expect(preV5Fixtures.length).toBeGreaterThan(0);

    const invalidTracks = [
      null,
      "unisex",
      123,
      { toString: null },
      "__proto__",
    ] as const;

    try {
      for (const file of preV5Fixtures) {
        const parsed = JSON.parse(
          readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
        ) as Record<string, unknown> & { profile: Record<string, unknown> };

        for (const badTrack of invalidTracks) {
          window.localStorage.clear();
          const legacyWithBadTrack = {
            ...parsed,
            profile: {
              ...parsed.profile,
              wardrobeTrack: badTrack,
            },
          };

          const migrated = migrateAppState(legacyWithBadTrack);
          expect(
            migrated.ok,
            `${file} (${JSON.stringify(badTrack)}) migrateAppState`,
          ).toBe(true);
          if (migrated.ok) {
            expect(migrated.toVersion).toBe(SCHEMA_VERSION);
            expect(validateAppState(migrated.data).ok).toBe(true);
          }

          const raw = JSON.stringify(legacyWithBadTrack);
          const imported = importStateJson(raw);
          expect(imported.ok, `${file} importStateJson`).toBe(true);
          if (imported.ok) {
            expect(imported.state.profile.wardrobeTrack).toBe(
              DEFAULT_WARDROBE_TRACK,
            );
          }

          window.localStorage.setItem(STORAGE_KEY, raw);
          const loaded = loadAppState();
          expect(loaded.storageError, `${file} loadAppState`).toBeNull();
          expect(loaded.state.profile.wardrobeTrack).toBe(
            DEFAULT_WARDROBE_TRACK,
          );
          expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
        }
      }

      for (const badTrack of invalidTracks) {
        window.localStorage.clear();
        const defaultState = createDefaultState("mid-cool");

        // Current-schema strictness: an invalid track on a v12 payload is
        // rejected outright.
        const v12InvalidTrack = {
          ...defaultState,
          profile: {
            ...defaultState.profile,
            wardrobeTrack: badTrack,
          },
        };
        const v12Validated = validateAppState(v12InvalidTrack);
        expect(v12Validated.ok).toBe(false);
        if (!v12Validated.ok) {
          expect(v12Validated.error).toContain("profile.wardrobeTrack");
        }

        // v5-boundary strictness: wardrobeTrack is normalized only by its
        // introducing migration (v4→v5). A payload already stamped v5 must
        // migrate to v12 untouched and still fail validation on the track, so
        // a normalizer leaked into a later migration step fails here.
        const v5InvalidTrack = {
          ...defaultState,
          schemaVersion: 5,
          profile: {
            ...defaultState.profile,
            wardrobeTrack: badTrack,
          },
        };
        const migratedV5 = migrateAppState(v5InvalidTrack);
        expect(migratedV5.ok).toBe(true);
        if (migratedV5.ok) {
          expect(migratedV5.toVersion).toBe(SCHEMA_VERSION);
          const boundaryValidated = validateAppState(migratedV5.data);
          expect(boundaryValidated.ok).toBe(false);
          if (!boundaryValidated.ok) {
            expect(boundaryValidated.error).toContain("profile.wardrobeTrack");
          }
        }

        const rawV5 = JSON.stringify(v5InvalidTrack);
        const importedV5 = importStateJson(rawV5);
        expect(importedV5.ok).toBe(false);

        window.localStorage.setItem(STORAGE_KEY, rawV5);
        const loadedV5 = loadAppState();
        expect(loadedV5.storageError).not.toBeNull();
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV5);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("normalizes ignored or invalid legacy searchEngine values across pre-v6 fixtures while keeping v6 validation strict", () => {
    const preV6Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v[1-5]-.*\.json$/.test(file))
      .sort();
    expect(preV6Fixtures.length).toBeGreaterThan(0);

    const invalidEngines = [
      null,
      "bing",
      123,
      { toString: null },
      "__proto__",
    ] as const;

    try {
      for (const file of preV6Fixtures) {
        const parsed = JSON.parse(
          readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
        ) as Record<string, unknown> & { profile: Record<string, unknown> };

        for (const badEngine of invalidEngines) {
          window.localStorage.clear();
          const legacyWithBadEngine = {
            ...parsed,
            profile: {
              ...parsed.profile,
              searchEngine: badEngine,
            },
          };

          const migrated = migrateAppState(legacyWithBadEngine);
          expect(
            migrated.ok,
            `${file} (${JSON.stringify(badEngine)}) migrateAppState`,
          ).toBe(true);
          if (migrated.ok) {
            expect(migrated.toVersion).toBe(SCHEMA_VERSION);
            expect(validateAppState(migrated.data).ok).toBe(true);
          }

          const raw = JSON.stringify(legacyWithBadEngine);
          const imported = importStateJson(raw);
          expect(imported.ok, `${file} importStateJson`).toBe(true);
          if (imported.ok) {
            expect(imported.state.profile.searchEngine).toBe(
              DEFAULT_SEARCH_ENGINE,
            );
          }

          window.localStorage.setItem(STORAGE_KEY, raw);
          const loaded = loadAppState();
          expect(loaded.storageError, `${file} loadAppState`).toBeNull();
          expect(loaded.state.profile.searchEngine).toBe(DEFAULT_SEARCH_ENGINE);
          expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
        }
      }

      for (const badEngine of invalidEngines) {
        window.localStorage.clear();
        const defaultState = createDefaultState("mid-cool");

        // Current-schema strictness: an invalid engine on a v12 payload is
        // rejected outright.
        const v12InvalidEngine = {
          ...defaultState,
          profile: {
            ...defaultState.profile,
            searchEngine: badEngine,
          },
        };
        const v12Validated = validateAppState(v12InvalidEngine);
        expect(v12Validated.ok).toBe(false);
        if (!v12Validated.ok) {
          expect(v12Validated.error).toContain("profile.searchEngine");
        }

        // v6-boundary strictness: searchEngine is normalized only by its
        // introducing migration (v5→v6). A payload already stamped v6 must
        // migrate to v12 untouched and still fail validation on the engine, so
        // a normalizer leaked into a later migration step fails here.
        const v6InvalidEngine = {
          ...defaultState,
          schemaVersion: 6,
          profile: {
            ...defaultState.profile,
            searchEngine: badEngine,
          },
        };
        const migratedV6 = migrateAppState(v6InvalidEngine);
        expect(migratedV6.ok).toBe(true);
        if (migratedV6.ok) {
          expect(migratedV6.toVersion).toBe(SCHEMA_VERSION);
          const boundaryValidated = validateAppState(migratedV6.data);
          expect(boundaryValidated.ok).toBe(false);
          if (!boundaryValidated.ok) {
            expect(boundaryValidated.error).toContain("profile.searchEngine");
          }
        }

        const rawV6 = JSON.stringify(v6InvalidEngine);
        const importedV6 = importStateJson(rawV6);
        expect(importedV6.ok).toBe(false);

        window.localStorage.setItem(STORAGE_KEY, rawV6);
        const loadedV6 = loadAppState();
        expect(loadedV6.storageError).not.toBeNull();
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV6);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("normalizes invalid pre-v10 merge metadata across pre-v10 fixtures while keeping v10 validation strict (#19)", () => {
    const preV10Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v[1-9]-.*\.json$/.test(file))
      .sort();
    expect(preV10Fixtures.length).toBeGreaterThan(0);

    try {
      for (const file of preV10Fixtures) {
        window.localStorage.clear();
        const parsed = JSON.parse(
          readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
        ) as Record<string, unknown> & {
          items: Array<Record<string, unknown>>;
          profile: Record<string, unknown>;
        };
        const firstId =
          typeof parsed.items[0]?.id === "string"
            ? parsed.items[0].id
            : "live-item";

        const dirtyPreV10 = {
          ...parsed,
          items: parsed.items.map((item, idx) =>
            idx === 0 ? { ...item, updatedAt: -5 } : item,
          ),
          deletedItems: {
            [firstId]: 1735000000000,
            "  ": 1735000000000,
            "bad-float": 12.5,
            "bad-unsafe": Number.MAX_SAFE_INTEGER + 1,
            "valid-tombstone": 1735000000000,
          },
          profile: {
            ...parsed.profile,
            fieldUpdatedAt: {
              activePaletteId: 1735000000000,
              unknownField: 1735000000000,
              sizingNotes: -1,
            },
          },
        };

        const migrated = migrateAppState(dirtyPreV10);
        expect(migrated.ok, `${file} migrateAppState`).toBe(true);
        if (migrated.ok) {
          expect(migrated.toVersion).toBe(SCHEMA_VERSION);
          const validated = validateAppState(migrated.data);
          expect(validated.ok, `${file} validateAppState`).toBe(true);
          if (validated.ok) {
            expect("updatedAt" in (validated.state.items[0] ?? {})).toBe(false);
            expect(validated.state.deletedItems).toEqual({
              "valid-tombstone": 1735000000000,
            });
            expect(validated.state.profile.fieldUpdatedAt).toEqual({
              activePaletteId: 1735000000000,
            });
          }
        }

        const raw = JSON.stringify(dirtyPreV10);
        const imported = importStateJson(raw);
        expect(imported.ok, `${file} importStateJson`).toBe(true);

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} loadAppState`).toBeNull();
        expect(loaded.state.schemaVersion).toBe(SCHEMA_VERSION);
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
      }

      window.localStorage.clear();
      const base = createDefaultState("mid-cool");
      const v12Invalid = {
        ...base,
        deletedItems: { "": 100 },
      };
      expect(validateAppState(v12Invalid).ok).toBe(false);
      const rawV12 = JSON.stringify(v12Invalid);
      expect(importStateJson(rawV12).ok).toBe(false);
      window.localStorage.setItem(STORAGE_KEY, rawV12);
      expect(loadAppState().storageError).not.toBeNull();
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV12);
    } finally {
      window.localStorage.clear();
    }
  });

  it("normalizes invalid or ineligible finish values across pre-v11 fixtures while keeping v11 validation strict (#199)", () => {
    const preV11Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v(?:[1-9]|10)-.*\.json$/.test(file))
      .sort();
    expect(preV11Fixtures.length).toBeGreaterThan(0);

    const invalidFinishCases: Array<{
      id: string;
      category: string;
      garmentType: string;
      finish: unknown;
    }> = [
      {
        id: "bad-finish-null",
        category: "Accessories",
        garmentType: "watch",
        finish: null,
      },
      {
        id: "bad-finish-enum",
        category: "Accessories",
        garmentType: "watch",
        finish: "velvet",
      },
      {
        id: "bad-finish-proto",
        category: "Accessories",
        garmentType: "watch",
        finish: "__proto__",
      },
      {
        id: "bad-finish-boots",
        category: "Shoes",
        garmentType: "boots",
        finish: "smooth-leather",
      },
      {
        id: "bad-finish-jeans",
        category: "Bottoms",
        garmentType: "jeans",
        finish: "textile",
      },
      {
        id: "bad-finish-belt-metal",
        category: "Accessories",
        garmentType: "belt",
        finish: "metal",
      },
    ];

    try {
      for (const file of preV11Fixtures) {
        window.localStorage.clear();
        const parsed = JSON.parse(
          readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
        ) as Record<string, unknown> & {
          items: Array<Record<string, unknown>>;
        };
        const dirtyPreV11 = {
          ...parsed,
          items: [
            ...parsed.items,
            ...invalidFinishCases.map((entry) => ({
              id: entry.id,
              title: entry.id,
              category: entry.category,
              garmentType: entry.garmentType,
              colorName: "Black",
              colorHex: "#1C1E21",
              season: "Year-Round",
              status: "Owned",
              notes: "",
              finish: entry.finish,
            })),
          ],
        };
        const snapshot = structuredClone(dirtyPreV11);

        const migrated = migrateAppState(dirtyPreV11);
        expect(dirtyPreV11).toEqual(snapshot);
        expect(migrated.ok, `${file} migrateAppState`).toBe(true);
        if (migrated.ok) {
          expect(migrated.toVersion).toBe(SCHEMA_VERSION);
          const validated = validateAppState(migrated.data);
          expect(validated.ok, `${file} validateAppState`).toBe(true);
          if (validated.ok) {
            for (const entry of invalidFinishCases) {
              const item = validated.state.items.find(
                (candidate) => candidate.id === entry.id,
              );
              expect(item, `${file} ${entry.id}`).toBeDefined();
              expect(
                item && Object.hasOwn(item, "finish"),
                `${file} ${entry.id} finish stripped`,
              ).toBe(false);
            }
          }
        }

        const raw = JSON.stringify(dirtyPreV11);
        const imported = importStateJson(raw);
        expect(imported.ok, `${file} importStateJson`).toBe(true);

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} loadAppState`).toBeNull();
        expect(loaded.state.schemaVersion).toBe(SCHEMA_VERSION);
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
      }

      const base = createDefaultState("mid-cool");
      for (const entry of invalidFinishCases) {
        window.localStorage.clear();
        const v12Invalid = {
          ...base,
          items: [
            {
              id: entry.id,
              title: entry.id,
              category: entry.category,
              garmentType: entry.garmentType,
              colorName: "Black",
              colorHex: "#1C1E21",
              season: "Year-Round",
              status: "Owned",
              notes: "",
              finish: entry.finish,
            },
          ],
        };
        expect(validateAppState(v12Invalid).ok, entry.id).toBe(false);
        const rawV12 = JSON.stringify(v12Invalid);
        expect(importStateJson(rawV12).ok, entry.id).toBe(false);
        window.localStorage.setItem(STORAGE_KEY, rawV12);
        expect(loadAppState().storageError, entry.id).not.toBeNull();
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV12);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("consolidates henley/quarter-zip/ocbd across all pre-v12 fixtures while keeping v12 validation strict (#201)", () => {
    const preV12Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v(?:[1-9]|10|11)-.*\.json$/.test(file))
      .sort();
    expect(preV12Fixtures.length).toBeGreaterThan(0);

    const injectedLegacyItems = [
      {
        id: "inv-henley",
        title: "Olive Thermal Henley",
        category: "Base Tops",
        garmentType: "henley",
        colorName: "Olive",
        colorHex: "#5B6148",
        season: "Cold",
        status: "Owned",
        notes: "Waffle knit, three-button placket",
      },
      {
        id: "inv-quarter-zip",
        title: "Charcoal Merino Quarter-Zip",
        category: "Layers & Outerwear",
        garmentType: "quarter-zip",
        colorName: "Charcoal",
        colorHex: "#3B4046",
        season: "Cold",
        status: "Upgrade",
        notes: "Replace pilled collar zipper",
      },
      {
        id: "inv-ocbd",
        title: "Light Blue OCBD",
        category: "Base Tops",
        garmentType: "ocbd",
        colorName: "Light Blue",
        colorHex: "#A6C2D9",
        season: "Year-Round",
        status: "Need",
        notes: "Heavy Oxford cloth, locker loop",
      },
      {
        id: "inv-watch-finish",
        title: "Black Field Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Black",
        colorHex: "#1C1E21",
        season: "Year-Round",
        status: "Owned",
        notes: "NATO strap",
        finish: "textile",
      },
    ] as const;

    try {
      for (const file of preV12Fixtures) {
        window.localStorage.clear();
        const parsed = JSON.parse(
          readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
        ) as Record<string, unknown> & {
          items: Array<Record<string, unknown>>;
        };
        const payload = {
          ...parsed,
          items: [
            ...parsed.items,
            ...injectedLegacyItems.map((entry) => ({ ...entry })),
          ],
        };
        const snapshot = structuredClone(payload);

        const migrated = migrateAppState(payload);
        expect(payload, `${file} mutated input`).toEqual(snapshot);
        expect(migrated.ok, `${file} migrateAppState`).toBe(true);
        if (migrated.ok) {
          expect(migrated.toVersion).toBe(SCHEMA_VERSION);
          const validated = validateAppState(migrated.data);
          expect(validated.ok, `${file} validateAppState`).toBe(true);
          if (validated.ok) {
            const byId = new Map(
              validated.state.items.map((item) => [item.id, item]),
            );
            expect(byId.get("inv-henley")).toMatchObject({
              garmentType: "long-sleeve-tee",
              title: "Olive Thermal Henley",
              notes: "Waffle knit, three-button placket",
              colorName: "Olive",
              colorHex: "#5B6148",
              status: "Owned",
            });
            expect(byId.get("inv-quarter-zip")).toMatchObject({
              garmentType: "sweater",
              title: "Charcoal Merino Quarter-Zip",
              notes: "Replace pilled collar zipper",
              colorName: "Charcoal",
              colorHex: "#3B4046",
              status: "Upgrade",
            });
            expect(byId.get("inv-ocbd")).toMatchObject({
              garmentType: "button-down",
              title: "Light Blue OCBD",
              notes: "Heavy Oxford cloth, locker loop",
              colorName: "Light Blue",
              colorHex: "#A6C2D9",
              status: "Need",
            });
            expect(byId.get("inv-watch-finish")).toMatchObject({
              garmentType: "watch",
              finish: "textile",
              status: "Owned",
            });
          }
        }

        const raw = JSON.stringify(payload);
        const imported = importStateJson(raw);
        expect(imported.ok, `${file} importStateJson`).toBe(true);

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} loadAppState`).toBeNull();
        expect(loaded.state.schemaVersion).toBe(SCHEMA_VERSION);
        if (imported.ok) {
          expect(loaded.state).toEqual(imported.state);
        }
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
      }

      // v11-silhouette-consolidation.json migrates all 3 legacy silhouettes cleanly with preserved user metadata.
      window.localStorage.clear();
      const consolidationRaw = readFileSync(
        join(STORAGE_FIXTURES_DIR, "v11-silhouette-consolidation.json"),
        "utf8",
      );
      const consolidationImported = importStateJson(consolidationRaw);
      expect(consolidationImported.ok).toBe(true);
      if (consolidationImported.ok) {
        expect(consolidationImported.state.schemaVersion).toBe(SCHEMA_VERSION);
        const byId = new Map(
          consolidationImported.state.items.map((item) => [item.id, item]),
        );
        expect(byId.get("v11-henley-1")).toMatchObject({
          garmentType: "long-sleeve-tee",
          title: "Olive Thermal Henley",
          notes: "Waffle knit, three-button placket",
          colorName: "Olive",
          colorHex: "#5B6148",
          status: "Owned",
        });
        expect(byId.get("v11-quarter-zip-1")).toMatchObject({
          garmentType: "sweater",
          title: "Charcoal Merino Quarter-Zip",
          notes: "Replace pilled collar zipper",
          colorName: "Charcoal",
          colorHex: "#3B4046",
          status: "Upgrade",
        });
        expect(byId.get("v11-ocbd-1")).toMatchObject({
          garmentType: "button-down",
          title: "Light Blue OCBD",
          notes: "Heavy Oxford cloth, locker loop",
          colorName: "Light Blue",
          colorHex: "#A6C2D9",
          status: "Need",
        });
        expect(byId.get("v11-watch-1")).toMatchObject({
          garmentType: "watch",
          finish: "textile",
        });
      }

      // Declared-v12 payloads containing legacy silhouettes fail strictly.
      const base = createDefaultState("mid-cool");
      for (const legacyItem of injectedLegacyItems.slice(0, 3)) {
        window.localStorage.clear();
        const v12Invalid = {
          ...base,
          items: [{ ...legacyItem }],
        };
        expect(validateAppState(v12Invalid).ok, legacyItem.garmentType).toBe(
          false,
        );
        const rawV12 = JSON.stringify(v12Invalid);
        expect(importStateJson(rawV12).ok, legacyItem.garmentType).toBe(false);
        window.localStorage.setItem(STORAGE_KEY, rawV12);
        expect(
          loadAppState().storageError,
          legacyItem.garmentType,
        ).not.toBeNull();
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV12);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("migrates v13-color-fallback-provenance.json (a frozen v12 input) stripping junk and sock-stray colorFallbackFrom while the legitimate provenance survives (#228)", () => {
    const raw = readFileSync(
      join(STORAGE_FIXTURES_DIR, "v13-color-fallback-provenance.json"),
      "utf8",
    );
    const parsed: unknown = JSON.parse(raw);
    const snapshot = structuredClone(parsed);

    const migrated = migrateAppState(parsed);
    expect(parsed, "migrateAppState mutated its input").toEqual(snapshot);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.fromVersion).toBe(12);
    expect(migrated.toVersion).toBe(SCHEMA_VERSION);
    expect(migrated.migrated).toBe(true);

    const validated = validateAppState(migrated.data);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    const byId = new Map(validated.state.items.map((item) => [item.id, item]));

    // The one legitimate non-sock string survives migration AND validation.
    expect(byId.get("v13-standin-dress-shirt")?.colorFallbackFrom).toBe(
      "Cream",
    );

    // Junk values (null, 0, "", whitespace-only, {}) are stripped, never
    // normalized to another value.
    for (const junkId of [
      "v13-junk-null",
      "v13-junk-zero",
      "v13-junk-empty",
      "v13-junk-whitespace",
      "v13-junk-object",
    ]) {
      const item = byId.get(junkId);
      expect(item, junkId).toBeDefined();
      expect(
        item && Object.hasOwn(item, "colorFallbackFrom"),
        `${junkId} colorFallbackFrom stripped`,
      ).toBe(false);
    }

    // A stray on a sock group is stripped even when the value itself is a
    // valid non-empty string: sock colors are bottom-derived (#228
    // cross-type rule), so the key is never legitimate there.
    const sockStray = byId.get("v13-sock-stray");
    expect(sockStray).toBeDefined();
    expect(Object.hasOwn(sockStray ?? {}, "colorFallbackFrom")).toBe(false);
    expect(sockStray?.ownedCount).toBe(1);
    expect(sockStray?.targetCount).toBe(4);

    // importStateJson and read-only loadAppState agree with the migrated,
    // validated state.
    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    try {
      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      if (imported.ok) {
        expect(loaded.state).toEqual(imported.state);
      }
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    } finally {
      window.localStorage.clear();
    }
  });

  it("migrateV12ToV13 is a tolerant no-add normalization: absent stays absent, hostile garmentTypes never crash, and declared-v13 junk stays strict (#228)", () => {
    const makeItemWith = (
      id: string,
      colorFallbackFrom?: unknown,
      garmentType = "button-down",
    ): Record<string, unknown> => {
      const item: Record<string, unknown> = {
        id,
        title: `Item ${id}`,
        category: "Base Tops",
        garmentType,
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Owned",
        notes: "",
      };
      if (colorFallbackFrom !== undefined) {
        item.colorFallbackFrom = colorFallbackFrom;
      }
      // Sock items need valid counts so validation reaches later items
      // instead of stopping at the first invalid one.
      if (garmentType === "crew-socks") {
        item.ownedCount = 2;
        item.targetCount = 2;
      }
      return item;
    };

    // 1. Absent keys stay absent; legitimate strings survive on non-sock
    // items; junk and sock strays are stripped; prototype garmentTypes pass
    // through untouched.
    const v12State = {
      schemaVersion: 12,
      seeded: true,
      items: [
        makeItemWith("absent-1"),
        makeItemWith("legit-1", "Cream"),
        makeItemWith("junk-null", null),
        makeItemWith("junk-zero", 0),
        makeItemWith("junk-empty", ""),
        makeItemWith("junk-whitespace", "   "),
        makeItemWith("junk-object", {}),
        makeItemWith("sock-stray", "Charcoal", "crew-socks"),
        makeItemWith("hostile-proto", "Cream", "__proto__"),
      ],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
      },
    };
    const snapshot = structuredClone(v12State);

    const step = MIGRATIONS[12];
    expect(typeof step).toBe("function");
    const stepResult = migrateV12ToV13(v12State);
    expect(v12State).toEqual(snapshot);
    expect(stepResult.ok).toBe(true);
    if (!stepResult.ok) return;
    expect(stepResult.state.schemaVersion).toBe(13);
    const items = stepResult.state.items as Array<Record<string, unknown>>;
    const byId = new Map(items.map((item) => [item.id, item]));
    const absent = byId.get("absent-1");
    expect(absent).toBeDefined();
    expect(Object.hasOwn(absent ?? {}, "colorFallbackFrom")).toBe(false);
    expect(byId.get("legit-1")?.colorFallbackFrom).toBe("Cream");
    for (const junkId of [
      "junk-null",
      "junk-zero",
      "junk-empty",
      "junk-whitespace",
      "junk-object",
      "sock-stray",
    ]) {
      const item = byId.get(junkId);
      expect(item, junkId).toBeDefined();
      expect(
        item && Object.hasOwn(item, "colorFallbackFrom"),
        `${junkId} colorFallbackFrom stripped`,
      ).toBe(false);
    }
    // A hostile prototype garmentType is neither a sock type nor a valid
    // type: the strip decision must not resolve inherited properties, and
    // validation (not migration) rejects it. sock-stray carries valid sock
    // counts so validation actually reaches it — the error must name the
    // hostile item, and removing it must validate clean.
    expect(byId.get("hostile-proto")?.colorFallbackFrom).toBe("Cream");
    expect(byId.get("hostile-proto")?.garmentType).toBe("__proto__");
    const hostileValidation = validateAppState(stepResult.state);
    expect(hostileValidation.ok).toBe(false);
    if (!hostileValidation.ok) {
      expect(hostileValidation.error).toContain("items[8].garmentType");
    }
    const migratedItems = stepResult.state.items as Array<
      Record<string, unknown>
    >;
    const withoutHostile = {
      ...stepResult.state,
      items: migratedItems.filter((item) => item.id !== "hostile-proto"),
    };
    expect(validateAppState(withoutHostile).ok).toBe(true);

    // 2. Items without the key never gain it: the no-junk path only stamps
    // schemaVersion.
    const cleanState = {
      schemaVersion: 12,
      seeded: true,
      items: [makeItemWith("clean-1")],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
      },
    };
    const cleanResult = migrateV12ToV13(cleanState);
    expect(cleanResult.ok).toBe(true);
    if (cleanResult.ok) {
      expect(cleanResult.state).toEqual({ ...cleanState, schemaVersion: 13 });
      expect(validateAppState(cleanResult.state).ok).toBe(true);
    }

    // 3. Declared-v13 strictness: the same junk on a v13 payload fails
    // validation outright — the tolerance lives only in the migration.
    const base = createDefaultState("mid-cool");
    for (const junk of [null, 0, "", "   ", {}]) {
      const v13Junk = {
        ...base,
        items: [makeItemWith("junk-current", junk)],
      };
      const validated = validateAppState(v13Junk);
      expect(validated.ok, JSON.stringify(junk)).toBe(false);
      if (!validated.ok) {
        expect(validated.error).toContain("colorFallbackFrom");
      }
    }

    // A sock stray on a declared-v13 payload fails the cross-type rule.
    const v13SockStray = {
      ...base,
      items: [
        {
          ...makeItemWith("sock-current", "Navy", "crew-socks"),
          ownedCount: 1,
          targetCount: 3,
          status: "Need",
        },
      ],
    };
    const sockValidated = validateAppState(v13SockStray);
    expect(sockValidated.ok).toBe(false);
    if (!sockValidated.ok) {
      expect(sockValidated.error).toContain(
        "colorFallbackFrom is only valid for non-sock items",
      );
    }
  });
});
