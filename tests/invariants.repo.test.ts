import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { cleanup } from "@testing-library/react";
import { parseSync } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { getRelativeLuminance } from "../src/lib/color";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import {
  getStorageProvider,
  STORAGE_PROVIDERS,
} from "../src/lib/storageProviders";
import {
  STORAGE_PROVIDER_IDS,
  type StorageProviderId,
} from "../src/types/storage";
import { GARMENT_TYPES } from "../src/types/wardrobe";
import {
  collectModuleBoundaryReferences,
  collectPurifiedDataViolations,
  collectSeedingBoundaryViolations,
  collectStorageProviderBoundaryViolations,
  getGlobStaticPrefix,
  getRelativePathWithin,
  isWithinOrEqualDir,
  normalizeTsSubpath,
  resolveSrcImportTarget,
} from "./helpers/boundaryAst";
import { collectSourceFiles } from "./helpers/sourceScan";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");
describe("anti-goal static guards", () => {
  const sourceFiles = collectSourceFiles(SRC_DIR);
  const PROVIDER_DIR = join(SRC_DIR, "lib", "storageProviders");
  const SYNC_SEAM_FILES = [
    join(SRC_DIR, "lib", "storageProviders", "index.ts"),
    join(SRC_DIR, "hooks", "useStorageSync.ts"),
  ];

  // Trailing separator: only descendants of storageProviders/ are exempt —
  // a sibling like storageProvidersExtra.ts stays in the scanned set.
  const isProviderFile = (file: string): boolean =>
    file.startsWith(`${PROVIDER_DIR}/`) || file.startsWith(`${PROVIDER_DIR}\\`);

  it("never uses IndexedDB, image capture/upload, or camera capture", () => {
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      expect(content, `indexedDB found in ${file}`).not.toMatch(
        /\b(indexedDB|IDBDatabase)\b/,
      );
      expect(content, `image input found in ${file}`).not.toMatch(
        /accept\s*=\s*["']image/i,
      );
      expect(content, `camera capture found in ${file}`).not.toMatch(
        /\bgetUserMedia\b/,
      );
    }
  });

  it("never uses external network APIs outside storageProviders", () => {
    for (const file of sourceFiles) {
      if (isProviderFile(file)) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      // Any fetch reference (not just a call) may only appear inside the
      // provider dir — passing fetch around is as much a network escape
      // hatch as calling it.
      expect(content, `external fetch found in ${file}`).not.toMatch(
        /\bfetch\b/,
      );
      expect(
        content,
        `XMLHttpRequest, WebSocket, EventSource, or sendBeacon found in ${file}`,
      ).not.toMatch(/\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/);
      // OAuth-style script injection (GIS) is a network channel too; only
      // providers may create script/iframe elements.
      expect(
        content,
        `script/iframe element injection found in ${file}`,
      ).not.toMatch(/\bcreateElement\(\s*["'](?:script|iframe)["']/);
    }
  });

  it("restricts storageProviders imports to the sync seam", () => {
    expect(
      collectStorageProviderBoundaryViolations(
        join(SRC_DIR, "hooks", "useStorageSync.ts"),
        'import { STORAGE_PROVIDERS } from "@/lib/storageProviders";',
        PROVIDER_DIR,
        SYNC_SEAM_FILES,
      ),
    ).toEqual([]);
    expect(
      collectStorageProviderBoundaryViolations(
        join(SRC_DIR, "components", "Probe.tsx"),
        [
          'export const HINT = "from @/lib/storageProviders";',
          'import { cn } from "@/lib/utils"; import { getStorageProvider } from "@/lib/storageProviders";',
          'import "@/lib/storageProviders";',
          "const load = () => import(`@/lib/storageProviders/googleDrive`);",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing Vite dynamic import templates
          "const loadDyn = (id: string) => import(`@/lib/storageProviders/${id}`);",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing permitted non-provider template
          "const loadOther = (id: string) => import(`@/lib/utils/${id}`);",
          'const loadGlob = () => import.meta.glob("@/lib/storageProviders/*.ts");',
          'const loadPartialGlob = () => import.meta.glob("../lib/storage*/googleDrive.ts");',
          'const loadOtherGlob = () => import.meta.glob("@/lib/utils/*.ts");',
        ].join("\n"),
        PROVIDER_DIR,
        SYNC_SEAM_FILES,
      ),
    ).toEqual([
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders/googleDrive`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders/`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders/*.ts`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: ../lib/storage*/googleDrive.ts`,
    ]);

    const violations: string[] = [];
    for (const file of sourceFiles) {
      violations.push(
        ...collectStorageProviderBoundaryViolations(
          file,
          readFileSync(file, "utf8"),
          PROVIDER_DIR,
          SYNC_SEAM_FILES,
        ),
      );
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  // Issue #134: the seam controller reaches into a provider implementation
  // for DEFAULT_FILE_NAME instead of the port — keep the hoist permanent.
  it("restricts the sync controller to importing the provider port, not provider internals", () => {
    // Static `from`, dynamic import(), and side-effect import forms; a bare
    // provider-dir mention in a comment or string is not a violation.
    const internalProviderSpecifier =
      /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["'][^"']*storageProviders\/[^"']*["']/g;
    // Positive controls: the exact shapes this guard rejects.
    for (const probe of [
      "import { X } from '@/lib/storageProviders/googleDrive';",
      'const load = () => import("@/lib/storageProviders/googleDrive");',
    ]) {
      expect(probe.match(internalProviderSpecifier)).not.toBeNull();
    }
    expect(
      readFileSync(join(SRC_DIR, "hooks", "useStorageSync.ts"), "utf8").match(
        internalProviderSpecifier,
      ),
      "useStorageSync.ts imports a provider implementation detail; import the port @/lib/storageProviders instead (Issue #134)",
    ).toBeNull();
  });

  it("restricts VITE_ env reads to provider modules", () => {
    for (const file of sourceFiles) {
      if (isProviderFile(file)) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `import.meta.env.VITE_ read found in ${file}`,
      ).not.toMatch(/import\.meta\.env(?:\.\s*VITE_|\[\s*["']VITE_)/);
    }
  });

  it("keeps provider tokens in memory: storageProviders never touch browser storage or cookies", () => {
    for (const file of sourceFiles) {
      if (!isProviderFile(file)) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `browser storage or cookie access found in ${file}; provider tokens must stay in memory only`,
      ).not.toMatch(/\b(localStorage|sessionStorage)\b|\bdocument\.cookie\b/);
    }
  });

  it("scopes storage deletion to explicit Lesswear keys and never calls localStorage.clear() or sessionStorage.clear()", () => {
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `unscoped storage.clear() found in ${file}; remove explicit STORAGE_KEY / SYNC_STORAGE_KEY keys instead`,
      ).not.toMatch(/\b(?:localStorage|sessionStorage|storage)\.clear\s*\(/);
    }
  });
});

describe("provider registry integrity", () => {
  it("registers every StorageProviderId exactly once and resolves them via getStorageProvider", () => {
    const registeredIds = STORAGE_PROVIDERS.map((provider) => provider.id);
    expect(new Set(registeredIds).size).toBe(registeredIds.length);
    expect([...registeredIds].sort()).toEqual([...STORAGE_PROVIDER_IDS].sort());

    for (const id of STORAGE_PROVIDER_IDS) {
      expect(getStorageProvider(id)?.id).toBe(id);
    }
    expect(getStorageProvider("no-such-provider" as StorageProviderId)).toBe(
      null,
    );
  });
});

describe("repo hygiene guards", () => {
  function buildIgnoreMatcher(gitignoreLines: readonly string[]) {
    return (target: string): boolean => {
      let ignored = false;
      for (const rawPattern of gitignoreLines) {
        const negated = rawPattern.startsWith("!");
        const pattern = negated ? rawPattern.slice(1) : rawPattern;
        const matches =
          pattern === target ||
          // `*.local` — any dotfile/file ending .local
          (pattern.startsWith("*") && target.endsWith(pattern.slice(1))) ||
          // `.env*` — any dotfile starting .env
          (pattern.endsWith("*") && target.startsWith(pattern.slice(0, -1)));
        if (matches) {
          ignored = !negated;
        }
      }
      return ignored;
    };
  }

  // Static-only check: TypeScript 7's builtin node subset (fs/path only, no
  // child_process) can't run `git ls-files`, so this guards the .gitignore
  // convention rather than the actual index. Secret files that are already
  // tracked still need a manual `git ls-files` audit when touching env files.
  // Skipped outside a git checkout: Vercel CLI file uploads omit .gitignore,
  // so upload-based builds have no checkout for the guard to run against
  // (git-integration builds clone the full repo and still exercise it).
  it.skipIf(!existsSync(join(ROOT_DIR, ".gitignore")))(
    "keeps local env secret files (.env, .env.local) ignored by git",
    () => {
      const gitignoreLines = readFileSync(join(ROOT_DIR, ".gitignore"), "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("#"));

      // Git last-match-wins semantics: later patterns (including `!`
      // negation exceptions) override earlier ones, so a re-include such as
      // `!.env.local` after `.env*` unignores that file.
      const isIgnored = buildIgnoreMatcher(gitignoreLines);

      expect(
        isIgnored(".env") && isIgnored(".env.local"),
        `.gitignore must ignore bare .env and .env.local secret files; saw: ${gitignoreLines.join(", ")}`,
      ).toBe(true);

      // A later negation exception must actually unignore the file.
      const withException = buildIgnoreMatcher([
        ...gitignoreLines,
        "!.env.local",
      ]);
      expect(withException(".env")).toBe(true);
      expect(withException(".env.local")).toBe(false);
    },
  );
});

describe("a11y browser gate integrity (#123)", () => {
  // Issue #123 backstop: jsdom is layout-blind, so scripts/a11y-browser-check.mjs
  // is the only home of the overflow contract — pin its wiring: every axe site
  // keeps a paired overflow check, and the 320px mobile flow survives edits.
  // Skipped when the script is absent, mirroring the .gitignore hygiene guard.
  const A11Y_BROWSER_SCRIPT = join(
    ROOT_DIR,
    "scripts",
    "a11y-browser-check.mjs",
  );

  // The pairing window is per-flow, not whole-file: an overflow call only
  // pairs an axe site when it lands after that site and before the next one.
  function collectUnpairedAxeOverflowSites(source: string): string[] {
    const axeSiteIndexes = Array.from(
      source.matchAll(/await assertNoAxeViolations\(/g),
      (match) => match.index ?? 0,
    );
    const overflowSiteIndexes = Array.from(
      source.matchAll(/await assertNoHorizontalOverflow\(/g),
      (match) => match.index ?? 0,
    );
    const unpaired: string[] = [];
    axeSiteIndexes.forEach((axeIndex, siteNumber) => {
      const nextAxeIndex =
        axeSiteIndexes[siteNumber + 1] ?? Number.POSITIVE_INFINITY;
      const paired = overflowSiteIndexes.some(
        (overflowIndex) =>
          overflowIndex > axeIndex && overflowIndex < nextAxeIndex,
      );
      if (!paired) {
        const line = source.slice(0, axeIndex).split("\n").length;
        unpaired.push(`axe site at line ${line}`);
      }
    });
    return unpaired;
  }

  it.skipIf(!existsSync(A11Y_BROWSER_SCRIPT))(
    "pairs every axe audit site with a horizontal-overflow check and keeps a 320px mobile flow",
    () => {
      // Positive control: proves the per-flow pairing window isn't vacuous.
      const controlSource = [
        "await assertNoAxeViolations(",
        "  await assertNoAxeViolations(",
        "  await assertNoHorizontalOverflow(",
      ].join("\n");
      expect(collectUnpairedAxeOverflowSites(controlSource)).toEqual([
        "axe site at line 1",
      ]);

      const source = readFileSync(A11Y_BROWSER_SCRIPT, "utf8");
      // Non-vacuity: a restyled call site must fail loudly, not empty this.
      expect(
        source.match(/await assertNoAxeViolations\(/g)?.length ?? 0,
      ).toBeGreaterThan(0);

      const unpairedSites = collectUnpairedAxeOverflowSites(source);
      expect(
        unpairedSites,
        `axe audit sites missing a paired assertNoHorizontalOverflow call (Issue #123): ${unpairedSites.join(", ")}`,
      ).toEqual([]);

      // The 320px flow must stay mobile so axe, overflow, and touch
      // targets all sweep the narrowest viewport.
      expect(
        source,
        "browser gate must keep a 320px-wide mobile flow (Issue #123: narrowest audited viewport)",
      ).toMatch(
        /runFlowForViewport\(\s*browser,\s*baseUrl,\s*\{\s*width:\s*320,\s*height:\s*\d+\s*\},\s*true\s*\)/,
      );
    },
  );

  it.skipIf(!existsSync(A11Y_BROWSER_SCRIPT))(
    "audits the preview dialogs' conditional controls in both entry flows (Issue #220)",
    () => {
      // Issue #220/#27: the preview CTAs render only while their dialog is
      // open, and only this script can audit them (`pnpm check` never runs
      // the browser gate) — the attempt-0 flow shipped without opening the
      // onboarding preview. Pin the repaired audit sites so a later
      // refactor cannot silently drop them again.
      const source = readFileSync(A11Y_BROWSER_SCRIPT, "utf8");
      const previewAuditSitePins: Array<[RegExp, string]> = [
        [
          /getByRole\(\s*"button",\s*\{\s*name:\s*\/Explore & preview first\/i\s*\}\s*\)/,
          "onboarding opens the preview (Explore & preview first)",
        ],
        [
          /getByRole\(\s*"button",\s*\{\s*name:\s*"Start with this wardrobe"\s*\}\s*\)/,
          "onboarding waits for the conditional Start CTA",
        ],
        [
          /getByRole\(\s*"button",\s*\{\s*name:\s*"Back to guided setup"\s*\}\s*\)/,
          "onboarding waits for the conditional discard CTA",
        ],
        [
          /assertNoAxeViolations\(\s*page,\s*`\$\{label\}: onboarding preview dialog`\s*\)/,
          "onboarding preview dialog keeps its axe audit site",
        ],
        [
          /getByRole\(\s*"button",\s*\{\s*name:\s*"Preview changes",\s*exact:\s*true\s*\}\s*\)/,
          "profile opens the preview (Preview changes)",
        ],
        [
          /assertNoAxeViolations\(\s*page,\s*`\$\{label\}: profile preview dialog`\s*\)/,
          "profile preview dialog keeps its axe audit site",
        ],
        [
          /getByRole\(\s*"tab",\s*\{\s*name:\s*"Impact on My Closet"\s*\}\s*\)/,
          "profile switches to the Impact tab",
        ],
        [
          /assertNoAxeViolations\(\s*page,\s*`\$\{label\}: profile preview impact tab`\s*\)/,
          "profile preview impact tab keeps its axe audit site",
        ],
      ];
      for (const [pattern, requirement] of previewAuditSitePins) {
        expect(
          source,
          `browser gate must keep its #220 preview audit wiring: ${requirement}`,
        ).toMatch(pattern);
      }
    },
  );

  it.skipIf(!existsSync(A11Y_BROWSER_SCRIPT))(
    "audits the tiered picker's expanded disclosure and the off-palette triage guide in the browser flows (Issue #228)",
    () => {
      // Issue #228/#27: the tier-3 disclosure and the off-palette guide
      // lines are conditional controls — the browser gate is their only
      // axe-audited home, so pin the repaired audit wiring the same way the
      // #220 preview pins do (#123/#220 reflect convention).
      const source = readFileSync(A11Y_BROWSER_SCRIPT, "utf8");
      const tieredPickerAuditSitePins: Array<[RegExp, string]> = [
        [
          /getByRole\(\s*"button",\s*\{\s*name:\s*"More colors",\s*exact:\s*true\s*\}\s*\)/,
          "edit flow expands the tier-3 disclosure",
        ],
        [
          /getByRole\(\s*"button",\s*\{\s*name:\s*"Fewer colors",\s*exact:\s*true\s*\}\s*\)/,
          "edit flow waits for the expanded disclosure state",
        ],
        [
          /assertNoAxeViolations\(\s*page,\s*`\$\{label\}: item detail edit tiered picker`\s*,\s*\)/,
          "expanded tiered picker keeps its axe audit site",
        ],
        [
          /assertNoHorizontalOverflow\(\s*page,\s*`\$\{label\}: item detail edit tiered picker`\s*,\s*\)/,
          "expanded tiered picker keeps its paired overflow check",
        ],
        [
          /assertMobileTouchTargets\(\s*page,\s*`\$\{label\}: item detail edit tiered picker`\s*,\s*\)/,
          "expanded tiered picker keeps its touch-target sweep",
        ],
        [
          /getByText\(\s*\/Outside \.\* — intentional exception\\\./,
          "off-palette triage flow audits the Outside-palette guide line",
        ],
        [
          /getByText\(\s*\/Easier to find in stores:\//,
          "off-palette triage flow audits the common→canonical fallback chip when the fixture resolves one",
        ],
      ];
      for (const [pattern, requirement] of tieredPickerAuditSitePins) {
        expect(
          source,
          `browser gate must keep its #228 tiered-picker audit wiring: ${requirement}`,
        ).toMatch(pattern);
      }
    },
  );
});

function parseCssToken(css: string, tokenName: string): string {
  const escaped = tokenName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}:\\s*(#[0-9a-fA-F]{6})\\b`));
  if (!match?.[1]) {
    throw new Error(`Missing CSS token ${tokenName} in src/index.css`);
  }
  return match[1];
}

function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("accessibility token and motion invariants", () => {
  const indexCss = readFileSync(join(SRC_DIR, "index.css"), "utf8");

  it("enforces WCAG 2.1 AA contrast ratios across design tokens", () => {
    const canvas = parseCssToken(indexCss, "--color-canvas");
    const surface = parseCssToken(indexCss, "--color-surface");
    const surfaceMuted = parseCssToken(indexCss, "--color-surface-muted");
    const ink = parseCssToken(indexCss, "--color-ink");
    const inkMuted = parseCssToken(indexCss, "--color-ink-muted");
    const accent = parseCssToken(indexCss, "--color-accent");
    const danger = parseCssToken(indexCss, "--color-danger");
    const borderControl = parseCssToken(indexCss, "--color-border-control");

    for (const [fgName, fg] of [
      ["--color-ink", ink],
      ["--color-ink-muted", inkMuted],
      ["--color-danger", danger],
    ] as const) {
      for (const [bgName, bg] of [
        ["--color-surface", surface],
        ["--color-canvas", canvas],
        ["--color-surface-muted", surfaceMuted],
      ] as const) {
        expect(
          getContrastRatio(fg, bg),
          `${fgName} on ${bgName}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }

    for (const [bgName, bg] of [
      ["--color-ink", ink],
      ["--color-accent", accent],
      ["--color-danger", danger],
    ] as const) {
      expect(
        getContrastRatio(surface, bg),
        `--color-surface on ${bgName}`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    for (const [bgName, bg] of [
      ["--color-surface", surface],
      ["--color-canvas", canvas],
    ] as const) {
      expect(
        getContrastRatio(borderControl, bg),
        `--color-border-control on ${bgName}`,
      ).toBeGreaterThanOrEqual(3.0);
    }
  });

  it("defines global prefers-reduced-motion CSS and avoids diluted placeholder opacity", () => {
    expect(indexCss).toContain("@media (prefers-reduced-motion: reduce)");

    const sourceFiles = collectSourceFiles(SRC_DIR);
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `diluted placeholder opacity found in ${file}`,
      ).not.toContain("placeholder:text-ink-muted/");
      expect(
        content,
        `diluted ink-muted text opacity found in ${file}`,
      ).not.toMatch(/(?:^|[\s"'`:])text-ink-muted\/\d+/);
      expect(
        content,
        `diluted placeholder ink opacity found in ${file}`,
      ).not.toMatch(/(?:^|[\s"'`:])placeholder:text-ink\/\d+/);
      expect(
        content,
        `unconditional smooth scroll without prefers-reduced-motion check in ${file}`,
      ).not.toMatch(/\bbehavior\s*:\s*["']smooth["']/);
    }
  });

  it("pairs Tailwind v4 outline suppression with focus-visible/focus outline-solid when styling focus outlines", () => {
    expect(
      validateTailwindOutlineTokens([
        "outline-none",
        "focus-visible:outline-2",
        "focus-visible:outline-accent",
      ]),
    ).not.toBeNull();
    expect(
      validateTailwindOutlineTokens([
        "outline-none",
        "focus-visible:outline-2",
        "focus-visible:outline-solid",
      ]),
    ).toBeNull();
    expect(validateTailwindOutlineTokens(["focus:outline-none"])).toBeNull();

    // Conditional class expressions must not merge mutually exclusive
    // branches into one valid result: with `enabled` false the rendered
    // branch pairs outline suppression with focus-visible:outline-2 and no
    // outline-solid restore.
    const conditionalBranches = collectClassNameTokenLists(
      `<button className={cn("outline-none", "focus-visible:outline-2", enabled && "focus-visible:outline-solid")} />`,
    );
    expect(conditionalBranches).toHaveLength(2);
    const [suppressedBranch, restoredBranch] = conditionalBranches;
    expect(
      validateTailwindOutlineTokens(suppressedBranch?.tokens ?? []),
    ).not.toBeNull();
    expect(
      validateTailwindOutlineTokens(restoredBranch?.tokens ?? []),
    ).toBeNull();

    // The unconditional prefix renders together with the conditional arm:
    // when `enabled` is true the rendered combination is suppression + focus
    // ring width with no style restore, so the arm branch must carry the
    // prefix tokens to be caught.
    const conditionalWidthBranches = collectClassNameTokenLists(
      `<button className={cn("outline-none", enabled && "focus-visible:outline-2")} />`,
    );
    expect(conditionalWidthBranches).toHaveLength(2);
    expect(
      validateTailwindOutlineTokens(conditionalWidthBranches[0]?.tokens ?? []),
    ).toBeNull();
    expect(
      validateTailwindOutlineTokens(conditionalWidthBranches[1]?.tokens ?? []),
    ).not.toBeNull();

    // A ternary whose branches each carry a complete suppression/restore
    // pair stays valid per branch.
    const ternaryBranches = collectClassNameTokenLists(
      `<button className={active ? "outline-none focus-visible:outline-2 focus-visible:outline-solid" : "focus:outline-none"} />`,
    );
    expect(ternaryBranches).toHaveLength(2);
    for (const { tokens } of ternaryBranches) {
      expect(validateTailwindOutlineTokens(tokens)).toBeNull();
    }

    // (Issue #130 review) An unconditional restore AFTER a merge arm renders
    // in every branch: the arm branch must not be validated without it.
    const suffixRestoreBranches = collectClassNameTokenLists(
      `<button className={cn("outline-none", "focus-visible:outline-2", active && "opacity-50", "focus-visible:outline-solid")} />`,
    );
    expect(suffixRestoreBranches).toHaveLength(2);
    for (const { tokens } of suffixRestoreBranches) {
      expect(validateTailwindOutlineTokens(tokens)).toBeNull();
    }

    // (Issue #130 review) An unconditional suppression prefix renders with
    // each ternary arm: the true arm pairs suppression with width and no
    // restore, which the arm-in-isolation model missed.
    const ternaryPrefixBranches = collectClassNameTokenLists(
      `<button className={cn("outline-none", active ? "focus-visible:outline-2" : "focus:outline-none")} />`,
    );
    expect(ternaryPrefixBranches).toHaveLength(2);
    expect(
      validateTailwindOutlineTokens(ternaryPrefixBranches[0]?.tokens ?? []),
    ).not.toBeNull();
    expect(
      validateTailwindOutlineTokens(ternaryPrefixBranches[1]?.tokens ?? []),
    ).toBeNull();

    const sourceFiles = collectSourceFiles(SRC_DIR);
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");

      for (const { line, tokens } of collectClassNameTokenLists(content)) {
        const failure = validateTailwindOutlineTokens(tokens);
        expect(failure, `${file}:${line}: ${failure}`).toBeNull();
      }

      for (const match of content.matchAll(/"([^"\n]*)"/g)) {
        const raw = match[1];
        if (!raw?.includes("outline-")) {
          continue;
        }
        const tokens = raw.trim().split(/\s+/).filter(Boolean);
        const failure = validateTailwindOutlineTokens(tokens);
        const line = content.slice(0, match.index ?? 0).split("\n").length;
        expect(failure, `${file}:${line}: ${failure}`).toBeNull();
      }
    }
  });

  it("avoids low-contrast border-hairline on visible text inputs, selects, and textareas", () => {
    const tsxFiles = collectSourceFiles(SRC_DIR).filter((file) =>
      file.endsWith(".tsx"),
    );
    for (const file of tsxFiles) {
      const content = readFileSync(file, "utf8");
      for (const { tag, line, attributes } of collectOpeningTags(content, [
        "input",
        "select",
        "textarea",
      ])) {
        if (
          tag === "input" &&
          /\btype\s*=\s*["'](?:checkbox|radio|file|hidden)["']/.test(attributes)
        ) {
          continue;
        }
        const tokenLists = collectClassNameTokenLists(attributes);
        const allTokens = tokenLists.flatMap((entry) => entry.tokens);
        if (allTokens.includes("sr-only")) {
          continue;
        }
        expect(
          allTokens,
          `${file}:${line} <${tag}> uses low-contrast border-hairline instead of border-border-control`,
        ).not.toContain("border-hairline");
      }
    }
  });
});

describe("repository portability invariants", () => {
  it("contains no hardcoded user home directory paths in source, scripts, CI, or docs", () => {
    const files = [
      ...collectFilesRecursive(SRC_DIR),
      ...collectFilesRecursive(join(ROOT_DIR, "scripts")),
      ...collectFilesRecursive(join(ROOT_DIR, ".github")),
      join(ROOT_DIR, "index.html"),
      join(ROOT_DIR, "package.json"),
      join(ROOT_DIR, "AGENTS.md"),
      join(ROOT_DIR, "README.md"),
      join(ROOT_DIR, ".workflow", "brain.md"),
    ].filter((file) => existsSync(file));

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `hardcoded machine home path found in ${file}`,
      ).not.toMatch(/\/(?:home|Users)\/[A-Za-z0-9._-]+\//);
    }
  });
});

function collectFilesRecursive(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectFilesRecursive(fullPath));
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

function skipCommentEnd(code: string, startIndex: number): number | null {
  const ch = code[startIndex];
  const next = code[startIndex + 1];

  if (ch === "/" && next === "/") {
    let i = startIndex + 2;
    while (i < code.length && code[i] !== "\n") {
      i += 1;
    }
    return i;
  }

  if (ch === "/" && next === "*") {
    let i = startIndex + 2;
    while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) {
      i += 1;
    }
    return i + 2;
  }

  return null;
}

function findQuotedStringEnd(code: string, quoteIndex: number): number {
  const quote = code[quoteIndex];
  let i = quoteIndex + 1;
  while (i < code.length && code[i] !== quote) {
    i += code[i] === "\\" ? 2 : 1;
  }
  return i;
}

function findMatchingBrace(code: string, startIndex: number): number {
  let depth = 1;
  let i = startIndex;

  while (i < code.length) {
    const commentEnd = skipCommentEnd(code, i);
    if (commentEnd !== null) {
      i = commentEnd;
      continue;
    }

    const ch = code[i];
    if (ch === '"' || ch === "'") {
      i = findQuotedStringEnd(code, i) + 1;
      continue;
    }

    if (ch === "`") {
      i += 1;
      while (i < code.length) {
        const tch = code[i];
        if (tch === "\\") {
          i += 2;
          continue;
        }
        if (tch === "`") {
          i += 1;
          break;
        }
        if (tch === "$" && code[i + 1] === "{") {
          i = findMatchingBrace(code, i + 2) + 1;
          continue;
        }
        i += 1;
      }
      continue;
    }

    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }

    i += 1;
  }

  return code.length;
}

type SegmentBoundary = "merge" | "split-true" | "split-false" | "arg-end";

type StringSegment = {
  text: string;
  // Operator state around each segment: `&&`/`||` arms are independent
  // booleans, a ternary `?` opens the true arm and `:` the false arm, and a
  // top-level comma closes the current argument. `boundaryBefore` carries an
  // operator that fires before the first segment of its arm, so
  // `cn(cond && "x")` classifies "x" as a conditional arm.
  boundaryBefore: SegmentBoundary | null;
  boundaryAfter: SegmentBoundary | null;
};

// Extracts string-literal contents in order with the operator that enters
// and follows each one, so rendered branches can be modeled completely:
// tokens must never merge across a ternary boundary — e.g.
// `cn("outline-none", "focus-visible:outline-2", enabled &&
// "focus-visible:outline-solid")` renders suppression + width with no
// style restore when `enabled` is false.
function extractStringSegments(code: string): StringSegment[] {
  const segments: StringSegment[] = [];
  let i = 0;
  let pending: SegmentBoundary | null = null;
  let depth = 0;

  const markLast = (kind: SegmentBoundary): void => {
    const last = segments.at(-1);
    if (last) {
      last.boundaryAfter = kind;
    } else {
      pending = kind;
    }
  };

  const push = (text: string): void => {
    segments.push({
      text,
      boundaryBefore: pending,
      boundaryAfter: null,
    });
    pending = null;
  };

  while (i < code.length) {
    const commentEnd = skipCommentEnd(code, i);
    if (commentEnd !== null) {
      i = commentEnd;
      continue;
    }

    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const end = findQuotedStringEnd(code, i);
      push(code.slice(i + 1, end));
      i = end + 1;
      continue;
    }

    if (ch === "`") {
      i += 1;
      let chunkStart = i;
      while (i < code.length) {
        const tch = code[i];
        if (tch === "\\") {
          i += 2;
          continue;
        }
        if (tch === "`") {
          push(code.slice(chunkStart, i));
          i += 1;
          break;
        }
        if (tch === "$" && code[i + 1] === "{") {
          push(code.slice(chunkStart, i));
          i += 2;
          const exprEnd = findMatchingBrace(code, i);
          segments.push(...extractStringSegments(code.slice(i, exprEnd)));
          i = exprEnd + 1;
          chunkStart = i;
          continue;
        }
        i += 1;
      }
      continue;
    }

    if (ch === "(" || ch === "[" || ch === "{") {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === ")" || ch === "]" || ch === "}") {
      depth = Math.max(0, depth - 1);
      i += 1;
      continue;
    }
    if (ch === "," && depth === 0) {
      markLast("arg-end");
      i += 1;
      continue;
    }

    if (ch === "&" && code[i + 1] === "&") {
      markLast("merge");
      i += 2;
      continue;
    }
    if (ch === "|" && code[i + 1] === "|") {
      markLast("merge");
      i += 2;
      continue;
    }
    // `??` and `?.` are not conditional branches; a bare `?` opens a ternary
    // and a `:` closes one (or separates a clsx object key).
    if (ch === "?") {
      if (code[i + 1] === "?" || code[i + 1] === ".") {
        i += 2;
        continue;
      }
      markLast("split-true");
      i += 1;
      continue;
    }
    if (ch === ":") {
      markLast("split-false");
      i += 1;
      continue;
    }

    i += 1;
  }

  return segments;
}

function collectClassNameTokenLists(
  source: string,
): Array<{ line: number; tokens: string[] }> {
  const results: Array<{ line: number; tokens: string[] }> = [];

  for (const match of source.matchAll(/\bclassName\s*=\s*/g)) {
    if (match.index === undefined) {
      continue;
    }
    const start = match.index + match[0].length;
    const ch = source[start];
    const line = source.slice(0, match.index).split("\n").length;

    if (ch === '"' || ch === "'") {
      const end = findQuotedStringEnd(source, start);
      const tokens = source
        .slice(start + 1, end)
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (tokens.length > 0) {
        results.push({ line, tokens });
      }
    } else if (ch === "{") {
      const end = findMatchingBrace(source, start + 1);
      const expr = source.slice(start + 1, end);
      // `cn(...)`-style wrappers are not part of the class expression: strip
      // the outer call so its parens don't hide top-level argument commas.
      const callMatch = /^\s*[\w$]+(?:\.\w+)*\s*\(/.exec(expr);
      const innerExpr =
        callMatch && expr.endsWith(")")
          ? expr.slice(callMatch[0].length, -1)
          : expr;
      for (const tokens of renderBranchTokenLists(innerExpr)) {
        results.push({ line, tokens });
      }
    }
  }

  return results;
}

// Renders one token list per reachable branch of a className expression:
// unconditional arguments render in every branch, `&&`/`||` arms are
// independent booleans, and each ternary contributes a true/false choice —
// so a suppression/width pair is always judged with the full token set it
// renders with (Issue #130 review: suffix arguments after a merge arm were
// dropped, and ternary arms were validated in isolation).
const MAX_RENDERED_BRANCHES = 32;

function renderBranchTokenLists(expr: string): string[][] {
  const unconditional: string[] = [];
  const mergeArms: string[][] = [];
  const choiceGroups: string[][][] = [];
  let openChoice: string[][] | null = null;
  let container: "top" | "merge" | "arm" = "top";
  let armTokens: string[] = [];

  const closeArm = (): void => {
    if (container === "merge") {
      if (armTokens.length > 0) {
        mergeArms.push(armTokens);
      }
    } else if (container === "arm" && openChoice) {
      openChoice[openChoice.length - 1] = armTokens;
    }
    armTokens = [];
  };

  const closeChoice = (): void => {
    if (openChoice) {
      choiceGroups.push(openChoice);
      openChoice = null;
    }
    container = "top";
  };

  const segments = extractStringSegments(expr);
  segments.forEach((segment, index) => {
    const entry =
      segment.boundaryBefore ?? segments[index - 1]?.boundaryAfter ?? null;
    if (entry === "split-true" || entry === "split-false") {
      // Each `?`/`:` opens one more mutually exclusive alternative of the
      // current ternary chain (`c ? "a" : d ? "b" : "c"` yields three arms).
      closeArm();
      if (!openChoice) {
        openChoice = [];
      }
      openChoice.push([]);
      container = "arm";
    } else if (entry === "merge") {
      if (openChoice) {
        throw new Error("unmodeled conditional inside a ternary arm");
      }
      closeArm();
      container = "merge";
    } else if (entry === "arg-end") {
      closeArm();
      closeChoice();
    }

    const tokens = segment.text.trim().split(/\s+/).filter(Boolean);
    if (container === "top") {
      unconditional.push(...tokens);
    } else {
      armTokens.push(...tokens);
    }
  });
  closeArm();
  closeChoice();

  let branches: string[][] = [unconditional];
  for (const arm of mergeArms) {
    branches = branches.flatMap((branch) => [branch, [...branch, ...arm]]);
  }
  for (const choice of choiceGroups) {
    branches = branches.flatMap((branch) =>
      choice
        .filter((alternative) => alternative.length > 0)
        .map((alternative) => [...branch, ...alternative]),
    );
  }
  if (branches.length > MAX_RENDERED_BRANCHES) {
    throw new Error(
      `unmodeled className conditional complexity (${branches.length} branches); extend renderBranchTokenLists`,
    );
  }
  return branches.filter((tokens) => tokens.length > 0);
}

function collectOpeningTags(
  tsx: string,
  tagNames: readonly string[],
): Array<{ tag: string; line: number; attributes: string }> {
  const results: Array<{ tag: string; line: number; attributes: string }> = [];
  const tagPattern = new RegExp(`<(${tagNames.join("|")})(?=[\\s/>])`, "g");

  for (const match of tsx.matchAll(tagPattern)) {
    const tag = match[1];
    if (!tag || match.index === undefined) {
      continue;
    }
    let i = match.index + match[0].length;
    const attrStart = i;

    while (i < tsx.length) {
      const ch = tsx[i];
      if (ch === '"' || ch === "'") {
        i = findQuotedStringEnd(tsx, i) + 1;
        continue;
      }
      if (ch === "{") {
        i = findMatchingBrace(tsx, i + 1) + 1;
        continue;
      }
      if (ch === ">") {
        const attributes = tsx.slice(attrStart, i);
        const line = tsx.slice(0, match.index).split("\n").length;
        results.push({ tag, line, attributes });
        break;
      }
      i += 1;
    }
  }

  return results;
}

function validateTailwindOutlineTokens(
  tokens: readonly string[],
): string | null {
  const hasOutlineSuppression = tokens.some((token) =>
    /^(?:focus:|focus-visible:)?outline-(?:none|hidden)$/.test(token),
  );
  if (!hasOutlineSuppression) {
    return null;
  }

  for (const variant of ["focus-visible", "focus"] as const) {
    const prefix = `${variant}:outline`;
    const hasFocusRingUtility = tokens.some((token) => {
      if (token === prefix) {
        return true;
      }
      if (!token.startsWith(`${prefix}-`)) {
        return false;
      }
      const suffix = token.slice(`${prefix}-`.length);
      return !(
        suffix === "none" ||
        suffix === "hidden" ||
        suffix === "0" ||
        suffix === "solid" ||
        suffix === "dashed" ||
        suffix === "dotted" ||
        suffix === "double"
      );
    });

    if (hasFocusRingUtility) {
      const hasOutlineStyleRestore = tokens.some((token) =>
        new RegExp(`^${variant}:outline-(?:solid|dashed|dotted|double)$`).test(
          token,
        ),
      );
      if (!hasOutlineStyleRestore) {
        return `Tailwind v4 outline suppression paired with ${variant}:outline-* without ${variant}:outline-solid`;
      }
    }
  }

  return null;
}

describe("seeding pipeline & façade isolation boundaries (#78)", () => {
  const DATA_DIR = join(SRC_DIR, "data");
  const SEEDING_DIR = join(SRC_DIR, "lib", "seeding");

  it("keeps deleted legacy seeding entrypoints removed (no compatibility shims)", () => {
    expect(existsSync(join(SRC_DIR, "lib", "paletteRecommender.ts"))).toBe(
      false,
    );
    expect(existsSync(join(SRC_DIR, "lib", "scheduleSizing.ts"))).toBe(false);
    expect(existsSync(join(SRC_DIR, "lib", "styleCoach.ts"))).toBe(false);
  });

  // #141 reflect: the coach type sets relocated out of styleCoach.ts have a
  // single home in the purified data table — a bad merge that restores a
  // module-private copy compiles fine (different modules may share a name),
  // so only this source scan catches the duplicate before the copies drift.
  it("keeps the #141 coach type sets single-homed in src/data/garmentCoaching.ts", () => {
    const COACH_TYPE_SET_HOME = join(DATA_DIR, "garmentCoaching.ts");
    const COACH_TYPE_SET_NAMES = [
      "CARRY_AND_EVENING_ACCESSORY_TYPES",
      "FLAGSHIP_OVERCOAT_LEAD_TYPES",
      "FORMAL_ACCESSORY_TYPES",
      "LOUNGE_BOTTOM_TYPES",
      "SOFT_SHOE_TYPES",
    ];
    const declarationPattern = new RegExp(
      `\\bconst (?:${COACH_TYPE_SET_NAMES.join("|")})\\b`,
    );
    for (const file of collectSourceFiles(SRC_DIR)) {
      if (file === COACH_TYPE_SET_HOME) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `${file}: re-declares a #141 coach type set — consume the single home in src/data/garmentCoaching.ts instead`,
      ).not.toMatch(declarationPattern);
    }
  });

  it("restricts src/lib/seeding internal imports to the seeding façade and keeps seeding dependencies downward-only", () => {
    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        [
          'import { recommendPalette } from "@/lib/seeding";',
          'import type { PaletteRecommendation } from "@/lib/seeding";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([]);
    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        [
          'import { recommendPalette } from "@/lib/seeding/paletteRecommender";',
          'export { deriveColorProfile } from "../lib/seeding/paletteRecommender";',
          'const loadPartialGlob = () => import.meta.glob("../lib/seed*/pipeline.ts");',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of internal module @/lib/seeding/paletteRecommender",
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of internal module ../lib/seeding/paletteRecommender",
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of internal module ../lib/seed*/pipeline.ts",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/probe.ts",
        join(SEEDING_DIR, "probe.ts"),
        [
          'import { ReferenceView } from "@/components/ReferenceView";',
          'export { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/probe.ts: seeding modules must not import or re-export from components/: @/components/ReferenceView",
      "lib/seeding/probe.ts: seeding modules must not runtime-re-export from data/ or types/: @/data/paletteRecommenderOptions",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        'import { selectCoachSilhouettes } from "@/data/garmentCoaching";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: @/data/garmentCoaching",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables"; import { selectCoachSilhouettes } from "@/data/garmentCoaching";',
          "const loadCoaching = () => import(`@/data/garmentCoaching`);",
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: @/data/garmentCoaching",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: @/data/garmentCoaching",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { computeStarterCounts } from "@/lib/seeding";',
          'import { computeStarterCounts as fromPipeline } from "./pipeline";',
          'import { buildStarterCapsule } from "@/data/starterCapsule";',
          'import { allocateWardrobeColors } from "@/lib/styleCoach";',
          'import { computeStarterCounts as fromBareDot } from ".";',
          "const loadDynamic = (path: string) => import(path);",
          'const loadGlob = () => import.meta.glob("./*.ts");',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: ./pipeline",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: @/data/starterCapsule",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: @/lib/styleCoach",
      "lib/seeding/scheduleSizing.ts: internal seeding modules must not import or re-export the seeding façade: .",
      "lib/seeding/scheduleSizing.ts: seeding modules must not use non-static dynamic import(): import(path)",
      'lib/seeding/scheduleSizing.ts: seeding modules must not use import.meta.glob(): import.meta.glob("./*.ts")',
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables";',
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { GARMENT_ZONE_BY_TYPE } from "@/data/silhouetteCoachingTables";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./scheduleSizing",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: @/data/scheduleSizingTables",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./silhouetteCoaching",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: @/data/silhouetteCoachingTables",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { GARMENT_ZONE_BY_TYPE } from "@/data/silhouetteCoachingTables";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: ./silhouetteCoaching",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: @/data/silhouetteCoachingTables",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { PALETTES } from "@/data/palettes";',
          'import { evaluateShoppability } from "@/data/garmentCoaching";',
          'import { allocateWardrobeColors } from "@/lib/styleCoach";',
          'import { oklabDistance } from "@/lib/color";',
          'import { computeStarterCounts } from "./pipeline";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/data/palettes",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/data/garmentCoaching",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/styleCoach",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/color",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./pipeline",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing Vite dynamic seeding imports
        "const loadDyn = (mod: string) => import(`@/lib/seeding/${mod}`);",
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of dynamic internal module @/lib/seeding/",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/index.ts",
        join(SEEDING_DIR, "index.ts"),
        [
          'export { allocateWardrobeColors } from "@/lib/styleCoach";',
          'import { resolvePalette } from "@/data/palettes";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/index.ts: seeding façade index.ts must only export from internal seeding modules: @/lib/styleCoach",
      "lib/seeding/index.ts: seeding façade index.ts must only export from internal seeding modules: @/data/palettes",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { PALETTES } from "@/data/palettes";',
          'import { oklabDistance } from "@/lib/color";',
          'import { recommendPalette } from "./paletteRecommender";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/data/palettes",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/lib/color",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./paletteRecommender",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { DEFAULT_PALETTE_VIBRANCY } from "@/lib/paletteTuning";',
          'import { findOffPaletteItems } from "@/lib/paletteCohesion";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
          'import { recommendPalette } from "./paletteRecommender";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/paletteTuning",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/paletteCohesion",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/data/paletteRecommenderOptions",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./paletteRecommender",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { evaluateShoppability } from "./shoppability";',
          'import { evaluateGarmentStyling } from "./stylingRules";',
          'import { STYLING_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentStyling";',
          'import { allocateWardrobeColors } from "./styleCoach";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./shoppability",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./stylingRules",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: @/data/garmentStyling",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./styleCoach",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/options.ts",
        join(SEEDING_DIR, "options.ts"),
        [
          'import { evaluateGarmentStyling } from "./stylingRules";',
          'import { STYLING_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentStyling";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: ./stylingRules",
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: @/data/garmentStyling",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { evaluateShoppability } from "./shoppability";',
          'import { evaluateGarmentStyling } from "./stylingRules";',
          'import { STYLING_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentStyling";',
          'import { allocateWardrobeColors } from "./styleCoach";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./shoppability",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./stylingRules",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/data/garmentStyling",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./styleCoach",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { evaluateShoppability } from "./shoppability";',
          'import { evaluateGarmentStyling } from "./stylingRules";',
          'import { STYLING_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentStyling";',
          'import { allocateWardrobeColors } from "./styleCoach";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./shoppability",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./stylingRules",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/data/garmentStyling",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./styleCoach",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/styleCoach.ts",
        join(SEEDING_DIR, "styleCoach.ts"),
        [
          'import { buildStarterCapsule } from "@/data/starterCapsule";',
          'import { computeStarterCounts } from "./pipeline";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
          'import { planSeedDrift } from "@/lib/seedDrift";',
          'import { findOffPaletteItems } from "@/lib/paletteCohesion";',
          'import { recommendNextColorForGarment } from "@/lib/itemDefaults";',
          'import { sortWardrobeItemsByCapsulePriority } from "@/lib/wardrobeOrder";',
          'import { computeStarterCounts as fromFacade } from "@/lib/seeding";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/data/starterCapsule",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: ./pipeline",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: ./paletteRecommender",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/data/paletteRecommenderOptions",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/seedDrift",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/paletteCohesion",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/itemDefaults",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/wardrobeOrder",
      "lib/seeding/styleCoach.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/shoppability.ts",
        join(SEEDING_DIR, "shoppability.ts"),
        [
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { evaluateGarmentColorFit } from "./stylingRules";',
          'import { STYLING_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentStyling";',
          'import type { GarmentStylingProfile } from "@/data/garmentStyling";',
          'import { buildStarterCapsule } from "@/data/starterCapsule";',
          'import { computeStarterCounts } from "./pipeline";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export styleCoach: ./styleCoach",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: ./stylingRules",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/garmentStyling",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/garmentStyling",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export Stage 0/4 or downstream module: @/data/starterCapsule",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export Stage 0/4 or downstream module: ./pipeline",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/stylingRules.ts",
        join(SEEDING_DIR, "stylingRules.ts"),
        [
          'import { CORE_CALFSKIN_LEATHER_NAMES } from "@/data/garmentCoaching";',
          'import { ELIGIBLE_FINISHES_BY_GARMENT_TYPE } from "@/data/garmentMaterials";',
          'import { STYLING_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentStyling";',
          'import type { GarmentType } from "@/types/wardrobe";',
          'import { evaluateRetailAvailability } from "./shoppability";',
          'import { RETAIL_FAMILY_BY_SWATCH_NAME } from "./swatchIndex";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/stylingRules.ts",
        join(SEEDING_DIR, "stylingRules.ts"),
        [
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { SHOPPABILITY_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentShoppability";',
          'import type { RetailAvailabilityTier } from "@/data/garmentShoppability";',
          'import { PALETTES } from "@/data/palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/stylingRules.ts: Stage 3 stylingRules must not import or re-export styleCoach: ./styleCoach",
      "lib/seeding/stylingRules.ts: Stage 3 stylingRules must not import or re-export module outside Stage 3 allowlist: @/data/garmentShoppability",
      "lib/seeding/stylingRules.ts: Stage 3 stylingRules must not import or re-export module outside Stage 3 allowlist: @/data/garmentShoppability",
      "lib/seeding/stylingRules.ts: Stage 3 stylingRules must not import or re-export module outside Stage 3 allowlist: @/data/palettes",
      "lib/seeding/stylingRules.ts: Stage 3 stylingRules must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/shoppability.ts",
        join(SEEDING_DIR, "shoppability.ts"),
        [
          'import { PALETTES } from "@/data/palettes";',
          'import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";',
          'import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables";',
          'import { areZonesCoWearable } from "./silhouetteCoaching";',
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { hexToOklch } from "@/lib/color";',
          'import { saveAppState } from "@/lib/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/palettes",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/swatchCatalog",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/scheduleSizingTables",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: ./silhouetteCoaching",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: ./scheduleSizing",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/lib/color",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/lib/storage",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/styleCoach.ts",
        join(SEEDING_DIR, "styleCoach.ts"),
        [
          'import { CANONICAL_LEADS_BY_GARMENT_TYPE } from "@/data/garmentShoppability";',
          'import { STYLING_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentStyling";',
          'import type { GarmentStylingTier } from "@/data/garmentStyling";',
          'import { evaluateGarmentColorFit } from "./stylingRules";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { saveAppState } from "@/lib/storage";',
          'import { DEFAULT_PALETTE_VIBRANCY } from "@/lib/paletteTuning";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/data/garmentShoppability",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/data/garmentStyling",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/data/routineOptions",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: ./scheduleSizing",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/lib/storage",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/lib/paletteTuning",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { PALETTES, resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/options.ts",
        join(SEEDING_DIR, "options.ts"),
        [
          'import type { OptionCopy } from "@/data/routineOptions";',
          'import { PALETTES } from "./palettes";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: ./palettes",
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: ./paletteRecommender",
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: @/data/paletteRecommenderOptions",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/palettes.ts",
        join(SEEDING_DIR, "palettes.ts"),
        [
          'import { PALETTE_DEFINITIONS } from "@/data/palettes";',
          'import { SWATCH_CATALOG } from "@/data/swatchCatalog";',
          'import { DEFAULT_PALETTE_HARMONY } from "@/lib/paletteTuning";',
          'import type { PaletteId } from "@/types/wardrobe";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import { oklabDistance } from "@/lib/color";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/data/routineOptions",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/lib/color",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: ./paletteRecommender",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: ./capsuleAssembly",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/types/storage",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/pipeline.ts",
        join(SEEDING_DIR, "pipeline.ts"),
        [
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import type { GarmentType } from "@/types/wardrobe";',
          'import { PALETTES } from "./palettes";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { evaluateShoppability } from "./shoppability";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import { PALETTE_DEFINITIONS } from "@/data/palettes";',
          'import { oklabDistance } from "@/lib/color";',
          'import { planSeedDrift } from "@/lib/seedDrift";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./palettes",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./paletteRecommender",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./shoppability",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./styleCoach",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./capsuleAssembly",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: @/data/palettes",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: @/lib/color",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: @/lib/seedDrift",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/capsuleAssembly.ts",
        join(SEEDING_DIR, "capsuleAssembly.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { computeStarterCounts } from "./pipeline";',
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { getSwatchFinishAffinities } from "./shoppability";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { planSockReconciliation } from "./sockSync";',
          'import { ELIGIBLE_FINISHES_BY_GARMENT_TYPE } from "@/data/garmentMaterials";',
          'import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import { STARTER_TEMPLATES_BY_TRACK } from "@/data/starterCapsule";',
          'import type { WardrobeItem } from "@/types/wardrobe";',
          'import { toOptionList } from "./options";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
          'import { planSeedDrift } from "@/lib/seedDrift";',
          'import { findOffPaletteItems } from "@/lib/paletteCohesion";',
          'import { recommendNextColorForGarment } from "@/lib/itemDefaults";',
          'import { sortWardrobeItemsByCapsulePriority } from "@/lib/wardrobeOrder";',
          'import { isUntouchedSockGroup } from "@/lib/sockContract";',
          'import { useWardrobeStore } from "@/hooks/useWardrobeStore";',
          'import { ReferenceView } from "@/components/ReferenceView";',
          'import { getStorageProvider } from "@/lib/storageProviders";',
          'import { buildStarterCapsule as fromFacade } from "@/lib/seeding";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: ./options",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: ./paletteRecommender",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/data/paletteRecommenderOptions",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/seedDrift",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/paletteCohesion",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/itemDefaults",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/wardrobeOrder",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/sockContract",
      "lib/seeding/capsuleAssembly.ts: seeding modules must not import or re-export from hooks/: @/hooks/useWardrobeStore",
      "lib/seeding/capsuleAssembly.ts: seeding modules must not import or re-export from components/: @/components/ReferenceView",
      "lib/seeding/capsuleAssembly.ts: seeding modules must not import or re-export from storageProviders/: @/lib/storageProviders",
      "lib/seeding/capsuleAssembly.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/sockSync.ts",
        join(SEEDING_DIR, "sockSync.ts"),
        [
          'import { isSockGarmentType, mintSockItem, type PlannedSockGroup, planSockGroups, sockSeasonFor } from "./sockItems";',
          'import { allocateUniqueId } from "./idAllocation";',
          'import { isUntouchedSockGroup } from "@/lib/sockContract";',
          'import type { ColorPalette, GarmentType, SockGarmentType, StarterRoutine, WardrobeItem } from "@/types/wardrobe";',
          'import { planRoutineSync } from "./capsuleAssembly";',
          'import { planCoachNeedColors } from "./styleCoach";',
          'import { normalizeHex } from "@/lib/color";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
          'import { useWardrobeStore } from "@/hooks/useWardrobeStore";',
          'import { buildStarterCapsule as fromFacade } from "@/lib/seeding";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/sockSync.ts: Stage 4 sockSync must not import or re-export module outside the sock sync allowlist: ./capsuleAssembly",
      "lib/seeding/sockSync.ts: Stage 4 sockSync must not import or re-export module outside the sock sync allowlist: ./styleCoach",
      "lib/seeding/sockSync.ts: Stage 4 sockSync must not import or re-export module outside the sock sync allowlist: @/lib/color",
      "lib/seeding/sockSync.ts: Stage 4 sockSync must not import or re-export module outside the sock sync allowlist: @/data/paletteRecommenderOptions",
      "lib/seeding/sockSync.ts: seeding modules must not import or re-export from hooks/: @/hooks/useWardrobeStore",
      "lib/seeding/sockSync.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./palettes",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./palettes",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/shoppability.ts",
        join(SEEDING_DIR, "shoppability.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: ./palettes",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/styleCoach.ts",
        join(SEEDING_DIR, "styleCoach.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: ./palettes",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/rackLedger.ts",
        join(SEEDING_DIR, "rackLedger.ts"),
        [
          'import { oklabDistance } from "@/lib/color";',
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";',
          'import { VIVID_CATALOG_NAMES } from "./swatchIndex";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/rackLedger.ts: Stage 3 rackLedger must not import or re-export module outside Stage 3 allowlist: ./palettes",
      "lib/seeding/rackLedger.ts: Stage 3 rackLedger must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
      "lib/seeding/rackLedger.ts: Stage 3 rackLedger must not import or re-export styleCoach: ./styleCoach",
      "lib/seeding/rackLedger.ts: Stage 3 rackLedger must not import or re-export Stage 0/4 or downstream module: ./paletteRecommender",
      "lib/seeding/rackLedger.ts: Stage 3 rackLedger must not import or re-export module outside Stage 3 allowlist: @/data/swatchCatalog",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/slotScoring.ts",
        join(SEEDING_DIR, "slotScoring.ts"),
        [
          'import { createRackLedger } from "./rackLedger";',
          'import { evaluateShoppability } from "./shoppability";',
          'import { getGarmentPoolId } from "./silhouetteCoaching";',
          'import { oklabDistance } from "@/lib/color";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import { resolvePalette } from "./palettes";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { getGarmentColorRotation } from "@/lib/seeding";',
          'import { useWardrobeStore } from "@/hooks/useWardrobeStore";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export styleCoach: ./styleCoach",
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export module outside Stage 3 allowlist: ./palettes",
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export Stage 0/4 or downstream module: ./paletteRecommender",
      "lib/seeding/slotScoring.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
      "lib/seeding/slotScoring.ts: seeding modules must not import or re-export from hooks/: @/hooks/useWardrobeStore",
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export module outside Stage 3 allowlist: @/hooks/useWardrobeStore",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/sockItems.ts",
        join(SEEDING_DIR, "sockItems.ts"),
        [
          'import { CATALOG_VALUE_BY_LOWER_NAME } from "./swatchIndex";',
          'import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/sockItems.ts: Stage 4 sockItems must not import or re-export module outside the sock seeding allowlist: @/data/swatchCatalog",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/swatchIndex.ts",
        join(SEEDING_DIR, "swatchIndex.ts"),
        [
          'import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";',
          'import type { ColorValue } from "@/types/wardrobe";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/swatchIndex.ts",
        join(SEEDING_DIR, "swatchIndex.ts"),
        [
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { VIVID_ELIGIBLE_GARMENT_TYPES } from "@/data/garmentCoaching";',
          'import { getGarmentColorRotation } from "@/lib/seeding";',
          'import { useWardrobeStore } from "@/hooks/useWardrobeStore";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/swatchIndex.ts: swatchIndex must only import from @/data/swatchCatalog and @/types/wardrobe: ./styleCoach",
      "lib/seeding/swatchIndex.ts: swatchIndex must only import from @/data/swatchCatalog and @/types/wardrobe: @/data/garmentCoaching",
      "lib/seeding/swatchIndex.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
      "lib/seeding/swatchIndex.ts: seeding modules must not import or re-export from hooks/: @/hooks/useWardrobeStore",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { PALETTE_DEFINITIONS } from "@/data/palettes";',
          'import { SWATCH_CATALOG } from "@/data/swatchCatalog";',
          'import { oklabDistance } from "@/lib/color";',
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/data/palettes",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/data/swatchCatalog",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/lib/color",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/types/storage",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/options.ts",
        join(SEEDING_DIR, "options.ts"),
        [
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: @/types/storage",
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/types/storage",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/types/storage",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/App",
    ]);

    const REGISTERED_SEEDING_MODULES = new Set([
      "gamutReduction",
      "idAllocation",
      "index",
      "needColors",
      "options",
      "paletteRecommender",
      "palettes",
      "pipeline",
      "rackLedger",
      "scheduleSizing",
      "silhouetteCoaching",
      "shoppability",
      "slotScoring",
      "sockItems",
      "sockSync",
      "styleCoach",
      "stylingRules",
      "swatchIndex",
      "capsuleAssembly",
    ]);
    for (const file of collectSourceFiles(SEEDING_DIR)) {
      const subpath = normalizeTsSubpath(file, SEEDING_DIR);
      expect(
        REGISTERED_SEEDING_MODULES.has(subpath),
        `unregistered seeding module without stage boundary rule: src/lib/seeding/${subpath}`,
      ).toBe(true);
    }

    // Issue #140 reflect: registration alone does not classify a module —
    // collectSeedingBoundaryViolations applies stage rules only inside
    // explicit `sourceSubpath === "<name>"` branches, so a
    // registered-but-branchless module silently rides the generic seeding
    // rules alone, under which an upward ./capsuleAssembly import or a
    // @/lib/color import passes the whole suite green. Every registered
    // module therefore needs an explicit stage branch; what the branch
    // allows stays per-module judgment in the #59 mold.
    const boundaryAstSource = readFileSync(
      join(ROOT_DIR, "tests", "helpers", "boundaryAst.ts"),
      "utf8",
    );
    const branchedSeedingSubpaths = new Set(
      [...boundaryAstSource.matchAll(/sourceSubpath\s*===\s*"([^"]+)"/g)].map(
        (match) => match[1],
      ),
    );
    // Positive control: the extraction must surface a literal when one is
    // present, keeping this sweep from going vacuously green on a pattern
    // edit (#107 reflect control pattern).
    expect(
      [
        ...'if (sourceSubpath === "probeControl") {}'.matchAll(
          /sourceSubpath\s*===\s*"([^"]+)"/g,
        ),
      ].map((match) => match[1]),
    ).toEqual(["probeControl"]);
    for (const subpath of REGISTERED_SEEDING_MODULES) {
      expect(
        branchedSeedingSubpaths.has(subpath),
        `src/lib/seeding/${subpath} is registered but has no \`sourceSubpath === "${subpath}"\` stage branch in tests/helpers/boundaryAst.ts — add an explicit stage classification so the module never silently rides the generic seeding rules alone`,
      ).toBe(true);
    }

    // idAllocation is a LEAF module (the whole point of extracting it was a
    // downward-only graph): it may import only types. Any runtime import
    // from idAllocation (e.g. back into capsuleAssembly) would recreate the
    // cycle the extraction removed.
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/idAllocation.ts",
        join(SEEDING_DIR, "idAllocation.ts"),
        [
          'import type { PaletteId } from "@/types/wardrobe";',
          'import { buildSeededCloset } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/idAllocation.ts: Stage 1 idAllocation must import only types from @/types/wardrobe: ./capsuleAssembly",
    ]);

    const indexSource = readFileSync(join(SEEDING_DIR, "index.ts"), "utf8");
    const indexAst = parseSync("index.ts", indexSource);
    expect(indexAst.errors).toEqual([]);
    for (const stmt of indexAst.program.body) {
      const isPureReExport =
        (stmt.type === "ExportNamedDeclaration" ||
          stmt.type === "ExportAllDeclaration") &&
        stmt.source !== null;
      expect(
        isPureReExport,
        "src/lib/seeding/index.ts must remain a pure re-export façade",
      ).toBe(true);
    }

    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        'import { createElement } from "react";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/palettes.ts",
        join(SEEDING_DIR, "palettes.ts"),
        'import { createElement } from "react";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/palettes.ts: seeding modules must not import or re-export external packages: react",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/index.ts",
        join(SEEDING_DIR, "index.ts"),
        'export { createElement } from "react";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/index.ts: seeding façade index.ts must only export from internal seeding modules: react",
    ]);

    const TESTS_DIR = join(ROOT_DIR, "tests");
    const discoveredMts = collectSourceFiles(TESTS_DIR, {
      readdirSync: () => ["seeding.test.mts", "notes.md"],
      statSync: () => ({ isDirectory: () => false }),
    });
    expect(discoveredMts).toEqual([join(TESTS_DIR, "seeding.test.mts")]);
    expect(
      collectSeedingBoundaryViolations(
        "tests/seeding.test.mts",
        discoveredMts[0] ?? join(TESTS_DIR, "seeding.test.mts"),
        'import { resolvePalette } from "../src/lib/seeding/palettes";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "tests/seeding.test.mts: must import from the seeding façade (@/lib/seeding) instead of internal module ../src/lib/seeding/palettes",
    ]);
    const violations: string[] = [];
    for (const file of [
      ...collectSourceFiles(SRC_DIR),
      ...collectSourceFiles(TESTS_DIR),
    ]) {
      const relFile = getRelativePathWithin(file, ROOT_DIR) ?? file;
      violations.push(
        ...collectSeedingBoundaryViolations(
          relFile,
          file,
          readFileSync(file, "utf8"),
          SEEDING_DIR,
          DATA_DIR,
        ),
      );
    }

    expect(violations, "seeding boundary invariant violations").toEqual([]);
  });
});

describe("dangling test-path reference guard (#107 reflect)", () => {
  // Non-wildcard tests-prefixed .test.ts(x) path literals. The backslash in
  // this scanner's own regex keeps the file immune to self-scanning.
  const danglingTestPathPattern = /tests\/[A-Za-z0-9._-]+\.test\.tsx?/g;

  it("never cites a tracked non-wildcard tests/*.test.ts path literal that is absent on disk (#107 reflect)", () => {
    // Positive control, split across fragments so this file's own source
    // cannot match the scanner: an absent literal must be detected, keeping
    // the sweep from going vacuously green on a pattern edit.
    const controlLiteral = ["tests/", "ghost", ".test", ".ts"].join("");
    expect(
      [...controlLiteral.matchAll(danglingTestPathPattern)].map(
        (match) => match[0],
      ),
    ).toEqual([controlLiteral]);

    function collectTextSurfaces(dir: string): string[] {
      const files: string[] = [];
      for (const entry of readdirSync(dir)) {
        const fullPath = join(dir, entry);
        if (statSync(fullPath).isDirectory()) {
          files.push(...collectTextSurfaces(fullPath));
        } else if (/\.(?:[cm]?[jt]sx?|md)$/.test(entry)) {
          files.push(fullPath);
        }
      }
      return files;
    }

    const surfaces = [
      ...collectTextSurfaces(SRC_DIR),
      ...collectTextSurfaces(join(ROOT_DIR, "tests")),
      ...collectTextSurfaces(join(ROOT_DIR, "scripts")),
      ...collectTextSurfaces(join(ROOT_DIR, "docs")),
      join(ROOT_DIR, "README.md"),
      join(ROOT_DIR, "AGENTS.md"),
      join(ROOT_DIR, ".workflow", "brain.md"),
    ];

    const violations: string[] = [];
    for (const file of surfaces) {
      const content = readFileSync(file, "utf8");
      for (const match of content.matchAll(danglingTestPathPattern)) {
        if (!existsSync(join(ROOT_DIR, match[0]))) {
          const rel = file.startsWith(ROOT_DIR)
            ? file.slice(ROOT_DIR.length + 1)
            : file;
          violations.push(`${rel}: dangling test-path literal ${match[0]}`);
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });
});

describe("script garmentType literal guard (#201 reflect)", () => {
  // Standalone .mjs/.js scripts escape `tsc --noEmit` and Vitest imports, so
  // silhouette consolidations can leave stale `garmentType` literals that
  // crash `GarmentIllustration` at runtime.
  const SCRIPT_GARMENT_TYPE_PATTERN =
    /(?:^|[^A-Za-z0-9_$])["']?garmentType["']?\s*:\s*["']([^"']+)["']/g;

  function collectInvalidScriptGarmentTypes(
    relPath: string,
    source: string,
    validTypes: ReadonlySet<string>,
  ): string[] {
    const hits: string[] = [];
    for (const match of source.matchAll(SCRIPT_GARMENT_TYPE_PATTERN)) {
      const literal = match[1];
      if (literal !== undefined && !validTypes.has(literal)) {
        hits.push(`${relPath}:${literal}`);
      }
    }
    return hits;
  }

  it("never leaves invalid garmentType literals in scripts/ (#201 reflect)", () => {
    const validGarmentTypes = new Set<string>(GARMENT_TYPES);

    // Positive controls: stale/unknown literals must be flagged while valid ones pass.
    expect(
      collectInvalidScriptGarmentTypes(
        "scripts/probe.mjs",
        'const items = [{ garmentType: "ocbd" }, { "garmentType": "ghost-type" }, { garmentType: "button-down" }];',
        validGarmentTypes,
      ),
    ).toEqual(["scripts/probe.mjs:ocbd", "scripts/probe.mjs:ghost-type"]);

    function collectScriptFiles(dir: string): string[] {
      const files: string[] = [];
      for (const entry of readdirSync(dir)) {
        const fullPath = join(dir, entry);
        if (statSync(fullPath).isDirectory()) {
          files.push(...collectScriptFiles(fullPath));
        } else if (/\.[cm]?[jt]sx?$/.test(entry)) {
          files.push(fullPath);
        }
      }
      return files;
    }

    const violations: string[] = [];
    for (const file of collectScriptFiles(join(ROOT_DIR, "scripts"))) {
      const rel = file.slice(ROOT_DIR.length + 1).replaceAll("\\", "/");
      violations.push(
        ...collectInvalidScriptGarmentTypes(
          rel,
          readFileSync(file, "utf8"),
          validGarmentTypes,
        ),
      );
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });
});

describe("store reducer extraction boundaries (#136)", () => {
  const REDUCER_PATH = join(SRC_DIR, "lib", "wardrobeReducer.ts");
  const STORE_HOOK_PATH = join(SRC_DIR, "hooks", "useWardrobeStore.ts");

  // Issue #136: the reducer must remain pure over StoreInternalState —
  // no IO in the reducer, IO stays in effects. Expected RED until the
  // extraction lands (the verbatim-moved reducer matches none of these
  // by construction: clamps live in @/lib/sockContract since #135 and
  // crypto/Date/localStorage IO stayed in the hook).
  it("extracts src/lib/wardrobeReducer.ts as a pure module with no IO, nondeterminism, React, or UI-direction imports (#136)", () => {
    expect(
      existsSync(REDUCER_PATH),
      "src/lib/wardrobeReducer.ts must exist (issue #136)",
    ).toBe(true);

    const reducerSource = readFileSync(REDUCER_PATH, "utf8");
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: window/document/localStorage/sessionStorage/navigator/crypto access found",
    ).not.toMatch(
      /\b(?:window|document|localStorage|sessionStorage|navigator|crypto)\s*[.[]/,
    );
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: fetch call found",
    ).not.toMatch(/\bfetch\s*\(/);
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: import.meta.env read found",
    ).not.toMatch(/import\.meta\.env/);
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: nondeterminism (Date.now / new Date / Math.random) found",
    ).not.toMatch(/\bDate\.now\b/);
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: nondeterminism (Date.now / new Date / Math.random) found",
    ).not.toMatch(/\bnew\s+Date\b/);
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: nondeterminism (Date.now / new Date / Math.random) found",
    ).not.toMatch(/\bMath\.random\b/);
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: React import found",
    ).not.toMatch(/\bfrom\s+["']react["']/);
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: UI-direction import (@/hooks|@/components|../hooks|../components) found",
    ).not.toMatch(/["']@\/(?:hooks|components)\//);
    expect(
      reducerSource,
      "issue #136: the reducer must remain pure over StoreInternalState — no IO in the reducer, IO stays in effects: UI-direction import (@/hooks|@/components|../hooks|../components) found",
    ).not.toMatch(/["']\.\.\/(?:hooks|components)\//);
  });

  it("keeps useWardrobeStore consuming the extracted reducer instead of re-declaring storeReducer (#136)", () => {
    const hookSource = readFileSync(STORE_HOOK_PATH, "utf8");
    expect(
      hookSource,
      'issue #136: useWardrobeStore must consume the extracted reducer — missing import from "@/lib/wardrobeReducer"',
    ).toContain('from "@/lib/wardrobeReducer"');
    expect(
      hookSource,
      "issue #136: the reducer cannot silently regress back into the hook — function storeReducer re-declared in useWardrobeStore",
    ).not.toMatch(/\bfunction\s+storeReducer\b/);
  });
});

describe("item payload extraction boundaries (#137)", () => {
  // Issue #137 boundary statement: payload construction and provenance
  // stamping must stay React-free and deterministic — side effects
  // (validation focus, picker open, microtasks) stay in the component
  // wrapper.
  const ITEM_PAYLOAD_PATH = join(SRC_DIR, "lib", "itemPayload.ts");
  const ALLOWED_ITEM_PAYLOAD_IMPORTS = new Set([
    "@/types/wardrobe",
    "@/lib/itemDefaults",
    "@/lib/sockContract",
    // Issue #208: the add-mode draft pre-fills its title with the seeder's
    // `<Color> <Suffix>` convention, consumed through the seeding façade
    // (buildDefaultItemTitle) exactly like itemDefaults does.
    "@/lib/seeding",
  ]);

  // Leads with the existence assertion so a missing module fails as a clean
  // missing-file assertion, never as a thrown ENOENT.
  function readItemPayloadSource(): string {
    expect(
      existsSync(ITEM_PAYLOAD_PATH),
      "src/lib/itemPayload.ts must exist (issue #137)",
    ).toBe(true);
    return readFileSync(ITEM_PAYLOAD_PATH, "utf8");
  }

  it("exists and stays React-free, UI-free, IO-free, and deterministic", () => {
    const source = readItemPayloadSource();
    expect(
      source,
      "itemPayload.ts must not import React (issue #137: payload construction stays React-free)",
    ).not.toMatch(/\bfrom\s+["']react["']/);
    expect(
      source,
      "itemPayload.ts must not import hooks/ or components/ (issue #137: downward-only — only @/types/wardrobe, @/lib/itemDefaults, @/lib/sockContract, @/lib/seeding)",
    ).not.toMatch(/["'](?:@\/|(?:\.\.\/)+)(?:hooks|components)\//);
    expect(
      source,
      "itemPayload.ts must not touch window/document/localStorage/sessionStorage/navigator (issue #137: no browser IO in payload construction)",
    ).not.toMatch(
      /\b(?:window|document|localStorage|sessionStorage|navigator)\s*[.[]/,
    );
    expect(
      source,
      "itemPayload.ts must not call fetch (issue #137: no network from payload construction)",
    ).not.toMatch(/\bfetch\s*\(/);
    expect(
      source,
      "itemPayload.ts must not read import.meta.env (issue #137: no build-time env reads)",
    ).not.toMatch(/import\.meta\.env/);
    expect(
      source,
      "itemPayload.ts must stay deterministic: no Date.now/new Date/Math.random/queueMicrotask (issue #137: microtask scheduling stays in the component wrapper)",
    ).not.toMatch(/\b(?:Date\.now|new\s+Date|Math\.random|queueMicrotask)\b/);
  });

  it("declares imports explicitly and stays within the downward-only allowlist", () => {
    const source = readItemPayloadSource();
    const specifiers = [...source.matchAll(/from\s+["']([^"']+)["']/g)]
      .map((match) => match[1])
      .filter((specifier) => specifier !== undefined);
    expect(
      specifiers.length,
      "itemPayload.ts must declare its imports explicitly",
    ).toBeGreaterThan(0);
    const violations = specifiers.filter(
      (specifier) => !ALLOWED_ITEM_PAYLOAD_IMPORTS.has(specifier),
    );
    expect(
      violations,
      `itemPayload.ts imports outside the allowlist (${[...ALLOWED_ITEM_PAYLOAD_IMPORTS].join(", ")}): ${violations.join(", ")}`,
    ).toEqual([]);
  });

  it("moves the seam: ItemDetailSheet consumes itemPayload and GARMENT_TYPES_BY_CATEGORY leaves wardrobe.ts", () => {
    const sheetSource = readFileSync(
      join(SRC_DIR, "components", "ItemDetailSheet.tsx"),
      "utf8",
    );
    expect(
      sheetSource,
      "ItemDetailSheet must consume the extracted itemPayload seam",
    ).toContain('from "@/lib/itemPayload"');
    expect(
      sheetSource,
      "payload construction moved to lib — no inline provenance stamping left in the component",
    ).not.toContain("conversionCarriesNotes");
    expect(
      sheetSource,
      "payload construction moved to lib — no inline basePayload build left in the component",
    ).not.toMatch(/const basePayload/);
    const typesSource = readFileSync(
      join(SRC_DIR, "types", "wardrobe.ts"),
      "utf8",
    );
    expect(
      typesSource,
      "GARMENT_TYPES_BY_CATEGORY lives in src/lib/itemPayload.ts (issue #137 locked decision)",
    ).not.toContain("GARMENT_TYPES_BY_CATEGORY");
    const source = readItemPayloadSource();
    expect(
      source,
      "GARMENT_TYPES_BY_CATEGORY is owned by src/lib/itemPayload.ts",
    ).toContain("GARMENT_TYPES_BY_CATEGORY");
  });
});

describe("destructive confirm dialog extraction boundaries (#138)", () => {
  const DIALOG_PATH = join(
    SRC_DIR,
    "components",
    "ui",
    "destructive-confirm-dialog.tsx",
  );
  const REFERENCE_PATH = join(SRC_DIR, "components", "ReferenceView.tsx");

  it("the shared seam exists and stays copy-agnostic and parent-owned", () => {
    expect(
      existsSync(DIALOG_PATH),
      "src/components/ui/destructive-confirm-dialog.tsx must exist (issue #138)",
    ).toBe(true);
    const source = readFileSync(DIALOG_PATH, "utf8");
    // Per-dialog copy lives at the call sites (issue #138): the shared
    // dialog must stay generic so it can serve both destructive twins.
    for (const copyToken of [
      "Re-seed",
      "Reset all data",
      "permanently clears",
      "Save a copy",
    ]) {
      expect(
        source.includes(copyToken),
        `per-dialog copy must live at the call sites; found "${copyToken}" in the shared dialog`,
      ).toBe(false);
    }
    expect(
      /onOpenAutoFocus|onCloseAutoFocus/.test(source),
      "focus handling stays parent-owned; the shared dialog must not customize Radix focus",
    ).toBe(false);
    expect(
      /\blocalStorage\b|\bwindow\.|\bdocument\./.test(source),
      "no direct state/persistence reach; backups are caller callbacks",
    ).toBe(false);
    const importSpecifiers = [
      ...source.matchAll(/from\s+["']([^"']+)["']/g),
    ].map((match) => match[1] ?? "");
    expect(
      importSpecifiers.length > 0,
      "the shared dialog must declare its imports explicitly",
    ).toBe(true);
    const importAllowlist = new Set([
      "react",
      "lucide-react",
      "@/components/ui/alert-dialog",
    ]);
    for (const specifier of importSpecifiers) {
      expect(
        importAllowlist.has(specifier),
        `unexpected import "${specifier}" in the shared dialog`,
      ).toBe(true);
    }
  });

  it("both ReferenceView destructive dialogs consume the seam with identity-keyed invalidation", () => {
    const refSource = readFileSync(REFERENCE_PATH, "utf8");
    expect(refSource).toContain(
      'from "@/components/ui/destructive-confirm-dialog"',
    );
    expect(
      (refSource.match(/<DestructiveConfirmDialog/g) ?? []).length,
      "exactly the re-seed and hard-reset dialogs consume the shared seam",
    ).toBe(2);
    // Identity-keyed watchKey pins (the #109/#110 invariant made structural):
    // the re-seed instance keys ack invalidation on state.items identity
    // (count-growth and same-count-replacement both invalidate; never weaken
    // to open/close-only).
    expect(
      (refSource.match(/watchKey=\{state\.items\}/g) ?? []).length,
      "the re-seed dialog must key ack invalidation on state.items identity",
    ).toBe(1);
    // The hard-reset instance keys on WHOLE state (it wipes profile data
    // too); never unify both onto state.items. This regex cannot match
    // "watchKey={state.items}" because of the closing brace.
    expect(
      (refSource.match(/watchKey=\{state\}/g) ?? []).length,
      "the hard-reset dialog must key ack invalidation on whole state",
    ).toBe(1);
    // The duplicated scaffolding is gone from the view. The exact-quoted
    // button labels are pinned as complete quoted strings because the
    // required call-site aria-live copy legitimately contains
    // "Backup download requested—verify…" as a prefix.
    for (const scaffoldingToken of [
      "reseedConfirmed",
      "resetConfirmed",
      "reseedBackupRequested",
      "resetBackupRequested",
      '"Download backup JSON"',
      '"Backup download requested"',
    ]) {
      expect(
        refSource.includes(scaffoldingToken),
        `duplicated scaffolding must live in the shared dialog; found ${scaffoldingToken} in ReferenceView`,
      ).toBe(false);
    }
  });

  it("the scaffolding-token pins the call-site test forbids stay non-vacuous", () => {
    // #78 oracle-independence mold: the call-site test pins the dialog's
    // constant button labels as forbidden-in-ReferenceView tokens; if the
    // dialog's copy is renamed without updating that list, the pins
    // silently guard dead tokens and re-duplicated scaffolding is missed.
    const source = readFileSync(DIALOG_PATH, "utf8");
    for (const label of [
      '"Download backup JSON"',
      '"Backup download requested"',
    ]) {
      expect(
        source.includes(label),
        `the shared dialog must still render ${label}; the call-site test forbids it in ReferenceView — update both together`,
      ).toBe(true);
    }
  });

  it("an AlertDialog acknowledgment checkbox lives only in the shared seam", () => {
    // #48/#109 convention made structural: a hand-rolled destructive
    // AlertDialog ack would skip the seam's identity-keyed watchKey
    // invalidation — the exact duplication drift #138 removed.
    for (const file of collectSourceFiles(SRC_DIR)) {
      if (file === DIALOG_PATH) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      let opening = content.indexOf("<AlertDialogContent");
      while (opening !== -1) {
        const closing = content.indexOf("</AlertDialogContent>", opening);
        if (closing === -1) {
          break;
        }
        const block = content.slice(opening, closing);
        expect(
          block.includes('type="checkbox"'),
          `${file} hand-rolls an AlertDialog acknowledgment checkbox; destructive confirms must consume the shared DestructiveConfirmDialog seam`,
        ).toBe(false);
        opening = content.indexOf("<AlertDialogContent", closing);
      }
    }
  });
});

describe("hex normalization single-home boundaries (#139)", () => {
  const COLOR_PATH = join(SRC_DIR, "lib", "color.ts");
  const CONSUMER_PATHS = [
    join(SRC_DIR, "lib", "paletteCohesion.ts"),
    join(SRC_DIR, "lib", "seedDrift.ts"),
    join(SRC_DIR, "lib", "seeding", "styleCoach.ts"),
    join(SRC_DIR, "lib", "seeding", "capsuleAssembly.ts"),
    join(SRC_DIR, "lib", "seeding", "sockItems.ts"),
  ];
  // Frozen contract (issue #139, brain.md #20): trim + uppercase ONLY —
  // no lowercase, no #-prefix handling, no validation. Both helper shapes
  // count: a deleted local helper naturally recurs as an arrow const, and
  // an arrow copy inside a frozen-inventory file (e.g. itemDefaults) would
  // otherwise slip past BOTH this sweep and the inline inventory below.
  const HELPER_DETECTOR =
    /function\s+\w+\s*\(\s*\w+\s*:\s*string\s*\)\s*:\s*string\s*\{\s*return\s+\w+\.trim\(\)\.toUpperCase\(\)\s*;?\s*\}/;
  const ARROW_HELPER_DETECTOR =
    /const\s+\w+\s*=\s*\(\s*\w+\s*(?::\s*string)?\s*\)\s*(?::\s*string)?\s*=>\s*\w+\.trim\(\)\.toUpperCase\(\)/;

  it("color.ts owns the shared normalizeHex with the frozen contract", () => {
    expect(
      existsSync(COLOR_PATH),
      "src/lib/color.ts must exist (issue #139)",
    ).toBe(true);
    const colorSource = readFileSync(COLOR_PATH, "utf8");
    expect(colorSource).toContain(
      "export function normalizeHex(hex: string): string",
    );
    expect(
      colorSource,
      "normalizeHex semantics are frozen (issue #139, brain.md #20): trim + uppercase only — no lowercase, no #-prefix handling, no validation",
    ).toContain("return hex.trim().toUpperCase();");
  });

  it("the helper shape is re-implemented nowhere else in src/", () => {
    // Positive controls first (#134 mold): prove the detector is non-vacuous.
    expect(
      HELPER_DETECTOR.test(
        "function normalizeHex(hex: string): string {\n  return hex.trim().toUpperCase();\n}",
      ),
    ).toBe(true);
    expect(
      HELPER_DETECTOR.test(
        "function normalizeCaseKey(value: string): string { return value.trim().toUpperCase(); }",
      ),
    ).toBe(true);
    expect(
      ARROW_HELPER_DETECTOR.test(
        "const normHex = (hex: string): string => hex.trim().toUpperCase();",
      ),
    ).toBe(true);
    expect(
      ARROW_HELPER_DETECTOR.test(
        "const normHex = (hex: string) => hex.trim().toUpperCase();",
      ),
    ).toBe(true);
    for (const file of collectSourceFiles(SRC_DIR)) {
      if (file === COLOR_PATH) {
        continue;
      }
      const source = readFileSync(file, "utf8");
      expect(
        HELPER_DETECTOR.test(source) || ARROW_HELPER_DETECTOR.test(source),
        `hex key normalization must import normalizeHex from "@/lib/color" (issue #139) — function-declaration or arrow re-implementations drift from the shared contract: ${getRelativePathWithin(file, SRC_DIR) ?? file}`,
      ).toBe(false);
    }
  });

  it("the importable consumers consume the seam and the aliases are gone", () => {
    // The #78 Stage-4 seeding-isolation allowlist (tests/helpers/
    // boundaryAst.ts) deliberately keeps the Stage-4 trio (capsuleAssembly,
    // sockItems, sockSync) off @/lib/color, so their helper sites stay
    // inline trim+uppercase (byte-identical to the deleted helpers) —
    // sockSync's residency is the #140 RELOCATION of the sock-pass
    // comparison site, not a new site, and only these three unblocked
    // files import the single home.
    const IMPORTABLE_CONSUMER_PATHS = CONSUMER_PATHS.slice(0, 3);
    // The named symbol is the contract (CodeRabbit #169): importing anything
    // else from @/lib/color does not satisfy "consume the seam".
    const SEAM_IMPORT =
      /import\s*\{[^}]*\bnormalizeHex\b[^}]*\}\s*from\s*"@\/lib\/color"/;
    // Positive controls first (#134 mold): a multi-line import (styleCoach's
    // shape) matches; a symbol-less import from the same module does not.
    expect(
      SEAM_IMPORT.test(
        'import {\n  hexToOklch,\n  normalizeHex,\n} from "@/lib/color";',
      ),
    ).toBe(true);
    expect(SEAM_IMPORT.test('import { hexToOklch } from "@/lib/color";')).toBe(
      false,
    );
    for (const path of IMPORTABLE_CONSUMER_PATHS) {
      expect(
        readFileSync(path, "utf8"),
        `must import normalizeHex by name from "@/lib/color" (issue #139): ${getRelativePathWithin(path, SRC_DIR) ?? path}`,
      ).toMatch(SEAM_IMPORT);
    }
    const ALIAS_TOKENS = [
      "normalizeHexToken",
      "normalizeSwatchHex",
      "normalizeHexKey",
    ];
    for (const file of collectSourceFiles(SRC_DIR)) {
      const source = readFileSync(file, "utf8");
      for (const token of ALIAS_TOKENS) {
        expect(
          source.includes(token),
          `alias token "${token}" must be renamed to normalizeHex (issue #139): ${getRelativePathWithin(file, SRC_DIR) ?? file}`,
        ).toBe(false);
      }
    }
  });

  it("inline hex-keyed normalization stays within the frozen inventory — new sites consume the seam", () => {
    // The helper detector above is shape-keyed: it catches function-shaped
    // copies, not inline comparisons — and inline accretion is how every
    // former local copy began. The frozen inventory holds two kinds of
    // resident: the Stage-4 trio (capsuleAssembly, sockItems, sockSync —
    // the #78 allowlist in tests/helpers/boundaryAst.ts forbids their
    // @/lib/color import, so inline trim+uppercase is the sanctioned
    // residual, never a debt to re-extract; sockSync's residency is the
    // #140 RELOCATION of the sock-pass comparison site, not a new site)
    // and the incidental trio (wardrobeReducer, itemDefaults,
    // ReferenceView — pre-existing sites outside #139's five-file scope; a
    // wave that owns one may consolidate it onto the seam). The contract
    // is subset, not equality: the inventory shrinks via seam migration
    // and grows only by relocation.
    // Receiver forms covered (CodeRabbit #169): plain `hex.trim()`,
    // optional-chained `hex?.trim()`, non-null `hex!.trim()`, a
    // `String(hex).trim()` cast, and any hex-bearing identifier casing
    // (`colorHEX`) — every form a new inline site could accrete with.
    const INLINE_HEX_NORMALIZATION =
      /\b\w*hex\w*\s*[?!]?\s*\.\s*trim\(\)\s*\.\s*toUpperCase\(\)|String\(\s*\w*hex\w*\s*\)\s*\.\s*trim\(\)\s*\.\s*toUpperCase\(\)/i;
    // Positive controls first (#134 mold): prove the detector is non-vacuous.
    expect(
      INLINE_HEX_NORMALIZATION.test("item.colorHex.trim().toUpperCase()"),
    ).toBe(true);
    expect(
      INLINE_HEX_NORMALIZATION.test("row.toSwatch.hex.trim().toUpperCase()"),
    ).toBe(true);
    expect(
      INLINE_HEX_NORMALIZATION.test("String(hex).trim().toUpperCase()"),
    ).toBe(true);
    expect(INLINE_HEX_NORMALIZATION.test("hex?.trim().toUpperCase()")).toBe(
      true,
    );
    expect(
      INLINE_HEX_NORMALIZATION.test("item.colorHEX.trim().toUpperCase()"),
    ).toBe(true);
    expect(
      INLINE_HEX_NORMALIZATION.test("item.colorName.trim().toUpperCase()"),
      "name-keyed normalization is out of scope — only hex-keyed operands count",
    ).toBe(false);
    const FROZEN_INLINE_INVENTORY = new Set([
      "lib/seeding/capsuleAssembly.ts",
      "lib/seeding/sockItems.ts",
      "lib/seeding/sockSync.ts",
      "lib/wardrobeReducer.ts",
      "lib/itemDefaults.ts",
      "components/ReferenceView.tsx",
    ]);
    for (const file of collectSourceFiles(SRC_DIR)) {
      if (file === COLOR_PATH) {
        continue;
      }
      const source = readFileSync(file, "utf8");
      if (!INLINE_HEX_NORMALIZATION.test(source)) {
        continue;
      }
      const rel = getRelativePathWithin(file, SRC_DIR);
      expect(
        rel !== null && FROZEN_INLINE_INVENTORY.has(rel),
        `new inline hex-keyed normalization in ${rel ?? file} — consume the normalizeHex seam from "@/lib/color" instead (issue #139); the Stage-4 seeding files are the only sanctioned inline exception because the #78 allowlist forbids their color-seam import`,
      ).toBe(true);
    }
  });
});

describe("onboarding draft decoupling (#144)", () => {
  // Issue #144: draft invalidation moved out of clearSavedAppState into the
  // store's destructive-reset actions — storage must not know about the
  // draft feature, and the store seam must keep invalidating it.
  it("keeps src/lib/storage.ts free of onboardingDraft knowledge (#144)", () => {
    const storageSource = readFileSync(
      join(SRC_DIR, "lib", "storage.ts"),
      "utf8",
    );
    expect(
      storageSource,
      "issue #144: storage must not know about the onboarding draft — draft invalidation lives in the store's reset actions",
    ).not.toMatch(/onboardingDraft/i);
  });

  it("keeps destructive resets invalidating the onboarding draft at the store seam (#144)", () => {
    const hookSource = readFileSync(
      join(SRC_DIR, "hooks", "useWardrobeStore.ts"),
      "utf8",
    );
    expect(
      hookSource,
      "issue #144: destructive resets must invalidate the onboarding draft at the store seam",
    ).toContain("clearOnboardingDraft()");
    expect(
      hookSource,
      "issue #144: destructive resets must invalidate the onboarding draft at the store seam",
    ).toContain("markOnboardingDraftReset()");
  });
});

describe("rack ledger seam single-homing (#145)", () => {
  it("keeps rackLedger a leaf — it must not import or re-export styleCoach (#145)", () => {
    const rackLedgerSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "rackLedger.ts"),
      "utf8",
    );
    expect(
      rackLedgerSource,
      "issue #145: rackLedger is a leaf module — it must not import or re-export styleCoach",
    ).not.toMatch(/from "\.\/styleCoach"/);
  });

  it("keeps the RackLedger + vivid subsystem single-homed in rackLedger.ts (#145)", () => {
    // A restored private copy in styleCoach compiles fine and would drift:
    // the moved definitions are rejected at the extraction seam, not by tsc.
    // Issue #145 reflect: the list is exhaustive over rackLedger's moved
    // declarations — extend it whenever a member relocates into the seam.
    const styleCoachSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "styleCoach.ts"),
      "utf8",
    );
    expect(
      styleCoachSource,
      "issue #145: the RackLedger + vivid subsystem is single-homed in rackLedger.ts — a restored private copy in styleCoach compiles fine and would drift",
    ).not.toMatch(
      /interface RackLedger\b|interface PlacedRackEntry\b|interface VividTracker\b|interface CoachSlotRequest\b|function createRackLedger\b|function createVividTracker\b|function isStatementAllowed\b|function resolveStatementCanonicalName\b|function recordSwatchInVividTracker\b|function isClothingCategory\b|function seasonsOverlap\b|function getTanBeltBoost\b|function isSamePlacedColor\b|function computeCoWearContrastScore\b|function computeSandwichScore\b|function getSharedTierWeight\b|function shareCommonDressTier\b|function isCanonicalNavyTriadPair\b|function isChinosLoafersLeadPair\b|const VIVID_CATALOG_NAMES\b|const VIVID_CATALOG_HEX_TO_NAME\b/,
    );
  });

  it("keeps the seeding façade re-sourcing the moved rackLedger symbols (#145)", () => {
    const indexSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "index.ts"),
      "utf8",
    );
    // `[^}]*` anchors the match to one export block, so a symbol dropped from
    // the ./rackLedger block cannot pass by lingering in another block.
    const rackLedgerFacadeExport =
      indexSource.match(/export \{[^}]*\} from "\.\/rackLedger"/)?.[0] ?? "";
    expect(
      rackLedgerFacadeExport,
      "issue #145: the façade must re-source the moved symbols via a ./rackLedger export block",
    ).not.toBe("");
    for (const symbol of [
      "CoachSlotRequest",
      "createVividTracker",
      "isStatementAllowed",
      "PlacedRackEntry",
      "RackLedger",
      "resolveStatementCanonicalName",
      "VividTracker",
    ]) {
      expect(
        rackLedgerFacadeExport,
        `issue #145: the façade must re-source ${symbol} from ./rackLedger`,
      ).toContain(symbol);
    }
  });
});

describe("slot-scoring kernel single-homing (#151)", () => {
  it("keeps slotScoring below styleCoach — it must not import or re-export styleCoach (#151)", () => {
    const slotScoringSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "slotScoring.ts"),
      "utf8",
    );
    expect(
      slotScoringSource,
      "issue #151: slotScoring is a Stage 3 module below styleCoach — it must not import or re-export styleCoach",
    ).not.toMatch(/from "\.\/styleCoach"/);
  });

  it("keeps the slot-scoring kernel single-homed in slotScoring.ts (#151)", () => {
    const styleCoachSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "styleCoach.ts"),
      "utf8",
    );
    expect(
      styleCoachSource,
      "issue #151: the slot-scoring kernel is single-homed in slotScoring.ts — a restored private copy in styleCoach compiles fine and would drift",
    ).not.toMatch(
      /interface ScoreSlotOptions\b|interface SwatchScoreContribution\b|function isFocalSiblingType\b|function getFocalSiblingKey\b|function countSameFocalPoolColor\b|function hasNearDuplicateFocalSibling\b|function isDeepAccentSwatch\b|function isPastelAccentSwatch\b|function isSwatchFeasibleForSlot\b|function getRepeatableCanonicalState\b|function scoreShoppabilityAndRepeat\b|function scoreWarmSeasonDepth\b|function scoreColdSeasonPastel\b|function scoreSiblingDistinctness\b|function scoreCoWearContrast\b|function scoreOuterLayerDiversity\b|function scoreSandwich\b|function scoreBottomPolarity\b|function scoreConcentrationBudget\b|function scoreSoftShoeDiversity\b|function scoreTanBeltBoost\b|function scoreAccessoryContrast\b|function scoreAccentUsage\b|function scoreIndexTieBreak\b|function composeSwatchScoreRules\b|function scoreSwatchForSlot\b|function explainSwatchScore\b/,
    );
  });

  it("keeps the seeding façade re-sourcing the moved slotScoring symbols (#151)", () => {
    const indexSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "index.ts"),
      "utf8",
    );
    const slotScoringFacadeExport =
      indexSource.match(/export \{[^}]*\} from "\.\/slotScoring"/)?.[0] ?? "";
    expect(
      slotScoringFacadeExport,
      "issue #151: the façade must re-source the moved symbols via a ./slotScoring export block",
    ).not.toBe("");
    for (const symbol of [
      "ScoreSlotOptions",
      "SwatchScoreContribution",
      "scoreSwatchForSlot",
      "explainSwatchScore",
    ]) {
      expect(
        slotScoringFacadeExport,
        `issue #151: the façade must re-source ${symbol} from ./slotScoring`,
      ).toContain(symbol);
    }
  });

  it("enforces slotScoring's narrowed allowlist and forbids rackLedger/capsuleAssembly imports of slotScoring (#151)", () => {
    const dataDir = join(SRC_DIR, "data");
    const seedingDir = join(SRC_DIR, "lib", "seeding");
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/slotScoring.ts",
        join(seedingDir, "slotScoring.ts"),
        [
          'import { getGarmentDressTiers } from "@/lib/garmentPurpose";',
          'import { PALETTE_DEFINITIONS } from "@/data/palettes";',
          'import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";',
          'import { VIVID_CATALOG_NAMES } from "./swatchIndex";',
        ].join("\n"),
        seedingDir,
        dataDir,
      ),
    ).toEqual([
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export module outside Stage 3 allowlist: @/lib/garmentPurpose",
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export module outside Stage 3 allowlist: @/data/palettes",
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export module outside Stage 3 allowlist: @/data/swatchCatalog",
      "lib/seeding/slotScoring.ts: Stage 3 slotScoring must not import or re-export module outside Stage 3 allowlist: ./swatchIndex",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/rackLedger.ts",
        join(seedingDir, "rackLedger.ts"),
        'import { scoreSwatchForSlot } from "./slotScoring";',
        seedingDir,
        dataDir,
      ),
    ).toEqual([
      "lib/seeding/rackLedger.ts: Stage 3 rackLedger must not import or re-export module outside Stage 3 allowlist: ./slotScoring",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/capsuleAssembly.ts",
        join(seedingDir, "capsuleAssembly.ts"),
        'import { scoreSwatchForSlot } from "./slotScoring";',
        seedingDir,
        dataDir,
      ),
    ).toEqual([
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: ./slotScoring",
    ]);
  });
});

describe("need-color kernel single-homing (#155)", () => {
  it("keeps needColors below styleCoach — it must not import or re-export styleCoach (#155)", () => {
    const needColorsSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "needColors.ts"),
      "utf8",
    );
    expect(
      needColorsSource,
      "issue #155: needColors is a Stage 3 module below styleCoach — it must not import or re-export styleCoach",
    ).not.toMatch(/from "\.\/styleCoach"/);
  });

  it("keeps the need-color kernel single-homed in needColors.ts (#155)", () => {
    // A restored private copy in styleCoach compiles fine and would drift:
    // the moved definitions are rejected at the extraction seam, not by tsc.
    // The styleCoach re-export of the two public functions is an alias, not
    // a re-declaration, so the declaration-shaped regex leaves it alone.
    const styleCoachSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "styleCoach.ts"),
      "utf8",
    );
    expect(
      styleCoachSource,
      "issue #155: the need-color planning + rotation kernel is single-homed in needColors.ts — a restored private copy in styleCoach compiles fine and would drift",
    ).not.toMatch(
      /function getLeadShoppabilityRank\b|function getMaxOrdinalShoppability\b|function isPermittedAtOrd0\b|interface GetCoachGarmentRotationParams\b|function getCoachGarmentRotation\b|interface PlanCoachNeedColorsOptions\b|interface PlanCoachNeedColorAssignment\b|function isSneakerFinishEligible\b|function isSwatchStatementSelectable\b|function planCoachNeedColors\b/,
    );
  });

  it("keeps the seeding façade re-sourcing the moved needColors symbols (#155)", () => {
    const indexSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "index.ts"),
      "utf8",
    );
    const needColorsFacadeExport =
      indexSource.match(/export \{[^}]*\} from "\.\/needColors"/)?.[0] ?? "";
    expect(
      needColorsFacadeExport,
      "issue #155: the façade must re-source the moved symbols via a ./needColors export block",
    ).not.toBe("");
    for (const symbol of [
      "GetCoachGarmentRotationParams",
      "getCoachGarmentRotation",
      "PlanCoachNeedColorAssignment",
      "PlanCoachNeedColorsOptions",
      "planCoachNeedColors",
    ]) {
      expect(
        needColorsFacadeExport,
        `issue #155: the façade must re-source ${symbol} from ./needColors`,
      ).toContain(symbol);
    }
  });

  it("enforces needColors' styleCoach-mirrored allowlist and rejects upward imports (#155)", () => {
    const dataDir = join(SRC_DIR, "data");
    const seedingDir = join(SRC_DIR, "lib", "seeding");
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/needColors.ts",
        join(seedingDir, "needColors.ts"),
        [
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import { App } from "@/App";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import { getGarmentDressTiers } from "@/lib/garmentPurpose";',
        ].join("\n"),
        seedingDir,
        dataDir,
      ),
    ).toEqual([
      "lib/seeding/needColors.ts: Stage 3 needColors must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
      "lib/seeding/needColors.ts: Stage 3 needColors must not import or re-export module outside Stage 3 allowlist: @/App",
      "lib/seeding/needColors.ts: Stage 3 needColors must not import or re-export styleCoach: ./styleCoach",
      "lib/seeding/needColors.ts: Stage 3 needColors must not import or re-export module outside Stage 3 allowlist: @/data/routineOptions",
      "lib/seeding/needColors.ts: Stage 3 needColors must not import or re-export module outside Stage 3 allowlist: @/lib/garmentPurpose",
    ]);
  });
});

describe("retail shoppability vs. styling rules seam (#188)", () => {
  it("keeps the seeding façade exporting pure retail helpers from ./shoppability and styling helpers from ./stylingRules (#188)", () => {
    const indexSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "index.ts"),
      "utf8",
    );
    const shoppabilityFacadeExport =
      indexSource.match(/export \{[^}]*\} from "\.\/shoppability"/)?.[0] ?? "";
    expect(shoppabilityFacadeExport).not.toBe("");
    for (const symbol of [
      "evaluateRetailAvailability",
      "getAccentHueFitTier",
      "getSwatchFinishAffinities",
      "resolveShoppabilityProfile",
    ]) {
      expect(
        shoppabilityFacadeExport,
        `issue #188: the façade must export ${symbol} from ./shoppability`,
      ).toContain(symbol);
    }

    const stylingRulesFacadeExport =
      indexSource.match(/export \{[^}]*\} from "\.\/stylingRules"/)?.[0] ?? "";
    expect(stylingRulesFacadeExport).not.toBe("");
    for (const symbol of [
      "evaluateGarmentColorFit",
      "evaluateGarmentStyling",
      "getGarmentRepeatConfig",
      "isFootwearLeadAllowed",
    ]) {
      expect(
        stylingRulesFacadeExport,
        `issue #188: the façade must export ${symbol} from ./stylingRules`,
      ).toContain(symbol);
    }
    expect(indexSource).not.toMatch(/\bevaluateShoppability\b/);
  });

  it("enforces ADR 0002 data purity on src/data/garmentStyling.ts (#188)", () => {
    const dataDir = join(SRC_DIR, "data");
    const garmentStylingPath = join(dataDir, "garmentStyling.ts");
    expect(
      collectPurifiedDataViolations(
        "garmentStyling.ts",
        garmentStylingPath,
        readFileSync(garmentStylingPath, "utf8"),
        dataDir,
      ),
    ).toEqual([]);
  });

  it("keeps src/data/garmentShoppability.ts and src/lib/seeding/shoppability.ts free of ordinal, palette, vivid, subTier, orderedLeads, repeatable, score, and fashion-trait tokens (#188)", () => {
    const BANNED_SEAM_TOKENS = new Set<string>([
      "minOrdinal",
      "maxOrdinal",
      "ordinal0Score",
      "ordinal0BaseScore",
      "ordinal0Step",
      "ordinal",
      "VIVID_ELIGIBLE_GARMENT_TYPES",
      "isStatement",
      "footwearLeadBlocked",
      "formalSafeAccent",
      "casualEarthSuede",
      "subTierBuckets",
      "secondaryAccent",
      "orderedLeads",
      "repeatable",
      "maxCopiesPerSwatch",
      "score",
      "scoreAdjustments",
      "ColorPalette",
      "ColorSwatch",
    ]);

    function collectBannedRetailSeamTokens(
      filename: string,
      rawSource: string,
    ): string[] {
      const { program, errors } = parseSync(filename, rawSource);
      if (errors.length > 0) {
        throw new Error(
          `Failed to parse ${filename} for retail seam guard: ${errors[0]?.message ?? "unknown parse error"}`,
        );
      }
      const hits: string[] = [];
      const seen = new Set<string>();
      const recordHit = (token: string): void => {
        if (BANNED_SEAM_TOKENS.has(token) && !seen.has(token)) {
          seen.add(token);
          hits.push(`${filename}: disallowed styling/ordinal token "${token}"`);
        }
      };

      const visit = (node: unknown): void => {
        if (node === null || typeof node !== "object") {
          return;
        }
        if (Array.isArray(node)) {
          for (const item of node) {
            visit(item);
          }
          return;
        }
        const record = node as Record<string, unknown>;
        if (record.type === "Identifier" && typeof record.name === "string") {
          recordHit(record.name);
        } else if (
          record.type === "Literal" &&
          typeof record.value === "string"
        ) {
          recordHit(record.value);
        } else if (
          record.type === "TemplateElement" &&
          record.value !== null &&
          typeof record.value === "object"
        ) {
          const val = record.value as Record<string, unknown>;
          if (typeof val.cooked === "string") {
            recordHit(val.cooked);
          } else if (typeof val.raw === "string") {
            recordHit(val.raw);
          }
        }
        for (const value of Object.values(record)) {
          visit(value);
        }
      };

      visit(program);
      return hits;
    }

    // Negative probe: comments mentioning banned words and clean retail code must pass.
    expect(
      collectBannedRetailSeamTokens(
        "probe-clean-retail.ts",
        [
          "// Pure retail seam: no ordinal, score, ColorPalette, or ColorSwatch params.",
          'export const RULE = { when: { traits: ["calfskin"] }, tier: "canonical" } as const;',
          "export function check(swatchName: string): string { return swatchName; }",
        ].join("\n"),
      ),
    ).toEqual([]);

    // Positive probe: identifiers, object properties, type annotations, and string traits must fail.
    expect(
      collectBannedRetailSeamTokens(
        "probe-dirty-retail.ts",
        [
          'import type { ColorPalette, ColorSwatch } from "@/types/wardrobe";',
          'import { VIVID_ELIGIBLE_GARMENT_TYPES } from "@/data/garmentCoaching";',
          "export const BAD_PROFILE = {",
          "  orderedLeads: [],",
          "  subTierBuckets: [{ secondaryAccent: true }],",
          "  repeatable: { maxCopiesPerSwatch: 2 },",
          '  rules: [{ when: { minOrdinal: 0, maxOrdinal: 1, traits: ["footwearLeadBlocked", "formalSafeAccent", "casualEarthSuede"] }, score: 1, ordinal0Score: 2 }],',
          "  ordinal0BaseScore: 3,",
          "  ordinal0Step: 0.1,",
          "  scoreAdjustments: {},",
          "};",
          "export function check(swatch: ColorSwatch, palette: ColorPalette, ordinal: number): boolean {",
          "  return swatch.isStatement === true && ordinal >= 0 && VIVID_ELIGIBLE_GARMENT_TYPES.size > 0 && Boolean(palette);",
          "}",
        ].join("\n"),
      ),
    ).toEqual([
      'probe-dirty-retail.ts: disallowed styling/ordinal token "ColorPalette"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "ColorSwatch"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "VIVID_ELIGIBLE_GARMENT_TYPES"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "orderedLeads"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "subTierBuckets"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "secondaryAccent"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "repeatable"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "maxCopiesPerSwatch"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "minOrdinal"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "maxOrdinal"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "footwearLeadBlocked"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "formalSafeAccent"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "casualEarthSuede"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "score"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "ordinal0Score"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "ordinal0BaseScore"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "ordinal0Step"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "scoreAdjustments"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "ordinal"',
      'probe-dirty-retail.ts: disallowed styling/ordinal token "isStatement"',
    ]);

    const violations: string[] = [];
    for (const relPath of [
      "data/garmentShoppability.ts",
      "lib/seeding/shoppability.ts",
    ]) {
      const fullPath = join(SRC_DIR, relPath);
      violations.push(
        ...collectBannedRetailSeamTokens(
          relPath,
          readFileSync(fullPath, "utf8"),
        ),
      );
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });
});

describe("gamut reduction boundary (#191)", () => {
  it("allows only gamutReduction's strict Stage 3 imports and rejects runtime data or upward imports (#191)", () => {
    const dataDir = join(SRC_DIR, "data");
    const seedingDir = join(SRC_DIR, "lib", "seeding");
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/gamutReduction.ts",
        join(seedingDir, "gamutReduction.ts"),
        [
          'import type { RetailAvailabilityTier } from "@/data/garmentShoppability";',
          'import type { SwatchId } from "@/data/swatchCatalog";',
          'import { hexToOklch, normalizeHex, oklabDistance } from "@/lib/color";',
          'import type { ColorPalette, ColorSwatch } from "@/types/wardrobe";',
          'import { evaluateRetailAvailability } from "./shoppability";',
          'import { CATALOG_SWATCH_BY_ID } from "./swatchIndex";',
        ].join("\n"),
        seedingDir,
        dataDir,
      ),
    ).toEqual([]);

    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/gamutReduction.ts",
        join(seedingDir, "gamutReduction.ts"),
        [
          'import { SHOPPABILITY_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentShoppability";',
          'import { COLOR_LANE_BY_RETAIL_FAMILY } from "@/data/swatchCatalog";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import { App } from "@/App";',
        ].join("\n"),
        seedingDir,
        dataDir,
      ),
    ).toEqual([
      "lib/seeding/gamutReduction.ts: Stage 3 gamutReduction must not import or re-export module outside its allowlist: @/data/garmentShoppability",
      "lib/seeding/gamutReduction.ts: Stage 3 gamutReduction must not import or re-export module outside its allowlist: @/data/swatchCatalog",
      "lib/seeding/gamutReduction.ts: Stage 3 gamutReduction must not import or re-export module outside its allowlist: ./styleCoach",
      "lib/seeding/gamutReduction.ts: Stage 3 gamutReduction must not import or re-export module outside its allowlist: ./capsuleAssembly",
      "lib/seeding/gamutReduction.ts: Stage 3 gamutReduction must not import or re-export module outside its allowlist: @/App",
    ]);

    for (const consumer of [
      "rackLedger",
      "slotScoring",
      "styleCoach",
      "needColors",
    ] as const) {
      expect(
        collectSeedingBoundaryViolations(
          `lib/seeding/${consumer}.ts`,
          join(seedingDir, `${consumer}.ts`),
          'import { reduceToGarmentGamut } from "./gamutReduction";',
          seedingDir,
          dataDir,
        ),
      ).toEqual([]);
    }
  });

  it("re-exports gamutReduction symbols from the seeding façade (#191)", () => {
    const indexSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "index.ts"),
      "utf8",
    );
    const facadeExport =
      indexSource.match(/export \{[^}]*\} from "\.\/gamutReduction"/)?.[0] ??
      "";
    expect(facadeExport).not.toBe("");
    for (const symbol of [
      "EffectiveSlotCandidate",
      "findGarmentMaterialSwatch",
      "findReductionLineage",
      "GamutReductionResult",
      "getGarmentMaterialSwatches",
      "ReductionLineage",
      "reduceToGarmentGamut",
      "resolveSlotCandidates",
    ]) {
      expect(facadeExport).toContain(symbol);
    }
  });
});

