import type { SwatchRole } from "@/types/wardrobe";

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const DARK_LUMINANCE_THRESHOLD = 0.2;

export const SWATCH_ROLE_LABEL: Readonly<Record<SwatchRole, string>> = {
  anchor: "Anchor",
  top: "Top / Layer",
  accent: "Accent",
};

/** Return whether `hex` is a valid 6-digit `#RRGGBB` color string. */
export function isValidHex(hex: string): boolean {
  return HEX_COLOR_PATTERN.test(hex);
}

function linearizeChannel(channel255: number): number {
  const normalized = channel255 / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

/** Compute WCAG relative sRGB luminance in the range `0..1` for a `#RRGGBB` hex string. */
export function getRelativeLuminance(hex: string): number {
  if (!isValidHex(hex)) {
    throw new RangeError(`Invalid hex color "${hex}": expected #RRGGBB.`);
  }

  const red = linearizeChannel(Number.parseInt(hex.slice(1, 3), 16));
  const green = linearizeChannel(Number.parseInt(hex.slice(3, 5), 16));
  const blue = linearizeChannel(Number.parseInt(hex.slice(5, 7), 16));

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Return true when a `#RRGGBB` color's relative luminance is below `0.2`. */
export function isDarkHex(hex: string): boolean {
  return getRelativeLuminance(hex) < DARK_LUMINANCE_THRESHOLD;
}

const INK_HEX = "#1F2428";

/** How far sunglass lenses are smoked away from their frame color (0 = frame, 1 = ink). */
const SMOKED_LENS_INK_MIX = 0.6;

/**
 * Derive the smoked-lens tint for a sunglass frame color by mixing it toward ink.
 * Lenses stay in the frame's hue family (brown frames get brown-tinted smoke) while
 * reading distinctly as glass rather than more frame plastic.
 */
export function getSmokedLensHex(frameHex: string): string {
  if (!isValidHex(frameHex)) {
    throw new RangeError(`Invalid hex color "${frameHex}": expected #RRGGBB.`);
  }

  const channels = [0, 2, 4].map((offset) => {
    const frameChannel = Number.parseInt(
      frameHex.slice(1 + offset, 3 + offset),
      16,
    );
    const inkChannel = Number.parseInt(
      INK_HEX.slice(1 + offset, 3 + offset),
      16,
    );
    return Math.round(
      frameChannel * (1 - SMOKED_LENS_INK_MIX) +
        inkChannel * SMOKED_LENS_INK_MIX,
    );
  });

  return `#${channels
    .map((channel) => channel.toString(16).toUpperCase().padStart(2, "0"))
    .join("")}`;
}
