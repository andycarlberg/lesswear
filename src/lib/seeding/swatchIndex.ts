import {
  type CatalogSwatch,
  COLOR_LANE_BY_RETAIL_FAMILY,
  type ColorLane,
  FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN,
  type MaterialDomain,
  type RetailColorFamily,
  SOFT_WHITE_TEMPERATURE_RACK_CUES,
  SWATCH_CATALOG,
  SWATCH_CATALOG_LIST,
  SWATCH_RACK_CUE_OVERRIDES,
  type SwatchId,
} from "@/data/swatchCatalog";
import type {
  ColorTemperature,
  ColorValue,
  MaterialFinish,
} from "@/types/wardrobe";

export type { MaterialDomain, RetailColorFamily, SwatchId };

export const RETAIL_FAMILY_BY_SWATCH_NAME: ReadonlyMap<
  string,
  RetailColorFamily
> = new Map(
  SWATCH_CATALOG_LIST.map((entry) => [entry.name, entry.retailFamily]),
);

const _swatchById = new Map<SwatchId, CatalogSwatch>();
const _swatchIdByHex = new Map<string, SwatchId>();
const _swatchIdByLowerName = new Map<string, SwatchId>();
const _swatchIdsByLane = new Map<ColorLane, SwatchId[]>();

for (const [id, entry] of Object.entries(SWATCH_CATALOG) as [
  SwatchId,
  CatalogSwatch,
][]) {
  _swatchById.set(id, entry);
  const hexKey = entry.hex.toUpperCase();
  if (!_swatchIdByHex.has(hexKey)) {
    _swatchIdByHex.set(hexKey, id);
  }
  const nameKey = entry.name.trim().toLowerCase();
  if (!_swatchIdByLowerName.has(nameKey)) {
    _swatchIdByLowerName.set(nameKey, id);
  }
  const lane = COLOR_LANE_BY_RETAIL_FAMILY[entry.retailFamily];
  const laneList = _swatchIdsByLane.get(lane);
  if (laneList !== undefined) {
    laneList.push(id);
  } else {
    _swatchIdsByLane.set(lane, [id]);
  }
}

export const CATALOG_SWATCH_BY_ID: ReadonlyMap<SwatchId, CatalogSwatch> =
  _swatchById;

export const CATALOG_SWATCH_ID_BY_HEX: ReadonlyMap<string, SwatchId> =
  _swatchIdByHex;

export const CATALOG_SWATCH_ID_BY_LOWER_NAME: ReadonlyMap<string, SwatchId> =
  _swatchIdByLowerName;

export const CATALOG_SWATCH_IDS_BY_LANE: ReadonlyMap<
  ColorLane,
  readonly SwatchId[]
> = _swatchIdsByLane;

export function getColorLaneForRetailFamily(
  family: RetailColorFamily,
): ColorLane {
  return COLOR_LANE_BY_RETAIL_FAMILY[family];
}

export function getSwatchRackCueOverride(
  swatchId: SwatchId,
  domain: MaterialDomain,
): string | undefined {
  return SWATCH_RACK_CUE_OVERRIDES[swatchId]?.[domain];
}

/**
 * Exhaustive route from `ColorTemperature` to the soft-white cue lane.
 * `neutral` palettes read as cool — they must never silently land on the warm
 * `natural, ecru, or bone` cues, and a future `COLOR_TEMPERATURES` addition
 * breaks compilation here instead of mis-routing.
 */
const SOFT_WHITE_CUE_LANE_BY_TEMPERATURE: Readonly<
  Record<ColorTemperature, "cool" | "warm">
> = {
  cool: "cool",
  neutral: "cool",
  warm: "warm",
};

/**
 * Temperature-split rack cue for the soft-whites family (the only family
 * whose retail rack language diverges by palette temperature). When `domain`
 * is provided, only a temperature-specific domain cue matches — so
 * `SWATCH_RACK_CUE_OVERRIDES` entries like `dress-woven`/`tailoring` still
 * win through `getSwatchRackCueOverride` for domains the table does not
 * cover — and without a domain the lane's base cue resolves. The warm lane
 * is absent from the table, so warm palettes return `undefined` and every
 * family member falls through to its own catalog cue.
 */
export function getSoftWhiteTemperatureRackCue(
  temperature: ColorTemperature,
  domain: MaterialDomain | undefined,
): string | undefined {
  const byDomain =
    SOFT_WHITE_TEMPERATURE_RACK_CUES[
      SOFT_WHITE_CUE_LANE_BY_TEMPERATURE[temperature]
    ];
  if (byDomain === undefined) {
    return undefined;
  }
  if (domain !== undefined) {
    return byDomain[domain];
  }
  return byDomain.base;
}

export function getFinishRackCueTemplate(
  domain: MaterialDomain,
  finish: MaterialFinish,
): string | undefined {
  return FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[domain]?.[finish];
}

export const CATALOG_VALUE_BY_HEX: ReadonlyMap<string, ColorValue> = new Map(
  SWATCH_CATALOG_LIST.map((entry) => [entry.hex.toUpperCase(), entry.value]),
);

export const CATALOG_VALUE_BY_LOWER_NAME: ReadonlyMap<string, ColorValue> =
  new Map(
    SWATCH_CATALOG_LIST.map((entry) => [entry.name.toLowerCase(), entry.value]),
  );

export const VIVID_CATALOG_NAMES: ReadonlySet<string> = new Set(
  SWATCH_CATALOG_LIST.filter((entry) => entry.chroma === "vivid").map(
    (entry) => entry.name,
  ),
);

export const VIVID_CATALOG_HEX_TO_NAME: ReadonlyMap<string, string> = new Map(
  SWATCH_CATALOG_LIST.filter((entry) => entry.chroma === "vivid").map(
    (entry) => [entry.hex.toUpperCase(), entry.name],
  ),
);

export const CATALOG_SWATCH_NAMES: readonly string[] = SWATCH_CATALOG_LIST.map(
  (entry) => entry.name,
);

const _rackCueByHex = new Map<string, string>();
const _rackCueByLowerName = new Map<string, string>();
for (const entry of SWATCH_CATALOG_LIST) {
  const hexKey = entry.hex.toUpperCase();
  if (!_rackCueByHex.has(hexKey)) {
    _rackCueByHex.set(hexKey, entry.rackCue);
  }
  const nameKey = entry.name.trim().toLowerCase();
  if (!_rackCueByLowerName.has(nameKey)) {
    _rackCueByLowerName.set(nameKey, entry.rackCue);
  }
}

export const CATALOG_RACK_CUE_BY_HEX: ReadonlyMap<string, string> =
  _rackCueByHex;

export const CATALOG_RACK_CUE_BY_LOWER_NAME: ReadonlyMap<string, string> =
  _rackCueByLowerName;
