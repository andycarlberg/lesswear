const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const DARK_LUMINANCE_THRESHOLD = 0.2;
const VERY_LIGHT_LUMINANCE_THRESHOLD = 0.82;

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

/** Return true when a `#RRGGBB` color's relative luminance exceeds `0.82`. */
export function isVeryLightHex(hex: string): boolean {
  return getRelativeLuminance(hex) > VERY_LIGHT_LUMINANCE_THRESHOLD;
}
