import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/admin-api-auth";
import { recordAudit } from "@/lib/admin-audit";
import { revalidateCategoryStorefront } from "@/lib/category-revalidation";
import {
  buildCategoryIndexNowUrls,
  scheduleIndexNowUrls,
} from "@/lib/indexnow";
import { BASE_URL } from "@/lib/routes";
import { validateCategoryParent } from "@/lib/category-hierarchy";
import { slugify } from "@/lib/slugify";
import {
  categoryContentInputSchema,
  normalizeCategoryFaqTranslations,
  sanitizeCategoryHtml,
  type CategoryContentInput,
} from "@/lib/category-content";

type PatchBody = Partial<{
  name: unknown;
  description: unknown;
  sortOrder: unknown;
  isActive: unknown;
  parentId: unknown;
  translations: unknown;
  faqs: unknown;
}>;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAdminSession(request);
  if (!admin) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await context.params;

  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
  }

  const categoryData: {
    sortOrder?: number;
    isActive?: boolean;
    parentId?: string | null;
  } = {};
  const translationData: { name?: string; description?: string | null } = {};

  if ("name" in body) {
    const value = body.name;
    if (typeof value !== "string" || value.trim().length === 0) {
      return NextResponse.json({ error: "INVALID_NAME" }, { status: 400 });
    }
    translationData.name = value.trim();
  }

  if ("description" in body) {
    const value = body.description;
    if (value !== null && typeof value !== "string") {
      return NextResponse.json({ error: "INVALID_DESCRIPTION" }, { status: 400 });
    }
    const trimmed = typeof value === "string" ? value.trim() : null;
    translationData.description = trimmed && trimmed.length > 0 ? trimmed : null;
  }

  if ("sortOrder" in body) {
    const value = body.sortOrder;
    if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value)) {
      return NextResponse.json({ error: "INVALID_SORT_ORDER" }, { status: 400 });
    }
    categoryData.sortOrder = value;
  }

  if ("isActive" in body) {
    const value = body.isActive;
    if (typeof value !== "boolean") {
      return NextResponse.json({ error: "INVALID_IS_ACTIVE" }, { status: 400 });
    }
    categoryData.isActive = value;
  }

  if ("parentId" in body) {
    const value = body.parentId;
    if (value !== null && typeof value !== "string") {
      return NextResponse.json({ error: "INVALID_PARENT" }, { status: 400 });
    }
    const categories = await prisma.category.findMany({
      select: { id: true, parentId: true },
    });
    const hierarchyError = validateCategoryParent(id, value, categories);
    if (hierarchyError) {
      return NextResponse.json({ error: hierarchyError }, { status: 400 });
    }
    categoryData.parentId = value;
  }

  // The editor sends the whole content payload (every locale plus the FAQ set);
  // the older single-field shape above stays supported so any existing caller
  // keeps working.
  let content: CategoryContentInput | null = null;
  if ("translations" in body || "faqs" in body) {
    const parsed = categoryContentInputSchema.safeParse({
      translations: body.translations ?? [],
      faqs: body.faqs ?? [],
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID_CONTENT", issues: parsed.error.issues.map((issue) => issue.message) },
        { status: 400 }
      );
    }
    content = parsed.data;
  }

  const hasCategoryUpdate = Object.keys(categoryData).length > 0;
  const hasTranslationUpdate = Object.keys(translationData).length > 0;

  if (!hasCategoryUpdate && !hasTranslationUpdate && !content) {
    return NextResponse.json({ error: "NO_CHANGES" }, { status: 400 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (hasCategoryUpdate) {
      await tx.category.update({ where: { id }, data: categoryData });
    } else {
      // Translation-only edits are still meaningful storefront changes and
      // must advance the parent timestamp used by category sitemaps.
      await tx.category.update({ where: { id }, data: { updatedAt: new Date() } });
    }
    if (hasTranslationUpdate) {
      await tx.categoryTranslation.updateMany({
        where: { categoryId: id, locale: "nl" },
        data: translationData,
      });
    }

    if (content) {
      for (const translation of content.translations) {
        const description = translation.description.trim();
        const bodyHtml = sanitizeCategoryHtml(translation.bodyHtml);
        await tx.categoryTranslation.upsert({
          where: { categoryId_locale: { categoryId: id, locale: translation.locale } },
          create: {
            categoryId: id,
            locale: translation.locale,
            name: translation.name,
            // Only a translation that does not exist yet needs a slug made up;
            // an existing one keeps the slug its public URL is built on.
            slug: slugify(translation.name) || `${existing.slug}-${translation.locale}`,
            description: description.length > 0 ? description : null,
            bodyHtml: bodyHtml.length > 0 ? bodyHtml : null,
          },
          update: {
            name: translation.name,
            description: description.length > 0 ? description : null,
            bodyHtml: bodyHtml.length > 0 ? bodyHtml : null,
          },
        });
      }

      const keptFaqIds: string[] = [];
      for (const [index, faq] of content.faqs.entries()) {
        const translations = normalizeCategoryFaqTranslations(faq.translations);
        // A question with no usable language at all is a blank row in the
        // editor, not something to store.
        if (translations.length === 0) continue;
        const existingFaq = await tx.categoryFaq.findFirst({
          where: { id: faq.id, categoryId: id },
          select: { id: true },
        });
        const saved = existingFaq
          ? await tx.categoryFaq.update({
              where: { id: existingFaq.id },
              data: { sortOrder: index, isActive: faq.isActive },
            })
          : await tx.categoryFaq.create({
              data: { categoryId: id, sortOrder: index, isActive: faq.isActive },
            });
        keptFaqIds.push(saved.id);
        await tx.categoryFaqTranslation.deleteMany({
          where: {
            faqId: saved.id,
            locale: { notIn: translations.map((translation) => translation.locale) },
          },
        });
        for (const translation of translations) {
          await tx.categoryFaqTranslation.upsert({
            where: { faqId_locale: { faqId: saved.id, locale: translation.locale } },
            create: { faqId: saved.id, ...translation },
            update: { question: translation.question, answerHtml: translation.answerHtml },
          });
        }
      }
      await tx.categoryFaq.deleteMany({
        where: { categoryId: id, id: { notIn: keptFaqIds } },
      });
    }

    const after = await tx.category.findUnique({ where: { id } });
    await recordAudit(tx, admin, "Category", id, "UPDATE", existing, after);

    return tx.category.findUnique({ where: { id }, include: { translations: true } });
  });
  const revalidation = revalidateCategoryStorefront(id);
  if (updated) {
    scheduleIndexNowUrls(buildCategoryIndexNowUrls({
      baseUrl: BASE_URL,
      translations: updated.translations,
    }));
  }

  return NextResponse.json({
    ok: true,
    category: updated,
    frontendSynced: revalidation.frontendSynced,
  });
}