describe("swatch catalog index single-homing (#157, #153)", () => {
  it("keeps derived SWATCH_CATALOG_LIST lookup maps single-homed in swatchIndex.ts and removes swatchCatalog imports from consumers", () => {
    const SWATCH_INDEX_PATH = join(SRC_DIR, "lib", "seeding", "swatchIndex.ts");
    expect(existsSync(SWATCH_INDEX_PATH)).toBe(true);

    const swatchIndexSource = readFileSync(SWATCH_INDEX_PATH, "utf8");
    for (const symbol of [
      "RETAIL_FAMILY_BY_SWATCH_NAME",
      "CATALOG_VALUE_BY_HEX",
      "CATALOG_VALUE_BY_LOWER_NAME",
      "CATALOG_SWATCH_BY_ID",
      "CATALOG_SWATCH_ID_BY_HEX",
      "CATALOG_SWATCH_ID_BY_LOWER_NAME",
      "CATALOG_SWATCH_IDS_BY_LANE",
      "VIVID_CATALOG_NAMES",
      "VIVID_CATALOG_HEX_TO_NAME",
    ]) {
      expect(swatchIndexSource).toContain(`export const ${symbol}`);
    }

    const indexSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "index.ts"),
      "utf8",
    );
    const swatchIndexFacadeExport =
      indexSource.match(/export \{[^}]*\} from "\.\/swatchIndex"/)?.[0] ?? "";
    expect(swatchIndexFacadeExport).not.toBe("");
    for (const symbol of [
      "CATALOG_SWATCH_BY_ID",
      "CATALOG_SWATCH_ID_BY_HEX",
      "CATALOG_SWATCH_ID_BY_LOWER_NAME",
      "CATALOG_SWATCH_IDS_BY_LANE",
      "CATALOG_VALUE_BY_HEX",
      "CATALOG_VALUE_BY_LOWER_NAME",
      "getSwatchRackCueOverride",
      "VIVID_CATALOG_HEX_TO_NAME",
      "VIVID_CATALOG_NAMES",
    ]) {
      expect(swatchIndexFacadeExport).toContain(symbol);
    }

    const itemDefaultsSource = readFileSync(
      join(SRC_DIR, "lib", "itemDefaults.ts"),
      "utf8",
    );
    expect(itemDefaultsSource).toContain('from "@/lib/seeding"');
    expect(itemDefaultsSource).not.toContain('from "./seeding"');

    for (const relPath of [
      "lib/itemDefaults.ts",
      "lib/seeding/sockItems.ts",
      "lib/seeding/rackLedger.ts",
    ]) {
      const source = readFileSync(join(SRC_DIR, relPath), "utf8");
      expect(
        source,
        `${relPath} must not import swatchCatalog directly`,
      ).not.toMatch(/swatchCatalog/);
      expect(
        source,
        `${relPath} must not rebuild SWATCH_CATALOG_LIST lookup maps`,
      ).not.toMatch(/SWATCH_CATALOG_LIST/);
      expect(
        source,
        `${relPath} must not re-declare local catalog lookup maps`,
      ).not.toMatch(
        /\bconst (?:VALUE_BY_HEX|VALUE_BY_NAME|CATALOG_VALUE_BY_LOWER_NAME|VIVID_CATALOG_NAMES|VIVID_CATALOG_HEX_TO_NAME)\b/,
      );
    }
  });

  it("forbids SWATCH_CATALOG_LIST and derived catalog lookup-map re-declarations across all of src/ outside their single homes (#157 reflect)", () => {
    const SWATCH_CATALOG_PATH = join(SRC_DIR, "data", "swatchCatalog.ts");
    const SWATCH_INDEX_PATH = join(SRC_DIR, "lib", "seeding", "swatchIndex.ts");
    const DERIVED_LOOKUP_DECL =
      /\b(?:const|let|var)\s+(?:RETAIL_FAMILY_BY_SWATCH_NAME|VALUE_BY_HEX|VALUE_BY_NAME|CATALOG_VALUE_BY_HEX|CATALOG_VALUE_BY_LOWER_NAME|CATALOG_SWATCH_BY_ID|CATALOG_SWATCH_ID_BY_HEX|CATALOG_SWATCH_ID_BY_LOWER_NAME|CATALOG_SWATCH_IDS_BY_LANE|VIVID_CATALOG_NAMES|VIVID_CATALOG_HEX_TO_NAME)\b/;

    // Positive/negative controls (#134/#140 mold): keep the detector non-vacuous.
    expect(
      DERIVED_LOOKUP_DECL.test(
        "const RETAIL_FAMILY_BY_SWATCH_NAME = new Map()",
      ),
    ).toBe(true);
    expect(
      DERIVED_LOOKUP_DECL.test("const CATALOG_VALUE_BY_HEX = new Map()"),
    ).toBe(true);
    expect(DERIVED_LOOKUP_DECL.test("let VALUE_BY_NAME = new Map()")).toBe(
      true,
    );
    expect(DERIVED_LOOKUP_DECL.test("const OTHER_LOOKUP = new Map()")).toBe(
      false,
    );

    for (const file of collectSourceFiles(SRC_DIR)) {
      if (file === SWATCH_INDEX_PATH) {
        continue;
      }
      const source = readFileSync(file, "utf8");
      const rel = getRelativePathWithin(file, SRC_DIR) ?? file;
      if (file !== SWATCH_CATALOG_PATH) {
        expect(
          source,
          `${rel} must not reference SWATCH_CATALOG_LIST directly — consume derived lookups from src/lib/seeding/swatchIndex.ts (via @/lib/seeding outside seeding/) instead (#157)`,
        ).not.toMatch(/\bSWATCH_CATALOG_LIST\b/);
      }
      expect(
        source,
        `${rel} must not re-declare a swatch-catalog lookup map/set — single-homed in src/lib/seeding/swatchIndex.ts (#157)`,
      ).not.toMatch(DERIVED_LOOKUP_DECL);
    }
  });
});

