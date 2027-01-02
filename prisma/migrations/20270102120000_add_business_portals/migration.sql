-- Cordoned-off business environments: one portal per organisation (an umbrella
-- association and its members). Additive; every existing business account keeps
-- portalId NULL and stays in the general environment.

-- CreateTable
CREATE TABLE "BusinessPortal" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "accentColor" TEXT NOT NULL DEFAULT '#1F6F4A',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessPortal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BusinessPortal_slug_key" ON "BusinessPortal"("slug");

-- AlterTable
ALTER TABLE "BusinessAccount" ADD COLUMN IF NOT EXISTS "portalId" TEXT;
ALTER TABLE "BusinessAccount" ADD COLUMN IF NOT EXISTS "isPortalUmbrella" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "BusinessAccount" ADD COLUMN IF NOT EXISTS "memberNumber" TEXT;
ALTER TABLE "BusinessAccount" ADD COLUMN IF NOT EXISTS "externalRef" TEXT;
ALTER TABLE "BusinessAccount" ADD COLUMN IF NOT EXISTS "websiteUrl" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BusinessAccount_portalId_deletedAt_idx" ON "BusinessAccount"("portalId", "deletedAt");

-- AddForeignKey
ALTER TABLE "BusinessAccount" ADD CONSTRAINT "BusinessAccount_portalId_fkey" FOREIGN KEY ("portalId") REFERENCES "BusinessPortal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One umbrella account per portal, so the overarching organisation is never duplicated.
CREATE UNIQUE INDEX IF NOT EXISTS "BusinessAccount_portal_umbrella_key"
  ON "BusinessAccount"("portalId")
  WHERE "isPortalUmbrella" AND "deletedAt" IS NULL;

-- The portal's own reference is unique within its portal: that is what makes
-- re-running an import update the same account instead of adding a second one.
-- Member numbers are deliberately NOT unique here; the published member list
-- contains the same number for two different restaurants.
CREATE UNIQUE INDEX IF NOT EXISTS "BusinessAccount_portal_external_ref_key"
  ON "BusinessAccount"("portalId", "externalRef")
  WHERE "externalRef" IS NOT NULL AND "deletedAt" IS NULL;
