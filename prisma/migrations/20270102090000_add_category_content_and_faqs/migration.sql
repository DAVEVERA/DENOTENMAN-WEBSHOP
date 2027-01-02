-- Editable category pages: an editorial body per locale, plus a FAQ set per
-- category (main categories included). Both are additive; existing category
-- rows keep rendering their description-only intro until an admin fills them.

-- AlterTable
ALTER TABLE "CategoryTranslation" ADD COLUMN IF NOT EXISTS "bodyHtml" TEXT;

-- CreateTable
CREATE TABLE "CategoryFaq" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CategoryFaq_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategoryFaqTranslation" (
    "id" TEXT NOT NULL,
    "faqId" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "question" TEXT NOT NULL,
    "answerHtml" TEXT NOT NULL,

    CONSTRAINT "CategoryFaqTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CategoryFaq_categoryId_isActive_sortOrder_idx" ON "CategoryFaq"("categoryId", "isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryFaqTranslation_faqId_locale_key" ON "CategoryFaqTranslation"("faqId", "locale");

-- AddForeignKey
ALTER TABLE "CategoryFaq" ADD CONSTRAINT "CategoryFaq_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryFaqTranslation" ADD CONSTRAINT "CategoryFaqTranslation_faqId_fkey" FOREIGN KEY ("faqId") REFERENCES "CategoryFaq"("id") ON DELETE CASCADE ON UPDATE CASCADE;
