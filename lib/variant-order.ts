export const VARIANT_ORDER_ATTRIBUTE_KEY = "variantOrder";

export function parseVariantOrder(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "string") continue;
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const normalized = trimmed.toLowerCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      result.push(trimmed);
    }
    return result;
  } catch {
    return [];
  }
}

export function serializeVariantOrder(skus: readonly string[]): string {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const sku of skus) {
    const trimmed = sku.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(trimmed);
  }
  return JSON.stringify(normalized);
}

function compareAscii(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function sortProductVariants<T extends { sku: string; id?: string }>(
  variants: readonly T[],
  orderedSkus?: readonly string[] | null
): T[] {
  const rankBySku = new Map<string, number>();
  if (orderedSkus?.length) {
    orderedSkus.forEach((sku, index) => {
      const normalized = sku.trim().toLowerCase();
      if (normalized && !rankBySku.has(normalized)) {
        rankBySku.set(normalized, index);
      }
    });
  }

  return [...variants].sort((left, right) => {
    if (rankBySku.size > 0) {
      const leftRank = rankBySku.get(left.sku.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      const rightRank = rankBySku.get(right.sku.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      if (leftRank !== rightRank) return leftRank - rightRank;
    }

    const skuComparison = compareAscii(left.sku, right.sku);
    if (skuComparison !== 0) return skuComparison;

    if (left.id && right.id) {
      return compareAscii(left.id, right.id);
    }

    return 0;
  });
}
