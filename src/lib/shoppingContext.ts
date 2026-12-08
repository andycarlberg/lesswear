import { resolvePalette } from "@/data/palettes";
import { getCategorySize } from "@/lib/categorySizing";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
  PALETTE_HARMONY_OPTIONS,
  PALETTE_VIBRANCY_OPTIONS,
} from "@/lib/paletteTuning";
import {
  type AppState,
  SIZABLE_CATEGORIES,
  type WardrobeItem,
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

function formatShoppingItem(item: WardrobeItem): string {
  const base = `- **${item.title}** (${item.category}) — ${item.colorName} · ${item.season}`;
  const trimmedNotes = item.notes.trim();
  return trimmedNotes ? `${base} — ${trimmedNotes}` : base;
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
    formatRuleBullet("Socks", state.profile.sockRules),
    formatRuleBullet("Custom Rules", state.profile.customRules),
  ].filter((line): line is string => line !== null);

  if (ruleBullets.length > 0) {
    sections.push(["## Sizing & Rules", ...ruleBullets].join("\n"));
  }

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
        ...needItems.map(formatShoppingItem),
      );
    }
    if (upgradeItems.length > 0) {
      listLines.push(
        `### Upgrade (${upgradeItems.length})`,
        ...upgradeItems.map(formatShoppingItem),
      );
    }
    sections.push(listLines.join("\n"));
  }

  return sections.join("\n\n");
}
