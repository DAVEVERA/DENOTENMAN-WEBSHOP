export const CATALOG_SEARCH_EVENT = "notenman:catalog-search";

export type CatalogSearchEventDetail = { query: string };

export {
  damerauLevenshtein,
  expandQueryTerms,
  expandSearchQuery,
  normalizeSearchText,
  rankTypoMatches,
  stemSearchWord,
  tokenizeSearchText,
  typoMatchScore,
} from "./catalog-fuzzy";
