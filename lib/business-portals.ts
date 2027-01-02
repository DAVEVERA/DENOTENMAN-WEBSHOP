import type { AdminRole, Prisma } from "@prisma/client";

/**
 * A business portal is a cordoned-off copy of the business environment in the
 * admin: the same accounts, order lists, invoices and events, but scoped to one
 * organisation. The general environment (portalId null) and a portal never show
 * each other's accounts, so staff cannot mix up a national association's
 * members with De Notenman's own business customers.
 *
 * Nothing about an account's behaviour changes: a portal account is an ordinary
 * BusinessAccount and keeps every feature of one.
 */

/** Roles allowed into a portal environment. Staff stay in the general one. */
export const BUSINESS_PORTAL_ROLES: readonly AdminRole[] = ["OWNER", "ADMIN"];

export function canOpenBusinessPortal(role: AdminRole): boolean {
  return BUSINESS_PORTAL_ROLES.includes(role);
}

export const GENERAL_BUSINESS_ENVIRONMENT_PATH = "/admin/zakelijk";

export function businessPortalPath(slug: string): string {
  return `/admin/zakelijk/portaal/${slug}`;
}

/**
 * Where the environment's own list lives, for back links and "new account"
 * buttons. A portal keeps its accounts behind its own path.
 */
export function businessEnvironmentPath(portalSlug: string | null): string {
  return portalSlug ? businessPortalPath(portalSlug) : GENERAL_BUSINESS_ENVIRONMENT_PATH;
}

/**
 * Reserved, never-deliverable domain (RFC 6761) for accounts that are prepared
 * before their real mailbox is known. Mail to it cannot leave the building, and
 * the invitation endpoints refuse it outright, so a prepared account can never
 * be mailed by accident.
 */
export const PLACEHOLDER_EMAIL_DOMAIN = "vep.invalid";

export function isPlaceholderBusinessEmail(email: string): boolean {
  const host = email.trim().toLowerCase().split("@")[1] ?? "";
  return host === PLACEHOLDER_EMAIL_DOMAIN || host.endsWith(".invalid");
}

/**
 * The placeholder address of a prepared account. The caller passes a key that
 * is unique within the portal (the register's own reference), because active
 * business e-mail addresses are unique across the shop.
 */
export function placeholderBusinessEmail(key: string): string {
  const localPart = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${localPart || "onbekend"}@${PLACEHOLDER_EMAIL_DOMAIN}`;
}

export const VEP_PORTAL_SLUG = "pannenkoekenrestaurants";

/**
 * This import runs on every release, so it only ever FILLS IN blanks on an
 * account that already exists. A name, phone number or address an admin
 * corrected by hand is never overwritten by the register again.
 */
export type FillableAccount = {
  memberNumber: string | null;
  companyName: string | null;
  phone: string | null;
  websiteUrl: string | null;
  billingStreet: string | null;
  billingHouseNumber: string | null;
  billingPostalCode: string | null;
  billingCity: string | null;
  billingCountry: string | null;
};

export function fillBlanks(
  existing: FillableAccount,
  data: Pick<Prisma.BusinessAccountUncheckedCreateInput, keyof FillableAccount>
): Prisma.BusinessAccountUncheckedUpdateInput {
  const patch: Record<string, string> = {};
  const candidates: Array<[keyof FillableAccount, unknown]> = [
    ["memberNumber", data.memberNumber],
    ["phone", data.phone],
    ["websiteUrl", data.websiteUrl],
    ["billingStreet", data.billingStreet],
    ["billingHouseNumber", data.billingHouseNumber],
    ["billingPostalCode", data.billingPostalCode],
    ["billingCity", data.billingCity],
    ["billingCountry", data.billingCountry],
  ];
  for (const [field, value] of candidates) {
    const current = existing[field];
    if ((current === null || current === "") && typeof value === "string" && value.length > 0) {
      patch[field] = value;
    }
  }
  return patch;
}
