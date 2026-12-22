import { getCategorySize } from "@/lib/categorySizing";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
  PALETTE_HARMONY_OPTIONS,
  PALETTE_VIBRANCY_OPTIONS,
} from "@/lib/paletteTuning";
import { resolvePalette } from "@/lib/seeding";
import {
  isLegacySeededNote,
  resolveColorRackCue,
  resolveGarmentGuide,
} from "@/lib/shoppingGuide";
import {
  type AppState,
  DEFAULT_WARDROBE_TRACK,
  SIZABLE_CATEGORIES,
  SOCK_GARMENT_TYPES,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

function formatRuleBullet(label: string, rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  if (!trimmed.includes("\n")) {
    return `- **${label}:** ${trimmed}`;
  }

  const indentedLines = trimmed
    .split("\n")
    .map((line) => `  ${line.trimEnd()}`)
    .join("\n");
  return `- **${label}:**\n${indentedLines}`;
}

const SOCK_GARMENT_TYPE_SET: ReadonlySet<string> = new Set(SOCK_GARMENT_TYPES);

/**
 * Sock items represent a homogeneous group of pairs, so the shopping list
 * surfaces the owned-vs-target pair gap instead of the generic item line.
 * Color and season ride along so same-title groups in different seasons or
 * colors (user-renamed titles drop the color prefix) keep distinct bullets
 * and never merge into one ×N line; notes stay off the shopping copy (seeded
 * guidance is not shopping text). The storage validator guarantees integer
 * counts on every sock item (ownedCount < targetCount for Need); a missing
 * count means corrupt in-memory state and should fail loudly rather than
 * render NaN.
 */
function formatSockPairGapLine(
  item: WardrobeItem,
  countSuffix: string,
): string {
  if (item.ownedCount === undefined || item.targetCount === undefined) {
    throw new Error(`Sock item "${item.id}" is missing owned/target counts`);
  }
  const gap = item.targetCount - item.ownedCount;
  const pairNoun = gap === 1 ? "pair" : "pairs";
  // No-show color is flexible by design (mintSockItem populates the shade
  // only for swatch rendering), so the placeholder shade never presents as
  // a shopping requirement — UNLESS the user explicitly picked the color
  // (colorEdited), in which case their chosen shade is a real requirement.
  const userPickedColor =
    item.garmentType !== "no-show-socks" || item.colorEdited === true;
  const colorSegment = userPickedColor
    ? ` (${item.colorName} · ${item.season})`
    : ` (${item.season})`;
  return `- **${item.title}${countSuffix}**${colorSegment} — buy ${gap} more ${pairNoun} (${item.ownedCount} owned / ${item.targetCount} target)`;
}

function formatShoppingItem(
  item: WardrobeItem,
  countSuffix = "",
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string {
  if (SOCK_GARMENT_TYPE_SET.has(item.garmentType)) {
    return formatSockPairGapLine(item, countSuffix);
  }
  const base = `- **${item.title}${countSuffix}** (${item.category}) — ${item.colorName} · ${item.season}`;
  const garmentGuide = resolveGarmentGuide(
    item.garmentType,
    item.colorName,
    track,
  );
  const trimmedNotes =
    item.notesEdited !== true &&
    isLegacySeededNote(item.garmentType, item.notes, track, item.colorName)
      ? ""
      : item.notes.trim();

  if (garmentGuide && trimmedNotes) {
    return `${base} — ${garmentGuide} · Notes: ${trimmedNotes}`;
  }
  if (garmentGuide) {
    return `${base} — ${garmentGuide}`;
  }
  if (trimmedNotes) {
    return `${base} — ${trimmedNotes}`;
  }
  return base;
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
    const group = groupsByTitle.get(`clothing\u0000${item.title}`);
    if (group === undefined) {
      groupsByTitle.set(`clothing\u0000${item.title}`, [item]);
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
      lines.push(formatShoppingItem(first, "", track));
      continue;
    }
    if (group.length === 1) {
      lines.push(formatShoppingItem(first, "", track));
      continue;
    }
    const renderedBullets = group.map((item) =>
      formatShoppingItem(item, "", track),
    );
    const firstBullet = renderedBullets[0];
    if (
      firstBullet !== undefined &&
      renderedBullets.every((bullet) => bullet === firstBullet)
    ) {
      lines.push(formatShoppingItem(first, ` ×${group.length}`, track));
    } else {
      lines.push(...renderedBullets);
    }
  }
  return lines;
}

export function buildShoppingContextMarkdown(state: AppState): string {
  const palette = resolvePalette(
    state.profile.activePaletteId,
    state.profile.colorAppetite,
    {
      vibrancy: state.profile.paletteVibrancy,
      harmony: state.profile.paletteHarmony,
    },
  );
  const tuningLabels: string[] = [];
  if (
    state.profile.paletteVibrancy !== undefined &&
    state.profile.paletteVibrancy !== DEFAULT_PALETTE_VIBRANCY
  ) {
    const vibrancyLabel = PALETTE_VIBRANCY_OPTIONS.find(
      (option) => option.value === state.profile.paletteVibrancy,
    )?.label;
    if (vibrancyLabel) {
      tuningLabels.push(vibrancyLabel);
    }
  }
  if (
    state.profile.paletteHarmony !== undefined &&
    state.profile.paletteHarmony !== DEFAULT_PALETTE_HARMONY
  ) {
    const harmonyLabel = PALETTE_HARMONY_OPTIONS.find(
      (option) => option.value === state.profile.paletteHarmony,
    )?.label;
    if (harmonyLabel) {
      tuningLabels.push(harmonyLabel);
    }
  }

  const rackMatchLines = palette.swatches
    .map((swatch) => {
      const cue = resolveColorRackCue(swatch.hex, swatch.name);
      return cue === null ? null : `- **${swatch.name}:** ${cue}`;
    })
    .filter((line): line is string => line !== null);

  const sections: string[] = [
    "# Lesswear Shopping Context",
    [
      `## Active Palette: ${palette.name} (${palette.subtitle})`,
      ...(tuningLabels.length > 0
        ? [`- **Color Feel:** ${tuningLabels.join(" · ")}`]
        : []),
      `- **Anchors:** ${palette.anchors.join(", ")}`,
      `- **Tops & Layers:** ${palette.topsAndLayers.join(", ")}`,
      `- **Accents:** ${palette.accents.join(", ")}`,
      `- **Avoid:** ${palette.avoid.map((entry) => entry.label).join(", ")}`,
      ...(rackMatchLines.length > 0
        ? ["### Rack-Match Guide", ...rackMatchLines]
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
    formatRuleBullet("Custom Rules", state.profile.customRules),
  ].filter((line): line is string => line !== null);

  if (ruleBullets.length > 0) {
    sections.push(["## Sizing & Rules", ...ruleBullets].join("\n"));
  }

  const track = state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const needItems = state.items.filter((item) => item.status === "Need");
  const upgradeItems = state.items.filter((item) => item.status === "Upgrade");

  if (needItems.length === 0 && upgradeItems.length === 0) {
    sections.push(
      "## Shopping List\nNo items currently marked Need or Upgrade.",
    );
  } else {
    const listLines: string[] = ["## Shopping List"];
    if (needItems.length > 0) {
      listLines.push(
        `### Need (${needItems.length})`,
        ...formatShoppingItems(needItems, track),
      );
    }
    if (upgradeItems.length > 0) {
      listLines.push(
        `### Upgrade (${upgradeItems.length})`,
        ...formatShoppingItems(upgradeItems, track),
      );
    }
    sections.push(listLines.join("\n"));
  }

  return sections.join("\n\n");
}
