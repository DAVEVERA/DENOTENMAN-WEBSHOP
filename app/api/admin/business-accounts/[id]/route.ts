import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/admin-api-auth";
import { recordAudit } from "@/lib/admin-audit";
import { isSameOriginMutation } from "@/lib/admin-request-security";
import { recordBusinessEvent } from "@/lib/business-portal";
import {
  MAX_BUSINESS_SHIPPING_CENTS,
  loadBusinessShippingOverride,
  saveBusinessShippingOverride,
} from "@/lib/business-shipping-settings";

const businessAccountPatchSchema = z
  .object({
    companyName: z.string().trim().min(1).optional(),
    contactName: z.string().trim().min(1).optional(),
    email: z.string().trim().email().optional(),
    phone: z.string().trim().nullable().optional(),
    // Accepted for compatibility with admin tabs loaded before customer
    // numbers became database-owned. It is intentionally never persisted.
    customerNumber: z.string().trim().nullable().optional(),
    vatNumber: z.string().trim().nullable().optional(),
    kvkNumber: z.string().trim().nullable().optional(),
    country: z.enum(["NL", "BE"]).optional(),
    vatRegime: z.enum(["STANDARD", "REVERSE_CHARGE"]).optional(),
    vatRatePercent: z.coerce.number().min(0).max(100).optional(),
    peppolConfigured: z.boolean().optional(),
    peppolParticipantId: z.string().trim().nullable().optional(),
    fixedPickupLocationId: z.enum(["hilvarenbeek", "uden", "antwerpen", "haaren"]).nullable().optional(),
    pickupFrequency: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY", "ON_REQUEST"]).nullable().optional(),
    businessNewsletterOptIn: z.boolean().optional(),
    status: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]).optional(),
    notes: z.string().trim().nullable().optional(),
    shippingEnabled: z.boolean().optional(),
    isRegularCustomer: z.boolean().optional(),
    customShippingCents: z.number().int().min(0).max(MAX_BUSINESS_SHIPPING_CENTS).nullable().optional(),
    billingStreet: z.string().trim().nullable().optional(),
    billingHouseNumber: z.string().trim().nullable().optional(),
    billingPostalCode: z.string().trim().nullable().optional(),
    billingCity: z.string().trim().nullable().optional(),
    billingCountry: z.string().trim().nullable().optional(),
    shippingStreet: z.string().trim().nullable().optional(),
    shippingHouseNumber: z.string().trim().nullable().optional(),
    shippingPostalCode: z.string().trim().nullable().optional(),
    shippingCity: z.string().trim().nullable().optional(),
    shippingCountry: z.string().trim().nullable().optional(),
  })
  .strict();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAdminSession(request);
  if (!admin) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const { id } = await context.params;

  const businessAccount = await prisma.businessAccount.findUnique({ where: { id } });

  if (!businessAccount) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const shippingOverride = await loadBusinessShippingOverride(id);
  return NextResponse.json({ businessAccount, shippingOverride });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAdminSession(request);
  if (!admin) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (admin.role === "STAFF") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });

  const { id } = await context.params;

  const existing = await prisma.businessAccount.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const parsed = businessAccountPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  }

  const input = parsed.data;
  const emailChanged = input.email !== undefined && input.email.toLowerCase() !== existing.email.toLowerCase();
  const data: {
    companyName?: string;
    contactName?: string;
    email?: string;
    phone?: string | null;
    vatNumber?: string | null;
    kvkNumber?: string | null;
    country?: "NL" | "BE";
    vatRegime?: "STANDARD" | "REVERSE_CHARGE";
    vatRatePercent?: number;
    peppolParticipantId?: string | null;
    peppolConfigured?: boolean;
    fixedPickupLocationId?: string | null;
    pickupFrequency?: "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "ON_REQUEST" | null;
    businessNewsletterOptIn?: boolean;
    businessNewsletterConsentAt?: Date | null;
    status?: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
    notes?: string | null;
    shippingEnabled?: boolean;
    billingStreet?: string | null;
    billingHouseNumber?: string | null;
    billingPostalCode?: string | null;
    billingCity?: string | null;
    billingCountry?: string | null;
    shippingStreet?: string | null;
    shippingHouseNumber?: string | null;
    shippingPostalCode?: string | null;
    shippingCity?: string | null;
    shippingCountry?: string | null;
  } = {};

  if (input.companyName !== undefined) data.companyName = input.companyName;
  if (input.contactName !== undefined) data.contactName = input.contactName;
  if (input.email !== undefined) data.email = input.email.toLowerCase();
  if (input.phone !== undefined) data.phone = input.phone?.trim() ? input.phone.trim() : null;
  if (input.vatNumber !== undefined) data.vatNumber = input.vatNumber?.trim() ? input.vatNumber.trim() : null;
  if (input.kvkNumber !== undefined) data.kvkNumber = input.kvkNumber?.trim() ? input.kvkNumber.trim() : null;
  if (input.country !== undefined) data.country = input.country;
  if (input.vatRegime !== undefined) data.vatRegime = input.vatRegime;
  if (input.vatRatePercent !== undefined) data.vatRatePercent = input.vatRatePercent;
  if (input.peppolConfigured !== undefined) data.peppolConfigured = input.peppolConfigured;
  if (input.peppolParticipantId !== undefined) {
    const trimmed = input.peppolParticipantId?.trim() || null;
    data.peppolParticipantId = trimmed;
    if (input.peppolConfigured === undefined) data.peppolConfigured = Boolean(trimmed);
  }
  if (input.fixedPickupLocationId !== undefined) data.fixedPickupLocationId = input.fixedPickupLocationId;
  if (input.pickupFrequency !== undefined) data.pickupFrequency = input.pickupFrequency;
  if (input.businessNewsletterOptIn !== undefined) {
    data.businessNewsletterOptIn = input.businessNewsletterOptIn;
    data.businessNewsletterConsentAt = input.businessNewsletterOptIn
      ? existing.businessNewsletterConsentAt ?? new Date()
      : null;
  }
  if (input.status !== undefined) data.status = input.status;
  if (input.notes !== undefined) data.notes = input.notes?.trim() ? input.notes.trim() : null;
  if (input.shippingEnabled !== undefined) data.shippingEnabled = input.shippingEnabled;
  if (input.billingStreet !== undefined) data.billingStreet = input.billingStreet?.trim() ? input.billingStreet.trim() : null;
  if (input.billingHouseNumber !== undefined) data.billingHouseNumber = input.billingHouseNumber?.trim() ? input.billingHouseNumber.trim() : null;
  if (input.billingPostalCode !== undefined) data.billingPostalCode = input.billingPostalCode?.trim() ? input.billingPostalCode.trim() : null;
  if (input.billingCity !== undefined) data.billingCity = input.billingCity?.trim() ? input.billingCity.trim() : null;
  if (input.billingCountry !== undefined) data.billingCountry = input.billingCountry?.trim() ? input.billingCountry.trim() : null;
  if (input.shippingStreet !== undefined) data.shippingStreet = input.shippingStreet?.trim() ? input.shippingStreet.trim() : null;
  if (input.shippingHouseNumber !== undefined) data.shippingHouseNumber = input.shippingHouseNumber?.trim() ? input.shippingHouseNumber.trim() : null;
  if (input.shippingPostalCode !== undefined) data.shippingPostalCode = input.shippingPostalCode?.trim() ? input.shippingPostalCode.trim() : null;
  if (input.shippingCity !== undefined) data.shippingCity = input.shippingCity?.trim() ? input.shippingCity.trim() : null;
  if (input.shippingCountry !== undefined) data.shippingCountry = input.shippingCountry?.trim() ? input.shippingCountry.trim() : null;

  const hasShippingOverrideChange =
    input.isRegularCustomer !== undefined || input.customShippingCents !== undefined;

  if (Object.keys(data).length === 0 && !hasShippingOverrideChange) {
    return NextResponse.json({ error: "NO_CHANGES" }, { status: 400 });
  }

  try {
    const existingOverride = hasShippingOverrideChange
      ? await loadBusinessShippingOverride(id)
      : null;
    const result = await prisma.$transaction(async (tx) => {
      const businessAccount =
        Object.keys(data).length > 0
          ? await tx.businessAccount.update({ where: { id }, data })
          : existing;
      if ((data.status && data.status !== "APPROVED") || emailChanged) {
        const revokedAt = new Date();
        await tx.businessSession.updateMany({ where: { businessAccountId: id, revokedAt: null }, data: { revokedAt } });
        await tx.businessInvitation.updateMany({ where: { businessAccountId: id, acceptedAt: null, revokedAt: null }, data: { revokedAt } });
        if (emailChanged) {
          await tx.businessAccount.update({ where: { id }, data: { loginLinkRequestedAt: null } });
        }
      }
      const nextOverride = hasShippingOverrideChange
        ? await saveBusinessShippingOverride(
            tx,
            id,
            {
              isRegularCustomer:
                input.isRegularCustomer ?? existingOverride?.isRegularCustomer ?? false,
              customShippingCents:
                input.customShippingCents !== undefined
                  ? input.customShippingCents
                  : (existingOverride?.customShippingCents ?? null),
            },
            admin
          )
        : undefined;
      if (Object.keys(data).length > 0) {
        await recordAudit(tx, admin, "BusinessAccount", id, "UPDATE", existing, businessAccount);
      }
      const changedFields = [
        ...Object.keys(data),
        ...(input.isRegularCustomer !== undefined ? ["isRegularCustomer"] : []),
        ...(input.customShippingCents !== undefined ? ["customShippingCents"] : []),
      ];
      await recordBusinessEvent(tx, {
        businessAccountId: id,
        type: "ACCOUNT_UPDATED",
        actorType: "ADMIN",
        actorName: admin.name,
        summary: `Zakelijk account voor ${businessAccount.companyName} bijgewerkt`,
        metadata: { fields: changedFields },
      });
      return { businessAccount, shippingOverride: nextOverride };
    });

    return NextResponse.json({
      ok: true,
      businessAccount: result.businessAccount,
      ...(result.shippingOverride ? { shippingOverride: result.shippingOverride } : {}),
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "EMAIL_ALREADY_EXISTS" }, { status: 409 });
    }
    throw error;
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAdminSession(request);
  if (!admin) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (admin.role === "STAFF") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!isSameOriginMutation(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });

  const { id } = await context.params;

  const existing = await prisma.businessAccount.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  if (existing.deletedAt) {
    return NextResponse.json({ error: "ALREADY_DELETED" }, { status: 409 });
  }

  const deletedAt = new Date();

  await prisma.$transaction(async (tx) => {
    const businessAccount = await tx.businessAccount.update({
      where: { id },
      data: { deletedAt, loginLinkRequestedAt: null },
    });
    await tx.businessSession.updateMany({
      where: { businessAccountId: id, revokedAt: null },
      data: { revokedAt: deletedAt },
    });
    await tx.businessInvitation.updateMany({
      where: { businessAccountId: id, acceptedAt: null, revokedAt: null },
      data: { revokedAt: deletedAt },
    });
    await recordAudit(tx, admin, "BusinessAccount", id, "DELETE", existing, businessAccount);
    await recordBusinessEvent(tx, {
      businessAccountId: id,
      type: "ACCOUNT_DELETED",
      actorType: "ADMIN",
      actorName: admin.name,
      summary: `Zakelijk account voor ${businessAccount.companyName} verwijderd`,
    });
  });

  return NextResponse.json({ ok: true });
}
