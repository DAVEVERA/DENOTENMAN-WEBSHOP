import type { Locale } from "../i18n";
import { categoriesSegment, pagesSegment, productsSegment } from "../segments";

const LOCALE_PATTERN = "nl|en|fr";
const CATEGORY_SEGMENTS = Array.from(
  new Set(["categories", ...Object.values(categoriesSegment)])
);
const CATEGORY_SEGMENT_PATTERN = CATEGORY_SEGMENTS.join("|");

const CATEGORY_PATH_REGEX = new RegExp(
  `^\\/(?:${LOCALE_PATTERN})\\/(?:${CATEGORY_SEGMENT_PATTERN})\\/([^/?#]+?)\\/?$`,
  "u"
);
const CATEGORY_TARGET_REGEX = new RegExp(
  `^(?:\\/(?:${LOCALE_PATTERN}))?\\/(?:${CATEGORY_SEGMENT_PATTERN})\\/([^/?#]+?)\\/?$`,
  "u"
);
const CATEGORY_ANY_REGEX = new RegExp(
  `^\\/(?:${LOCALE_PATTERN})\\/(?:${CATEGORY_SEGMENT_PATTERN})(?:\\/|$)`,
  "u"
);

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/u;

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function extractCategorySlugFromPath(pathname: string): string | null {
  const match = CATEGORY_PATH_REGEX.exec(pathname.trim());
  if (!match) return null;
  return safeDecodeURIComponent(match[1]);
}

export function normalizeCategoryTargetSlug(targetPath: string | null): string | null {
  if (!targetPath) return null;
  const trimmed = targetPath.trim();
  if (!trimmed) return null;
  const match = CATEGORY_TARGET_REGEX.exec(trimmed);
  if (!match) return null;
  return safeDecodeURIComponent(match[1]);
}

export function buildCategoryTargetPath(slug: string | null | undefined): string | null {
  const trimmed = slug?.trim();
  if (!trimmed) return null;
  const normalized = normalizeCategoryTargetSlug(trimmed);
  if (normalized) return `/categories/${normalized}`;
  return `/categories/${trimmed.replace(/^\/+|\/+$/gu, "")}`;
}

export function canonicalizeStorefrontPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const trimmed = pathname.trim();
  if (!trimmed) return null;
  const withoutTrailing = trimmed.length > 1 ? trimmed.replace(/\/+$/u, "") : trimmed;
  const match = /^\/(nl|en|fr)\/([^/?#]+)(\/.*)?$/u.exec(withoutTrailing);
  if (!match) return withoutTrailing;

  const locale = match[1] as Locale;
  const segment = match[2];
  const rest = match[3] ?? "";

  if (segment === "categories" || CATEGORY_SEGMENTS.includes(segment)) {
    return `/${locale}/${categoriesSegment[locale]}${rest}`;
  }
  if (segment === "products") {
    return `/${locale}/${productsSegment[locale]}${rest}`;
  }
  if (segment === "pages") {
    return `/${locale}/${pagesSegment[locale]}${rest}`;
  }
  return withoutTrailing;
}

export function parseBannerScheduleDate(
  value: string | null | undefined,
  bound: "start" | "end"
): Date | null | { error: true } {
  if (value === undefined || value === null || value.trim().length === 0) return null;
  const trimmed = value.trim();
  if (DATE_ONLY_REGEX.test(trimmed)) {
    const iso = bound === "end" ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? { error: true } : date;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return { error: true };
  return date;
}

export function isBannerWithinSchedule(
  startsAt: string | Date | null | undefined,
  endsAt: string | Date | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (startsAt) {
    const startMs = startsAt instanceof Date ? startsAt.getTime() : Date.parse(startsAt);
    if (Number.isFinite(startMs) && startMs > nowMs) return false;
  }
  if (endsAt) {
    const endDate = endsAt instanceof Date ? endsAt : new Date(endsAt);
    const endMs = endDate.getTime();
    if (Number.isFinite(endMs)) {
      const isUtcMidnight =
        endDate.getUTCHours() === 0 &&
        endDate.getUTCMinutes() === 0 &&
        endDate.getUTCSeconds() === 0 &&
        endDate.getUTCMilliseconds() === 0;
      const effectiveEndMs = isUtcMidnight ? endMs + DAY_MS - 1 : endMs;
      if (effectiveEndMs < nowMs) return false;
    }
  }
  return true;
}

export function bannerMatchesPath(
  placement: string,
  targetPath: string | null,
  pathname: string,
  matchingCategorySlugs?: ReadonlySet<string>
): boolean {
  const normalizedPathname = pathname.trim();
  if (placement === "PAGE") {
    const target = canonicalizeStorefrontPath(targetPath);
    const current = canonicalizeStorefrontPath(normalizedPathname);
    return Boolean(target && current && target === current);
  }
  if (placement === "HOMEPAGE") return /^\/(nl|en|fr)\/?$/u.test(normalizedPathname);
  if (placement === "CATEGORY") {
    const normalizedTarget = normalizeCategoryTargetSlug(targetPath);
    if (!normalizedTarget) {
      return CATEGORY_ANY_REGEX.test(normalizedPathname);
    }
    const currentSlug = extractCategorySlugFromPath(normalizedPathname);
    if (!currentSlug) return false;
    const targetLower = normalizedTarget.toLowerCase();
    if (currentSlug.toLowerCase() === targetLower) return true;
    if (!matchingCategorySlugs) return false;
    if (matchingCategorySlugs.has(normalizedTarget) || matchingCategorySlugs.has(targetLower)) {
      return true;
    }
    for (const slug of matchingCategorySlugs) {
      if (slug.toLowerCase() === targetLower) return true;
    }
    return false;
  }
  return /^\/(nl|en|fr)\/(?:acties|promotions|promotions-fr)(?:\/|$)/u.test(normalizedPathname);
}
