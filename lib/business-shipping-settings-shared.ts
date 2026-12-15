import { z } from "zod";

export const BUSINESS_SHIPPING_OVERRIDE_PREFIX =
  "business.account_shipping_override.";
export const MAX_BUSINESS_SHIPPING_CENTS = 100_000;

export const businessShippingOverrideSchema = z.object({
  isRegularCustomer: z.boolean(),
  customShippingCents: z
    .number()
    .int()
    .min(0)
    .max(MAX_BUSINESS_SHIPPING_CENTS)
    .nullable(),
});

export type BusinessShippingOverride = z.infer<
  typeof businessShippingOverrideSchema
>;

export const DEFAULT_BUSINESS_SHIPPING_OVERRIDE: BusinessShippingOverride = {
  isRegularCustomer: false,
  customShippingCents: null,
};

export function businessShippingOverrideKey(businessAccountId: string): string {
  return `${BUSINESS_SHIPPING_OVERRIDE_PREFIX}${businessAccountId}`;
}

export function normalizeBusinessShippingOverride(
  input: BusinessShippingOverride
): BusinessShippingOverride {
  if (!input.isRegularCustomer) {
    return { isRegularCustomer: false, customShippingCents: null };
  }
  return {
    isRegularCustomer: true,
    customShippingCents: input.customShippingCents,
  };
}

export function parseBusinessShippingOverride(
  raw: string | null | undefined
): BusinessShippingOverride {
  if (!raw) return { ...DEFAULT_BUSINESS_SHIPPING_OVERRIDE };
  try {
    const parsed = businessShippingOverrideSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { ...DEFAULT_BUSINESS_SHIPPING_OVERRIDE };
    return normalizeBusinessShippingOverride(parsed.data);
  } catch {
    return { ...DEFAULT_BUSINESS_SHIPPING_OVERRIDE };
  }
}

export function parseEuroInputToCents(
  raw: string
): number | null | "INVALID" {
  const trimmed = raw.trim().replace(/^€\s*/u, "").trim();
  if (trimmed.length === 0) return null;
  if (!/^\d+(?:[.,]\d{1,2})?$/u.test(trimmed)) return "INVALID";
  const normalized = trimmed.replace(",", ".");
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value < 0) return "INVALID";
  const cents = Math.round(value * 100);
  if (cents > MAX_BUSINESS_SHIPPING_CENTS) return "INVALID";
  return cents;
}

export function formatCentsForInput(cents: number | null): string {
  if (cents === null) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function resolveBusinessOrderShippingCents(
  shippingEnabled: boolean,
  override: BusinessShippingOverride
): number {
  if (
    !shippingEnabled ||
    !override.isRegularCustomer ||
    override.customShippingCents === null
  ) {
    return 0;
  }
  return override.customShippingCents;
}
