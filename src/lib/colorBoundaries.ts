import type { CatalogSwatch } from "@/data/swatchCatalog";
import {
  hexToOklab,
  hexToOklch,
  normalizeHex,
  type OklabColor,
  type OklchColor,
  oklabDistance,
  oklabToHex,
  oklchToHex,
} from "@/lib/color";
import type { ColorPalette } from "@/types/wardrobe";

export type ColorBoundaryKind =
  | "too-light"
  | "too-dark"
  | "too-bright"
  | "too-warm"
  | "too-cool"
  | "too-stark";

export interface ColorBoundaryChip {
  readonly kind: ColorBoundaryKind;
  readonly label: string;
  readonly hex: string;
}

const MIN_TARGET_DISTANCE = 0.05;
const PALETTE_COLLISION_DISTANCE = 0.035;
const NEAR_WHITE_MIN_L = 0.9;
const NEAR_WHITE_MAX_C = 0.03;
const MIN_DIRECTION_DELTA = 1e-4;
const MIN_TEMP_B_SHIFT = 0.01;

const BOUNDARY_LABELS: Readonly<Record<ColorBoundaryKind, string>> = {
  "too-light": "Too light",
  "too-dark": "Too dark",
  "too-bright": "Too bright",
  "too-warm": "Too warm",
  "too-cool": "Too cool",
  "too-stark": "Too stark",
};

function hasStarkWhiteCaution(palette: ColorPalette): boolean {
  return palette.contrastCautions.some(
    (entry) =>
      entry.swatchNames?.some(
        (name) => name === "White" || name === "Crisp White",
      ) === true ||
      entry.sampleHexes.some((hex) => normalizeHex(hex) === "#FFFFFF"),
  );
}

// Rejects gamut-mapped shifts whose final color collapses or reverses the
// intended perceptual axis (e.g., saturated #0000FF "too-cool" shifting warmer).
function preservesBoundaryDirection(
  kind: ColorBoundaryKind,
  target: OklchColor,
  candidateLab: OklabColor,
): boolean {
  const dL = candidateLab.L - target.L;
  const da = candidateLab.a - target.a;
  const db = candidateLab.b - target.b;
  switch (kind) {
    case "too-light":
    case "too-stark":
      return dL > MIN_DIRECTION_DELTA;
    case "too-dark":
      return -dL > MIN_DIRECTION_DELTA;
    case "too-bright":
      return (
        Math.hypot(candidateLab.a, candidateLab.b) - target.C >
        MIN_DIRECTION_DELTA
      );
    case "too-warm":
      return db >= MIN_TEMP_B_SHIFT && da * 0.015 + db * 0.058 > 0;
    case "too-cool":
      return -db >= MIN_TEMP_B_SHIFT && da * -0.008 + db * -0.058 > 0;
  }
}

/**
 * Parametrically derive 1–2 labeled "Skip" boundary counter-swatches in
 * OKLab/OKLCH space calibrated to `palette` characteristics. Returns `[]`
 * when `targetHex` is invalid.
 */
