import { ELIGIBLE_FINISHES_BY_GARMENT_TYPE } from "@/data/garmentMaterials";
import {
  type GarmentType,
  MATERIAL_FINISHES,
  type MaterialFinish,
  type WardrobeItem,
} from "@/types/wardrobe";

const VALID_MATERIAL_FINISHES: ReadonlySet<string> = new Set(MATERIAL_FINISHES);

export function isMaterialFinish(value: unknown): value is MaterialFinish {
  return typeof value === "string" && VALID_MATERIAL_FINISHES.has(value);
}

export function isMultiFinishGarmentType(garmentType: GarmentType): boolean {
  const eligible = ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType];
  return eligible !== undefined && eligible.size > 1;
}

export function isValidMultiFinish(
  garmentType: string,
  value: unknown,
): value is MaterialFinish {
  if (!isMaterialFinish(value)) {
    return false;
  }
  if (!Object.hasOwn(ELIGIBLE_FINISHES_BY_GARMENT_TYPE, garmentType)) {
    return false;
  }
  const eligible =
    ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType as GarmentType];
  return eligible !== undefined && eligible.size > 1 && eligible.has(value);
}

/**
 * Issue #199: the store owns the optional item.finish contract at the mutation
 * boundary. Only multi-finish silhouettes keep a valid finish key; cleared
 * (`undefined`), invalid, single-finish, or non-finish values strip the key
 * completely (key absent, never `finish: undefined`).
 */
export function normalizeItemFinish(item: WardrobeItem): WardrobeItem {
  if (!Object.hasOwn(item, "finish")) {
    return item;
  }
  if (
    item.finish !== undefined &&
    isValidMultiFinish(item.garmentType, item.finish)
  ) {
    return item;
  }
  const cleaned: WardrobeItem = { ...item };
  delete cleaned.finish;
  return cleaned;
}
