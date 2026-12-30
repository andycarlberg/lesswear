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

/** Normalize a `#RRGGBB` string into the canonical key for exact hex comparisons: trims surrounding whitespace and uppercases. Performs no validation — validity is the caller's concern (`isValidHex`). */
export function normalizeHex(hex: string): string {
  return hex.trim().toUpperCase();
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

export interface OklabColor {
  readonly L: number;
  readonly a: number;
  readonly b: number;
}

export interface OklchColor extends OklabColor {
  readonly C: number;
  readonly h: number;
}

/** Convert a `#RRGGBB` hex string (allowing surrounding whitespace) to OKLab, or `null` if invalid. */
export function hexToOklab(hex: string): OklabColor | null {
  const trimmed = hex.trim();
  if (!isValidHex(trimmed)) {
    return null;
  }

  const r = linearizeChannel(Number.parseInt(trimmed.slice(1, 3), 16));
  const g = linearizeChannel(Number.parseInt(trimmed.slice(3, 5), 16));
  const b = linearizeChannel(Number.parseInt(trimmed.slice(5, 7), 16));

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

/** Convert a `#RRGGBB` hex string (allowing surrounding whitespace) to OKLCH, or `null` if invalid. */
export function hexToOklch(hex: string): OklchColor | null {
  const lab = hexToOklab(hex);
  if (lab === null) {
    return null;
  }

  const C = Math.hypot(lab.a, lab.b);
  const h = ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;

  return {
    ...lab,
    C,
    h,
  };
}

const GAMUT_EPSILON = 1e-6;
const GAMUT_BINARY_SEARCH_STEPS = 32;

function delinearizeChannel(linear: number): number {
  const clamped = Math.max(0, Math.min(1, linear));
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function oklabToLinearSrgb(
  L: number,
  a: number,
  b: number,
): readonly [number, number, number] {
  const lRoot = L + 0.3963377774 * a + 0.2158037573 * b;
  const mRoot = L - 0.1055613458 * a - 0.0638541728 * b;
  const sRoot = L - 0.0894841775 * a - 1.291485548 * b;
  const l = lRoot * lRoot * lRoot;
  const m = mRoot * mRoot * mRoot;
  const s = sRoot * sRoot * sRoot;

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

// Small tolerance keeps forward→inverse float noise at sRGB corners exact.
function isLinearSrgbInGamut(rgb: readonly [number, number, number]): boolean {
  return (
    rgb[0] >= -GAMUT_EPSILON &&
    rgb[0] <= 1 + GAMUT_EPSILON &&
    rgb[1] >= -GAMUT_EPSILON &&
    rgb[1] <= 1 + GAMUT_EPSILON &&
    rgb[2] >= -GAMUT_EPSILON &&
    rgb[2] <= 1 + GAMUT_EPSILON
  );
}

function formatLinearSrgbToHex(rgb: readonly [number, number, number]): string {
  const channels = rgb.map((value) =>
    Math.max(0, Math.min(255, Math.round(delinearizeChannel(value) * 255))),
  );
  return `#${channels
    .map((channel) => channel.toString(16).toUpperCase().padStart(2, "0"))
    .join("")}`;
}

/**
 * Convert an OKLab color to uppercase `#RRGGBB` sRGB. Out-of-gamut colors
 * binary-search chroma down at fixed `L` and hue direction rather than
 * clipping individual RGB channels, which shifts hue.
 */
export function oklabToHex(lab: OklabColor): string {
  const rawL = Number.isFinite(lab.L) ? lab.L : 0;
  const a = Number.isFinite(lab.a) ? lab.a : 0;
  const b = Number.isFinite(lab.b) ? lab.b : 0;
  const L = Math.max(0, Math.min(1, rawL));

  if (L <= 0) {
    return "#000000";
  }
  if (L >= 1) {
    return "#FFFFFF";
  }

  let rgb = oklabToLinearSrgb(L, a, b);
  if (!isLinearSrgbInGamut(rgb)) {
    const C = Math.hypot(a, b);
    if (C === 0) {
      rgb = oklabToLinearSrgb(L, 0, 0);
    } else {
      const cosH = a / C;
      const sinH = b / C;
      let lo = 0;
      let hi = C;
      for (let i = 0; i < GAMUT_BINARY_SEARCH_STEPS; i += 1) {
        const mid = (lo + hi) * 0.5;
        if (isLinearSrgbInGamut(oklabToLinearSrgb(L, mid * cosH, mid * sinH))) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      rgb = oklabToLinearSrgb(L, lo * cosH, lo * sinH);
    }
  }

  return formatLinearSrgbToHex(rgb);
}

/**
 * Convert an OKLCH color (or `{ L, C, h }` subset) to uppercase `#RRGGBB` sRGB.
 * Always derives `a`/`b` from `C` and `h` so modified spreads ignore stale components.
 */
export function oklchToHex(lch: Pick<OklchColor, "L" | "C" | "h">): string {
  const C = Number.isFinite(lch.C) ? Math.max(0, lch.C) : 0;
  const h = Number.isFinite(lch.h) ? lch.h : 0;
  const radians = (h * Math.PI) / 180;
  return oklabToHex({
    L: lch.L,
    a: C * Math.cos(radians),
    b: C * Math.sin(radians),
  });
}

/** Compute squared Euclidean distance between two colors in OKLab space. */
export function squaredOklabDistance(
  first: OklabColor,
  second: OklabColor,
): number {
  const dL = first.L - second.L;
  const da = first.a - second.a;
  const db = first.b - second.b;
  return dL * dL + da * da + db * db;
}

/** Compute Euclidean perceptual distance between two colors in OKLab space. */
export function oklabDistance(first: OklabColor, second: OklabColor): number {
  const dL = first.L - second.L;
  const da = first.a - second.a;
  const db = first.b - second.b;
  return Math.hypot(dL, da, db);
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
