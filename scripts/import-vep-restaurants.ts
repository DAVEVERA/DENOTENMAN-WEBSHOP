/**
 * Prepares the accounts of the Vereniging van Erkende Pannenkoekenrestaurants
 * in their own cordoned-off business portal: the association itself as the
 * overarching account, plus one account per member restaurant.
 *
 * Idempotent: an account is matched on (portal, externalRef), so re-running
 * updates the same rows instead of creating a second set. Nothing is written
 * without --apply.
 *
 *   npx tsx scripts/import-vep-restaurants.ts            # dry-run
 *   npx tsx scripts/import-vep-restaurants.ts --apply
 *
 * Addresses and phone numbers come from the association's own public register
 * (content/vep-restaurants.json). That register lists no e-mail address per
 * restaurant, so every member account gets a reserved, undeliverable
 * placeholder address; invitations to such an account are refused until an
 * admin fills in the real one.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import {
  VEP_PORTAL_SLUG,
  placeholderBusinessEmail,
} from "../lib/business-portals";

const prisma = new PrismaClient();
const applyChanges = process.argv.includes("--apply");

const addressSchema = {
  name: z.string().trim().min(1),
  street: z.string().trim(),
  houseNumber: z.string().trim(),
  postalCode: z.string().trim(),
  city: z.string().trim().min(1),
  country: z.string().trim().length(2),
  phone: z.string().trim().nullable(),
  website: z.string().trim().url().nullable(),
};

const restaurantSchema = z
  .object({
    ...addressSchema,
    ref: z.string().trim().min(1).max(191),
    memberNumber: z.string().trim().min(1),
    province: z.string().trim().nullable(),
    profileUrl: z.string().trim().url().nullable(),
  })
  .strict();

const registerSchema = z
  .object({
    source: z.string().trim().url(),
    retrievedAt: z.string().trim(),
    note: z.string().trim(),
    umbrella: z
      .object({
        ...addressSchema,
        contactName: z.string().trim().min(1),
        email: z.string().trim().email(),
      })
      .strict(),
    restaurants: z.array(restaurantSchema).min(1),
  })
  .strict();

type Restaurant = z.infer<typeof restaurantSchema>;

const PORTAL = {
  slug: VEP_PORTAL_SLUG,
  name: "Pannenkoekenrestaurants",
  description:
    "Afgeschermd portaal van de Vereniging van Erkende Pannenkoekenrestaurants: de vereniging zelf en alle aangesloten restaurants.",
  accentColor: "#1F6F4A",
};

/** The contact name to show when the register only gives the company. */
function contactNameFor(restaurant: Restaurant): string {
  return `Contactpersoon ${restaurant.name}`;
}

