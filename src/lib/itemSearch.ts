import {
  DEFAULT_SEARCH_ENGINE,
  GARMENT_LABEL_BY_TYPE,
  type GarmentType,
  type ItemStatus,
  SEARCH_ENGINES,
  type SearchEngine,
  type WardrobeTrack,
} from "@/types/wardrobe";

export interface SearchEngineOption {
  id: SearchEngine;
  label: string;
  buildUrl: (encodedQuery: string) => string;
}

const SEARCH_ENGINE_OPTION_BY_ID: Readonly<
  Record<SearchEngine, SearchEngineOption>
> = {
  duckduckgo: {
    id: "duckduckgo",
    label: "DuckDuckGo",
    buildUrl: (encodedQuery) => `https://duckduckgo.com/?q=${encodedQuery}`,
  },
  google: {
    id: "google",
    label: "Google",
    buildUrl: (encodedQuery) =>
      `https://www.google.com/search?q=${encodedQuery}`,
  },
  amazon: {
    id: "amazon",
    label: "Amazon",
    buildUrl: (encodedQuery) => `https://www.amazon.com/s?k=${encodedQuery}`,
  },
};

export const SEARCH_ENGINE_OPTIONS: readonly SearchEngineOption[] =
  SEARCH_ENGINES.map((id) => SEARCH_ENGINE_OPTION_BY_ID[id]);

export function getSearchEngineLabel(
  engine: SearchEngine = DEFAULT_SEARCH_ENGINE,
): string {
  return (
    SEARCH_ENGINE_OPTION_BY_ID[engine]?.label ??
    SEARCH_ENGINE_OPTION_BY_ID[DEFAULT_SEARCH_ENGINE].label
  );
}

export interface ItemSearchQueryInput {
  title: string;
  colorName: string;
  garmentType: GarmentType;
  wardrobeTrack?: WardrobeTrack | undefined;
}

const HEX_COLOR_TOKEN_RE = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const MENSWEAR_QUALIFIER_RE = /\b(?:men'?s|menswear)\b/i;
const WOMENSWEAR_QUALIFIER_RE = /\b(?:women'?s|womenswear)\b/i;

function replaceUnpairedSurrogates(value: string): string {
  let result = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value.slice(i, i + 2);
        i += 1;
      } else {
        result += "\uFFFD";
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      result += "\uFFFD";
    } else {
      result += value[i];
    }
  }
  return result;
}

function sanitizeSearchText(value: string): string {
  return replaceUnpairedSurrogates(value)
    .replace(HEX_COLOR_TOKEN_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsColorToken(baseTitle: string, colorToken: string): boolean {
  const pattern = new RegExp(
    `(^|[^\\p{L}\\p{N}])${escapeRegExp(colorToken)}($|[^\\p{L}\\p{N}])`,
    "iu",
  );
  return pattern.test(baseTitle);
}

function getMissingColorPrefix(baseTitle: string, colorName: string): string {
  if (colorName.length === 0) {
    return "";
  }
  const missingTokens: string[] = [];
  const seenTokens = new Set<string>();
  for (const token of colorName.split(" ")) {
    const normalized = token.toLocaleLowerCase();
    if (seenTokens.has(normalized) || containsColorToken(baseTitle, token)) {
      continue;
    }
    seenTokens.add(normalized);
    missingTokens.push(token);
  }
  return missingTokens.join(" ");
}

export function buildItemSearchQuery(input: ItemSearchQueryInput): string {
  const sanitizedTitle = sanitizeSearchText(input.title);
  const sanitizedColor = sanitizeSearchText(input.colorName);
  const baseTitle =
    sanitizedTitle.length > 0
      ? sanitizedTitle
      : GARMENT_LABEL_BY_TYPE[input.garmentType];

  const missingColorPrefix = getMissingColorPrefix(baseTitle, sanitizedColor);
  let query =
    missingColorPrefix.length > 0
      ? `${missingColorPrefix} ${baseTitle}`
      : baseTitle;

  if (
    input.wardrobeTrack === "menswear" &&
    !MENSWEAR_QUALIFIER_RE.test(query)
  ) {
    query = `men's ${query}`;
  } else if (
    input.wardrobeTrack === "womenswear" &&
    !WOMENSWEAR_QUALIFIER_RE.test(query)
  ) {
    query = `women's ${query}`;
  }

  return query.replace(/\s+/g, " ").trim();
}

export function buildItemSearchUrl(
  input: ItemSearchQueryInput,
  engine: SearchEngine = DEFAULT_SEARCH_ENGINE,
): string {
  const encodedQuery = encodeURIComponent(buildItemSearchQuery(input));
  const option =
    SEARCH_ENGINE_OPTION_BY_ID[engine] ??
    SEARCH_ENGINE_OPTION_BY_ID[DEFAULT_SEARCH_ENGINE];
  return option.buildUrl(encodedQuery);
}

export function shouldShowItemSearch(
  isEditMode: boolean,
  status: ItemStatus,
): boolean {
  return isEditMode && (status === "Need" || status === "Upgrade");
}
