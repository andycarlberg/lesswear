export const HEX_SWATCH_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export function srgbToLab(hex: string): readonly [number, number, number] {
  const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const linearize = (channel: number) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

  const lr = linearize(red);
  const lg = linearize(green);
  const lb = linearize(blue);

  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = (0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb) / 1.0;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE76(hexA: string, hexB: string): number {
  const [l1, a1, b1] = srgbToLab(hexA);
  const [l2, a2, b2] = srgbToLab(hexB);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

export function ciede2000(hexA: string, hexB: string): number {
  const [l1, a1, b1] = srgbToLab(hexA);
  const [l2, a2, b2] = srgbToLab(hexB);
  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cBar = (c1 + c2) / 2;
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const a1Prime = (1 + g) * a1;
  const a2Prime = (1 + g) * a2;
  const c1Prime = Math.hypot(a1Prime, b1);
  const c2Prime = Math.hypot(a2Prime, b2);

  const hueAngle = (aPrime: number, b: number) =>
    aPrime === 0 && b === 0
      ? 0
      : ((Math.atan2(b, aPrime) * 180) / Math.PI + 360) % 360;
  const h1Prime = hueAngle(a1Prime, b1);
  const h2Prime = hueAngle(a2Prime, b2);

  const deltaLPrime = l2 - l1;
  const deltaCPrime = c2Prime - c1Prime;
  let deltaHuePrime = 0;
  if (c1Prime * c2Prime !== 0) {
    if (Math.abs(h2Prime - h1Prime) <= 180) {
      deltaHuePrime = h2Prime - h1Prime;
    } else if (h2Prime - h1Prime > 180) {
      deltaHuePrime = h2Prime - h1Prime - 360;
    } else {
      deltaHuePrime = h2Prime - h1Prime + 360;
    }
  }
  const deltaHPrime =
    2 *
    Math.sqrt(c1Prime * c2Prime) *
    Math.sin((deltaHuePrime * Math.PI) / 360);

  const lBarPrime = (l1 + l2) / 2;
  const cBarPrime = (c1Prime + c2Prime) / 2;
  let hBarPrime = h1Prime + h2Prime;
  if (c1Prime * c2Prime !== 0) {
    if (Math.abs(h1Prime - h2Prime) <= 180) {
      hBarPrime = (h1Prime + h2Prime) / 2;
    } else if (h1Prime + h2Prime < 360) {
      hBarPrime = (h1Prime + h2Prime + 360) / 2;
    } else {
      hBarPrime = (h1Prime + h2Prime - 360) / 2;
    }
  }

  const t =
    1 -
    0.17 * Math.cos(((hBarPrime - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * hBarPrime * Math.PI) / 180) +
    0.32 * Math.cos(((3 * hBarPrime + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * hBarPrime - 63) * Math.PI) / 180);
  const deltaTheta = 30 * Math.exp(-(((hBarPrime - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(cBarPrime ** 7 / (cBarPrime ** 7 + 25 ** 7));
  const sl =
    1 + (0.015 * (lBarPrime - 50) ** 2) / Math.sqrt(20 + (lBarPrime - 50) ** 2);
  const sc = 1 + 0.045 * cBarPrime;
  const sh = 1 + 0.015 * cBarPrime * t;
  const rt = -Math.sin((2 * deltaTheta * Math.PI) / 180) * rc;

  return Math.sqrt(
    (deltaLPrime / sl) ** 2 +
      (deltaCPrime / sc) ** 2 +
      (deltaHPrime / sh) ** 2 +
      rt * (deltaCPrime / sc) * (deltaHPrime / sh),
  );
}