function accountData(
  restaurant: Restaurant,
  portalId: string
): Prisma.BusinessAccountUncheckedCreateInput {
  return {
    portalId,
    externalRef: restaurant.ref,
    memberNumber: restaurant.memberNumber,
    companyName: restaurant.name,
    contactName: contactNameFor(restaurant),
    // The register's own reference keeps this unique; member numbers do not.
    email: placeholderBusinessEmail(`lid-${restaurant.memberNumber}-${restaurant.ref}`),
    phone: restaurant.phone,
    websiteUrl: restaurant.website,
    country: restaurant.country === "BE" ? "BE" : "NL",
    billingStreet: restaurant.street || null,
    billingHouseNumber: restaurant.houseNumber || null,
    billingPostalCode: restaurant.postalCode || null,
    billingCity: restaurant.city || null,
    billingCountry: restaurant.country === "BE" ? "BE" : "NL",
    // Prepared, not yet onboarded: PENDING keeps them out of every flow that
    // assumes an approved, contactable customer.
    status: "PENDING",
    notes: [
      "Alvast klaargezet vanuit het ledenregister van de vereniging.",
      restaurant.profileUrl ? `Profiel: ${restaurant.profileUrl}` : null,
      "E-mailadres nog invullen.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

/** The fields the register owns; anything an admin edited elsewhere is kept. */
function updatableFields(data: Prisma.BusinessAccountUncheckedCreateInput) {
  return {
    memberNumber: data.memberNumber,
    companyName: data.companyName,
    phone: data.phone,
    websiteUrl: data.websiteUrl,
    billingStreet: data.billingStreet,
    billingHouseNumber: data.billingHouseNumber,
    billingPostalCode: data.billingPostalCode,
    billingCity: data.billingCity,
    billingCountry: data.billingCountry,
  };
}

async function main() {
  const raw = readFileSync(join(process.cwd(), "content", "vep-restaurants.json"), "utf8");
  const register = registerSchema.parse(JSON.parse(raw));

  const refs = register.restaurants.map((restaurant) => restaurant.ref);
  if (new Set(refs).size !== refs.length) {
    throw new Error("Dubbele 'ref' in het register: de sleutel moet uniek zijn.");
  }

  const existingPortal = await prisma.businessPortal.findUnique({
    where: { slug: PORTAL.slug },
    include: {
      accounts: {
        where: { deletedAt: null },
        select: { id: true, externalRef: true, isPortalUmbrella: true },
      },
    },
  });
  const existingRefs = new Set(
    (existingPortal?.accounts ?? [])
      .map((account) => account.externalRef)
      .filter((ref): ref is string => Boolean(ref))
  );
  const hasUmbrella = (existingPortal?.accounts ?? []).some((account) => account.isPortalUmbrella);

  const toCreate = register.restaurants.filter((restaurant) => !existingRefs.has(restaurant.ref));
  const toUpdate = register.restaurants.filter((restaurant) => existingRefs.has(restaurant.ref));

  console.log(
    JSON.stringify(
      {
        mode: applyChanges ? "apply" : "dry-run",
        portal: PORTAL.slug,
        portalExists: Boolean(existingPortal),
        umbrellaAccount: hasUmbrella ? "bestaat" : "wordt aangemaakt",
        restaurantsInRegister: register.restaurants.length,
        accountsToCreate: toCreate.length,
        accountsToUpdate: toUpdate.length,
        source: register.source,
        retrievedAt: register.retrievedAt,
      },
      null,
      2
    )
  );

  if (!applyChanges) {
    console.log("Dry-run voltooid. Gebruik --apply om het portaal en de accounts weg te schrijven.");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      const portal = await tx.businessPortal.upsert({
        where: { slug: PORTAL.slug },
        create: PORTAL,
        update: { name: PORTAL.name, description: PORTAL.description, accentColor: PORTAL.accentColor, isActive: true },
      });

      const umbrella = register.umbrella;
      const existingUmbrella = await tx.businessAccount.findFirst({
        where: { portalId: portal.id, isPortalUmbrella: true, deletedAt: null },
        select: { id: true },
      });
      const umbrellaData = {
        portalId: portal.id,
        isPortalUmbrella: true,
        externalRef: "vereniging",
        companyName: umbrella.name,
        contactName: umbrella.contactName,
        email: umbrella.email.toLowerCase(),
        phone: umbrella.phone,
        websiteUrl: umbrella.website,
        country: "NL",
        billingStreet: umbrella.street,
        billingHouseNumber: umbrella.houseNumber,
        billingPostalCode: umbrella.postalCode,
        billingCity: umbrella.city,
        billingCountry: "NL",
        status: "PENDING" as const,
        notes: "Overkoepelende vereniging van dit portaal.",
      };
      if (existingUmbrella) {
        await tx.businessAccount.update({
          where: { id: existingUmbrella.id },
          data: {
            companyName: umbrellaData.companyName,
            phone: umbrellaData.phone,
            websiteUrl: umbrellaData.websiteUrl,
            billingStreet: umbrellaData.billingStreet,
            billingHouseNumber: umbrellaData.billingHouseNumber,
            billingPostalCode: umbrellaData.billingPostalCode,
            billingCity: umbrellaData.billingCity,
          },
        });
      } else {
        await tx.businessAccount.create({ data: umbrellaData });
      }

      for (const restaurant of register.restaurants) {
        const data = accountData(restaurant, portal.id);
        const existing = await tx.businessAccount.findFirst({
          where: { portalId: portal.id, externalRef: restaurant.ref, deletedAt: null },
          select: { id: true },
        });
        if (existing) {
          await tx.businessAccount.update({
            where: { id: existing.id },
            data: updatableFields(data),
          });
        } else {
          await tx.businessAccount.create({ data });
        }
      }
    },
    { maxWait: 15_000, timeout: 180_000 }
  );

  const total = await prisma.businessAccount.count({
    where: { portal: { slug: PORTAL.slug }, deletedAt: null },
  });
  console.log(`Portaal bijgewerkt. ${total} accounts staan klaar in /admin/zakelijk/portaal/${PORTAL.slug}.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