describe("storage guard single-homing (#148, #146)", () => {
  it("keeps getStorage/isRecord declarations single-homed in utils.ts and migrations.ts (#148 reflect)", () => {
    // #148 deduped the accreted named clones (getStorage in storage.ts +
    // syncSettings.ts, isRecord in googleDrive.ts) but shipped without the
    // #141/#145/#151/#155 backstop: a restored named copy compiles fine
    // and would drift.
    const STORAGE_HELPER_DECL =
      /\b(?:function|const|let|var)\s+(?:getStorage|isRecord)\b/;
    // Positive/negative controls (#134 mold): declarations are caught while
    // imports, usages, and longer symbol names stay legal.
    expect(
      STORAGE_HELPER_DECL.test(
        "export function getStorage(): Storage | null {",
      ),
    ).toBe(true);
    expect(
      STORAGE_HELPER_DECL.test(
        "function isRecord(value: unknown): value is Record<string, unknown> {",
      ),
    ).toBe(true);
    expect(
      STORAGE_HELPER_DECL.test("export function getStorageProvider("),
    ).toBe(false);
    expect(
      STORAGE_HELPER_DECL.test('import { getStorage } from "@/lib/utils";'),
    ).toBe(false);
    expect(
      STORAGE_HELPER_DECL.test('import { isRecord } from "@/lib/migrations";'),
    ).toBe(false);
    expect(
      STORAGE_HELPER_DECL.test(
        "const getLocalStorage = () => window.localStorage;",
      ),
      "differently-named guards belong to the raw-access inventory below, not this declaration sweep",
    ).toBe(false);

    const UTILS_PATH = join(SRC_DIR, "lib", "utils.ts");
    const MIGRATIONS_PATH = join(SRC_DIR, "lib", "migrations.ts");
    expect(
      readFileSync(UTILS_PATH, "utf8"),
      "issue #148: getStorage must stay single-homed in src/lib/utils.ts",
    ).toContain("export function getStorage()");
    expect(
      readFileSync(MIGRATIONS_PATH, "utf8"),
      "issue #148: isRecord must stay single-homed in src/lib/migrations.ts",
    ).toContain("export function isRecord(");

    for (const file of collectSourceFiles(SRC_DIR)) {
      if (file === UTILS_PATH || file === MIGRATIONS_PATH) {
        continue;
      }
      expect(
        readFileSync(file, "utf8"),
        `issue #148: getStorage/isRecord are single-homed in utils.ts and migrations.ts — a named copy in ${getRelativePathWithin(file, SRC_DIR) ?? file} compiles fine and would drift; consume the shared export instead`,
      ).not.toMatch(STORAGE_HELPER_DECL);
    }
  });

  it("confines raw window.localStorage access to the frozen resident inventory (#146/#148 reflect)", () => {
    // Inline guard re-rolling is how every former clone began, and it
    // recurred inside this very wave: #146 minted resetGeneration.ts with
    // verbatim-moved inline window.localStorage guards on owned paths
    // disjoint from #148's, in the same wave #148 single-homed that exact
    // guard shape into getStorage() (src/lib/utils.ts). Frozen residents:
    // utils.ts (the seam itself), onboardingDraft.ts (pre-#148 locked
    // scope, private getLocalStorage), useWardrobeStore.ts
    // (hasSavedStorageKey — locked #146 decision, injected into
    // useWardrobePersistence), and resetGeneration.ts (#146 verbatim-move
    // residual; consolidating it onto getStorage() is the recorded
    // hand-off in brain.md #146/#148). The contract is subset, not
    // equality: the inventory shrinks via seam migration silently and
    // grows only by deliberate triage.
    const FROZEN_RAW_LOCALSTORAGE_INVENTORY = new Set([
      "lib/utils.ts",
      "lib/onboardingDraft.ts",
      "hooks/useWardrobeStore.ts",
      "lib/resetGeneration.ts",
    ]);
    // Non-vacuity control: the scanner must enumerate the seam's own file,
    // otherwise the subset contract would pass on an empty scan.
    expect(collectSourceFiles(SRC_DIR)).toContain(
      join(SRC_DIR, "lib", "utils.ts"),
    );
    for (const file of collectSourceFiles(SRC_DIR)) {
      const source = readFileSync(file, "utf8");
      if (!source.includes("window.localStorage")) {
        continue;
      }
      const rel = getRelativePathWithin(file, SRC_DIR);
      expect(
        rel !== null && FROZEN_RAW_LOCALSTORAGE_INVENTORY.has(rel),
        `raw window.localStorage access in ${rel ?? file} — consume the guarded getStorage() seam from "@/lib/utils" instead (issue #148); new residency requires deliberate triage, never accretion (brain.md #146/#148)`,
      ).toBe(true);
    }
  });
});

