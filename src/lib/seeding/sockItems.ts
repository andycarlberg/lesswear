import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables";
import {
  BOOT_CREW_TARGET_BY_CLIMATE,
  CASUAL_DRESS_EVERYDAY_DAYS_SHARE,
  CASUAL_DRESS_SMART_DAYS_SHARE,
  CREW_EVERYDAY_DAYS_SHARE,
  CREW_LOUNGE_DAYS_SHARE,
  DRESS_SOCK_DAYS_SHARE,
  MAX_NO_SHOW_TARGET,
  MAX_SOCK_GROUP_TARGET,
  NO_SHOW_DAYS_SHARE,
  SOCK_BOTTOM_TYPES_BY_BAND,
  SOCK_COLOR_PREFERENCE_BY_TYPE,
  SOCK_DENIM_SOCK_COLOR,
  SOCK_FALLBACK_COLOR_BY_LEATHER_TONE,
  SOCK_MAX_GROUPS_BY_TYPE,
  SOCK_MIN_PAIRS_PER_GROUP,
  SOCK_NEUTRAL_FAMILY_NAMES,
  SOCK_SECOND_STATIC_GROUP_MIN_TOTAL,
  SOCK_TARGET_BUFFER,
  type SockBottomBand,
} from "@/data/sockSeedingTables";
import {
  type ColorPalette,
  type ColorSwatch,
  type DressTier,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  type GarmentType,
  type PaletteId,
  SOCK_GARMENT_TYPES,
  type SockGarmentType,
  type StarterRoutine,
  type WardrobeItem,
} from "@/types/wardrobe";
import { allocateUniqueId } from "./idAllocation";
import { CATALOG_VALUE_BY_LOWER_NAME } from "./swatchIndex";

const SOCK_GARMENT_TYPE_SET: ReadonlySet<string> = new Set(SOCK_GARMENT_TYPES);

