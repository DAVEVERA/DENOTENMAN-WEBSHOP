import { MAX_PRODUCT_CATEGORY_ASSIGNMENTS } from "@/lib/admin-product-schema";

export type AdminCategoryOption = {
  id: string;
  name: string;
  parentId: string | null;
};

export type AdminCategoryAssignment = {
  categoryId: string;
  isPrimary: boolean;
  sortOrder: number;
  prioritizePosition?: boolean;
};

export function buildCategoryPath(
  categoryId: string,
  categories: readonly AdminCategoryOption[]
): string[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const path: string[] = [];
  const visited = new Set<string>();
  let current: string | null | undefined = categoryId;

  while (current && !visited.has(current)) {
    const category = byId.get(current);
    if (!category) break;
    visited.add(current);
    path.unshift(category.id);
    current = category.parentId;
  }

  return path;
}

export function formatCategoryBreadcrumb(
  categoryId: string,
  categories: readonly AdminCategoryOption[]
): string {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const path = buildCategoryPath(categoryId, categories);
  return path
    .map((id) => byId.get(id)?.name ?? id)
    .join(" › ");
}

export function extractAssignedCategoryLeaves(
  assignments: readonly AdminCategoryAssignment[],
  categories: readonly AdminCategoryOption[]
): AdminCategoryAssignment[] {
  const assignedIds = new Set(assignments.map((item) => item.categoryId));
  const parentIdsInUse = new Set<string>();

  for (const category of categories) {
    if (assignedIds.has(category.id) && category.parentId && assignedIds.has(category.parentId)) {
      parentIdsInUse.add(category.parentId);
    }
  }

  return assignments.filter((item) => !parentIdsInUse.has(item.categoryId));
}

export function normalizeAdminCategoryAssignments(
  assignments: readonly AdminCategoryAssignment[],
  categories: readonly AdminCategoryOption[]
): AdminCategoryAssignment[] {
  if (assignments.length === 0) return [];
  if (assignments.filter((assignment) => assignment.isPrimary).length === 1) {
    return assignments.map((assignment) => ({ ...assignment }));
  }

  const parents = new Map(categories.map((category) => [category.id, category.parentId]));
  const depth = (categoryId: string) => {
    const visited = new Set<string>();
    let current: string | null | undefined = categoryId;
    let result = 0;
    while (current && !visited.has(current)) {
      visited.add(current);
      current = parents.get(current);
      if (current) result += 1;
    }
    return result;
  };

  const primary = assignments.reduce((deepest, assignment) =>
    depth(assignment.categoryId) > depth(deepest.categoryId) ? assignment : deepest
  );

  return assignments.map((assignment) => ({
    ...assignment,
    isPrimary: assignment.categoryId === primary.categoryId,
  }));
}

export function addCategoryPathToAssignments(
  assignments: readonly AdminCategoryAssignment[],
  targetCategoryId: string,
  categories: readonly AdminCategoryOption[],
  options: { makePrimary?: boolean; sortOrder?: number } = {}
): { assignments: AdminCategoryAssignment[]; added: boolean; limitExceeded: boolean } {
  const path = buildCategoryPath(targetCategoryId, categories);
  if (path.length === 0) {
    return { assignments: [...assignments], added: false, limitExceeded: false };
  }

  const existingById = new Map(assignments.map((item) => [item.categoryId, item]));
  const missingIds = path.filter((id) => !existingById.has(id));
  if (assignments.length + missingIds.length > MAX_PRODUCT_CATEGORY_ASSIGNMENTS) {
    return { assignments: [...assignments], added: false, limitExceeded: true };
  }

  const hadAny = assignments.length > 0;
  const shouldMakePrimary = options.makePrimary ?? !hadAny;
  const next: AdminCategoryAssignment[] = assignments.map((item) => ({
    ...item,
    isPrimary: shouldMakePrimary ? item.categoryId === targetCategoryId : item.isPrimary,
  }));

  for (const id of missingIds) {
    next.push({
      categoryId: id,
      isPrimary: shouldMakePrimary && id === targetCategoryId,
      sortOrder: options.sortOrder ?? 0,
    });
  }

  const normalized = normalizeAdminCategoryAssignments(next, categories);
  const changed = missingIds.length > 0 || shouldMakePrimary;
  return { assignments: normalized, added: changed, limitExceeded: false };
}

export function removeCategoryPathFromAssignments(
  assignments: readonly AdminCategoryAssignment[],
  leafCategoryId: string,
  categories: readonly AdminCategoryOption[]
): AdminCategoryAssignment[] {
  const leaves = extractAssignedCategoryLeaves(assignments, categories);
  const remainingLeaves = leaves.filter((leaf) => leaf.categoryId !== leafCategoryId);

  const requiredIds = new Set<string>();
  for (const leaf of remainingLeaves) {
    for (const id of buildCategoryPath(leaf.categoryId, categories)) {
      requiredIds.add(id);
    }
  }

  const filtered = assignments.filter((item) => requiredIds.has(item.categoryId));
  return normalizeAdminCategoryAssignments(filtered, categories);
}

export function setPrimaryCategoryInAssignments(
  assignments: readonly AdminCategoryAssignment[],
  targetCategoryId: string
): AdminCategoryAssignment[] {
  if (!assignments.some((item) => item.categoryId === targetCategoryId)) {
    return [...assignments];
  }
  return assignments.map((item) => ({
    ...item,
    isPrimary: item.categoryId === targetCategoryId,
  }));
}

export function updateCategorySortOrderInAssignments(
  assignments: readonly AdminCategoryAssignment[],
  leafCategoryId: string,
  sortOrder: number,
  categories: readonly AdminCategoryOption[],
  options: { prioritizePosition?: boolean } = {}
): AdminCategoryAssignment[] {
  const safeSortOrder = Math.max(0, Math.floor(Number.isFinite(sortOrder) ? sortOrder : 0));
  const path = buildCategoryPath(leafCategoryId, categories);
  const leaves = extractAssignedCategoryLeaves(assignments, categories);
  const otherLeafAncestorIds = new Set<string>();

  for (const leaf of leaves) {
    if (leaf.categoryId === leafCategoryId) continue;
    for (const id of buildCategoryPath(leaf.categoryId, categories)) {
      otherLeafAncestorIds.add(id);
    }
  }

  const targetIds = new Set<string>([leafCategoryId]);
  for (const ancestorId of path) {
    if (!otherLeafAncestorIds.has(ancestorId)) {
      targetIds.add(ancestorId);
    }
  }

  return assignments.map((item) =>
    targetIds.has(item.categoryId)
      ? {
          ...item,
          sortOrder: safeSortOrder,
          ...(options.prioritizePosition !== undefined
            ? { prioritizePosition: options.prioritizePosition }
            : {}),
        }
      : item
  );
}
