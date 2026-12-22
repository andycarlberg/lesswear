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
