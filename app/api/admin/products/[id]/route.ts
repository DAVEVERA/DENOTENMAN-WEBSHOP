import { Prisma } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";
import { getAdminSession } from "@/lib/admin-api-auth";
import {
  hasProductWritePermission,
  isSameOriginMutation,
} from "@/lib/admin-request-security";
import {
  getProductCategories,
  getProductTranslations,
  normalizeOptionalText,
  productAdminInputSchema,
  type ProductCategoryInput,
  type ProductNutritionInput,
  type ProductTranslationInput,
} from "@/lib/admin-product-schema";
import { shouldPreserveImprovedProductCopy, toProductPlainText } from "@/lib/product-content";
import { revalidateProductStorefront } from "@/lib/product-revalidation";
import {
  buildProductIndexNowUrls,
  scheduleIndexNowUrls,
} from "@/lib/indexnow";
import { BASE_URL } from "@/lib/routes";
import type { ProductRevalidationInput } from "@/lib/product-visibility";
import { notifyPendingStockSubscribers } from "@/lib/stock-notifications";
import { prisma } from "@/lib/prisma";
import {
  VARIANT_ORDER_ATTRIBUTE_KEY,
  serializeVariantOrder,
  sortProductVariants,
} from "@/lib/variant-order";
import {
  PublicationBlockedError,
  getPublicationReadiness,
  publicationReadinessRegressed,
  publicationBlockedContract,
} from "@/lib/product-publication-readiness";
import { createProductVisibilityUndoToken } from "@/lib/product-visibility-undo";
import {
  AdminProductMutationError,
  adminProductErrorContract,
  planVariantPersistence,
  validationErrorContract,
} from "@/lib/admin-product-save-contract";

export { planVariantPersistence, validationErrorContract } from "@/lib/admin-product-save-contract";

function jsonError(
  code: Parameters<typeof adminProductErrorContract>[0],
  options?: Parameters<typeof adminProductErrorContract>[1],
) {
  const contract = adminProductErrorContract(code, options);
  return NextResponse.json(contract.body, { status: contract.status });
}

function conflictTarget(error: Prisma.PrismaClientKnownRequestError): string {
  const target = error.meta?.target;
  if (Array.isArray(target)) return target.join(" ").toLowerCase();
  return typeof target === "string" ? target.toLowerCase() : "";
}

function errorResponse(error: unknown, requestId: string, productId: string) {
  if (error instanceof PublicationBlockedError) {
    const contract = publicationBlockedContract(error.issues);
    return NextResponse.json(contract.body, { status: contract.status });
  }
  if (error instanceof AdminProductMutationError) {
    return jsonError(error.code === "VALIDATION_ERROR" ? "INTERNAL_ERROR" : error.code, {
      field: error.field,
      variantSku: error.variantSku,
      requestId,
    });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = conflictTarget(error);
    if (error.meta?.modelName === "ProductVariant" || target.includes("productvariant")) {
      return jsonError("VARIANT_SKU_CONFLICT");
    }
    if (target.includes("slug") || error.meta?.modelName === "ProductTranslation") {
      return jsonError("SLUG_CONFLICT");
    }
    return jsonError("SKU_CONFLICT");
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
    return jsonError("STALE_PRODUCT");
  }
  console.error("Failed to update product", { requestId, productId, error });
  return jsonError("INTERNAL_ERROR", { requestId });
}

type ExistingTranslationCopy = {
  shortDescription: string | null;
  shortDescriptionHtml: string | null;
  description: string | null;
  descriptionHtml: string | null;
};

type VisibilityUndoContext = {
  currentIsActive: boolean;
  targetIsActive: boolean;
  version: string;
};

type ProductUpdateContext = ProductRevalidationInput & {
  visibilityUndoContext: VisibilityUndoContext | null;
};

