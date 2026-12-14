import type { CategoryType } from "@prisma/client";

export type NavigationCategorySourceDto = {
  id: string;
  canonicalSlug: string;
  slug: string;
  name: string;
  description: string | null;
  type: CategoryType;
  parentId: string | null;
  sortOrder: number;
};

export type NavigationCategoryDto = Pick<
  NavigationCategorySourceDto,
  "id" | "canonicalSlug" | "slug" | "name" | "description" | "type" | "parentId"
> & {
  children: NavigationCategoryDto[];
};

export type CategoryNavigationDto = {
  categories: NavigationCategoryDto[];
  promotional?: NavigationCategoryDto;
};

export type MainCategoryGroupDto<T extends NavigationCategoryDto = NavigationCategoryDto> = {
  label: string;
  primarySlug: string;
  categories: T[];
};

export function storefrontCategoryName(
  canonicalSlug: string,
  translatedName: string
): string {
  return canonicalSlug === "acties" || canonicalSlug === "kiloknallers"
    ? "Kiloknallers"
    : translatedName;
}

export function isKiloknallersNavCategory(
  category: Pick<NavigationCategoryDto, "canonicalSlug" | "type">
): boolean {
  return (
    category.type === "PROMOTIONAL" ||
    category.canonicalSlug === "acties" ||
    category.canonicalSlug === "kiloknallers"
  );
}

export function resolveKiloknallersNavCategory(
  categories: NavigationCategoryDto[],
  promotional?: NavigationCategoryDto
): NavigationCategoryDto {
  if (promotional) {
    return {
      ...promotional,
      name: storefrontCategoryName(promotional.canonicalSlug, promotional.name),
    };
  }

  const matched = categories.find((category) => isKiloknallersNavCategory(category));
  if (matched) {
    return {
      ...matched,
      name: storefrontCategoryName(matched.canonicalSlug, matched.name),
    };
  }

  return {
    id: "kiloknallers",
    canonicalSlug: "acties",
    slug: "acties",
    name: "Kiloknallers",
    description: null,
    type: "PROMOTIONAL",
    parentId: null,
    children: [],
  };
}

/** Build one locale-correct navigation tree from the Prisma Category graph. */
export function buildCategoryNavigation(
  sources: NavigationCategorySourceDto[]
): CategoryNavigationDto {
  const ordered = [...sources].sort(
    (left, right) =>
      left.sortOrder - right.sortOrder || left.name.localeCompare(right.name)
  );
  const nodes = new Map<string, NavigationCategoryDto>();
  for (const source of ordered) {
    nodes.set(source.id, {
      id: source.id,
      canonicalSlug: source.canonicalSlug,
      slug: source.slug,
      name: storefrontCategoryName(source.canonicalSlug, source.name),
      description: source.description,
      type: source.type,
      parentId: source.parentId,
      children: [],
    });
  }

  for (const source of ordered) {
    if (!source.parentId) continue;
    const parent = nodes.get(source.parentId);
    const child = nodes.get(source.id);
    if (parent && child && parent !== child) parent.children.push(child);
  }

  const roots = ordered
    .filter((source) => source.parentId === null || !nodes.has(source.parentId))
    .map((source) => nodes.get(source.id))
    .filter((category): category is NavigationCategoryDto => category !== undefined);
  const promotional = roots.find((category) => isKiloknallersNavCategory(category));

  return {
    categories: roots.filter((category) => category.id !== promotional?.id),
    promotional,
  };
}

/** Depth-first search for a category anywhere in a navigation tree by its canonical slug. */
export function findCategoryByCanonicalSlug(
  categories: NavigationCategoryDto[],
  canonicalSlug: string
): NavigationCategoryDto | undefined {
  for (const category of categories) {
    if (category.canonicalSlug === canonicalSlug) return category;
    const child = findCategoryByCanonicalSlug(category.children, canonicalSlug);
    if (child) return child;
  }

  return undefined;
}

/** @deprecated Storefront navigation should use buildCategoryNavigation. */
export function groupMainCategories<
  T extends Pick<NavigationCategoryDto, "id" | "slug" | "name" | "type">
>(categories: T[]): {
  groups: Array<{ label: string; primarySlug: string; categories: T[] }>;
  promotional?: T;
} {
  const promotional = categories.find((category) => category.type === "PROMOTIONAL");
  return {
    groups: categories
      .filter((category) => category.type !== "PROMOTIONAL")
      .map((category) => ({
        label: category.name,
        primarySlug: category.slug,
        categories: [category],
      })),
    promotional,
  };
}
