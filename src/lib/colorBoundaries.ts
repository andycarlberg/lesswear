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
import {
  evaluateRetailAvailability,
  getFinishRackCueTemplate,
  getGarmentGamutReductionConfig,
  getGarmentMaterialDomain,
  getSwatchRackCueOverride,
  getWhiteMatteFallbackCue,
  isNearFaceGarment,
  resolveEffectiveGarmentFinish,
} from "@/lib/seeding";
import type {
  ColorPalette,
  GarmentType,
  MaterialFinish,
  WardrobeTrack,
} from "@/types/wardrobe";

export type ColorBoundaryKind =
  | "too-light"
  | "too-dark"
  | "too-bright"
  | "too-warm"
  | "too-cool"
  | "too-stark";

export type ColorBoundarySeverity = "avoid" | "caution";

export interface ColorBoundaryGarmentContext {
  readonly garmentType: GarmentType;
  readonly track: WardrobeTrack;
  readonly finish?: MaterialFinish | undefined;
}

export interface ColorBoundaryChip {
  readonly kind: ColorBoundaryKind;
  readonly severity: ColorBoundarySeverity;
  readonly label: string;
  readonly hex: string;
  readonly fallbackCue?: string | undefined;
}

export interface ColorAcceptableRange {
  readonly lighterHex: string | null;
  readonly targetHex: string;
  readonly darkerHex: string | null;
}

const MIN_TARGET_DISTANCE = 0.05;
const PALETTE_COLLISION_DISTANCE = 0.035;
const NEAR_WHITE_MIN_L = 0.9;
const NEAR_WHITE_MAX_C = 0.03;
const MIN_DIRECTION_DELTA = 1e-4;
const MIN_TEMP_B_SHIFT = 0.01;

const BASE_RANGE_DL = 0.05;
const BOUNDARY_MARGIN_RATIO = 0.45;
const MIN_RANGE_STEP_DL = 0.015;
const MIN_BOUNDARY_CLEARANCE = 0.025;
const MAX_RANGE_CHROMA_LOSS = 0.015;
const PRESERVE_UNDERTONE_TARGET_CEILING = 0.97;
const PRESERVE_UNDERTONE_MAX_L = 0.986;
const RANGE_SHRINK_FACTORS = [1, 0.85, 0.7, 0.55, 0.4, 0.3] as const;

// Issue #229: away-from-face garments get a wider In-zone lightness band, but
// pure-lightness boundary chips stay reserved for true value clashes (stark
// white, near-black) so bottoms don't nag "Too light" on everyday taupe.
const AWAY_FROM_FACE_RANGE_DL = 0.14;
const AWAY_FROM_FACE_LIGHT_CEILING = 0.88;
const AWAY_FROM_FACE_DARK_FLOOR = 0.2;
const NEAR_BLACK_MAX_L = 0.24;
const BLACK_CAUTION_SAMPLE_MAX_L = 0.2;

const BOUNDARY_LABELS: Readonly<Record<ColorBoundaryKind, string>> = {
  "too-light": "Too light",
  "too-dark": "Too dark",
  "too-bright": "Too bright",
  "too-warm": "Too warm",
  "too-cool": "Too cool",
  "too-stark": "Too stark",
};

const STARK_CAUTION_LABEL = "Stark · matte OK";

function hasStarkWhiteCaution(palette: ColorPalette): boolean {
  return palette.contrastCautions.some(
    (entry) =>
      entry.swatchNames?.some(
        (name) => name === "White" || name === "Crisp White",
      ) === true ||
      entry.sampleHexes.some((hex) => normalizeHex(hex) === "#FFFFFF"),
  );
}

function isStarkWhiteFinishMitigated(
  context?: ColorBoundaryGarmentContext,
): boolean {
  if (context === undefined) {
    return false;
  }
  if (
    getGarmentGamutReductionConfig(context.garmentType, context.track)
      .allowContrastCaution === true
  ) {
    return true;
  }
  const domain = getGarmentMaterialDomain(context.garmentType, context.track);
  return (
    evaluateRetailAvailability(context.garmentType, "White", context.track) ===
      "canonical" && getSwatchRackCueOverride("white", domain) !== undefined
  );
}