function translationData(translation: ProductTranslationInput, previous?: ExistingTranslationCopy) {
  const data = {
    name: translation.name,
    slug: translation.slug,
    shortDescription: normalizeOptionalText(translation.shortDescription),
    shortDescriptionHtml: translation.shortDescriptionHtml,
    description: translation.descriptionHtml
      ? normalizeOptionalText(toProductPlainText(translation.descriptionHtml))
      : normalizeOptionalText(translation.description),
    descriptionHtml: translation.descriptionHtml,
    seoTitle: normalizeOptionalText(translation.seoTitle),
    metaDescription: normalizeOptionalText(translation.metaDescription),
    promotionText: normalizeOptionalText(translation.promotionText),
  };
  if (previous && shouldPreserveImprovedProductCopy(previous.shortDescription, data.shortDescription)) {
    data.shortDescription = previous.shortDescription;
    data.shortDescriptionHtml = previous.shortDescriptionHtml;
  }
  if (previous && shouldPreserveImprovedProductCopy(previous.description, data.description)) {
    data.description = previous.description;
    data.descriptionHtml = previous.descriptionHtml;
  }
  return data;
}

async function upsertNutrition(
  tx: Prisma.TransactionClient,
  productId: string,
  nutrition: ProductNutritionInput | undefined
) {
  if (!nutrition) return;
  for (const [key, value] of Object.entries(nutrition)) {
    if (value === undefined) continue;
    if (value === null) {
      await tx.productAttribute.deleteMany({ where: { productId, key } });
      continue;
    }
    await tx.productAttribute.upsert({
      where: { productId_key: { productId, key } },
      update: { value },
      create: { productId, key, value },
    });
  }
}

