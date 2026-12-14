export function extractCategorySlugFromPath(pathname: string): string | null {
  const match = /^\/(?:nl|en|fr)\/categories\/([^/?#]+?)\/?$/u.exec(pathname);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function normalizeCategoryTargetSlug(targetPath: string | null): string | null {
  if (!targetPath) return null;
  const trimmed = targetPath.trim();
  if (!trimmed) return null;
  const match = /^(?:\/(?:nl|en|fr))?\/categories\/([^/?#]+?)\/?$/u.exec(trimmed);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function buildCategoryTargetPath(slug: string | null | undefined): string | null {
  const trimmed = slug?.trim();
  if (!trimmed) return null;
  const normalized = normalizeCategoryTargetSlug(trimmed);
  if (normalized) return `/categories/${normalized}`;
  return `/categories/${trimmed.replace(/^\/+|\/+$/gu, "")}`;
}

export function bannerMatchesPath(
  placement: string,
  targetPath: string | null,
  pathname: string,
  matchingCategorySlugs?: ReadonlySet<string>
): boolean {
  if (placement === "PAGE") return targetPath === pathname;
  if (placement === "HOMEPAGE") return /^\/(nl|en|fr)\/?$/u.test(pathname);
  if (placement === "CATEGORY") {
    const normalizedTarget = normalizeCategoryTargetSlug(targetPath);
    if (!normalizedTarget) {
      return /^\/(nl|en|fr)\/categories(?:\/|$)/u.test(pathname);
    }
    const currentSlug = extractCategorySlugFromPath(pathname);
    if (!currentSlug) return false;
    if (currentSlug === normalizedTarget) return true;
    return matchingCategorySlugs ? matchingCategorySlugs.has(normalizedTarget) : false;
  }
  return /^\/(nl|en|fr)\/(?:acties|promotions|promotions-fr)(?:\/|$)/u.test(pathname);
}