function resolveStarkWhiteFallbackCue(
  context: ColorBoundaryGarmentContext,
): string | undefined {
  const domain = getGarmentMaterialDomain(context.garmentType, context.track);
  const baseFallback = getWhiteMatteFallbackCue(domain);
  if (baseFallback === undefined) {
    return undefined;
  }
  if (context.finish !== undefined) {
    const inferredFinish = resolveEffectiveGarmentFinish(
      context.garmentType,
      "White",
    );
    if (context.finish !== inferredFinish) {
      const finishTemplate = getFinishRackCueTemplate(domain, context.finish);
      if (finishTemplate !== undefined) {
        return `White works in matte or brushed finishes — ${finishTemplate.replaceAll("{color}", "white")}`;
      }
    }
  }
  return baseFallback;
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
 * Parametrically derive 1–2 labeled "Skip" or "Caution" boundary counter-swatches
 * in OKLab/OKLCH space calibrated to `palette` characteristics and optional
 * garment finish-mitigation context. Returns `[]` when `targetHex` is invalid.
 */
export function resolveColorBoundarySwatches(
  targetHex: string,
  palette: ColorPalette,
  catalogSwatch?: CatalogSwatch,
  garmentContext?: ColorBoundaryGarmentContext,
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

  // Issue #229: away-from-face targets only earn a pure-lightness Skip chip
  // when the proposed counter-swatch itself enters a real value-clash zone
  // (stark white on stark-caution palettes, near-black on black-caution
  // palettes); otherwise the kind is burned so backfills cannot retry it.
  const awayFromFace =
    garmentContext !== undefined &&
    !isNearFaceGarment(garmentContext.garmentType);
  const nearWhiteTarget =
    target.L >= NEAR_WHITE_MIN_L && target.C < NEAR_WHITE_MAX_C;
  const starkCautionPalette = hasStarkWhiteCaution(palette);
  const blackCautionPalette = palette.contrastCautions.some((entry) =>
    entry.sampleHexes.some((hex) => {
      const lab = hexToOklab(hex);
      return lab !== null && lab.L <= BLACK_CAUTION_SAMPLE_MAX_L;
    }),
  );

  const tryCandidate = (
    kind: ColorBoundaryKind,
    ...candidateHexes: readonly (string | undefined)[]
  ): boolean => tryCandidateInner(kind, "default", candidateHexes);

  const tryUnsuppressibleCandidate = (
    kind: ColorBoundaryKind,
    ...candidateHexes: readonly (string | undefined)[]
  ): boolean => tryCandidateInner(kind, "forced", candidateHexes);

  const tryCandidateInner = (
    kind: ColorBoundaryKind,
    mode: "default" | "forced",
    candidateHexes: readonly (string | undefined)[],
  ): boolean => {
    if (accepted.length >= 2) {
      return false;
    }
    // Forced (last-resort) fallbacks ignore the seen-mark left by an earlier
    // suppression: with no chips accepted, any seen entry can only come from
    // suppression, and the 1-2 chip guarantee outranks the retry guard.
    if (mode === "default" && seenKinds.has(kind)) {
      return false;
    }

    // Suppression burns the kind only after the candidate list is exhausted
    // without an eligible passing candidate, so a nudged counter-swatch that
    // does enter a value-clash zone still earns its chip.
    let suppressedKind = false;
    for (const candidateHex of candidateHexes) {
      if (candidateHex === undefined) {
        continue;
      }
      const candidateLab = hexToOklab(candidateHex);
      if (candidateLab === null) {
        continue;
      }
      if (
        mode === "default" &&
        awayFromFace &&
        !nearWhiteTarget &&
        (kind === "too-light" || kind === "too-dark")
      ) {
        const candidateC = Math.hypot(candidateLab.a, candidateLab.b);
        const inValueClashZone =
          kind === "too-light"
            ? candidateLab.L >= NEAR_WHITE_MIN_L &&
              candidateC < NEAR_WHITE_MAX_C &&
              starkCautionPalette
            : candidateLab.L <= NEAR_BLACK_MAX_L && blackCautionPalette;
        if (!inValueClashZone) {
          suppressedKind = true;
          continue;
        }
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

      if (
        kind === "too-stark" &&
        garmentContext !== undefined &&
        isStarkWhiteFinishMitigated(garmentContext)
      ) {
        const fallbackCue = resolveStarkWhiteFallbackCue(garmentContext);
        accepted.push({
          kind,
          severity: "caution",
          label: STARK_CAUTION_LABEL,
          hex: candidateHex,
          ...(fallbackCue !== undefined ? { fallbackCue } : {}),
        });
      } else {
        accepted.push({
          kind,
          severity: "avoid",
          label: BOUNDARY_LABELS[kind],
          hex: candidateHex,
        });
      }
      acceptedLabs.push(candidateLab);
      seenKinds.add(kind);
      return true;
    }

    if (suppressedKind) {
      seenKinds.add(kind);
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
      tryUnsuppressibleCandidate(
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
    tryUnsuppressibleCandidate(
      "too-light",
      oklchToHex({ L: target.L + 0.32, C: target.C * 0.55, h: target.h }),
      oklchToHex({ L: target.L + 0.44, C: target.C * 0.45, h: target.h }),
      oklchToHex({ L: target.L + 0.56, C: target.C * 0.35, h: target.h }),
      oklchToHex({ L: target.L + 0.68, C: target.C * 0.25, h: target.h }),
      oklchToHex({ L: target.L + 0.8, C: target.C * 0.15, h: target.h }),
    );
  }
  if (accepted.length === 0 && target.L >= 0.3) {
    tryUnsuppressibleCandidate(
      "too-dark",
      oklchToHex({ L: target.L - 0.28, C: target.C * 0.7, h: target.h }),
      oklchToHex({ L: target.L - 0.4, C: target.C * 0.6, h: target.h }),
      oklchToHex({ L: target.L - 0.52, C: target.C * 0.5, h: target.h }),
    );
  }

  return accepted;
}

/**
 * Derive a compact lighter/darker acceptable tonal band around `targetHex` in
 * OKLCH space while keeping hue/chroma stable and maintaining clearance from
 * every resolved boundary chip (and `#FFFFFF` on stark-white-caution palettes).
 * Returns `null` when `targetHex` is invalid.
 */
export function resolveColorAcceptableRange(
  targetHex: string,
  palette: ColorPalette,
  boundaryChips: readonly ColorBoundaryChip[],
  garmentContext?: ColorBoundaryGarmentContext | undefined,
): ColorAcceptableRange | null {
  const target = hexToOklch(targetHex);
  if (target === null) {
    return null;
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
  const boundaryLabs: OklabColor[] = [];
  const starkCaution = hasStarkWhiteCaution(palette);
  if (starkCaution && normalizedTarget !== "#FFFFFF") {
    const whiteLab = hexToOklab("#FFFFFF");
    if (whiteLab !== null) {
      boundaryLabs.push(whiteLab);
    }
  }
  const blockedLight = boundaryChips.some(
    (chip) => chip.kind === "too-light" && chip.severity === "avoid",
  );
  const blockedDark = boundaryChips.some(
    (chip) => chip.kind === "too-dark" && chip.severity === "avoid",
  );
  const awayFromFace =
    garmentContext !== undefined &&
    !isNearFaceGarment(garmentContext.garmentType);
  const widenLight =
    awayFromFace && !blockedLight
      ? Math.max(
          0,
          Math.min(
            AWAY_FROM_FACE_RANGE_DL,
            AWAY_FROM_FACE_LIGHT_CEILING - target.L,
          ),
        )
      : 0;
  const widenDark =
    awayFromFace && !blockedDark
      ? Math.max(
          BASE_RANGE_DL,
          Math.min(
            AWAY_FROM_FACE_RANGE_DL,
            target.L - AWAY_FROM_FACE_DARK_FLOOR,
          ),
        )
      : 0;
  const widenedLight = widenLight > BASE_RANGE_DL;
  const widenedDark = widenDark > BASE_RANGE_DL;

  let maxLightDL = Math.min(Math.max(BASE_RANGE_DL, widenLight), 1 - target.L);
  if (starkCaution) {
    maxLightDL = Math.min(maxLightDL, (1 - target.L) * BOUNDARY_MARGIN_RATIO);
  } else if (target.L < PRESERVE_UNDERTONE_TARGET_CEILING) {
    maxLightDL = Math.min(
      maxLightDL,
      Math.max(0, PRESERVE_UNDERTONE_MAX_L - target.L),
    );
  }
  let maxDarkDL = Math.min(Math.max(BASE_RANGE_DL, widenDark), target.L);

  for (const chip of boundaryChips) {
    const lab = hexToOklab(chip.hex);
    if (lab === null) {
      continue;
    }
    boundaryLabs.push(lab);
    if (chip.kind === "too-light" || chip.kind === "too-stark") {
      const gap = lab.L - target.L;
      if (gap > 0) {
        maxLightDL = Math.min(maxLightDL, gap * BOUNDARY_MARGIN_RATIO);
      }
    } else if (chip.kind === "too-dark") {
      const gap = target.L - lab.L;
      if (gap > 0) {
        maxDarkDL = Math.min(maxDarkDL, gap * BOUNDARY_MARGIN_RATIO);
      }
    }
  }

  // Issue #229: widened sides walk a union ladder (widened steps plus the base
  // steps) so a side can never collapse to null just because its smallest
  // widened step overshoots the base pass-point, and swap the relative
  // "closer to target than to the boundary" ordering for absolute clearance:
  // ≥0.035 from every non-target palette swatch, ≥0.025 from every avoid and
  // contrast-caution sample.
  const cautionAvoidLabs: OklabColor[] = [];
  for (const entry of [...palette.avoid, ...palette.contrastCautions]) {
    for (const hex of entry.sampleHexes) {
      const lab = hexToOklab(hex);
      if (lab !== null) {
        cautionAvoidLabs.push(lab);
      }
    }
  }

  const buildLadder = (maxDL: number, widened: boolean): number[] => {
    const steps = new Set<number>();
    for (const factor of RANGE_SHRINK_FACTORS) {
      steps.add(maxDL * factor);
      if (widened) {
        const baseStep = BASE_RANGE_DL * factor;
        if (baseStep <= maxDL + 1e-9) {
          steps.add(baseStep);
        }
      }
    }
    return [...steps]
      .filter((dL) => dL >= MIN_RANGE_STEP_DL)
      .sort((a, b) => b - a);
  };

  const pickSide = (
    dir: 1 | -1,
    maxDL: number,
    widened: boolean,
  ): string | null => {
    for (const dL of buildLadder(maxDL, widened)) {
      if (dL < MIN_RANGE_STEP_DL) {
        continue;
      }
      const candHex = oklchToHex({
        L: target.L + dir * dL,
        C: target.C,
        h: target.h,
      });
      if (candHex === normalizedTarget) {
        continue;
      }
      const candLab = hexToOklab(candHex);
      if (candLab === null) {
        continue;
      }
      const actualDL = (candLab.L - target.L) * dir;
      if (actualDL < MIN_RANGE_STEP_DL) {
        continue;
      }
      const candC = Math.hypot(candLab.a, candLab.b);
      if (target.C - candC > MAX_RANGE_CHROMA_LOSS) {
        continue;
      }
      const distTarget = oklabDistance(candLab, target);
      const safeFromAll = widened
        ? boundaryLabs.every(
            (lab) => oklabDistance(candLab, lab) >= MIN_BOUNDARY_CLEARANCE,
          ) &&
          paletteLabs.every(
            (lab) => oklabDistance(candLab, lab) >= PALETTE_COLLISION_DISTANCE,
          ) &&
          cautionAvoidLabs.every(
            (lab) => oklabDistance(candLab, lab) >= MIN_BOUNDARY_CLEARANCE,
          )
        : boundaryLabs.every((lab) => {
            const distBound = oklabDistance(candLab, lab);
            return (
              distTarget < distBound && distBound >= MIN_BOUNDARY_CLEARANCE
            );
          });
      if (safeFromAll) {
        return candHex;
      }
    }
    return null;
  };

  return {
    lighterHex: pickSide(1, maxLightDL, widenedLight),
    targetHex: normalizedTarget,
    darkerHex: pickSide(-1, maxDarkDL, widenedDark),
  };
}