async function resolveCategoryAssignments(
  tx: Prisma.TransactionClient,
  requested: ProductCategoryInput[],
  current: ProductCategoryInput[],
  explicitAssignments: boolean
): Promise<ProductCategoryInput[]> {
  if (explicitAssignments) return requested;

  const currentByCategory = new Map(current.map((category) => [category.categoryId, category]));
  const retainedPrimary = current.find((category) =>
    category.isPrimary && requested.some((requestedCategory) => requestedCategory.categoryId === category.categoryId)
  )?.categoryId;
  const primaryCategoryId = retainedPrimary ?? requested[0]?.categoryId;

  return Promise.all(requested.map(async (category) => {
    const existing = currentByCategory.get(category.categoryId);
    if (existing) {
      return { ...existing, isPrimary: category.categoryId === primaryCategoryId };
    }
    const maximum = await tx.productCategory.aggregate({
      where: { categoryId: category.categoryId },
      _max: { sortOrder: true },
    });
    return {
      categoryId: category.categoryId,
      isPrimary: category.categoryId === primaryCategoryId,
      sortOrder: (maximum._max.sortOrder ?? -1) + 1,
    };
  }));
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminSession(request);
  if (!admin) {
    return jsonError("UNAUTHORIZED");
  }
  if (!hasProductWritePermission(admin.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  }

  const { id } = await params;
  const requestId = crypto.randomUUID();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("INVALID_JSON");
  }
  const parsed = productAdminInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(validationErrorContract(parsed.error.issues), { status: 400 });
  }
  if (!parsed.data.version) {
    return jsonError("VERSION_REQUIRED");
  }
  if (parsed.data.recommendationIds.includes(id)) {
    return jsonError("RECOMMENDATION_SELF");
  }

  const input = parsed.data;
  const translations = getProductTranslations(input);
  const requestedCategories = getProductCategories(input);
  const requestedCategoryIds = requestedCategories.map((category) => category.categoryId);
  let shouldNotify = false;
  let shouldSubmitIndexNow = false;
  let revalidationContext: ProductUpdateContext | null = null;

  try {
    revalidationContext = await prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({
        where: { id },
        include: {
          variants: {
            select: {
              id: true,
              sku: true,
              isActive: true,
              priceCents: true,
              salePriceCents: true,
              stock: true,
              _count: { select: { orderItems: true } },
            },
          },
          translations: true,
          productCategories: {
            include: {
              category: {
                select: {
                  isActive: true,
                  translations: { select: { locale: true, slug: true } },
                },
              },
            },
          },
          images: { select: { isPrimary: true } },
        },
      });
      if (!current) throw new AdminProductMutationError("PRODUCT_NOT_FOUND");
      if (current.updatedAt.toISOString() !== input.version) {
        throw new AdminProductMutationError("STALE_PRODUCT", { field: "version" });
      }

      const categories = await tx.category.findMany({
        where: { id: { in: requestedCategoryIds } },
        select: {
          id: true,
          parentId: true,
          isActive: true,
          translations: { select: { locale: true, slug: true } },
        },
      });
      if (categories.length !== requestedCategoryIds.length) {
        throw new AdminProductMutationError("CATEGORY_NOT_FOUND", { field: "categories" });
      }
      for (const category of categories) {
        if (category.parentId && !requestedCategoryIds.includes(category.parentId)) {
          throw new AdminProductMutationError("CATEGORY_PARENT_REQUIRED", { field: "categories" });
        }
      }

      if (input.isActive) {
        const currentNlTranslation = current.translations.find(
          (translation) => translation.locale === "nl",
        );
        const nextNlTranslation = translations.find((translation) => translation.locale === "nl");
        const currentReadiness = getPublicationReadiness({
          nlName: currentNlTranslation?.name,
          nlSlug: currentNlTranslation?.slug,
          variants: current.variants,
          activeCategoryCount: current.productCategories.filter(
            (assignment) => assignment.category.isActive,
          ).length,
          hasPrimaryImage: current.images.some((image) => image.isPrimary),
        });
        const nextReadiness = getPublicationReadiness({
          nlName: nextNlTranslation?.name,
          nlSlug: nextNlTranslation?.slug,
          variants: input.variants,
          activeCategoryCount: categories.filter((category) => category.isActive).length,
          hasPrimaryImage: current.images.some((image) => image.isPrimary),
        });
        if (
          (!current.isActive && !nextReadiness.ready)
          || (current.isActive && publicationReadinessRegressed(currentReadiness, nextReadiness))
        ) {
          throw new PublicationBlockedError(nextReadiness.issues);
        }
      }
      if (await tx.product.count({ where: { id: { in: input.recommendationIds } } }) !== input.recommendationIds.length) {
        throw new AdminProductMutationError("RECOMMENDATION_NOT_FOUND", { field: "recommendationIds" });
      }

      const variantPlan = planVariantPersistence(
        current.variants.map((variant) => ({
          id: variant.id,
          sku: variant.sku,
          orderItemCount: variant._count.orderItems,
        })),
        input.variants,
      );

      for (const translation of translations) {
        const claimedAlias = await tx.productSlugAlias.findUnique({
          where: { locale_slug: { locale: translation.locale, slug: translation.slug } },
        });
        if (claimedAlias && claimedAlias.productId !== id) {
          throw new AdminProductMutationError("SLUG_CONFLICT", {
            field: `translations.${translations.indexOf(translation)}.slug`,
          });
        }
        if (claimedAlias?.productId === id) {
          await tx.productSlugAlias.delete({ where: { id: claimedAlias.id } });
        }

        const previous = current.translations.find((item) => item.locale === translation.locale);
        if (previous && previous.slug !== translation.slug) {
          const existingAlias = await tx.productSlugAlias.findUnique({
            where: { locale_slug: { locale: translation.locale, slug: previous.slug } },
          });
          if (existingAlias && existingAlias.productId !== id) {
            throw new AdminProductMutationError("SLUG_CONFLICT", {
              field: `translations.${translations.indexOf(translation)}.slug`,
            });
          }
          if (!existingAlias) {
            await tx.productSlugAlias.create({
              data: { productId: id, locale: translation.locale, slug: previous.slug },
            });
          }
        }
      }

      const nlTranslation = translations.find((translation) => translation.locale === "nl");
      const updatedProduct = await tx.product.update({
        where: { id },
        data: {
          sku: input.sku,
          slug: nlTranslation?.slug ?? current.slug,
          basePriceCents: input.basePriceCents,
          salePriceCents: input.salePriceCents,
          unit: input.unit,
          isActive: input.isActive,
          isSoldOut: input.isSoldOut ?? current.isSoldOut,
        },
      });
      const visibilityUndoContext: VisibilityUndoContext | null = current.isActive !== input.isActive
        ? {
          currentIsActive: input.isActive,
          targetIsActive: current.isActive,
          version: updatedProduct.updatedAt.toISOString(),
        }
        : null;

      for (const translation of translations) {
        const previous = current.translations.find((item) => item.locale === translation.locale);
        const data = translationData(translation, previous);
        await tx.productTranslation.upsert({
          where: { productId_locale: { productId: id, locale: translation.locale } },
          update: data,
          create: { productId: id, locale: translation.locale, ...data },
        });
      }

      const currentCategories = current.productCategories.map((category) => ({
        categoryId: category.categoryId,
        isPrimary: category.isPrimary,
        sortOrder: category.sortOrder,
      }));
      const currentCategoryById = new Map(
        currentCategories.map((category) => [category.categoryId, category])
      );
      const isManualCategoryPlacement =
        Boolean(input.categories) && input.categoryPlacementMode === "manual";
      const categoryAssignments = await resolveCategoryAssignments(
        tx,
        requestedCategories,
        currentCategories,
        isManualCategoryPlacement
      );
      await tx.productCategory.updateMany({ where: { productId: id }, data: { isPrimary: false } });
      await tx.productCategory.deleteMany({
        where: { productId: id, categoryId: { notIn: requestedCategoryIds } },
      });
      for (const category of categoryAssignments) {
        const previousAssignment = currentCategoryById.get(category.categoryId);
        const shouldShiftSiblings =
          isManualCategoryPlacement &&
          (!previousAssignment ||
            previousAssignment.sortOrder !== category.sortOrder ||
            category.prioritizePosition === true);
        if (shouldShiftSiblings) {
          const collision = await tx.productCategory.findFirst({
            where: {
              categoryId: category.categoryId,
              productId: { not: id },
              sortOrder: category.sortOrder,
            },
            select: { productId: true },
          });
          if (collision) {
            await tx.productCategory.updateMany({
              where: {
                categoryId: category.categoryId,
                productId: { not: id },
                sortOrder: { gte: category.sortOrder },
              },
              data: { sortOrder: { increment: 1 } },
            });
          }
        }
        await tx.productCategory.upsert({
          where: { productId_categoryId: { productId: id, categoryId: category.categoryId } },
          update: { isPrimary: category.isPrimary, sortOrder: category.sortOrder },
          create: {
            productId: id,
            categoryId: category.categoryId,
            isPrimary: category.isPrimary,
            sortOrder: category.sortOrder,
          },
        });
      }

      await tx.productRecommendation.deleteMany({ where: { sourceProductId: id } });
      if (input.recommendationIds.length) {
        await tx.productRecommendation.createMany({
          data: input.recommendationIds.map((targetProductId, sortOrder) => ({
            sourceProductId: id,
            targetProductId,
            sortOrder,
          })),
        });
      }

      if (variantPlan.deleteIds.length) {
        await tx.variantTranslation.deleteMany({
          where: { variantId: { in: variantPlan.deleteIds } },
        });
        await tx.productVariant.deleteMany({
          where: { productId: id, id: { in: variantPlan.deleteIds } },
        });
      }

      for (const variant of input.variants) {
        const label = variant.label ?? `${variant.weightGrams} ${input.unit === "VOLUME" ? "ml" : "g"}`;
        if (variant.id) {
          await tx.productVariant.update({
            where: { id: variant.id },
            data: {
              sku: variant.sku,
              weightGrams: variant.weightGrams,
              preparation: variant.preparation,
              salting: variant.salting,
              coating: variant.coating,
              isActive: variant.isActive,
              priceCents: variant.priceCents,
              salePriceCents: variant.salePriceCents,
              stock: variant.stock,
            },
          });
          await tx.variantTranslation.upsert({
            where: { variantId_locale: { variantId: variant.id, locale: "nl" } },
            update: { label },
            create: { variantId: variant.id, locale: "nl", label },
          });
        } else {
          await tx.productVariant.create({
            data: {
              productId: id,
              sku: variant.sku,
              weightGrams: variant.weightGrams,
              preparation: variant.preparation,
              salting: variant.salting,
              coating: variant.coating,
              isActive: variant.isActive,
              priceCents: variant.priceCents,
              salePriceCents: variant.salePriceCents,
              stock: variant.stock,
              translations: { create: { locale: "nl", label } },
            },
          });
        }
      }

      await upsertNutrition(tx, id, input.nutrition);
      if (input.variants.length > 0) {
        await tx.productAttribute.upsert({
          where: { productId_key: { productId: id, key: VARIANT_ORDER_ATTRIBUTE_KEY } },
          update: { value: serializeVariantOrder(input.variants.map((variant) => variant.sku)) },
          create: {
            productId: id,
            key: VARIANT_ORDER_ATTRIBUTE_KEY,
            value: serializeVariantOrder(input.variants.map((variant) => variant.sku)),
          },
        });
      } else {
        await tx.productAttribute.deleteMany({
          where: { productId: id, key: VARIANT_ORDER_ATTRIBUTE_KEY },
        });
      }
      const isAvailable = (active: boolean, soldOut: boolean, variants: Array<{ isActive: boolean; stock: number }>) =>
        active && !soldOut && variants.some((variant) => variant.isActive && (process.env.UNLIMITED_STOCK === "true" || variant.stock > 0));
      shouldNotify = !isAvailable(current.isActive, current.isSoldOut, current.variants)
        && isAvailable(input.isActive, input.isSoldOut ?? current.isSoldOut, input.variants);
      shouldSubmitIndexNow = current.isActive || input.isActive;
      return {
        productId: id,
        translations: [
          ...current.translations.map(({ locale, slug }) => ({ locale, slug })),
          ...translations.map(({ locale, slug }) => ({ locale, slug })),
        ],
        categoryTranslations: [
          ...current.productCategories.flatMap(
            (assignment) => assignment.category.translations
          ),
          ...categories.flatMap((category) => category.translations),
        ],
        visibilityUndoContext,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    return errorResponse(error, requestId, id);
  }

  if (!revalidationContext) {
    console.error("Product revalidation context missing", { requestId, productId: id });
    return jsonError("INTERNAL_ERROR", { requestId });
  }
  const revalidation = revalidateProductStorefront(revalidationContext);
  if (shouldSubmitIndexNow) {
    scheduleIndexNowUrls(buildProductIndexNowUrls({
      baseUrl: BASE_URL,
      translations: revalidationContext.translations,
      categoryTranslations: revalidationContext.categoryTranslations,
    }));
  }

  if (shouldNotify) {
    await notifyPendingStockSubscribers(id).catch((error) =>
      console.error(`Stock notification run failed for ${id}`, error)
    );
  }
  const updated = await prisma.product.findUnique({
    where: { id },
    select: {
      updatedAt: true,
      translations: {
        select: {
          locale: true,
          slug: true,
          name: true,
          shortDescription: true,
          shortDescriptionHtml: true,
          description: true,
          descriptionHtml: true,
          seoTitle: true,
          metaDescription: true,
          promotionText: true,
        },
      },
      variants: { select: { id: true, sku: true }, orderBy: [{ sku: "asc" }, { id: "asc" }] },
      images: { select: { id: true, sortOrder: true, isPrimary: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  const orderedVariants = sortProductVariants(
    updated?.variants ?? [],
    input.variants.map((variant) => variant.sku)
  );
  const undoToken = revalidationContext.visibilityUndoContext
    ? await createProductVisibilityUndoToken({
        productId: id,
        adminUserId: admin.id,
        ...revalidationContext.visibilityUndoContext,
      })
    : null;
  return NextResponse.json({
    ok: true,
    version: updated?.updatedAt.toISOString(),
    variants: orderedVariants,
    images: updated?.images ?? [],
    translations: updated?.translations ?? [],
    undoToken,
    frontendSynced: revalidation.frontendSynced,
  });
}
