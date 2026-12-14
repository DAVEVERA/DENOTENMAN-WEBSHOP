export type CustomerOrderCountRow = {
  contactEmail: string;
  _count: { _all: number };
};

export function normalizeCustomerEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function buildCustomerOrderCountMap(
  rows: ReadonlyArray<CustomerOrderCountRow>
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeCustomerEmail(row.contactEmail);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + row._count._all);
  }
  return counts;
}

export function getCustomerOrderCount(
  counts: ReadonlyMap<string, number>,
  email: string
): number {
  const key = normalizeCustomerEmail(email);
  if (!key) return 0;
  return counts.get(key) ?? 0;
}

export function formatCustomerOrderCount(count: number): string | null {
  if (count <= 0) return null;
  if (count === 1) return "1e bestelling";
  return `${count}x besteld`;
}