describe("item provenance id-convention single-homing (#207)", () => {
  it("keeps STARTER_ID_PREFIX/isSeededItemId declarations single-homed in seeding/idAllocation.ts (#207 reflect)", () => {
    // #207 deduped the accreted private prefix copies (wardrobeOrder.ts,
    // seedDrift.ts) into idAllocation.ts and shipped only behavioral pins —
    // a restored private copy compiles fine and would drift the provenance
    // predicate (#148 mold: a dedupe order owes its single-homing backstop
    // in the same diff).
    const PROVENANCE_DECL =
      /\b(?:function|const|let|var)\s+(?:STARTER_ID_PREFIX|isSeededItemId)\b/;
    // Positive/negative controls (#134 mold): declarations are caught while
    // imports, call usages, and longer symbol names stay legal.
    expect(PROVENANCE_DECL.test('const STARTER_ID_PREFIX = "starter-";')).toBe(
      true,
    );
    expect(PROVENANCE_DECL.test("function isSeededItemId(id: string) {")).toBe(
      true,
    );
    expect(
      PROVENANCE_DECL.test(
        'import { isSeededItemId, STARTER_ID_PREFIX } from "@/lib/seeding";',
      ),
    ).toBe(false);
    expect(
      PROVENANCE_DECL.test("if (!isSeededItemId(item.id)) continue;"),
    ).toBe(false);
    expect(PROVENANCE_DECL.test("const isSeededItemIdRef = ref(false);")).toBe(
      false,
    );

    const ID_ALLOCATION_PATH = join(
      SRC_DIR,
      "lib",
      "seeding",
      "idAllocation.ts",
    );
    const idAllocationSource = readFileSync(ID_ALLOCATION_PATH, "utf8");
    expect(
      idAllocationSource,
      "issue #207: STARTER_ID_PREFIX must stay single-homed in src/lib/seeding/idAllocation.ts",
    ).toContain("export const STARTER_ID_PREFIX");
    expect(
      idAllocationSource,
      "issue #207: isSeededItemId must stay single-homed in src/lib/seeding/idAllocation.ts",
    ).toContain("export function isSeededItemId(");

    for (const file of collectSourceFiles(SRC_DIR)) {
      if (file === ID_ALLOCATION_PATH) {
        continue;
      }
      expect(
        readFileSync(file, "utf8"),
        `issue #207: STARTER_ID_PREFIX/isSeededItemId are single-homed in src/lib/seeding/idAllocation.ts (consume the seeding façade outside seeding/) — a named copy in ${getRelativePathWithin(file, SRC_DIR) ?? file} compiles fine and would drift`,
      ).not.toMatch(PROVENANCE_DECL);
    }
  });

  it("keeps the seeding façade re-sourcing the provenance predicate and prefix (#207 reflect)", () => {
    // External consumers (seedDrift, wardrobeOrder) may only reach
    // idAllocation through the barrel — the #78 façade-only boundary
    // forbids direct internal imports — so the re-export block is
    // load-bearing, not decorative.
    const facadeSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "index.ts"),
      "utf8",
    );
    // `[^}]*` anchors the match to one export block, so a symbol dropped
    // from the ./idAllocation block cannot pass by lingering elsewhere.
    const idAllocationFacadeExport =
      facadeSource.match(/export \{[^}]*\} from "\.\/idAllocation"/)?.[0] ?? "";
    expect(
      idAllocationFacadeExport,
      "issue #207: the façade must re-source the provenance predicate via a ./idAllocation export block",
    ).not.toBe("");
    for (const symbol of ["isSeededItemId", "STARTER_ID_PREFIX"]) {
      expect(
        idAllocationFacadeExport,
        `issue #207: the façade must re-source ${symbol} from ./idAllocation`,
      ).toContain(symbol);
    }
  });

  it("confines the inline starter- id predicate to the frozen sockContract residual (#207 reflect)", () => {
    // sockContract cannot consume the single home: the #78 boundary forbids
    // importing seeding/idAllocation directly, and importing the façade
    // would cycle (façade → sockSync → sockContract) — the #139
    // two-frozen-boundaries inline residual, frozen like #146's
    // resetGeneration. The contract is subset, not equality: the inventory
    // shrinks via a dependency-inversion wave silently and grows only by
    // deliberate triage.
    const INLINE_STARTER_PREDICATE = /\.startsWith\(\s*["'`]starter-/;
    expect(
      INLINE_STARTER_PREDICATE.test('item.id.startsWith("starter-")'),
    ).toBe(true);
    expect(
      INLINE_STARTER_PREDICATE.test("id.startsWith(STARTER_ID_PREFIX)"),
      "the home's symbol-keyed call is the sanctioned shape, not a literal",
    ).toBe(false);
    expect(
      INLINE_STARTER_PREDICATE.test('const note = "starter-template copy";'),
      "prose and template literals are not predicates",
    ).toBe(false);

    const FROZEN_INLINE_RESIDUAL_INVENTORY = new Set(["lib/sockContract.ts"]);
    // Non-vacuity control: the scanner must enumerate the residual's file.
    expect(collectSourceFiles(SRC_DIR)).toContain(
      join(SRC_DIR, "lib", "sockContract.ts"),
    );
    for (const file of collectSourceFiles(SRC_DIR)) {
      const source = readFileSync(file, "utf8");
      if (!INLINE_STARTER_PREDICATE.test(source)) {
        continue;
      }
      const rel = getRelativePathWithin(file, SRC_DIR);
      expect(
        rel !== null && FROZEN_INLINE_RESIDUAL_INVENTORY.has(rel),
        `inline starter- id predicate in ${rel ?? file} — consume isSeededItemId from src/lib/seeding/idAllocation.ts via the seeding façade (issue #207); the only frozen residual is lib/sockContract.ts (façade import would cycle through sockSync; brain.md #207)`,
      ).toBe(true);
    }
  });
});