export function resolveColorBoundarySwatches(
  targetHex: string,
  palette: ColorPalette,
  catalogSwatch?: CatalogSwatch,
): readonly ColorBoundaryChip[] {
  const target = hexToOklch(targetHex);
  if (target === null) {
    return [];
  }

  const normalizedTarget = normalizeHex(targetHex);
  const paletteLabs: OklabColor[] = [];
  for (const swatch of palette.swatches) {
    if (normalizeHex(swatch.hex) === normalizedTarget) {
      continue;
    }
    const lab = hexToOklab(swatch.hex);
    if (lab !== null) {
      paletteLabs.push(lab);
    }
  }

  const accepted: ColorBoundaryChip[] = [];
  const acceptedLabs: OklabColor[] = [];
  const seenKinds = new Set<ColorBoundaryKind>();

  const tryCandidate = (
    kind: ColorBoundaryKind,
    ...candidateHexes: readonly (string | undefined)[]
  ): boolean => {
    if (seenKinds.has(kind) || accepted.length >= 2) {
      return false;
    }

    for (const candidateHex of candidateHexes) {
      if (candidateHex === undefined) {
        continue;
      }
      const candidateLab = hexToOklab(candidateHex);
      if (candidateLab === null) {
        continue;
      }
      if (!preservesBoundaryDirection(kind, target, candidateLab)) {
        continue;
      }
      if (oklabDistance(target, candidateLab) < MIN_TARGET_DISTANCE) {
        continue;
      }
      if (
        paletteLabs.some(
          (other) =>
            oklabDistance(candidateLab, other) < PALETTE_COLLISION_DISTANCE,
        )
      ) {
        continue;
      }
      if (
        acceptedLabs.some(
          (existing) =>
            oklabDistance(candidateLab, existing) < PALETTE_COLLISION_DISTANCE,
        )
      ) {
        continue;
      }

      accepted.push({
        kind,
        label: BOUNDARY_LABELS[kind],
        hex: candidateHex,
      });
      acceptedLabs.push(candidateLab);
      seenKinds.add(kind);
      return true;
    }

    return false;
  };

  const tryTooLight = (dL: number, nudgeDL: number): boolean =>
    tryCandidate(
      "too-light",
      oklchToHex({ L: target.L + dL, C: target.C * 0.75, h: target.h }),
      oklchToHex({ L: target.L + nudgeDL, C: target.C * 0.65, h: target.h }),
    );

  const tryTooDark = (dL: number, nudgeDL: number): boolean =>
    tryCandidate(
      "too-dark",
      oklchToHex({ L: target.L - dL, C: target.C * 0.85, h: target.h }),
      oklchToHex({ L: target.L - nudgeDL, C: target.C * 0.75, h: target.h }),
    );

  if (target.L >= NEAR_WHITE_MIN_L && target.C < NEAR_WHITE_MAX_C) {
    if (hasStarkWhiteCaution(palette)) {
      tryCandidate("too-stark", "#FFFFFF");
    }

    const isWarmWhite =
      catalogSwatch !== undefined
        ? catalogSwatch.temperature === "warm"
        : palette.characteristics.temperature === "warm";

    if (isWarmWhite) {
      // Slight L dip opens sRGB blue headroom near L=0.96 so cool whites clear
      // the 0.05 separation floor instead of clipping to pale near-white.
      tryCandidate(
        "too-cool",
        oklabToHex({
          L: target.L - 0.03,
          a: target.a - 0.008,
          b: target.b - 0.055,
        }),
        oklabToHex({
          L: target.L - 0.06,
          a: target.a - 0.012,
          b: target.b - 0.075,
        }),
      );
    } else {
      tryCandidate(
        "too-warm",
        oklabToHex({
          L: target.L - 0.04,
          a: target.a + 0.008,
          b: target.b + 0.045,
        }),
        oklabToHex({
          L: target.L - 0.06,
          a: target.a + 0.014,
          b: target.b + 0.068,
        }),
      );
    }

    if (accepted.length === 0) {
      tryCandidate(
        "too-dark",
        oklchToHex({ L: target.L - 0.14, C: target.C * 0.85, h: target.h }),
        oklchToHex({ L: target.L - 0.2, C: target.C * 0.75, h: target.h }),
        oklchToHex({ L: target.L - 0.32, C: target.C * 0.65, h: target.h }),
      );
    }

    return accepted;
  }

  const tryTooBright = (): boolean => {
    if (palette.characteristics.chroma === "clear" || target.C < 0.025) {
      return false;
    }
    return tryCandidate(
      "too-bright",
      oklchToHex({
        L: target.L,
        C: Math.max(target.C * 2.0, target.C + 0.075),
        h: target.h,
      }),
      oklchToHex({
        L: target.L,
        C: Math.max(target.C * 2.5, target.C + 0.115),
        h: target.h,
      }),
    );
  };

  // Scaled past 0.035 along the same warm/cool axis so fixed-L shifts clear
  // the 0.05 OKLab separation floor after 8-bit sRGB quantization.
  const tryTemperature = (): boolean => {
    if (palette.characteristics.temperature === "warm") {
      return tryCandidate(
        "too-cool",
        oklabToHex({
          L: target.L,
          a: target.a - 0.008,
          b: target.b - 0.058,
        }),
        oklabToHex({
          L: target.L,
          a: target.a - 0.014,
          b: target.b - 0.085,
        }),
      );
    }
    // Keep dark low-chroma cool neutrals in warm espresso/brown-charcoal
    // territory instead of jumping chroma into saddle brown (#214).
    if (target.L <= 0.4 && target.C < 0.03) {
      return tryCandidate(
        "too-warm",
        oklabToHex({
          L: target.L - 0.035,
          a: target.a + 0.01,
          b: target.b + 0.036,
        }),
        oklabToHex({
          L: target.L - 0.055,
          a: target.a + 0.014,
          b: target.b + 0.048,
        }),
      );
    }
    return tryCandidate(
      "too-warm",
      oklabToHex({
        L: target.L,
        a: target.a + 0.015,
        b: target.b + 0.058,
      }),
      oklabToHex({
        L: target.L,
        a: target.a + 0.024,
        b: target.b + 0.085,
      }),
    );
  };

  if (target.L <= 0.36) {
    if (target.L >= 0.3) {
      if (!tryTooDark(0.14, 0.2)) {
        tryTooLight(0.18, 0.24);
      }
    } else {
      tryTooLight(0.18, 0.24);
    }
  } else if (target.L <= 0.8) {
    tryTooLight(0.16, 0.22);
  } else if (!tryTooLight(0.1, 0.14)) {
    tryTooDark(0.14, 0.2);
  }

  if (target.C < 0.05) {
    tryTemperature();
    if (accepted.length < 2) {
      tryTooBright();
    }
  } else {
    tryTooBright();
    if (accepted.length < 2) {
      tryTemperature();
    }
  }

  if (accepted.length < 2) {
    if (target.L <= 0.36) {
      if (seenKinds.has("too-dark")) {
        tryTooLight(0.18, 0.24);
      }
    } else {
      tryTooDark(0.16, 0.22);
    }
  }

  // Stepped fallback when every primary/secondary axis collided or gamut-reversed
  // (e.g., #001111 in mid-cool). Preserves the too-dark exclusion below L = 0.30.
  if (accepted.length === 0) {
    tryCandidate(
      "too-light",
      oklchToHex({ L: target.L + 0.32, C: target.C * 0.55, h: target.h }),
      oklchToHex({ L: target.L + 0.44, C: target.C * 0.45, h: target.h }),
      oklchToHex({ L: target.L + 0.56, C: target.C * 0.35, h: target.h }),
      oklchToHex({ L: target.L + 0.68, C: target.C * 0.25, h: target.h }),
      oklchToHex({ L: target.L + 0.8, C: target.C * 0.15, h: target.h }),
    );
  }
  if (accepted.length === 0 && target.L >= 0.3) {
    tryCandidate(
      "too-dark",
      oklchToHex({ L: target.L - 0.28, C: target.C * 0.7, h: target.h }),
      oklchToHex({ L: target.L - 0.4, C: target.C * 0.6, h: target.h }),
      oklchToHex({ L: target.L - 0.52, C: target.C * 0.5, h: target.h }),
    );
  }

  return accepted;
}
