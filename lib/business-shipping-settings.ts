import "server-only";

import type { AdminUser, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/admin-audit";
import {
  businessShippingOverrideKey,
  businessShippingOverrideSchema,
  normalizeBusinessShippingOverride,
  parseBusinessShippingOverride,
  type BusinessShippingOverride,
} from "./business-shipping-settings-shared";

export * from "./business-shipping-settings-shared";

export async function loadBusinessShippingOverride(
  businessAccountId: string
): Promise<BusinessShippingOverride> {
  const row = await prisma.appSetting.findUnique({
    where: { key: businessShippingOverrideKey(businessAccountId) },
    select: { value: true },
  });
  return parseBusinessShippingOverride(row?.value);
}

export async function saveBusinessShippingOverride(
  tx: Prisma.TransactionClient,
  businessAccountId: string,
  candidate: BusinessShippingOverride,
  admin: AdminUser
): Promise<BusinessShippingOverride> {
  const normalized = normalizeBusinessShippingOverride(
    businessShippingOverrideSchema.parse(candidate)
  );
  const key = businessShippingOverrideKey(businessAccountId);
  const existing = await tx.appSetting.findUnique({
    where: { key },
    select: { value: true },
  });
  const previous = parseBusinessShippingOverride(existing?.value);
  const serialized = JSON.stringify(normalized);

  await tx.appSetting.upsert({
    where: { key },
    create: { key, value: serialized },
    update: { value: serialized },
  });

  await recordAudit(
    tx,
    admin,
    "BusinessAccountShippingOverride",
    businessAccountId,
    existing ? "UPDATE" : "CREATE",
    previous,
    normalized
  );

  return normalized;
}
