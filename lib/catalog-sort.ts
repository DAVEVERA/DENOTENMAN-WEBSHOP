export const catalogSortValues = [
  "PRICE_ASC",
  "PRICE_DESC",
  "POPULAR",
  "BEST_SELLING",
  "MOST_VIEWED",
] as const;

export type CatalogSort = (typeof catalogSortValues)[number];

export const defaultCatalogSort: CatalogSort = "POPULAR";

const catalogSortSet = new Set<string>(catalogSortValues);

export function normalizeCatalogSort(value: string | null | undefined): CatalogSort {
  const normalized = value?.trim().toUpperCase() ?? "";
  return catalogSortSet.has(normalized) ? (normalized as CatalogSort) : defaultCatalogSort;
}

export type CatalogSortCandidate<T> = {
  product: T;
  id: string;
  name: string;
  priceCents: number;
  soldQuantity: number;
  viewCount: number;
  sortOrder?: number | null;
};

// One completed product sale counts as five deliberate product views. Keeping
// this weight explicit makes the blended "popular" order predictable while
// the dedicated sales and view sorts remain pure.
export const popularitySaleWeight = 5;

export function popularityScore(candidate: Pick<CatalogSortCandidate<unknown>, "soldQuantity" | "viewCount">): number {
  return candidate.soldQuantity * popularitySaleWeight + candidate.viewCount;
}

export function sortCatalogCandidates<T>(
  candidates: CatalogSortCandidate<T>[],
  sort: CatalogSort,
  locale: string
): CatalogSortCandidate<T>[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  const stableNameOrder = (left: CatalogSortCandidate<T>, right: CatalogSortCandidate<T>) =>
    collator.compare(left.name, right.name) || left.id.localeCompare(right.id);

  return [...candidates].sort((left, right) => {
    if (sort === "PRICE_ASC") {
      return left.priceCents - right.priceCents || stableNameOrder(left, right);
    }
    if (sort === "PRICE_DESC") {
      return right.priceCents - left.priceCents || stableNameOrder(left, right);
    }
    if (sort === "BEST_SELLING") {
      return right.soldQuantity - left.soldQuantity || stableNameOrder(left, right);
    }
    if (sort === "MOST_VIEWED") {
      return right.viewCount - left.viewCount || stableNameOrder(left, right);
    }

    const leftOrder = left.sortOrder ?? null;
    const rightOrder = right.sortOrder ?? null;
    if (leftOrder !== null || rightOrder !== null) {
      const normalizedLeft = leftOrder ?? Number.MAX_SAFE_INTEGER;
      const normalizedRight = rightOrder ?? Number.MAX_SAFE_INTEGER;
      if (normalizedLeft !== normalizedRight) {
        return normalizedLeft - normalizedRight;
      }
    }

    return popularityScore(right) - popularityScore(left) ||
      right.soldQuantity - left.soldQuantity ||
      right.viewCount - left.viewCount ||
      stableNameOrder(left, right);
  });
}

export function resolveProductCategorySortOrder(
  productCategories: readonly { categoryId: string; sortOrder: number }[],
  primaryCategoryId: string | null,
  scopedCategoryIds: readonly string[]
): number {
  if (primaryCategoryId) {
    const direct = productCategories.find((link) => link.categoryId === primaryCategoryId);
    if (direct) return direct.sortOrder;
  }

  if (scopedCategoryIds.length > 0) {
    const allowed = new Set(scopedCategoryIds);
    let best = Number.MAX_SAFE_INTEGER;
    for (const link of productCategories) {
      if (allowed.has(link.categoryId) && link.sortOrder < best) {
        best = link.sortOrder;
      }
    }
    if (best !== Number.MAX_SAFE_INTEGER) return best;
  }

  return Number.MAX_SAFE_INTEGER;
}

export function sortCategoryProducts<T extends { id: string; name: string }>(
  entries: readonly { product: T; sortOrder: number }[],
  locale: string
): T[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  return [...entries]
    .sort((left, right) => {
      if (left.sortOrder !== right.sortOrder) {
        return left.sortOrder - right.sortOrder;
      }
      return (
        collator.compare(left.product.name, right.product.name) ||
        left.product.id.localeCompare(right.product.id)
      );
    })
    .map((entry) => entry.product);
}
