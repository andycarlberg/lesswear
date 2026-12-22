import {
  type RetailColorFamily,
  SWATCH_CATALOG_LIST,
} from "@/data/swatchCatalog";
import type { ColorValue } from "@/types/wardrobe";

export type { RetailColorFamily };

export const RETAIL_FAMILY_BY_SWATCH_NAME: ReadonlyMap<
  string,
  RetailColorFamily
> = new Map(
  SWATCH_CATALOG_LIST.map((entry) => [entry.name, entry.retailFamily]),
);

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
