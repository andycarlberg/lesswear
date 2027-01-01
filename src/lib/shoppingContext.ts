import { LEATHER_LABEL } from "@/data/paletteRecommenderOptions";
import {
  CLIMATE_OPTION_BY_VALUE,
  DRESS_TIER_LABEL_BY_TIER,
  TIER_COVERAGE_OPTION_BY_VALUE,
} from "@/data/routineOptions";
import { getCategorySize } from "@/lib/categorySizing";
import { normalizeHex } from "@/lib/color";
import { resolveColorBoundarySwatches } from "@/lib/colorBoundaries";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
  PALETTE_HARMONY_OPTIONS,
  PALETTE_VIBRANCY_OPTIONS,
} from "@/lib/paletteTuning";
import {
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  findReductionLineage,
  getGarmentFinishLabel,
  getStarterTemplateForGarment,
  hasActiveRoutineTier,
  resolvePalette,
  resolveRecordedFallbackLineage,
} from "@/lib/seeding";
import {
  isLegacySeededNote,
  resolveColorRackCue,
  resolveColorRetailNames,
  resolveGarmentGuide,
  resolveRetailReductionNote,
} from "@/lib/shoppingGuide";
import {
  getMetalToneGuidance,
  getWardrobeTrackLabel,
} from "@/lib/wardrobeTracks";
import {
  type AppState,
  type ColorPalette,
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  GARMENT_LABEL_BY_TYPE,
  type GarmentType,
  type MaterialFinish,
  type ReferenceProfile,
  type RoutineCoverage,
  SIZABLE_CATEGORIES,
  SOCK_GARMENT_TYPES,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

export const SHOPPING_BRIEF_MATCH_NOTE =
  "Undertone and mutedness matter most — a shade lighter or darker still works on everyday basics. White-background photos often read lighter than the real garment; check the color label and fabric close-up.";

/**
 * Continuation lines for a multiline bullet value, normalized so Markdown
 * list structure survives: CRLF folded to LF, line ends trimmed, blank
 * interior lines dropped (a blank line would terminate the list item), and
 * each remaining line indented under the parent bullet. `linePrefix` turns
 * the lines into nested sub-bullets ("- ") so renderers keep the breaks
 * instead of collapsing them into one paragraph.
 */
function indentContinuationLines(rawValue: string, linePrefix = ""): string {
  return rawValue
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .map((line) => `  ${linePrefix}${line}`)
    .join("\n");
}

function formatRuleBullet(label: string, rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  if (!trimmed.includes("\n")) {
    return `- **${label}:** ${trimmed}`;
  }

  return `- **${label}:**\n${indentContinuationLines(trimmed)}`;
}

/** Appends user notes to a bullet: inline for single-line, nested sub-bullets for multiline. */
function formatNotesSegment(trimmedNotes: string): string {
  if (!trimmedNotes.includes("\n")) {
    return ` · Notes: ${trimmedNotes}`;
  }
  return ` · Notes:\n${indentContinuationLines(trimmedNotes, "- ")}`;
}

/** Standalone-bullet form of the notes segment; null omits the bullet entirely. */
function formatNotesBullet(trimmedNotes: string): string | null {
  if (trimmedNotes === "") {
    return null;
  }
  if (!trimmedNotes.includes("\n")) {
    return `- **Notes:** ${trimmedNotes}`;
  }
  return `- **Notes:**\n${indentContinuationLines(trimmedNotes, "- ")}`;
}

const SOCK_GARMENT_TYPE_SET: ReadonlySet<string> = new Set(SOCK_GARMENT_TYPES);

/**
 * True when the item's color is a real shopping requirement. No-show color
 * is flexible by design (mintSockItem populates the shade only for swatch
 * rendering), so the placeholder shade never presents as a shopping
 * requirement — UNLESS the user explicitly picked the color (colorEdited),
 * in which case their chosen shade is a real requirement.
 */
function isUserPickedColor(item: WardrobeItem): boolean {
  return item.garmentType !== "no-show-socks" || item.colorEdited === true;
}

/**
 * Returns user-authored notes, dropping unmodified legacy seeded template
 * notes the same way for clothing and socks: a notesEdited flag or any
 * non-template text marks real user content.
 */
function resolveUserNotes(item: WardrobeItem, track: WardrobeTrack): string {
  return item.notesEdited !== true &&
    isLegacySeededNote(item.garmentType, item.notes, track, item.colorName)
    ? ""
    : item.notes.trim();
}

/**
 * Silhouette label words that never appear in common item titles: the
 * crewneck-tee label "T-Shirt" shares no word with seeded/standard
 * "... Crewneck Tee" titles, so an explicit alias keeps them covered.
 */
const SILHOUETTE_ALIAS_WORDS_BY_TYPE: Partial<
  Record<GarmentType, readonly string[]>
> = {
  "crewneck-tee": ["tee"],
};

/**
 * Returns GARMENT_LABEL_BY_TYPE for the item only when its title shares no
 * word with the garment label, the track's starter titleSuffix, or the
 * type's alias words — i.e. when the user renamed the item and dropped
 * every recognizable silhouette word an AI shopping agent would need.
 */
function resolveSilhouetteLabel(
  item: WardrobeItem,
  track: WardrobeTrack,
): string | null {
  const label = GARMENT_LABEL_BY_TYPE[item.garmentType];
  const titleWords = new Set(
    item.title
      .toLowerCase()
      .split(/\s+/)
      .filter((word) => word.length > 0),
  );
  const candidates = [
    label,
    getStarterTemplateForGarment(item.garmentType, track)?.titleSuffix,
    ...(SILHOUETTE_ALIAS_WORDS_BY_TYPE[item.garmentType] ?? []),
  ];
  for (const candidate of candidates) {
    if (candidate === undefined) {
      continue;
    }
    for (const word of candidate.toLowerCase().split(/\s+/)) {
      if (word.length > 0 && titleWords.has(word)) {
        return null;
      }
    }
  }
  return label;
}

function titleCaseWords(value: string): string {
  return value
    .split(" ")
    .map((word) =>
      word === "" ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");
}

/** Formats active (non-"never") dress-tier coverages in canonical tier order. */
function formatWearMix(coverage: RoutineCoverage): string {
  return DRESS_TIERS.filter((tier) => coverage[tier] !== "never")
    .map(
      (tier) =>
        `${DRESS_TIER_LABEL_BY_TIER[tier]} ${
          TIER_COVERAGE_OPTION_BY_VALUE[coverage[tier]].label
        }`,
    )
    .join(" · ");
}

/**
 * Sock items represent a homogeneous group of pairs, so the shopping list
 * surfaces the owned-vs-target pair gap plus the seeded guidance (height,
 * weave, cushion, and silicone-grip specs are directly actionable when
 * shopping). Color rides along unless it is a suppressed no-show placeholder
 * shade; user notes render like clothing notes. Sock groups never merge, so
 * same-title groups in different seasons or colors (user-renamed titles drop
 * the color prefix) keep distinct bullets. The storage validator guarantees
 * integer counts on every sock item (ownedCount < targetCount for Need); a
 * missing count means corrupt in-memory state and should fail loudly rather
 * than render NaN.
 */
function formatSockPairGapPhrase(item: WardrobeItem): string {
  if (item.ownedCount === undefined || item.targetCount === undefined) {
    throw new Error(`Sock item "${item.id}" is missing owned/target counts`);
  }
  const gap = item.targetCount - item.ownedCount;
  const pairNoun = gap === 1 ? "pair" : "pairs";
  return `buy ${gap} more ${pairNoun} (${item.ownedCount} owned / ${item.targetCount} target)`;
}

function formatSockPairGapLine(
  item: WardrobeItem,
  countSuffix: string,
  track: WardrobeTrack,
): string {
  const pairGapPhrase = formatSockPairGapPhrase(item);
  const silhouette = resolveSilhouetteLabel(item, track);
  const segmentParts = [
    ...(silhouette === null ? [] : [silhouette]),
    ...(isUserPickedColor(item) ? [item.colorName] : []),
    item.season,
  ];
  const guide = resolveGarmentGuide(item.garmentType, item.colorName);
  const trimmedNotes = resolveUserNotes(item, track);
  let line = `- **${item.title}${countSuffix}** (${segmentParts.join(" · ")}) — ${pairGapPhrase}`;
  if (guide !== null) {
    line += ` · ${guide}`;
  }
  if (trimmedNotes !== "") {
    line += formatNotesSegment(trimmedNotes);
  }
  return line;
}

function formatShoppingItem(
  item: WardrobeItem,
  countSuffix = "",
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
  palette?: ColorPalette,
): string {
  if (SOCK_GARMENT_TYPE_SET.has(item.garmentType)) {
    return formatSockPairGapLine(item, countSuffix, track);
  }
  const silhouette = resolveSilhouetteLabel(item, track);
  const reductionNote =
    palette !== undefined
      ? resolveRetailReductionNote(
          item.colorHex,
          item.colorName,
          item.garmentType,
          track,
          palette,
          item.finish,
          { colorFallbackFrom: item.colorFallbackFrom },
        )
      : null;
  const colorLabel =
    reductionNote?.kind === "reduced-stand-in"
      ? `${item.colorName} (retail stand-in for ${reductionNote.sourceColorName})`
      : item.colorName;
  const metadataSegment =
    item.finish !== undefined
      ? `${colorLabel} · ${getGarmentFinishLabel(item.garmentType, item.finish)} · ${item.season}`
      : `${colorLabel} · ${item.season}`;
  const base = `- **${item.title}${countSuffix}** (${item.category}${silhouette === null ? "" : ` · ${silhouette}`}) — ${metadataSegment}`;
  const garmentGuide = resolveGarmentGuide(
    item.garmentType,
    item.colorName,
    track,
    item.finish,
  );
  const trimmedNotes = resolveUserNotes(item, track);

  if (garmentGuide === null && trimmedNotes === "") {
    return base;
  }
  if (garmentGuide === null) {
    // No guide: notes take the guide slot after a bare em-dash.
    return trimmedNotes.includes("\n")
      ? `${base} —\n${indentContinuationLines(trimmedNotes, "- ")}`
      : `${base} — ${trimmedNotes}`;
  }
  if (trimmedNotes === "") {
    return `${base} — ${garmentGuide}`;
  }
  return `${base} — ${garmentGuide}${formatNotesSegment(trimmedNotes)}`;
}

/**
 * Renders a Need/Upgrade list, merging duplicate-title bullets: when a title
 * occurs N > 1 times and every grouped item renders an identical base bullet
 * (same category, colorName, season, garment guide, and user notes), the group
 * collapses into a single `- **<title> ×N**` bullet in first-appearance order
 * (audit P2-6). Titles whose bullets differ stay unmerged; header counts stay raw.
 */
function formatShoppingItems(
  items: readonly WardrobeItem[],
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
  palette?: ColorPalette,
): string[] {
  // Sock groups never merge and live in their own key namespace: two groups
  // can share title, color label, season, and counts while differing in
  // shade (hex) — an ×N collapse would fold two real purchases into one
  // line, and hexes must stay out of the copy. Clothing keeps the existing
  // duplicate-title deduplication; the \u0000 prefixes keep a hostile
  // clothing title from colliding with a sock's map key.
  const groupsByTitle = new Map<string, WardrobeItem[]>();
  for (const item of items) {
    if (SOCK_GARMENT_TYPE_SET.has(item.garmentType)) {
      groupsByTitle.set(`sock\u0000${item.id}`, [item]);
      continue;
    }
    const groupKey = `clothing\u0000${item.title}\u0000${item.finish ?? ""}`;
    const group = groupsByTitle.get(groupKey);
    if (group === undefined) {
      groupsByTitle.set(groupKey, [item]);
    } else {
      group.push(item);
    }
  }

  const lines: string[] = [];
  for (const group of groupsByTitle.values()) {
    const first = group[0];
    if (first === undefined) {
      continue;
    }
    if (SOCK_GARMENT_TYPE_SET.has(first.garmentType)) {
      // One bullet per sock group — see the namespace comment above.
      lines.push(formatShoppingItem(first, "", track, palette));
      continue;
    }
    if (group.length === 1) {
      lines.push(formatShoppingItem(first, "", track, palette));
      continue;
    }
    const renderedBullets = group.map((item) =>
      formatShoppingItem(item, "", track, palette),
    );
    const firstBullet = renderedBullets[0];
    if (
      firstBullet !== undefined &&
      renderedBullets.every((bullet) => bullet === firstBullet)
    ) {
      lines.push(
        formatShoppingItem(first, ` ×${group.length}`, track, palette),
      );
    } else {
      lines.push(...renderedBullets);
    }
  }
  return lines;
}

/** Non-default vibrancy/harmony mood labels in vibrancy-then-harmony order. */
function resolvePaletteTuningLabels(profile: ReferenceProfile): string[] {
  const tuningLabels: string[] = [];
  if (
    profile.paletteVibrancy !== undefined &&
    profile.paletteVibrancy !== DEFAULT_PALETTE_VIBRANCY
  ) {
    const vibrancyLabel = PALETTE_VIBRANCY_OPTIONS.find(
      (option) => option.value === profile.paletteVibrancy,
    )?.label;
    if (vibrancyLabel) {
      tuningLabels.push(vibrancyLabel);
    }
  }
  if (
    profile.paletteHarmony !== undefined &&
    profile.paletteHarmony !== DEFAULT_PALETTE_HARMONY
  ) {
    const harmonyLabel = PALETTE_HARMONY_OPTIONS.find(
      (option) => option.value === profile.paletteHarmony,
    )?.label;
    if (harmonyLabel) {
      tuningLabels.push(harmonyLabel);
    }
  }
  return tuningLabels;
}

/** Shared palette guardrail bullets emitted after color lists in both Markdown exports. */
function buildPaletteGuardrailTailBullets(palette: ColorPalette): string[] {
  return [
    `- **Avoid:** ${palette.avoid.map((entry) => entry.label).join(", ")}`,
    ...(palette.contrastCautions.length > 0
      ? [
          `- **Use with Care:** ${palette.contrastCautions.map((entry) => entry.label).join(", ")}`,
        ]
      : []),
    `- **Metal Tone:** ${getMetalToneGuidance(
      palette.characteristics.temperature,
    )}`,
    `- **Leather Tone:** ${titleCaseWords(
      LEATHER_LABEL[palette.characteristics.leatherTone],
    )}`,
  ];
}

export function buildShoppingContextMarkdown(state: AppState): string {
  const track = state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const palette = resolvePalette(
    state.profile.activePaletteId,
    state.profile.colorAppetite,
    {
      vibrancy: state.profile.paletteVibrancy,
      harmony: state.profile.paletteHarmony,
    },
    track,
  );
  const tuningLabels = resolvePaletteTuningLabels(state.profile);
  const routine = state.profile.starterRoutine;
  const needItems = state.items.filter((item) => item.status === "Need");
  const upgradeItems = state.items.filter((item) => item.status === "Upgrade");

  // Rack cues: palette swatches keep a single generic cue line; off-palette
  // and reduced shopping-list colors (Need then Upgrade) group distinct
  // material-domain cues by garment label so matching color names never
  // overwrite each other regardless of item order. Owned-only colors never
  // enter either map.
  const paletteCueByName = new Map<string, string>();
  for (const swatch of palette.swatches) {
    const cue = resolveColorRackCue(swatch.hex, swatch.name);
    if (cue !== null) {
      paletteCueByName.set(swatch.name, cue);
    }
  }
  const itemCuesByColor = new Map<string, Map<string, Set<string>>>();
  const recordItemCue = (
    colorName: string,
    cue: string,
    garmentType: GarmentType,
    finish?: MaterialFinish,
  ) => {
    const paletteCue = paletteCueByName.get(colorName);
    if (
      paletteCue !== undefined &&
      (finish === undefined || cue === paletteCue)
    ) {
      return;
    }
    const garmentLabel = GARMENT_LABEL_BY_TYPE[garmentType];
    const qualifier =
      finish !== undefined
        ? `${garmentLabel} · ${getGarmentFinishLabel(garmentType, finish)}`
        : garmentLabel;
    let cueMap = itemCuesByColor.get(colorName);
    if (cueMap === undefined) {
      cueMap = new Map<string, Set<string>>();
      itemCuesByColor.set(colorName, cueMap);
    }
    let labels = cueMap.get(cue);
    if (labels === undefined) {
      labels = new Set<string>();
      cueMap.set(cue, labels);
    }
    labels.add(qualifier);
  };
  for (const item of [...needItems, ...upgradeItems]) {
    if (!isUserPickedColor(item)) {
      continue;
    }
    const cue = resolveColorRackCue(
      item.colorHex,
      item.colorName,
      item.garmentType,
      track,
      undefined,
      item.finish,
    );
    if (cue !== null) {
      recordItemCue(item.colorName, cue, item.garmentType, item.finish);
    }
    if (!SOCK_GARMENT_TYPE_SET.has(item.garmentType)) {
      // Issue #228: recorded fallback provenance validates on read and only
      // fills in when the projection lineage already missed — unprovenanced
      // items behave byte-identically.
      const lineage =
        findReductionLineage(item.colorHex, item.garmentType, track, palette) ??
        (item.colorFallbackFrom !== undefined
          ? resolveRecordedFallbackLineage(
              item.colorFallbackFrom,
              item.colorHex,
              item.garmentType,
              track,
              palette,
            )
          : null);
      if (lineage !== null) {
        const targetCue =
          item.finish !== undefined
            ? (resolveColorRackCue(
                lineage.targetSwatch.hex,
                lineage.targetSwatch.name,
                item.garmentType,
                track,
                lineage.reducedFrom,
                item.finish,
              ) ??
              lineage.cueOverride ??
              null)
            : (lineage.cueOverride ??
              resolveColorRackCue(
                lineage.targetSwatch.hex,
                lineage.targetSwatch.name,
                item.garmentType,
                track,
                lineage.reducedFrom,
              ));
        if (targetCue !== null) {
          recordItemCue(
            lineage.targetSwatch.name,
            targetCue,
            item.garmentType,
            item.finish,
          );
        }
      }
    }
  }
  const rackMatchLines: string[] = [
    ...[...paletteCueByName].map(([name, cue]) => `- **${name}:** ${cue}`),
  ];
  for (const [colorName, cueMap] of itemCuesByColor) {
    if (cueMap.size === 1 && !paletteCueByName.has(colorName)) {
      const onlyCue = [...cueMap.keys()][0];
      if (onlyCue !== undefined) {
        rackMatchLines.push(`- **${colorName}:** ${onlyCue}`);
      }
      continue;
    }
    const qualifiedEntries = [...cueMap.entries()]
      .map(([cue, labelSet]) => ({
        cue,
        labelText: [...labelSet].sort((a, b) => a.localeCompare(b)).join(", "),
      }))
      .sort((a, b) => a.labelText.localeCompare(b.labelText));
    for (const entry of qualifiedEntries) {
      rackMatchLines.push(
        `- **${colorName} (${entry.labelText}):** ${entry.cue}`,
      );
    }
  }

  const profileBullets = [
    `- **Wardrobe Track:** ${getWardrobeTrackLabel(track)}`,
    ...(routine === undefined
      ? []
      : [
          `- **Climate:** ${CLIMATE_OPTION_BY_VALUE[routine.climate].label}`,
          ...(hasActiveRoutineTier(routine)
            ? [`- **Wear Mix:** ${formatWearMix(routine.coverage)}`]
            : []),
        ]),
  ];

  const sections: string[] = [
    "# Lesswear Shopping Context",
    ["## Wardrobe Profile", ...profileBullets].join("\n"),
    [
      `## Active Palette: ${palette.name} (${palette.subtitle})`,
      ...(tuningLabels.length > 0
        ? [`- **Color Feel:** ${tuningLabels.join(" · ")}`]
        : []),
      `- **Anchors:** ${palette.anchors.join(", ")}`,
      `- **Tops & Layers:** ${palette.topsAndLayers.join(", ")}`,
      `- **Accents:** ${palette.accents.join(", ")}`,
      ...buildPaletteGuardrailTailBullets(palette),
      ...(rackMatchLines.length > 0
        ? ["", "### Rack-Match Guide", ...rackMatchLines]
        : []),
    ].join("\n"),
  ];

  const categorySizeBullets = SIZABLE_CATEGORIES.map((category) => {
    const savedSize = getCategorySize(state.profile.categorySizes, category);
    return savedSize === null
      ? null
      : formatRuleBullet(`${category} Size`, savedSize);
  });

  const ruleBullets = [
    ...categorySizeBullets,
    formatRuleBullet("Sizing", state.profile.sizingNotes),
    formatRuleBullet("Personal Style Rules", state.profile.customRules),
  ].filter((line): line is string => line !== null);

  if (ruleBullets.length > 0) {
    sections.push(["## Sizing & Rules", ...ruleBullets].join("\n"));
  }

  if (needItems.length === 0 && upgradeItems.length === 0) {
    sections.push(
      "## Shopping List\nNo items currently marked Need or Upgrade.",
    );
  } else {
    const listLines: string[] = ["## Shopping List"];
    if (needItems.length > 0) {
      listLines.push(
        `### Need (${needItems.length})`,
        ...formatShoppingItems(needItems, track, palette),
      );
    }
    if (upgradeItems.length > 0) {
      listLines.push(
        `### Upgrade (${upgradeItems.length})`,
        ...formatShoppingItems(upgradeItems, track, palette),
      );
    }
    sections.push(listLines.join("\n"));
  }

  return sections.join("\n\n");
}

/**
 * Issue #187: single-item shopping brief — one garment's buy sheet sharing
 * the list export's palette/rule guardrails (reusing the same helpers, so
 * the two surfaces can't drift). Hexes never render; Need sock groups put
 * their pair gap in the Status bullet via the shared phrase helper.
 */
export function buildItemShoppingContextMarkdown(
  item: WardrobeItem,
  profile: ReferenceProfile,
): string {
  const track = profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const palette = resolvePalette(
    profile.activePaletteId,
    profile.colorAppetite,
    {
      vibrancy: profile.paletteVibrancy,
      harmony: profile.paletteHarmony,
    },
    track,
  );
  const tuningLabels = resolvePaletteTuningLabels(profile);
  const routine = profile.starterRoutine;
  const briefTitle =
    item.title.trim() || GARMENT_LABEL_BY_TYPE[item.garmentType];

  const itemBullets: string[] = [
    SOCK_GARMENT_TYPE_SET.has(item.garmentType) && item.status === "Need"
      ? `- **Status:** Need — ${formatSockPairGapPhrase(item)}`
      : `- **Status:** ${item.status}`,
    // Always the full garment label: a brief is read without title context,
    // so silhouette-inference (resolveSilhouetteLabel) would be lossy here.
    `- **Type:** ${item.category} · ${GARMENT_LABEL_BY_TYPE[item.garmentType]}`,
    ...(item.finish !== undefined
      ? [
          `- **Material:** ${getGarmentFinishLabel(item.garmentType, item.finish)}`,
        ]
      : []),
  ];
  // Issue #228: recorded fallback provenance validates on read and only
  // fills in when the projection lineage already missed — unprovenanced
  // items behave byte-identically.
  const lineage =
    findReductionLineage(item.colorHex, item.garmentType, track, palette) ??
    (item.colorFallbackFrom !== undefined
      ? resolveRecordedFallbackLineage(
          item.colorFallbackFrom,
          item.colorHex,
          item.garmentType,
          track,
          palette,
        )
      : null);
  const reductionNote = resolveRetailReductionNote(
    item.colorHex,
    item.colorName,
    item.garmentType,
    track,
    palette,
    item.finish,
    { colorFallbackFrom: item.colorFallbackFrom },
  );
  if (isUserPickedColor(item) && item.colorName.trim() !== "") {
    const trimmedColorName = item.colorName.trim();
    const cue = resolveColorRackCue(
      item.colorHex,
      item.colorName,
      item.garmentType,
      track,
      lineage?.reducedFrom,
      item.finish,
    );
    const colorValue =
      reductionNote?.kind === "reduced-stand-in"
        ? `${trimmedColorName} (retail stand-in for ${reductionNote.sourceColorName})`
        : trimmedColorName;
    itemBullets.push(
      cue === null
        ? `- **Color:** ${colorValue}`
        : `- **Color:** ${colorValue} — ${cue}`,
    );
    const retailNames = resolveColorRetailNames(item.colorHex, item.colorName);
    if (retailNames !== null) {
      itemBullets.push(`- **Retail Names:** ${retailNames.join(", ")}`);
    }
    itemBullets.push(`- **Match Note:** ${SHOPPING_BRIEF_MATCH_NOTE}`);
    const catalogSwatchId = CATALOG_SWATCH_ID_BY_HEX.get(
      normalizeHex(item.colorHex),
    );
    const catalogSwatch =
      catalogSwatchId !== undefined
        ? CATALOG_SWATCH_BY_ID.get(catalogSwatchId)
        : undefined;
    const boundaryChips = resolveColorBoundarySwatches(
      item.colorHex,
      palette,
      catalogSwatch,
      {
        garmentType: item.garmentType,
        track,
        ...(item.finish !== undefined ? { finish: item.finish } : {}),
      },
    );
    const cautionChip = boundaryChips.find(
      (chip) => chip.severity === "caution" && chip.fallbackCue !== undefined,
    );
    const hasWhiteStoreTip =
      reductionNote?.kind === "niche-alternative" &&
      reductionNote.targetColorName === "White";
    if (
      cautionChip !== undefined &&
      cautionChip.fallbackCue !== undefined &&
      !hasWhiteStoreTip
    ) {
      itemBullets.push(`- **Workable Fallback:** ${cautionChip.fallbackCue}`);
    }
  }
  if (isUserPickedColor(item) && reductionNote?.kind === "niche-alternative") {
    itemBullets.push(
      `- **Store Tip:** Hard to find off the rack; ${reductionNote.targetColorName} is the closest staple${reductionNote.cue === null ? "" : ` — ${reductionNote.cue}`}`,
    );
  }
  itemBullets.push(`- **Season:** ${item.season}`);
  const guide = resolveGarmentGuide(
    item.garmentType,
    item.colorName,
    track,
    item.finish,
  );
  if (guide !== null) {
    itemBullets.push(`- **Fabric & Fit:** ${guide}`);
  }
  const notesBullet = formatNotesBullet(resolveUserNotes(item, track));
  if (notesBullet !== null) {
    itemBullets.push(notesBullet);
  }

  const categorySize = getCategorySize(profile.categorySizes, item.category);
  const ruleBullets = [
    `- **Wardrobe Track:** ${getWardrobeTrackLabel(track)}`,
    ...(routine === undefined
      ? []
      : [
          `- **Climate:** ${CLIMATE_OPTION_BY_VALUE[routine.climate].label}`,
          ...(hasActiveRoutineTier(routine)
            ? [`- **Wear Mix:** ${formatWearMix(routine.coverage)}`]
            : []),
        ]),
    ...(categorySize === null
      ? []
      : [formatRuleBullet(`${item.category} Size`, categorySize)]),
    formatRuleBullet("Sizing", profile.sizingNotes),
    formatRuleBullet("Personal Style Rules", profile.customRules),
  ].filter((line): line is string => line !== null);

  const paletteBullets = [
    ...(tuningLabels.length > 0
      ? [`- **Color Feel:** ${tuningLabels.join(" · ")}`]
      : []),
    `- **Pairs With:** ${palette.anchors.join(", ")} (anchors) · ${palette.topsAndLayers.join(", ")} (tops & layers)`,
    ...buildPaletteGuardrailTailBullets(palette),
  ];

  return [
    `# Lesswear Shopping Brief: ${briefTitle}`,
    ["## Item", ...itemBullets].join("\n"),
    ["## Sizing & Rules", ...ruleBullets].join("\n"),
    [
      `## Palette Guardrails: ${palette.name} (${palette.subtitle})`,
      ...paletteBullets,
    ].join("\n"),
  ].join("\n\n");
}