// Issue #45: explicit stateless OAuth broker exception to client-side network
// confinement; token exchange/refresh/revoke is isolated to server/googleAuthBroker.ts.
describe("google auth broker boundaries (#45)", () => {
  const SERVER_DIR = join(ROOT_DIR, "server");
  const API_DIR = join(ROOT_DIR, "api");
  const BROKER_PATH = join(SERVER_DIR, "googleAuthBroker.ts");
  const API_ENTRYPOINT_PATH = join(API_DIR, "auth", "google", "[action].ts");
  const ALLOWED_BROKER_HTTPS_URLS = new Set([
    "https://oauth2.googleapis.com/token",
    "https://oauth2.googleapis.com/revoke",
    "https://www.googleapis.com/auth/drive.file",
  ]);
  const HTTPS_URL_PATTERN = /https:\/\/[^\s"'`<>]+/g;

  function collectServerBoundaryViolations(
    fromFile: string,
    rawSource: string,
    serverDir: string,
  ): string[] {
    const violations: string[] = [];
    for (const ref of collectModuleBoundaryReferences(fromFile, rawSource)) {
      if (ref.isGlobImport) {
        violations.push(
          `${fromFile}: server modules must not use import.meta.glob(): ${ref.statement}`,
        );
        continue;
      }
      const candidate = ref.specifier ?? ref.dynamicPrefix ?? null;
      if (candidate === null) {
        violations.push(
          `${fromFile}: server modules must not use non-static dynamic import(): ${ref.statement}`,
        );
        continue;
      }
      if (
        candidate.startsWith("@/") ||
        (!candidate.startsWith("./") && !candidate.startsWith("../"))
      ) {
        violations.push(
          `${fromFile}: server modules may only use relative ./ imports (no src/, @/, or external packages): ${candidate}`,
        );
        continue;
      }
      const resolvedTarget = resolve(fromFile, "..", candidate);
      if (
        !isWithinOrEqualDir(resolvedTarget, serverDir) ||
        isWithinOrEqualDir(resolvedTarget, SRC_DIR)
      ) {
        violations.push(
          `${fromFile}: server import escapes server/ boundary: ${candidate}`,
        );
      }
    }
    return violations;
  }

  function collectSrcServerApiBoundaryViolations(
    fromFile: string,
    rawSource: string,
    serverDir: string,
    apiDir: string,
  ): string[] {
    const violations: string[] = [];
    for (const ref of collectModuleBoundaryReferences(fromFile, rawSource)) {
      const candidate = ref.isGlobImport
        ? ref.specifier !== null
          ? getGlobStaticPrefix(ref.specifier)
          : null
        : (ref.specifier ?? ref.dynamicPrefix ?? null);
      if (candidate === null) {
        continue;
      }
      const resolvedTarget = resolveSrcImportTarget(fromFile, candidate);
      const targetsServerOrApi =
        (resolvedTarget !== null &&
          (isWithinOrEqualDir(resolvedTarget, serverDir) ||
            isWithinOrEqualDir(resolvedTarget, apiDir))) ||
        /^(?:server|api)(?:\/|$)/.test(candidate);
      if (targetsServerOrApi) {
        violations.push(
          `${fromFile}: src/ must not import from server/ or api/: ${ref.specifier ?? candidate}`,
        );
      }
    }
    return violations;
  }

  function collectDisallowedBrokerHttpsUrls(
    filename: string,
    rawSource: string,
  ): string[] {
    const { program, errors } = parseSync(filename, rawSource);
    if (errors.length > 0) {
      throw new Error(
        `Failed to parse ${filename} for HTTPS URL literal check: ${errors[0]?.message ?? "unknown parse error"}`,
      );
    }
    const disallowed: string[] = [];

    const checkText = (text: string): void => {
      for (const match of text.matchAll(HTTPS_URL_PATTERN)) {
        const url = match[0];
        if (url && !ALLOWED_BROKER_HTTPS_URLS.has(url)) {
          disallowed.push(url);
        }
      }
    };

    const visit = (node: unknown): void => {
      if (node === null || typeof node !== "object") {
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) {
          visit(item);
        }
        return;
      }
      const record = node as Record<string, unknown>;
      if (record.type === "Literal" && typeof record.value === "string") {
        checkText(record.value);
      } else if (
        record.type === "TemplateLiteral" &&
        Array.isArray(record.quasis)
      ) {
        for (const quasi of record.quasis) {
          if (quasi !== null && typeof quasi === "object") {
            const value = (quasi as Record<string, unknown>).value as
              | Record<string, unknown>
              | undefined;
            const text =
              typeof value?.cooked === "string"
                ? value.cooked
                : typeof value?.raw === "string"
                  ? value.raw
                  : null;
            if (text !== null) {
              checkText(text);
            }
          }
        }
      }
      for (const value of Object.values(record)) {
        visit(value);
      }
    };

    visit(program);
    return disallowed;
  }

  it("keeps server/ free of src/, @/, and external npm imports and zero runtime dependencies (#45)", () => {
    const probePath = join(SERVER_DIR, "googleAuthBroker.ts");
    expect(
      collectServerBoundaryViolations(
        probePath,
        [
          'import { helper } from "./helpers";',
          'import { color } from "../src/lib/color";',
          'import { sneaky } from "./../src/lib/color";',
          'import { alias } from "@/lib/color";',
          'import { z } from "zod";',
          'import { readFileSync } from "node:fs";',
          'import type { AppState } from "@/types/wardrobe";',
          'const dyn = () => import("zod");',
        ].join("\n"),
        SERVER_DIR,
      ),
    ).toEqual([
      `${probePath}: server import escapes server/ boundary: ../src/lib/color`,
      `${probePath}: server import escapes server/ boundary: ./../src/lib/color`,
      `${probePath}: server modules may only use relative ./ imports (no src/, @/, or external packages): @/lib/color`,
      `${probePath}: server modules may only use relative ./ imports (no src/, @/, or external packages): zod`,
      `${probePath}: server modules may only use relative ./ imports (no src/, @/, or external packages): node:fs`,
      `${probePath}: server modules may only use relative ./ imports (no src/, @/, or external packages): @/types/wardrobe`,
      `${probePath}: server modules may only use relative ./ imports (no src/, @/, or external packages): zod`,
    ]);

    if (existsSync(SERVER_DIR)) {
      const serverPkgPath = join(SERVER_DIR, "package.json");
      if (existsSync(serverPkgPath)) {
        const pkg = JSON.parse(readFileSync(serverPkgPath, "utf8")) as {
          dependencies?: Record<string, unknown>;
        };
        expect(
          Object.keys(pkg.dependencies ?? {}),
          "server/package.json must declare zero runtime dependencies",
        ).toEqual([]);
      }

      const violations: string[] = [];
      for (const file of collectSourceFiles(SERVER_DIR)) {
        violations.push(
          ...collectServerBoundaryViolations(
            file,
            readFileSync(file, "utf8"),
            SERVER_DIR,
          ),
        );
      }
      expect(violations, violations.join("\n")).toEqual([]);
    }
  });

  it("forbids src/ files from importing from server/ or api/ (#45)", () => {
    const probePath = join(
      SRC_DIR,
      "lib",
      "storageProviders",
      "googleDrive.ts",
    );
    expect(
      collectSrcServerApiBoundaryViolations(
        probePath,
        [
          'import { STORAGE_PROVIDERS } from "@/lib/storageProviders";',
          'const BROKER_PATH = "/api/auth/google";',
          'import { handleGoogleAuthRequest } from "../../../server/googleAuthBroker";',
          'import handler from "../../../api/auth/google/[...action]";',
          'import "server/googleAuthBroker";',
          'import type { GoogleAuthBrokerEnv } from "../../../server/googleAuthBroker";',
          'const load = () => import("../../../api/auth/google/exchange");',
        ].join("\n"),
        SERVER_DIR,
        API_DIR,
      ),
    ).toEqual([
      `${probePath}: src/ must not import from server/ or api/: ../../../server/googleAuthBroker`,
      `${probePath}: src/ must not import from server/ or api/: ../../../api/auth/google/[...action]`,
      `${probePath}: src/ must not import from server/ or api/: server/googleAuthBroker`,
      `${probePath}: src/ must not import from server/ or api/: ../../../server/googleAuthBroker`,
      `${probePath}: src/ must not import from server/ or api/: ../../../api/auth/google/exchange`,
    ]);

    const violations: string[] = [];
    for (const file of collectSourceFiles(SRC_DIR)) {
      violations.push(
        ...collectSrcServerApiBoundaryViolations(
          file,
          readFileSync(file, "utf8"),
          SERVER_DIR,
          API_DIR,
        ),
      );
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("restricts https:// URL literals in server/googleAuthBroker.ts to Google token, revoke, and drive.file scope (#45)", () => {
    expect(
      collectDisallowedBrokerHttpsUrls(
        BROKER_PATH,
        [
          "// Comment mention of https://www.googleapis.com/drive is ignored",
          'const TOKEN = "https://oauth2.googleapis.com/token";',
          'const REVOKE = "https://oauth2.googleapis.com/revoke";',
          'const SCOPE = "https://www.googleapis.com/auth/drive.file";',
          'const TRUNCATED = "https://oauth2.googleapis.com/token)unexpected";',
          'const DRIVE_API = "https://www.googleapis.com/drive/v3/files";',
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing template literal URL
          "const EVIL = `https://evil.example/${action}`;",
        ].join("\n"),
      ),
    ).toEqual([
      "https://oauth2.googleapis.com/token)unexpected",
      "https://www.googleapis.com/drive/v3/files",
      "https://evil.example/",
    ]);

    if (existsSync(BROKER_PATH)) {
      const disallowed = collectDisallowedBrokerHttpsUrls(
        BROKER_PATH,
        readFileSync(BROKER_PATH, "utf8"),
      );
      expect(
        disallowed,
        `disallowed https:// URL literals in server/googleAuthBroker.ts: ${disallowed.join(", ")}`,
      ).toEqual([]);
    }
  });

  it("confines the broker API entrypoint and server transport to the single stateless OAuth route (#45)", () => {
    expect(collectSourceFiles(API_DIR)).toEqual([API_ENTRYPOINT_PATH]);
    expect(collectSourceFiles(SERVER_DIR)).toEqual([BROKER_PATH]);

    const apiSource = readFileSync(API_ENTRYPOINT_PATH, "utf8");
    const apiRefs = collectModuleBoundaryReferences(
      API_ENTRYPOINT_PATH,
      apiSource,
    );
    expect(apiRefs.map((ref) => ref.specifier)).toEqual([
      "../../../server/googleAuthBroker.js",
    ]);
    expect(apiSource).not.toMatch(
      /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/,
    );

    const brokerSource = readFileSync(BROKER_PATH, "utf8");
    expect(brokerSource).not.toMatch(
      /\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB)\b|\bdocument\.cookie\b/,
    );
    expect(brokerSource).not.toMatch(/http:\/\//);
  });

  it("bounds broker upstream and client requests (headers + body reads) with server timeout strictly below browser timeout (#45)", () => {
    const GOOGLE_DRIVE_PATH = join(
      SRC_DIR,
      "lib",
      "storageProviders",
      "googleDrive.ts",
    );

    const extractNumericConstValue = (
      filename: string,
      rawSource: string,
      constName: string,
    ): number | null => {
      const { program, errors } = parseSync(filename, rawSource);
      if (errors.length > 0) {
        throw new Error(
          `Failed to parse ${filename} for timeout constant check: ${errors[0]?.message ?? "unknown parse error"}`,
        );
      }
      let found: number | null = null;
      const visit = (node: unknown): void => {
        if (found !== null || node === null || typeof node !== "object") {
          return;
        }
        if (Array.isArray(node)) {
          for (const item of node) {
            visit(item);
          }
          return;
        }
        const record = node as Record<string, unknown>;
        if (record.type === "VariableDeclarator") {
          const id = record.id as Record<string, unknown> | undefined;
          const init = record.init as Record<string, unknown> | undefined;
          if (
            id?.type === "Identifier" &&
            id.name === constName &&
            init?.type === "Literal" &&
            typeof init.value === "number"
          ) {
            found = init.value;
            return;
          }
        }
        for (const value of Object.values(record)) {
          visit(value);
        }
      };
      visit(program);
      return found;
    };

    const subtreeReferencesIdentifier = (
      node: unknown,
      targetName: string,
    ): boolean => {
      if (node === null || typeof node !== "object") {
        return false;
      }
      if (Array.isArray(node)) {
        return node.some((item) =>
          subtreeReferencesIdentifier(item, targetName),
        );
      }
      const record = node as Record<string, unknown>;
      if (record.type === "Identifier") {
        return record.name === targetName;
      }
      if (record.type === "MemberExpression" && record.computed === false) {
        return subtreeReferencesIdentifier(record.object, targetName);
      }
      if (record.type === "Property" && record.computed === false) {
        return subtreeReferencesIdentifier(record.value, targetName);
      }
      return Object.values(record).some((value) =>
        subtreeReferencesIdentifier(value, targetName),
      );
    };

    const collectUnboundedFetchAndBodyReadViolations = (
      filename: string,
      rawSource: string,
      options: {
        readonly timeoutWrapperName: string;
        readonly fetchCalleeNames: ReadonlySet<string>;
        readonly scopedFunctionNames: ReadonlySet<string>;
        readonly bodyReadHelperNames: ReadonlySet<string>;
        readonly bodyReadMethods: ReadonlySet<string>;
        readonly checkFetchFileWide: boolean;
      },
    ): { readonly violations: string[]; readonly checkedFetches: number } => {
      const { program, errors } = parseSync(filename, rawSource);
      if (errors.length > 0) {
        throw new Error(
          `Failed to parse ${filename} for timeout boundary check: ${errors[0]?.message ?? "unknown parse error"}`,
        );
      }
      const violations: string[] = [];
      let checkedFetches = 0;

      const visit = (
        node: unknown,
        inScopedFunction: boolean,
        inTimeoutWrapper: boolean,
      ): void => {
        if (node === null || typeof node !== "object") {
          return;
        }
        if (Array.isArray(node)) {
          for (const item of node) {
            visit(item, inScopedFunction, inTimeoutWrapper);
          }
          return;
        }
        const record = node as Record<string, unknown>;
        if (record.type === "FunctionDeclaration") {
          const id = record.id as Record<string, unknown> | undefined;
          const nextScoped =
            inScopedFunction ||
            (id?.type === "Identifier" &&
              typeof id.name === "string" &&
              options.scopedFunctionNames.has(id.name));
          visit(record.body, nextScoped, inTimeoutWrapper);
          return;
        }
        if (record.type === "VariableDeclarator") {
          const id = record.id as Record<string, unknown> | undefined;
          const init = record.init as Record<string, unknown> | undefined;
          const isNamedFunction =
            id?.type === "Identifier" &&
            typeof id.name === "string" &&
            options.scopedFunctionNames.has(id.name) &&
            (init?.type === "ArrowFunctionExpression" ||
              init?.type === "FunctionExpression");
          visit(
            record.init,
            isNamedFunction ? true : inScopedFunction,
            inTimeoutWrapper,
          );
          return;
        }
        if (record.type === "CallExpression") {
          const callee = record.callee as Record<string, unknown> | undefined;
          const args = Array.isArray(record.arguments) ? record.arguments : [];
          if (
            callee?.type === "Identifier" &&
            callee.name === options.timeoutWrapperName
          ) {
            visit(callee, inScopedFunction, inTimeoutWrapper);
            if (args[0] !== undefined) {
              visit(args[0], inScopedFunction, true);
            }
            for (const extraArg of args.slice(1)) {
              visit(extraArg, inScopedFunction, inTimeoutWrapper);
            }
            return;
          }
          if (
            callee?.type === "Identifier" &&
            typeof callee.name === "string" &&
            options.fetchCalleeNames.has(callee.name) &&
            (options.checkFetchFileWide || inScopedFunction)
          ) {
            checkedFetches += 1;
            if (!inTimeoutWrapper) {
              violations.push(
                `${filename}: ${callee.name}() called outside ${options.timeoutWrapperName}()`,
              );
            } else if (!subtreeReferencesIdentifier(args[1], "signal")) {
              violations.push(
                `${filename}: ${callee.name}() inside ${options.timeoutWrapperName}() must forward signal`,
              );
            }
          } else if (
            callee?.type === "Identifier" &&
            typeof callee.name === "string" &&
            options.bodyReadHelperNames.has(callee.name) &&
            inScopedFunction &&
            !inTimeoutWrapper
          ) {
            violations.push(
              `${filename}: ${callee.name}() called outside ${options.timeoutWrapperName}()`,
            );
          } else if (
            callee?.type === "MemberExpression" &&
            callee.computed === false &&
            inScopedFunction &&
            !inTimeoutWrapper
          ) {
            const prop = callee.property as Record<string, unknown> | undefined;
            if (
              prop?.type === "Identifier" &&
              typeof prop.name === "string" &&
              options.bodyReadMethods.has(prop.name)
            ) {
              violations.push(
                `${filename}: .${prop.name}() called outside ${options.timeoutWrapperName}()`,
              );
            }
          }
        }
        for (const value of Object.values(record)) {
          visit(value, inScopedFunction, inTimeoutWrapper);
        }
      };

      visit(program, false, false);
      return { violations, checkedFetches };
    };

    // Positive controls: underscored constants, unbounded fetch, post-header body read, and missing signal.
    expect(
      extractNumericConstValue(
        BROKER_PATH,
        "export const UPSTREAM_REQUEST_TIMEOUT_MS = 8_000;",
        "UPSTREAM_REQUEST_TIMEOUT_MS",
      ),
    ).toBe(8000);
    expect(
      collectUnboundedFetchAndBodyReadViolations(
        BROKER_PATH,
        [
          "async function postTokenEndpoint(fetchFn: typeof fetch) {",
          '  const res = await runWithUpstreamTimeout((signal) => fetchFn("https://oauth2.googleapis.com/token", { method: "POST", signal }));',
          "  return res.json();",
          "}",
          "async function handleRevoke(fetchFn: typeof fetch) {",
          '  await fetchFn("https://oauth2.googleapis.com/revoke", { method: "POST" });',
          "}",
        ].join("\n"),
        {
          timeoutWrapperName: "runWithUpstreamTimeout",
          fetchCalleeNames: new Set(["fetchFn"]),
          scopedFunctionNames: new Set(["postTokenEndpoint", "handleRevoke"]),
          bodyReadHelperNames: new Set(),
          bodyReadMethods: new Set(["json", "text"]),
          checkFetchFileWide: true,
        },
      ).violations,
    ).toEqual([
      `${BROKER_PATH}: .json() called outside runWithUpstreamTimeout()`,
      `${BROKER_PATH}: fetchFn() called outside runWithUpstreamTimeout()`,
    ]);
    expect(
      collectUnboundedFetchAndBodyReadViolations(
        GOOGLE_DRIVE_PATH,
        [
          "async function postBrokerRevoke(fetchImpl: typeof fetch, url: string) {",
          "  return runWithBrokerTimeout((signal) => fetchImpl(url, { method: 'POST', signal }));",
          "}",
          "async function disconnect(fetchImpl: typeof fetch, url: string) {",
          "  const res = await postBrokerRevoke(fetchImpl, url);",
          "  return parseJsonBody(res);",
          "}",
          "async function requestBrokerToken(fetchImpl: typeof fetch, url: string, init: RequestInit) {",
          "  return runWithBrokerTimeout(() => fetchImpl(url, { ...init, ...(init.signal ? {} : {}) }));",
          "}",
        ].join("\n"),
        {
          timeoutWrapperName: "runWithBrokerTimeout",
          fetchCalleeNames: new Set(["fetchImpl"]),
          scopedFunctionNames: new Set([
            "requestBrokerToken",
            "postBrokerRevoke",
            "disconnect",
          ]),
          bodyReadHelperNames: new Set(["parseJsonBody"]),
          bodyReadMethods: new Set(["json", "text"]),
          checkFetchFileWide: false,
        },
      ).violations,
    ).toEqual([
      `${GOOGLE_DRIVE_PATH}: parseJsonBody() called outside runWithBrokerTimeout()`,
      `${GOOGLE_DRIVE_PATH}: fetchImpl() inside runWithBrokerTimeout() must forward signal`,
    ]);

    const brokerSource = readFileSync(BROKER_PATH, "utf8");
    const driveSource = readFileSync(GOOGLE_DRIVE_PATH, "utf8");

    const upstreamTimeoutMs = extractNumericConstValue(
      BROKER_PATH,
      brokerSource,
      "UPSTREAM_REQUEST_TIMEOUT_MS",
    );
    const browserTimeoutMs = extractNumericConstValue(
      GOOGLE_DRIVE_PATH,
      driveSource,
      "BROKER_REQUEST_TIMEOUT_MS",
    );
    expect(upstreamTimeoutMs).not.toBeNull();
    expect(browserTimeoutMs).not.toBeNull();
    expect(upstreamTimeoutMs ?? 0).toBeGreaterThan(0);
    expect(
      upstreamTimeoutMs ?? Number.POSITIVE_INFINITY,
      "server UPSTREAM_REQUEST_TIMEOUT_MS must stay strictly below browser BROKER_REQUEST_TIMEOUT_MS so revoke cookie-deletion responses arrive before client timeout (#45)",
    ).toBeLessThan(browserTimeoutMs ?? 0);

    const serverCheck = collectUnboundedFetchAndBodyReadViolations(
      BROKER_PATH,
      brokerSource,
      {
        timeoutWrapperName: "runWithUpstreamTimeout",
        fetchCalleeNames: new Set(["fetchFn"]),
        scopedFunctionNames: new Set([
          "postTokenEndpoint",
          "handleExchange",
          "handleRefresh",
          "handleRevoke",
        ]),
        bodyReadHelperNames: new Set(),
        bodyReadMethods: new Set(["json", "text"]),
        checkFetchFileWide: true,
      },
    );
    expect(serverCheck.checkedFetches).toBeGreaterThanOrEqual(2);
    expect(serverCheck.violations, serverCheck.violations.join("\n")).toEqual(
      [],
    );

    const clientCheck = collectUnboundedFetchAndBodyReadViolations(
      GOOGLE_DRIVE_PATH,
      driveSource,
      {
        timeoutWrapperName: "runWithBrokerTimeout",
        fetchCalleeNames: new Set(["fetchImpl"]),
        scopedFunctionNames: new Set([
          "requestBrokerToken",
          "postBrokerRevoke",
          "restoreSession",
          "connect",
          "disconnect",
        ]),
        bodyReadHelperNames: new Set(["parseJsonBody"]),
        bodyReadMethods: new Set(["json", "text"]),
        checkFetchFileWide: false,
      },
    );
    expect(clientCheck.checkedFetches).toBeGreaterThanOrEqual(2);
    expect(clientCheck.violations, clientCheck.violations.join("\n")).toEqual(
      [],
    );
  });

  it("never uses Math.random in auth or storage provider modules (#45)", () => {
    const files = [
      ...collectSourceFiles(join(SRC_DIR, "lib", "storageProviders")),
      ...collectSourceFiles(SERVER_DIR),
      ...collectSourceFiles(API_DIR),
    ];
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) {
      expect(
        readFileSync(file, "utf8"),
        `Math.random found in ${file}; use Web Crypto (crypto.randomUUID / crypto.getRandomValues) instead`,
      ).not.toMatch(/\bMath\.random\b/);
    }
  });
});

describe("auto-sync baseline and reset-session boundaries (#19 reflect)", () => {
  const USE_STORAGE_SYNC_PATH = join(SRC_DIR, "hooks", "useStorageSync.ts");

  function isMemberRef(
    node: unknown,
    objectName: string,
    propertyName: string,
  ): boolean {
    if (node === null || typeof node !== "object") {
      return false;
    }
    const record = node as Record<string, unknown>;
    if (record.type !== "MemberExpression" || record.computed !== false) {
      return false;
    }
    const obj = record.object as Record<string, unknown> | undefined;
    const prop = record.property as Record<string, unknown> | undefined;
    return (
      obj?.type === "Identifier" &&
      obj.name === objectName &&
      prop?.type === "Identifier" &&
      prop.name === propertyName
    );
  }

  function subtreeHasIdentifier(node: unknown, targetName: string): boolean {
    if (node === null || typeof node !== "object") {
      return false;
    }
    if (Array.isArray(node)) {
      return node.some((item) => subtreeHasIdentifier(item, targetName));
    }
    const record = node as Record<string, unknown>;
    if (record.type === "Identifier" && record.name === targetName) {
      return true;
    }
    return Object.values(record).some((value) =>
      subtreeHasIdentifier(value, targetName),
    );
  }

  function collectDeferredSnapshotViolations(
    filename: string,
    rawSource: string,
  ): string[] {
    const { program, errors } = parseSync(filename, rawSource);
    if (errors.length > 0) {
      throw new Error(
        `Failed to parse ${filename} for snapshot baseline check: ${errors[0]?.message ?? "unknown parse error"}`,
      );
    }
    const violations: string[] = [];

    const visit = (node: unknown, inEffectCallback: boolean): void => {
      if (node === null || typeof node !== "object") {
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) {
          visit(item, inEffectCallback);
        }
        return;
      }
      const record = node as Record<string, unknown>;
      if (
        record.type === "Identifier" &&
        record.name === "snapshotPendingRef"
      ) {
        violations.push(
          `${filename}: deferred snapshotPendingRef is forbidden; record the exact imported/merged JSON synchronously`,
        );
      }
      if (record.type === "CallExpression") {
        const callee = record.callee as Record<string, unknown> | undefined;
        const args = Array.isArray(record.arguments) ? record.arguments : [];
        if (callee?.type === "Identifier" && callee.name === "useEffect") {
          visit(callee, inEffectCallback);
          if (args[0] !== undefined) {
            visit(args[0], true);
          }
          for (const extraArg of args.slice(1)) {
            visit(extraArg, inEffectCallback);
          }
          return;
        }
      }
      if (
        record.type === "AssignmentExpression" &&
        isMemberRef(record.left, "snapshotRef", "current")
      ) {
        const right = record.right as Record<string, unknown> | undefined;
        const isNullLiteral = right?.type === "Literal" && right.value === null;
        if (inEffectCallback && !isNullLiteral) {
          violations.push(
            `${filename}: snapshotRef.current must not be assigned a non-null baseline inside useEffect`,
          );
        } else if (
          right?.type === "CallExpression" &&
          isMemberRef(right.callee, "exportJsonRef", "current")
        ) {
          violations.push(
            `${filename}: snapshotRef.current must not read live exportJsonRef.current() directly`,
          );
        }
      }
      for (const value of Object.values(record)) {
        visit(value, inEffectCallback);
      }
    };

    visit(program, false);
    return violations;
  }

  function collectUnguardedTimerViolations(
    filename: string,
    rawSource: string,
  ): { readonly violations: string[]; readonly checkedTimers: number } {
    const { program, errors } = parseSync(filename, rawSource);
    if (errors.length > 0) {
      throw new Error(
        `Failed to parse ${filename} for timer reset-session check: ${errors[0]?.message ?? "unknown parse error"}`,
      );
    }
    const violations: string[] = [];
    let checkedTimers = 0;

    const visit = (node: unknown): void => {
      if (node === null || typeof node !== "object") {
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) {
          visit(item);
        }
        return;
      }
      const record = node as Record<string, unknown>;
      if (record.type === "CallExpression") {
        const callee = record.callee as Record<string, unknown> | undefined;
        const isSetTimeout =
          (callee?.type === "Identifier" && callee.name === "setTimeout") ||
          isMemberRef(callee, "window", "setTimeout");
        if (isSetTimeout) {
          checkedTimers += 1;
          const args = Array.isArray(record.arguments) ? record.arguments : [];
          const callback = args[0];
          if (
            !subtreeHasIdentifier(callback, "readResetGeneration") ||
            !subtreeHasIdentifier(callback, "sessionResetGenerationRef")
          ) {
            violations.push(
              `${filename}: setTimeout callback must verify readResetGeneration() against sessionResetGenerationRef`,
            );
          }
        }
      }
      for (const value of Object.values(record)) {
        visit(value);
      }
    };

    visit(program);
    return { violations, checkedTimers };
  }

  it("keeps snapshotRef.current baseline writes synchronous and never captures live exportJson inside a useEffect (#19 reflect)", () => {
    expect(
      collectDeferredSnapshotViolations(
        USE_STORAGE_SYNC_PATH,
        [
          "const snapshotPendingRef = useRef(false);",
          "useEffect(() => {",
          "  snapshotRef.current = exportJsonRef.current();",
          "  snapshotRef.current = null;",
          "});",
          "function save() {",
          "  snapshotRef.current = exportJsonRef.current();",
          "  snapshotRef.current = nextSnapshotJson;",
          "}",
        ].join("\n"),
      ),
    ).toEqual([
      `${USE_STORAGE_SYNC_PATH}: deferred snapshotPendingRef is forbidden; record the exact imported/merged JSON synchronously`,
      `${USE_STORAGE_SYNC_PATH}: snapshotRef.current must not be assigned a non-null baseline inside useEffect`,
      `${USE_STORAGE_SYNC_PATH}: snapshotRef.current must not read live exportJsonRef.current() directly`,
    ]);

    const source = readFileSync(USE_STORAGE_SYNC_PATH, "utf8");
    const violations = collectDeferredSnapshotViolations(
      USE_STORAGE_SYNC_PATH,
      source,
    );
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("guards every setTimeout callback and cross-tab storage listener in useStorageSync against sessionResetGenerationRef (#19 reflect)", () => {
    expect(
      collectUnguardedTimerViolations(
        USE_STORAGE_SYNC_PATH,
        [
          "const scheduledResetGen = readResetGeneration();",
          "window.setTimeout(() => {",
          "  if (readResetGeneration() !== scheduledResetGen) return;",
          "}, 100);",
          "window.setTimeout(() => {",
          "  if (readResetGeneration() !== sessionResetGenerationRef.current) return;",
          "}, 100);",
        ].join("\n"),
      ),
    ).toEqual({
      violations: [
        `${USE_STORAGE_SYNC_PATH}: setTimeout callback must verify readResetGeneration() against sessionResetGenerationRef`,
      ],
      checkedTimers: 2,
    });

    const source = readFileSync(USE_STORAGE_SYNC_PATH, "utf8");
    const timerCheck = collectUnguardedTimerViolations(
      USE_STORAGE_SYNC_PATH,
      source,
    );
    expect(timerCheck.checkedTimers).toBeGreaterThanOrEqual(1);
    expect(timerCheck.violations, timerCheck.violations.join("\n")).toEqual([]);
    expect(source).toMatch(/addEventListener\(\s*["']storage["']/);
    expect(source).toContain("RESET_GENERATION_KEY");
    expect(source).toContain("invalidateSessionForReset");
  });
});

describe("profile preview IO-purity boundaries (#220)", () => {
  const PREVIEW_FILES = [
    join(SRC_DIR, "lib", "profilePreview.ts"),
    join(SRC_DIR, "components", "preview", "ProfilePreviewDialog.tsx"),
    join(SRC_DIR, "components", "preview", "PreviewCapsuleGrid.tsx"),
    join(SRC_DIR, "components", "preview", "PreviewImpactPanel.tsx"),
  ];
  // ADR 0009: the preview plans read-only; browser IO stays behind the entry
  // views and their existing store/sync seams.
  const BROWSER_IO_DETECTOR =
    /\b(localStorage|sessionStorage)\b|\bwindow\.|\bdocument\.|\bnavigator\b/;
  const FORBIDDEN_IMPORT_SPECIFIERS = [
    "@/lib/storage",
    "@/hooks/useWardrobeStore",
    "@/hooks/useStorageSync",
    "@/lib/storageProviders",
  ];
  // Issue #220 (review): forbidden modules are matched on RESOLVED absolute
  // paths, not raw specifier strings — a relative "../../lib/storage" or a
  // provider submodule reaches the same module as the canonical alias.
  const FORBIDDEN_MODULE_TARGETS = FORBIDDEN_IMPORT_SPECIFIERS.map(
    (specifier) => join(SRC_DIR, specifier.slice(2)),
  );
  // Static `from`, dynamic import(), and side-effect import forms.
  const IMPORT_SPECIFIER_DETECTOR =
    /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

  function collectImportSpecifiers(source: string): string[] {
    return Array.from(source.matchAll(IMPORT_SPECIFIER_DETECTOR)).map(
      (match) => match[1] ?? "",
    );
  }

  function resolvesToForbiddenModule(
    fromFile: string,
    specifier: string,
  ): boolean {
    const target = resolveSrcImportTarget(fromFile, specifier);
    if (target === null) {
      return false;
    }
    return FORBIDDEN_MODULE_TARGETS.some(
      (base) =>
        target === base ||
        target.startsWith(`${base}.`) ||
        target.startsWith(`${base}/`),
    );
  }

  it("the swept preview seam files exist", () => {
    for (const file of PREVIEW_FILES) {
      expect(existsSync(file), `missing preview seam file ${file}`).toBe(true);
    }
  });

  it("keeps the preview seam sources free of browser IO references", () => {
    // Positive control: proves the detector is non-vacuous.
    expect(BROWSER_IO_DETECTOR.test("const raw = window.localStorage;")).toBe(
      true,
    );
    expect(BROWSER_IO_DETECTOR.test("document.cookie")).toBe(true);
    expect(BROWSER_IO_DETECTOR.test("navigator.clipboard")).toBe(true);

    for (const file of PREVIEW_FILES) {
      const source = readFileSync(file, "utf8");
      expect(
        source,
        `browser IO reference found in ${file}; the ephemeral preview must stay IO-pure (issue #220)`,
      ).not.toMatch(BROWSER_IO_DETECTOR);
    }
  });

  it("keeps the preview seam from importing storage, store, sync, or provider modules", () => {
    // Positive controls: each forbidden specifier is matched exactly (and
    // "@/lib/storage" never swallows "@/lib/storageProviders").
    for (const specifier of FORBIDDEN_IMPORT_SPECIFIERS) {
      const probe = `import { x } from "${specifier}";`;
      expect(collectImportSpecifiers(probe)).toContain(specifier);
    }
    expect(
      collectImportSpecifiers('import { x } from "@/lib/storageProviders";'),
    ).not.toContain("@/lib/storage");

    // Positive controls for resolved-equivalent forms: relative paths and
    // provider submodules resolve onto forbidden modules even though their
    // specifier strings differ from the canonical aliases.
    expect(
      resolvesToForbiddenModule(
        join(SRC_DIR, "components", "preview", "ProfilePreviewDialog.tsx"),
        "../../lib/storage",
      ),
    ).toBe(true);
    expect(
      resolvesToForbiddenModule(
        join(SRC_DIR, "lib", "profilePreview.ts"),
        "./storageProviders/googleDrive",
      ),
    ).toBe(true);
    expect(
      resolvesToForbiddenModule(
        join(SRC_DIR, "lib", "profilePreview.ts"),
        "../types/wardrobe",
      ),
    ).toBe(false);
    expect(
      resolvesToForbiddenModule(
        join(SRC_DIR, "lib", "profilePreview.ts"),
        "react",
      ),
    ).toBe(false);

    for (const file of PREVIEW_FILES) {
      const specifiers = collectImportSpecifiers(readFileSync(file, "utf8"));
      for (const forbidden of FORBIDDEN_IMPORT_SPECIFIERS) {
        expect(
          specifiers,
          `${file} imports "${forbidden}"; the preview must receive state and persistence only through its entry props (issue #220)`,
        ).not.toContain(forbidden);
      }
      for (const specifier of specifiers) {
        expect(
          resolvesToForbiddenModule(file, specifier),
          `${file} imports "${specifier}", which resolves onto a forbidden storage/store/sync module; the preview must receive state and persistence only through its entry props (issue #220)`,
        ).toBe(false);
      }
    }
  });

  it("ProfilePreviewDialog is imported by exactly the two entry views", () => {
    const importerPaths: string[] = [];
    for (const file of collectSourceFiles(SRC_DIR)) {
      const specifiers = collectImportSpecifiers(readFileSync(file, "utf8"));
      if (
        specifiers.some(
          (specifier) =>
            specifier.endsWith("/ProfilePreviewDialog") ||
            specifier === "ProfilePreviewDialog",
        )
      ) {
        importerPaths.push(file);
      }
    }
    expect(
      importerPaths.sort(),
      "the preview shell must stay reachable only through the two entry views (issue #220)",
    ).toEqual([
      join(SRC_DIR, "components", "OnboardingView.tsx"),
      join(SRC_DIR, "components", "ReferenceView.tsx"),
    ]);
  });
});