/** Issue #109: true only for the five sock group garment types. */
export function isSockGarmentType(
  garmentType: GarmentType,
): garmentType is SockGarmentType {
  return SOCK_GARMENT_TYPE_SET.has(garmentType);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Issue #109: computes seeded pair targets per sock group from the routine
 * (and, for boot socks, the wardrobe's actual boots). No footwear-driven
 * subtraction exists at this layer, so no-show counts can never be reduced
 * for sandals/sockless shoes (the structural sandal rule).
 *
 * `items` makes the boot-sock gate source-driven: wool boot socks belong
 * with boots the wardrobe actually HAS — a cold routine whose wardrobe
 * keeps no boots seeds none, and a mostly-warm wardrobe that kept its
 * boots still gets its wool stack. Without `items` (preview/test callers),
 * the historical tier gate applies as an approximation.
 *
 * One pair = one wear between washes: targets scale from each tier's
 * COVERAGE_DAYS_BY_TIER days plus a one-pair buffer, and are starting points
 * the user adjusts.
 */
export function computeSockDemand(
  routine: StarterRoutine,
  items?: readonly WardrobeItem[],
): Record<SockGarmentType, number> {
  const { coverage, climate } = routine;
  const days = (tier: DressTier) => COVERAGE_DAYS_BY_TIER[coverage[tier]];
  const isActive = (tier: DressTier) => coverage[tier] !== "never";
  const warm = climate !== "mostly-cold";
  const cold = routine.climate !== "mostly-warm";

  const loungeDays = days("lounge");
  const everydayDays = days("everyday");
  const smartDays = days("smart-casual");
  const bizDays = days("business-casual");
  const formalDays = days("formal");

  return {
    "dress-socks":
      isActive("business-casual") || isActive("formal")
        ? clamp(
            Math.ceil((bizDays + formalDays) * DRESS_SOCK_DAYS_SHARE) +
              SOCK_TARGET_BUFFER,
            2,
            MAX_SOCK_GROUP_TARGET,
          )
        : 0,
    "casual-dress-socks":
      // Issue #125: the thin-weave, bottom-matched stack sizes from the
      // tiers it actually serves (everyday + smart-casual); cold-weather
      // lounge wear gets its own cushioned crew group below.
      isActive("everyday") || isActive("smart-casual")
        ? clamp(
            Math.ceil(
              everydayDays * CASUAL_DRESS_EVERYDAY_DAYS_SHARE +
                smartDays * CASUAL_DRESS_SMART_DAYS_SHARE,
            ) + SOCK_TARGET_BUFFER,
            2,
            MAX_SOCK_GROUP_TARGET,
          )
        : 0,
    "crew-socks":
      // Cushioned, color-flexible housewear: cold-weather lounge days only
      // (warm-weather lounge stays with no-show liners or barefoot), with
      // everyday jeans wear adding its own share — one pair per wear
      // between washes.
      isActive("everyday") || (cold && isActive("lounge"))
        ? clamp(
            Math.ceil(
              everydayDays * CREW_EVERYDAY_DAYS_SHARE +
                (cold ? loungeDays * CREW_LOUNGE_DAYS_SHARE : 0),
            ) + SOCK_TARGET_BUFFER,
            2,
            MAX_SOCK_GROUP_TARGET,
          )
        : 0,
    "no-show-socks":
      warm &&
      (isActive("lounge") || isActive("everyday") || isActive("smart-casual"))
        ? clamp(
            Math.ceil(
              (everydayDays + smartDays + (warm ? loungeDays : 0)) *
                NO_SHOW_DAYS_SHARE,
            ) + SOCK_TARGET_BUFFER,
            2,
            MAX_NO_SHOW_TARGET,
          )
        : 0,
    "boot-socks":
      // Boots-presence gate (with items): the wool stack belongs with boots
      // the wardrobe actually has — post-sync items include boots the same
      // sync adds, so one sync reconciles the sock drawer with the
      // resulting wardrobe. Mostly-warm wardrobes keep no wool stack (the
      // climate table has no warm-season boot cadence). Without items the
      // tier gate approximates it (the seeding rule that mints boots in
      // the first place).
      items !== undefined
        ? (() => {
            if (climate === "four-season" || climate === "mostly-cold") {
              const bootTarget: number = BOOT_CREW_TARGET_BY_CLIMATE[climate];
              return items.some((item) => item.garmentType === "boots")
                ? bootTarget
                : 0;
            }
            return 0;
          })()
        : cold &&
            (isActive("everyday") ||
              isActive("smart-casual") ||
              isActive("business-casual"))
          ? BOOT_CREW_TARGET_BY_CLIMATE[
              climate === "four-season" ? "four-season" : "mostly-cold"
            ]
          : 0,
  };
}

/**
 * Resolves a sock group's color OUTSIDE the allocation ledger so existing
 * seeded slot colors never drift: the first palette swatch matching the
 * type's preferred names wins, falling back to the palette's lightest-value
 * swatch (no-show color is flexible in reality but WardrobeItem requires a
 * color), then to the palette's first swatch.
 */
export function resolveSockColor(
  garmentType: SockGarmentType,
  palette: ColorPalette,
): ColorSwatch {
  for (const preferredName of SOCK_COLOR_PREFERENCE_BY_TYPE[garmentType]) {
    const preferred = palette.swatches.find(
      (swatch) => swatch.name === preferredName,
    );
    if (preferred) {
      return preferred;
    }
  }

  const lightSwatch = palette.swatches.find(
    (swatch) =>
      CATALOG_VALUE_BY_LOWER_NAME.get(swatch.name.toLowerCase()) === "light",
  );
  if (lightSwatch) {
    return lightSwatch;
  }

  const firstSwatch = palette.swatches[0];
  if (!firstSwatch) {
    throw new Error(
      `Palette "${palette.id}" has no swatches to resolve sock colors from.`,
    );
  }
  return firstSwatch;
}

/**
 * The routine-derived season per sock group (issue #125: crew is
 * Year-Round cushioned housewear; the thin casual-dress stack lightens to
 * Warm in mostly-warm climates; boot wool is Cold; dress socks are thin
 * Year-Round; no-show liners are Warm). Shared by minting and by sync's
 * untouched-group season reconciliation.
 */
export function sockSeasonFor(
  garmentType: SockGarmentType,
  routine: StarterRoutine,
): WardrobeItem["season"] {
  if (garmentType === "boot-socks") {
    return "Cold";
  }
  if (garmentType === "no-show-socks") {
    return "Warm";
  }
  if (garmentType === "crew-socks") {
    return "Year-Round";
  }
  if (garmentType === "casual-dress-socks") {
    return routine.climate === "mostly-warm" ? "Warm" : "Year-Round";
  }
  return "Year-Round";
}

/**
 * The seeded sock-group title convention: color-flexible placeholder
 * stacks (no-show, crew) stay bare instead of leading with an arbitrary
 * placeholder color, while trouser-driven stacks lead with their color.
 * Shared by `mintSockItem` and the add-form default-title builder
 * (`buildDefaultItemTitle`, issue #208) so custom sock adds match seeded
 * groups verbatim.
 */
export function sockGroupTitle(
  garmentType: SockGarmentType,
  colorName: string,
): string {
  const colorLabel = colorName.trim();
  if (
    garmentType === "no-show-socks" ||
    garmentType === "crew-socks" ||
    colorLabel === ""
  ) {
    return GARMENT_LABEL_BY_TYPE[garmentType];
  }
  return `${colorLabel} ${GARMENT_LABEL_BY_TYPE[garmentType]}`;
}

/**
 * Mints one sock group WardrobeItem: a homogeneous group of pairs carrying
 * owned/target counts, seeded at `Need` with `ownedCount` 0. Deliberately
 * bypasses pendingSlots/allocateWardrobeColors (zero ledger interaction).
 * The color comes from the caller's PLANNED group (planSockGroups resolves
 * trouser-driven or fallback colors upstream), never re-resolved here.
 */
export function mintSockItem(params: {
  garmentType: SockGarmentType;
  targetCount: number;
  colorName: string;
  colorHex: string;
  paletteId: PaletteId;
  routine: StarterRoutine;
  usedIds: Set<string>;
}): WardrobeItem {
  const {
    garmentType,
    targetCount,
    colorName,
    colorHex,
    paletteId,
    routine,
    usedIds,
  } = params;
  const season = sockSeasonFor(garmentType, routine);

  return {
    id: allocateUniqueId(paletteId, `accessories-${garmentType}`, usedIds),
    title: sockGroupTitle(garmentType, colorName),
    category: GARMENT_CATEGORY_BY_TYPE[garmentType],
    garmentType,
    colorName,
    colorHex,
    season,
    status: "Need",
    notes: "",
    ownedCount: 0,
    targetCount,
  };
}

/** One planned color group for a sock type (issue #109 follow-up). */
export interface PlannedSockGroup {
  garmentType: SockGarmentType;
  colorName: string;
  colorHex: string;
  targetCount: number;
}

interface WeightedColor {
  colorName: string;
  colorHex: string;
  weight: number;
}

/**
 * Largest-remainder integer split of `total` across the weighted colors:
 * base = floor(total * weight / W), then the remainder pairs go one at a
 * time to the largest fractional part, ties broken by larger weight then
 * color name ascending. Returns shares aligned to the input order.
 */
function splitByLargestRemainder(
  total: number,
  weights: readonly WeightedColor[],
): number[] {
  const totalWeight = weights.reduce((sum, entry) => sum + entry.weight, 0);
  const shares = weights.map(() => 0);
  if (totalWeight <= 0 || total <= 0) {
    return shares;
  }

  let distributed = 0;
  const remainderOrder = weights
    .map((entry, index) => {
      const exact = (total * entry.weight) / totalWeight;
      const base = Math.floor(exact);
      shares[index] = base;
      distributed += base;
      return {
        index,
        // Integer remainder comparison: (total * weight) % totalWeight
        // shares its denominator across entries, so unequal remainders keep
        // their true order and exact ties reach the weight/name tie-break
        // without float-arithmetic noise (2.4 - 2 < 0.4 can misorder).
        remainder: (total * entry.weight) % totalWeight,
        weight: entry.weight,
        name: entry.colorName,
      };
    })
    .sort(
      (first, second) =>
        second.remainder - first.remainder ||
        second.weight - first.weight ||
        first.name.localeCompare(second.name),
    );

  let remaining = total - distributed;
  for (const entry of remainderOrder) {
    if (remaining <= 0) {
      break;
    }
    const share = shares[entry.index];
    if (share === undefined) {
      continue;
    }
    shares[entry.index] = share + 1;
    remaining -= 1;
  }
  return shares;
}

/**
 * Even split for totals below the 2-pair-per-group floor: every group gets
 * floor(total / n) pairs and each leftover pair goes to the larger weight,
 * ties by color name ascending.
 */
function splitEvenly(
  total: number,
  weights: readonly WeightedColor[],
): number[] {
  const groupCount = weights.length;
  if (groupCount === 0 || total <= 0) {
    return weights.map(() => 0);
  }
  const base = Math.floor(total / groupCount);
  let remaining = total - base * groupCount;
  const order = weights
    .map((entry, index) => ({
      index,
      weight: entry.weight,
      name: entry.colorName,
    }))
    .sort(
      (first, second) =>
        second.weight - first.weight || first.name.localeCompare(second.name),
    );
  const shares = weights.map(() => base);
  for (const entry of order) {
    if (remaining <= 0) {
      break;
    }
    const share = shares[entry.index];
    if (share === undefined) {
      continue;
    }
    shares[entry.index] = share + 1;
    remaining -= 1;
  }
  return shares;
}

/**
 * Enforces the 2-pair floor in place by moving one pair at a time from the
 * largest group (ties: name ascending) to a group below the floor. Only
 * called when total >= SOCK_MIN_PAIRS_PER_GROUP * groupCount, so the donor
 * always stays at or above the floor.
 */
function enforcePairFloor(
  shares: number[],
  weights: readonly WeightedColor[],
): void {
  const floor = SOCK_MIN_PAIRS_PER_GROUP;
  for (;;) {
    const deficient = weights
      .map((entry, index) => ({
        index,
        name: entry.colorName,
        share: shares[index] ?? 0,
      }))
      .filter((entry) => entry.share < floor)
      .sort((first, second) => first.name.localeCompare(second.name));
    const donor = deficient.length === 0 ? undefined : deficient[0];
    if (donor === undefined) {
      return;
    }
    const givers = weights
      .map((entry, index) => ({
        index,
        name: entry.colorName,
        share: shares[index] ?? 0,
      }))
      .filter((entry) => entry.share > floor)
      .sort(
        (first, second) =>
          second.share - first.share || first.name.localeCompare(second.name),
      );
    const giver = givers[0];
    if (giver === undefined) {
      return;
    }
    const donorShare = shares[donor.index];
    const giverShare = shares[giver.index];
    if (donorShare === undefined || giverShare === undefined) {
      return;
    }
    shares[donor.index] = donorShare + 1;
    shares[giver.index] = giverShare - 1;
  }
}

/** Splits `total` pairs across the group's weighted colors (rule f). */
function splitDemand(
  total: number,
  weights: readonly WeightedColor[],
): number[] {
  if (weights.length <= 1) {
    return weights.map(() => total);
  }
  if (total < SOCK_MIN_PAIRS_PER_GROUP * weights.length) {
    return splitEvenly(total, weights);
  }
  const shares = splitByLargestRemainder(total, weights);
  enforcePairFloor(shares, weights);
  return shares;
}

function orderedGroups(
  planned: readonly PlannedSockGroup[],
): readonly PlannedSockGroup[] {
  return [...planned].sort(
    (first, second) =>
      second.targetCount - first.targetCount ||
      first.colorName.localeCompare(second.colorName),
  );
}

/**
 * Plans the sock color groups for a routine against the wardrobe's actual
 * bottoms (the BUILT capsule on the mint path, survivingItems on the sync
 * path). Pure: same inputs always yield the same groups.
 *
 * Per sock type with demand > 0:
 * - no-show-socks, boot-socks, and crew-socks keep their single-group static
 *   behavior (lightest neutral / Charcoal-first / Light Gray-first via
 *   resolveSockColor).
 * - dress-socks mirror the dress band's suits and trousers (chinos are
 *   casual-band): the top suit color is guaranteed a slot in the dress-sock
 *   cap when present, while pair counts weight by routine demand (`formal`
 *   across suits vs. `business-casual` + `smart-casual` across trousers;
 *   non-neutral bottoms are absorbed into qualifying weights; the leatherTone
 *   fallback fires only at zero qualifying colors).
 * - casual-dress-socks mirror the casual band's jeans+chinos+trousers
 *   (denim maps to Navy), falling back to the static preference list at
 *   zero qualifying colors, doubling only at >=
 *   SOCK_SECOND_STATIC_GROUP_MIN_TOTAL pairs.
 */
export function planSockGroups(params: {
  routine: StarterRoutine;
  items: readonly WardrobeItem[];
  palette: ColorPalette;
}): readonly PlannedSockGroup[] {
  const { routine, items, palette } = params;
  const demand = computeSockDemand(routine, params.items);
  const groups: PlannedSockGroup[] = [];

  for (const sockType of SOCK_GARMENT_TYPES) {
    const total = demand[sockType];
    if (total <= 0) {
      continue;
    }

    // no-show/boot/crew keep their existing single-group static colors:
    // crew-socks are color-flexible cushioned housewear, never
    // bottom-color-matched (joggers and lounge-shorts stay out of all
    // bottom bands).
    if (
      sockType === "no-show-socks" ||
      sockType === "boot-socks" ||
      sockType === "crew-socks"
    ) {
      const swatch = resolveSockColor(sockType, palette);
      groups.push({
        garmentType: sockType,
        colorName: swatch.name,
        colorHex: swatch.hex,
        targetCount: total,
      });
      continue;
    }

    // Only the bottom-matched types reach here (the static branch above
    // absorbs no-show/boot/crew): casual-dress-socks own the casual band.
    const band: SockBottomBand =
      sockType === "casual-dress-socks" ? "casual" : "dress";
    const bandTypes: readonly GarmentType[] = SOCK_BOTTOM_TYPES_BY_BAND[band];
    // Deterministic bottom order: representative selection (the first
    // bottom seen per color) must not depend on the wardrobe's item order,
    // so two same-mapped washes always resolve to the same sock shade.
    const bandBottoms = items
      .filter((item) => bandTypes.includes(item.garmentType))
      .sort(
        (first, second) =>
          first.garmentType.localeCompare(second.garmentType) ||
          first.colorName.localeCompare(second.colorName) ||
          first.id.localeCompare(second.id),
      );

    // Shades resolve PER BOTTOM before grouping: buckets key on the resolved
    // hex so two bottoms sharing a display name but differing in shade keep
    // separate stacks (and sync — which matches by hex — sees the same
    // identity the planner does), while repeated bottoms of the same shade
    // combine. The display name is the first sorted bottom's.
    const suitCount =
      band === "dress"
        ? bandBottoms.filter((bottom) => bottom.garmentType === "suit").length
        : 0;
    const trouserCount = band === "dress" ? bandBottoms.length - suitCount : 0;
    const formalDays = COVERAGE_DAYS_BY_TIER[routine.coverage.formal];
    const bizDays = COVERAGE_DAYS_BY_TIER[routine.coverage["business-casual"]];
    const smartDays = COVERAGE_DAYS_BY_TIER[routine.coverage["smart-casual"]];
    const perSuitWeight =
      Math.max(1, formalDays * 2) * Math.max(1, trouserCount);
    const perTrouserWeight =
      Math.max(1, bizDays * 2 + smartDays) * Math.max(1, suitCount);

    const shadeBuckets = new Map<
      string,
      {
        colorName: string;
        colorHex: string;
        fromDenimMapping: boolean;
        hasSuit: boolean;
        weight: number;
      }
    >();
    let absorbedWeight = 0;
    for (const bottom of bandBottoms) {
      const isSuit = band === "dress" && bottom.garmentType === "suit";
      const itemWeight =
        band === "dress" ? (isSuit ? perSuitWeight : perTrouserWeight) : 1;
      // Neutral-family names qualify first (a Charcoal wash of jeans is a
      // Charcoal sock, not a Navy one); the denim mapping only rescues
      // washes that are NOT already sock neutrals (Slate Blue/indigo jeans
      // pair with navy socks regardless of the wash's own name).
      const qualifiedName = SOCK_NEUTRAL_FAMILY_NAMES.has(bottom.colorName)
        ? bottom.colorName
        : band === "casual" && bottom.garmentType === "jeans"
          ? SOCK_DENIM_SOCK_COLOR
          : undefined;
      if (qualifiedName === undefined) {
        absorbedWeight += itemWeight;
        continue;
      }
      const fromDenimMapping = qualifiedName !== bottom.colorName;
      const paletteSwatch = palette.swatches.find(
        (swatch) => swatch.name === qualifiedName,
      );
      // A mapped color resolves to the canonical palette swatch when it is
      // resident (the mapping targets Navy, not the wash); without a
      // resident swatch the bottom keeps its own wash as name AND shade
      // (a "Navy"-labeled group with a slate-blue hex would mislabel the
      // color). Name-qualified colors use the palette shade only when the
      // bottom's actual hex matches — a custom trouser labeled "Charcoal"
      // with a different hex keeps its own shade.
      let resolvedColorName = bottom.colorName;
      let resolvedColorHex = bottom.colorHex;
      if (paletteSwatch) {
        if (
          fromDenimMapping ||
          bottom.colorHex.trim().toUpperCase() ===
            paletteSwatch.hex.trim().toUpperCase()
        ) {
          resolvedColorName = paletteSwatch.name;
          resolvedColorHex = paletteSwatch.hex;
        }
      }
      const bucketKey = resolvedColorHex.trim().toUpperCase();
      const bucket = shadeBuckets.get(bucketKey);
      if (bucket === undefined) {
        shadeBuckets.set(bucketKey, {
          colorName: resolvedColorName,
          colorHex: resolvedColorHex,
          fromDenimMapping,
          hasSuit: isSuit,
          weight: itemWeight,
        });
      } else {
        bucket.hasSuit = bucket.hasSuit || isSuit;
        bucket.weight += itemWeight;
      }
    }

    let planned: PlannedSockGroup[];
    const qualifyingShades = [...shadeBuckets.values()];
    if (qualifyingShades.length === 0) {
      planned = planStaticFallbackGroups(sockType, total, palette);
    } else {
      let weights: (WeightedColor & { readonly hasSuit: boolean })[] =
        qualifyingShades.map((bucket) => ({
          colorName: bucket.colorName,
          colorHex: bucket.colorHex,
          hasSuit: bucket.hasSuit,
          weight: bucket.weight,
        }));
      if (absorbedWeight > 0) {
        const absorbedShares = splitByLargestRemainder(absorbedWeight, weights);
        weights = weights.map((entry, index) => ({
          ...entry,
          weight: entry.weight + (absorbedShares[index] ?? 0),
        }));
      }
      // Selection is capped three ways — per-type cap, available distinct
      // shades, and the PAIR TOTAL — so a thin-demand routine (e.g. formal
      // rarely = 2 pairs) can never select more color groups than it has
      // pairs to fill; splitting across more groups than pairs would mint a
      // validator-invalid targetCount 0 item.
      const maxGroups = Math.min(
        SOCK_MAX_GROUPS_BY_TYPE[sockType],
        weights.length,
        total,
      );
      const sorted = [...weights].sort(
        (first, second) =>
          second.weight - first.weight ||
          first.colorName.localeCompare(second.colorName),
      );
      let selected = sorted.slice(0, maxGroups);
      if (band === "dress" && maxGroups > 0) {
        const topSuitIndex = sorted.findIndex((entry) => entry.hasSuit);
        if (topSuitIndex >= maxGroups) {
          const topSuitEntry = sorted[topSuitIndex];
          if (topSuitEntry !== undefined) {
            selected = [...sorted.slice(0, maxGroups - 1), topSuitEntry].sort(
              (first, second) =>
                second.weight - first.weight ||
                first.colorName.localeCompare(second.colorName),
            );
          }
        }
      }
      const shares = splitDemand(total, selected);
      planned = selected.map((entry, index) => ({
        garmentType: sockType,
        colorName: entry.colorName,
        colorHex: entry.colorHex,
        targetCount: shares[index] ?? 0,
      }));
    }

    groups.push(...orderedGroups(planned));
  }

  return groups;
}

function resolveSwatchColors(
  sockType: SockGarmentType,
  palette: ColorPalette,
): { colorName: string; colorHex: string } {
  const swatch = resolveSockColor(sockType, palette);
  return { colorName: swatch.name, colorHex: swatch.hex };
}

/**
 * Zero-qualifying-bottom fallback. Dress band resolves the palette's
 * dominant shoe leather; if that swatch is not resident, it falls through to
 * the static preference resolution. Casual band uses the static preference
 * list, doubling to the next distinct resident preference only when the
 * total reaches SOCK_SECOND_STATIC_GROUP_MIN_TOTAL. Static groups carry
 * equal weights, so the split is even with remainders to name ascending.
 */
function planStaticFallbackGroups(
  sockType: SockGarmentType,
  total: number,
  palette: ColorPalette,
): PlannedSockGroup[] {
  const groupColors: { colorName: string; colorHex: string }[] = [];
  if (sockType === "dress-socks") {
    const fallbackName =
      SOCK_FALLBACK_COLOR_BY_LEATHER_TONE[palette.characteristics.leatherTone];
    const fallbackSwatch = palette.swatches.find(
      (swatch) => swatch.name === fallbackName,
    );
    groupColors.push(
      fallbackSwatch
        ? { colorName: fallbackSwatch.name, colorHex: fallbackSwatch.hex }
        : resolveSwatchColors(sockType, palette),
    );
  } else {
    const primary = resolveSockColor(sockType, palette);
    groupColors.push({ colorName: primary.name, colorHex: primary.hex });
    if (total >= SOCK_SECOND_STATIC_GROUP_MIN_TOTAL) {
      const secondName = SOCK_COLOR_PREFERENCE_BY_TYPE[sockType].find(
        (name) =>
          name !== primary.name &&
          palette.swatches.some((swatch) => swatch.name === name),
      );
      if (secondName !== undefined) {
        const secondSwatch = palette.swatches.find(
          (swatch) => swatch.name === secondName,
        );
        if (secondSwatch) {
          groupColors.push({
            colorName: secondSwatch.name,
            colorHex: secondSwatch.hex,
          });
        }
      }
    }
  }

  const weights: WeightedColor[] = groupColors.map((color) => ({
    colorName: color.colorName,
    colorHex: color.colorHex,
    weight: 1,
  }));
  const shares = splitDemand(total, weights);
  return groupColors.map((color, index) => ({
    garmentType: sockType,
    colorName: color.colorName,
    colorHex: color.colorHex,
    targetCount: shares[index] ?? 0,
  }));
}

/** Sums pair counts across the wardrobe's sock groups (issue #109). */
export function summarizeSockPairs(items: readonly WardrobeItem[]): {
  groupCount: number;
  ownedPairs: number;
  targetPairs: number;
} {
  let groupCount = 0;
  let ownedPairs = 0;
  let targetPairs = 0;
  for (const item of items) {
    if (!isSockGarmentType(item.garmentType)) {
      continue;
    }
    groupCount += 1;
    ownedPairs += item.ownedCount ?? 0;
    targetPairs += item.targetCount ?? 0;
  }
  return { groupCount, ownedPairs, targetPairs };
}
