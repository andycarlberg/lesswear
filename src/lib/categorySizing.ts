import {
  type Category,
  type CategorySizes,
  SIZABLE_CATEGORIES,
  type SizableCategory,
} from "@/types/wardrobe";

const SIZABLE_CATEGORY_SET = new Set<string>(SIZABLE_CATEGORIES);

export function isSizableCategory(
  category: Category,
): category is SizableCategory {
  return SIZABLE_CATEGORY_SET.has(category);
}

export function getCategorySize(
  categorySizes: CategorySizes | undefined,
  category: Category,
): string | null {
  if (!categorySizes || !isSizableCategory(category)) {
    return null;
  }

  const raw = categorySizes[category];
  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}
