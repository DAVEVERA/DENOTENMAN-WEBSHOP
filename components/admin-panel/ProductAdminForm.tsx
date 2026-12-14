"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, EyeOff, Globe2, Plus, Save, Sparkles, Star, Trash2, Undo2 } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import {
  ProductTranslationsEditor,
  type ProductLocale,
  type ProductTranslationDraft,
} from "@/components/admin-panel/ProductTranslationsEditor";
import {
  NutritionEditor,
  emptyNutritionValues,
  type NutritionValues,
} from "@/components/admin-panel/NutritionEditor";
import { ProductImageStudio } from "@/components/admin-panel/ProductImageStudio";
import {
  addCategoryPathToAssignments,
  extractAssignedCategoryLeaves,
  formatCategoryBreadcrumb,
  normalizeAdminCategoryAssignments,
  removeCategoryPathFromAssignments,
  setPrimaryCategoryInAssignments,
  updateCategorySortOrderInAssignments,
  type AdminCategoryAssignment,
  type AdminCategoryOption,
} from "@/lib/admin-product-categories";

type CategoryOption = AdminCategoryOption;
type ProductOption = { id: string; name: string };
type Variant = {
  clientKey: string;
  id?: string;
  sku: string;
  label: string;
  weightGrams: string;
  preparation: "RAW" | "ROASTED";
  salting: "UNSALTED" | "SALTED";
  coating: "NONE" | "CHOCOLATE" | "YOGHURT" | "FLAVORED";
  isActive: boolean;
  priceEuro: string;
  salePriceEuro: string;
  stock: string;
};
type ImageData = { id: string; url: string; alt: string; isPrimary: boolean; sortOrder: number };
type CategoryAssignment = AdminCategoryAssignment;
type InitialProduct = {
  version?: string;
  sku: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  basePriceEuro: string;
  salePriceEuro: string;
  unit: "WEIGHT" | "VOLUME";
  isActive: boolean;
  isSoldOut: boolean;
  categoryIds: string[];
  recommendationIds: string[];
  variants: Variant[];
  translations?: Record<ProductLocale, ProductTranslationDraft>;
  nutrition?: NutritionValues;
  categories?: CategoryAssignment[];
  imageOrder?: { imageId: string; sortOrder: number; isPrimary: boolean }[];
};

const inputClass = "mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2 text-body-sm text-text";
const labelClass = "block text-body-sm font-semibold text-text";

function euroToCents(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  return /^\d+(?:\.\d{1,2})?$/.test(normalized) ? Math.round(Number(normalized) * 100) : null;
}

function integer(value: string, minimum: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= minimum ? parsed : null;
}

function emptyTranslation(locale: ProductLocale): ProductTranslationDraft {
  return { locale, slug: "", name: "", shortDescription: "", shortDescriptionHtml: "", description: "", descriptionHtml: "", seoTitle: "", metaDescription: "", promotionText: "" };
}

function initialTranslations(initial: InitialProduct): Record<ProductLocale, ProductTranslationDraft> {
  return {
    nl: initial.translations?.nl ?? { ...emptyTranslation("nl"), slug: initial.slug, name: initial.name, shortDescription: initial.shortDescription, description: initial.description },
    en: initial.translations?.en ?? emptyTranslation("en"),
    fr: initial.translations?.fr ?? emptyTranslation("fr"),
  };
}

function plainTextFromHtml(html: string): string {
  if (!html.trim()) return "";
  const element = document.createElement("div");
  element.innerHTML = html;
  return element.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

export function productSaveErrorMessage(cause: unknown): string {
  if (cause && typeof cause === "object") {
    const payload = cause as {
      error?: unknown;
      message?: unknown;
      field?: unknown;
      issues?: unknown;
      variantSku?: unknown;
      requestId?: unknown;
    };
    const publicationIssues = payload.error === "PUBLICATION_BLOCKED" && Array.isArray(payload.issues)
      ? payload.issues.filter((candidate): candidate is { message: string } =>
          Boolean(candidate)
          && typeof candidate === "object"
          && typeof (candidate as { message?: unknown }).message === "string"
        )
      : [];
    if (publicationIssues.length > 0) {
      return `Publiceren geblokkeerd: ${publicationIssues
        .map((issue) => issue.message.trim())
        .join(" ")}`;
    }
    const issue = Array.isArray(payload.issues)
      ? payload.issues.find((candidate): candidate is { path: Array<string | number> | string; message: string } =>
          Boolean(candidate)
          && typeof candidate === "object"
          && (Array.isArray((candidate as { path?: unknown }).path)
            || typeof (candidate as { path?: unknown }).path === "string")
          && typeof (candidate as { message?: unknown }).message === "string"
        )
      : undefined;
    if (issue) {
      const path = Array.isArray(issue.path) ? issue.path.join(".") : issue.path;
      return `${productFieldLabel(path)}: ${issue.message.trim()}`;
    }
    if (payload.issues && typeof payload.issues === "object") {
      const fieldErrors = (payload.issues as { fieldErrors?: unknown }).fieldErrors;
      if (fieldErrors && typeof fieldErrors === "object") {
        for (const [field, messages] of Object.entries(fieldErrors)) {
          if (Array.isArray(messages) && typeof messages[0] === "string") {
            return `${productFieldLabel(field)}: ${messages[0].trim()}`;
          }
        }
      }
    }
    if (payload.error === "STALE_PRODUCT") {
      return "Dit product is intussen elders gewijzigd. Herlaad de pagina voordat je opnieuw opslaat.";
    }
    if (payload.error === "SKU_CONFLICT") {
      return "Deze product-SKU is al in gebruik. Kies een andere SKU.";
    }
    if (payload.error === "SLUG_CONFLICT") {
      return `De ${productFieldLabel(typeof payload.field === "string" ? payload.field : "translations")} is al in gebruik. Kies een andere slug.`;
    }
    if (payload.error === "VARIANT_SKU_CONFLICT") {
      return "Een variant-SKU is al in gebruik. Kies een unieke SKU voor iedere variant.";
    }
    if (payload.error === "CATEGORY_NOT_FOUND") {
      return "Een gekozen categorie bestaat niet meer. Kies de categorie-indeling opnieuw.";
    }
    if (payload.error === "CATEGORY_PARENT_REQUIRED") {
      return "De gekozen categorie mist een bovenliggende categorie. Kies de volledige categorie-indeling opnieuw.";
    }
    if (payload.error === "RECOMMENDATION_NOT_FOUND") {
      return "Een gekozen meepakker bestaat niet meer. Kies de meepakkers opnieuw.";
    }
    if (payload.error === "VARIANT_NOT_FOUND") {
      return "Een variant bestaat niet meer of hoort bij een ander product. Herlaad de pagina.";
    }
    if (payload.error === "VARIANT_HAS_ORDER_HISTORY" && typeof payload.variantSku === "string") {
      return `Variant ${payload.variantSku} staat in een bestelling en kan daarom niet worden verwijderd. Zet de variant op ‘Niet bestelbaar’ om de bestelgeschiedenis te bewaren.`;
    }
    if (payload.error === "INTERNAL_ERROR") {
      const suffix = typeof payload.requestId === "string" ? ` Blijft dit gebeuren, meld dan foutcode ${payload.requestId}.` : "";
      return `De server kon het product niet opslaan. Probeer opnieuw.${suffix}`;
    }
    if (typeof payload.message === "string" && payload.message.trim() && !(cause instanceof TypeError)) {
      return payload.message.trim().slice(0, 240);
    }
  }
  if (cause instanceof TypeError) {
    return "Geen verbinding met de server. Controleer je internetverbinding en probeer opnieuw.";
  }
  return "De server gaf geen herkenbare fout terug. Herlaad de pagina en probeer opnieuw.";
}

function productFieldLabel(path: string): string {
  const variantMatch = /^variants\.(\d+)\.(.+)$/.exec(path);
  if (variantMatch) {
    const labels: Record<string, string> = {
      sku: "SKU",
      label: "label",
      weightGrams: "gewicht",
      priceCents: "normale prijs",
      salePriceCents: "actieprijs",
      stock: "voorraad",
    };
    return `Variant ${Number(variantMatch[1]) + 1} – ${labels[variantMatch[2]] ?? variantMatch[2]}`;
  }
  const translationMatch = /^translations\.(\d+)\.(.+)$/.exec(path);
  if (translationMatch) {
    const language = ["Nederlandse", "Engelse", "Franse"][Number(translationMatch[1])] ?? "Product";
    const field = translationMatch[2] === "slug" ? "slug" : translationMatch[2] === "name" ? "productnaam" : translationMatch[2];
    return `${language} ${field}`;
  }
  const labels: Record<string, string> = {
    sku: "Product-SKU",
    basePriceCents: "Normale basisprijs",
    salePriceCents: "Actieprijs",
    categories: "Categorie-indeling",
    recommendationIds: "Meepakkers",
    translations: "Productvertaling",
    variants: "Varianten",
  };
  return labels[path] ?? path;
}

export function removeVariantFromDraft<T extends { clientKey: string }>(variants: T[], clientKey: string): T[] {
  return variants.filter((variant) => variant.clientKey !== clientKey);
}

export function createEmptyVariant(skuPrefix = ""): Variant {
  return { clientKey: crypto.randomUUID(), sku: skuPrefix ? `${skuPrefix}-` : "", label: "", weightGrams: "250", preparation: "RAW", salting: "UNSALTED", coating: "NONE", isActive: true, priceEuro: "0.00", salePriceEuro: "", stock: "0" };
}

export function normalizeCategoryAssignments(
  assignments: CategoryAssignment[],
  categoryOptions: CategoryOption[],
): CategoryAssignment[] {
  return normalizeAdminCategoryAssignments(assignments, categoryOptions);
}

export const VISIBILITY_UNDO_WINDOW_MS = 10_000;

export function productStatusMutationMode(
  mode: "create" | "edit",
  isDirty: boolean,
): "local" | "full-save" | "direct" {
  if (mode === "create") return "local";
  return isDirty ? "full-save" : "direct";
}

function productDraftFingerprint(
  product: InitialProduct,
  translations: Record<ProductLocale, ProductTranslationDraft>,
  nutrition: NutritionValues,
  categoryAssignments: CategoryAssignment[],
  categoryPlacementMode: "auto" | "manual",
): string {
  return JSON.stringify({
    product: {
      sku: product.sku,
      basePriceEuro: product.basePriceEuro,
      salePriceEuro: product.salePriceEuro,
      unit: product.unit,
      isActive: product.isActive,
      isSoldOut: product.isSoldOut,
      recommendationIds: product.recommendationIds,
      variants: product.variants.map((variant) => ({
        sku: variant.sku,
        label: variant.label,
        weightGrams: variant.weightGrams,
        preparation: variant.preparation,
        salting: variant.salting,
        coating: variant.coating,
        isActive: variant.isActive,
        priceEuro: variant.priceEuro,
        salePriceEuro: variant.salePriceEuro,
        stock: variant.stock,
      })),
    },
    translations,
    nutrition,
    categoryAssignments,
    categoryPlacementMode,
  });
}

export function ProductAdminForm({ mode, productId, initial, categories, productOptions, images: initialImages }: {
  mode: "create" | "edit";
  productId?: string;
  initial: InitialProduct;
  categories: CategoryOption[];
  productOptions: ProductOption[];
  images: ImageData[];
}) {
  const router = useRouter();
  const [product, setProduct] = useState(initial);
  const [translations, setTranslations] = useState(() => initialTranslations(initial));
  const [nutrition, setNutrition] = useState<NutritionValues>(() => initial.nutrition ?? emptyNutritionValues());
  const [categoryAssignments, setCategoryAssignments] = useState<CategoryAssignment[]>(
    () => normalizeCategoryAssignments(
      initial.categories ?? initial.categoryIds.map((categoryId, index) => ({ categoryId, isPrimary: index === 0, sortOrder: index })),
      categories,
    )
  );
  const [categoryPlacementMode, setCategoryPlacementMode] = useState<"auto" | "manual">(mode === "create" ? "auto" : "manual");
  const [images, setImages] = useState(initialImages);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [visibilityStatus, setVisibilityStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [visibilityMessage, setVisibilityMessage] = useState<string | null>(null);
  const [savedFingerprint, setSavedFingerprint] = useState(() =>
    productDraftFingerprint(
      initial,
      initialTranslations(initial),
      initial.nutrition ?? emptyNutritionValues(),
      normalizeCategoryAssignments(
        initial.categories ?? initial.categoryIds.map((categoryId, index) => ({ categoryId, isPrimary: index === 0, sortOrder: index })),
        categories,
      ),
      mode === "create" ? "auto" : "manual",
    )
  );
  const [undoVisibility, setUndoVisibility] = useState<{
    isActive: boolean;
    version: string;
    token: string;
    expiresAt: number;
  } | null>(null);

  const [pickerMainId, setPickerMainId] = useState("");
  const [pickerSubId, setPickerSubId] = useState("");
  const [pickerGroupId, setPickerGroupId] = useState("");
  const [categoryNotice, setCategoryNotice] = useState<string | null>(null);

  const mainCategories = categories.filter((item) => !item.parentId);
  const subCategories = categories.filter((item) => item.parentId === pickerMainId);
  const productGroups = categories.filter((item) => item.parentId === pickerSubId);
  const assignedCategoryLeaves = useMemo(
    () => extractAssignedCategoryLeaves(categoryAssignments, categories),
    [categoryAssignments, categories]
  );
  const availableRecommendations = useMemo(() => productOptions.filter((item) => item.id !== productId), [productOptions, productId]);
  const currentFingerprint = useMemo(
    () => productDraftFingerprint(product, translations, nutrition, categoryAssignments, categoryPlacementMode),
    [product, translations, nutrition, categoryAssignments, categoryPlacementMode]
  );
  const isDirty = currentFingerprint !== savedFingerprint;

  useEffect(() => {
    if (!undoVisibility) return;
    const timer = window.setTimeout(
      () => setUndoVisibility(null),
      Math.max(0, undoVisibility.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [undoVisibility]);

  function setField<K extends keyof InitialProduct>(key: K, value: InitialProduct[K]) {
    setStatus("idle");
    setProduct((current) => ({ ...current, [key]: value }));
  }
  function setVariant(key: string, field: keyof Variant, value: Variant[keyof Variant]) {
    setStatus("idle");
    setProduct((current) => ({ ...current, variants: current.variants.map((variant) => variant.clientKey === key ? { ...variant, [field]: value } : variant) }));
  }
  function moveVariant(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= product.variants.length) return;
    setStatus("idle");
    setProduct((current) => {
      const next = [...current.variants];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return { ...current, variants: next };
    });
  }
  function removeVariant(variant: Variant) {
    setStatus("idle");
    setProduct((current) => ({
      ...current,
      variants: removeVariantFromDraft(current.variants, variant.clientKey),
    }));
    setMessage(
      variant.id
        ? `Variant ${variant.sku || "zonder SKU"} wordt definitief verwijderd zodra je alles opslaat.`
        : "De nog niet opgeslagen variant is verwijderd."
    );
  }

  async function updateVisibilityDirect(
    nextIsActive: boolean,
    version: string,
    allowUndo: boolean,
    undoToken?: string,
  ): Promise<boolean> {
    if (!productId) return false;
    const previousIsActive = product.isActive;
    setVisibilityStatus("saving");
    setVisibilityMessage(null);
    try {
      const response = await fetch(`/api/admin/products/${productId}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextIsActive, version, undoToken }),
      });
      const body = await response.json().catch(() => null) as {
        isActive?: boolean;
        version?: string;
        undoToken?: string | null;
        frontendSynced?: boolean;
        error?: string;
        message?: string;
        issues?: unknown;
      } | null;
      if (!response.ok || typeof body?.isActive !== "boolean" || !body.version) {
        setVisibilityStatus("error");
        setVisibilityMessage(productSaveErrorMessage(body));
        return false;
      }

      const savedProduct = {
        ...product,
        isActive: body.isActive,
        version: body.version,
      };
      setProduct(savedProduct);
      setSavedFingerprint(
        productDraftFingerprint(savedProduct, translations, nutrition, categoryAssignments, categoryPlacementMode)
      );
      setUndoVisibility(allowUndo && body.undoToken ? {
        isActive: previousIsActive,
        version: body.version,
        token: body.undoToken,
        expiresAt: Date.now() + VISIBILITY_UNDO_WINDOW_MS,
      } : null);
      if (body.frontendSynced === false) {
        setVisibilityStatus("error");
        setVisibilityMessage("De status is opgeslagen, maar de webshop kon niet direct worden vernieuwd. Gebruik ‘Alles opslaan’ om opnieuw te synchroniseren.");
      } else {
        setVisibilityStatus("saved");
        setVisibilityMessage(
          body.isActive
            ? "Product staat nu online en is zichtbaar in de webshop."
            : "Product staat nu offline en is niet zichtbaar in de webshop."
        );
      }
      router.refresh();
      return true;
    } catch (cause) {
      setVisibilityStatus("error");
      setVisibilityMessage(productSaveErrorMessage(cause));
      return false;
    }
  }

  async function updateVisibility() {
    const nextIsActive = !product.isActive;
    const mutationMode = productStatusMutationMode(mode, isDirty);
    const confirmation = nextIsActive
      ? isDirty
        ? "Product online zetten? Alle niet-opgeslagen wijzigingen worden eerst samen met de nieuwe status opgeslagen."
        : "Product online zetten en direct zichtbaar maken in de webshop?"
      : isDirty
        ? "Product offline zetten? Alle niet-opgeslagen wijzigingen worden eerst samen met de nieuwe status opgeslagen."
        : "Product offline zetten en direct verbergen in de webshop?";
    if (!window.confirm(confirmation)) return;

    setUndoVisibility(null);
    setVisibilityMessage(null);
    if (mutationMode === "local") {
      setField("isActive", nextIsActive);
      setVisibilityStatus("idle");
      setVisibilityMessage("De gekozen status wordt opgeslagen zodra je het product aanmaakt.");
      return;
    }
    if (mutationMode === "full-save") {
      await persistProduct(nextIsActive, true);
      return;
    }
    if (!product.version) {
      setVisibilityStatus("error");
      setVisibilityMessage("De productversie ontbreekt. Herlaad de pagina en probeer opnieuw.");
      return;
    }
    await updateVisibilityDirect(nextIsActive, product.version, true);
  }

  async function undoLastVisibilityChange() {
    if (!undoVisibility || undoVisibility.expiresAt <= Date.now()) {
      setUndoVisibility(null);
      return;
    }
    const undo = undoVisibility;
    setUndoVisibility(null);
    await updateVisibilityDirect(undo.isActive, undo.version, false, undo.token);
  }

  function updateTranslation(locale: ProductLocale, value: ProductTranslationDraft) {
    setStatus("idle");
    setTranslations((current) => ({ ...current, [locale]: value }));
    if (locale === "nl") {
      setProduct((current) => ({
        ...current,
        slug: value.slug,
        name: value.name,
        shortDescription: value.shortDescription,
        description: value.description,
      }));
    }
  }

  function applyCategoryAssignments(next: CategoryAssignment[]) {
    setStatus("idle");
    setCategoryNotice(null);
    setCategoryAssignments(next);
    setField("categoryIds", next.map((item) => item.categoryId));
  }

  function addPickedCategory() {
    const targetId = pickerGroupId || pickerSubId || pickerMainId;
    if (!targetId) return;
    const result = addCategoryPathToAssignments(categoryAssignments, targetId, categories);
    if (result.limitExceeded) {
      setCategoryNotice("Maximaal aantal gekoppelde categorieën bereikt.");
      return;
    }
    applyCategoryAssignments(result.assignments);
    setPickerMainId("");
    setPickerSubId("");
    setPickerGroupId("");
  }

  function removeAssignedCategory(leafCategoryId: string) {
    applyCategoryAssignments(
      removeCategoryPathFromAssignments(categoryAssignments, leafCategoryId, categories)
    );
  }

  function makePrimaryCategory(leafCategoryId: string) {
    applyCategoryAssignments(
      setPrimaryCategoryInAssignments(categoryAssignments, leafCategoryId)
    );
  }

  function setCategoryPosition(leafCategoryId: string, sortOrder: number, prioritizePosition = false) {
    if (prioritizePosition) {
      setCategoryPlacementMode("manual");
    }
    applyCategoryAssignments(
      updateCategorySortOrderInAssignments(categoryAssignments, leafCategoryId, sortOrder, categories, {
        prioritizePosition,
      })
    );
  }

  async function persistProduct(
    nextIsActive = product.isActive,
    initiatedByVisibility = false,
  ): Promise<boolean> {
    const previousIsActive = product.isActive;
    const fail = (failureMessage: string) => {
      setStatus("error");
      setMessage(failureMessage);
      if (initiatedByVisibility) {
        setVisibilityStatus("error");
        setVisibilityMessage(failureMessage);
      }
      return false;
    };

    setStatus("saving");
    setMessage(null);
    if (initiatedByVisibility) {
      setVisibilityStatus("saving");
      setVisibilityMessage(null);
    }
    if (!initiatedByVisibility && visibilityStatus === "saving") {
      setStatus("error");
      setMessage("Wacht tot de productstatus is bijgewerkt en sla daarna opnieuw op.");
      return false;
    }
    const basePriceCents = euroToCents(product.basePriceEuro);
    const salePriceCents = product.salePriceEuro.trim() ? euroToCents(product.salePriceEuro) : null;
    if (basePriceCents === null || (product.salePriceEuro.trim() && salePriceCents === null)) return fail("Controleer de basis- en actieprijs.");
    const variants = [];
    for (const variant of product.variants) {
      const priceCents = euroToCents(variant.priceEuro);
      const variantSale = variant.salePriceEuro.trim() ? euroToCents(variant.salePriceEuro) : null;
      const weightGrams = integer(variant.weightGrams, 1);
      const stock = integer(variant.stock, 0);
      if (!variant.sku.trim() || priceCents === null || (variant.salePriceEuro.trim() && variantSale === null) || weightGrams === null || stock === null) return fail(`Controleer alle velden van variant ${variant.sku || "zonder SKU"}.`);
      variants.push({ id: variant.id, sku: variant.sku.trim(), label: variant.label.trim() || null, weightGrams, preparation: variant.preparation, salting: variant.salting, coating: variant.coating, isActive: variant.isActive, priceCents, salePriceCents: variantSale, stock });
    }
    const localizedContent = (["nl", "en", "fr"] as const)
      .map((locale) => translations[locale])
      .filter((translation) =>
        translation.locale === "nl" ||
        Object.entries(translation).some(([key, value]) => key !== "locale" && value.trim())
      )
      .map((translation) => ({
        ...translation,
        slug: translation.slug.trim(),
        name: translation.name.trim(),
        shortDescription: (translation.shortDescription.trim() || plainTextFromHtml(translation.shortDescriptionHtml)) || null,
        shortDescriptionHtml: translation.shortDescriptionHtml.trim() || null,
        description: (translation.description.trim() || plainTextFromHtml(translation.descriptionHtml)) || null,
        descriptionHtml: translation.descriptionHtml.trim() || null,
        seoTitle: translation.seoTitle.trim() || null,
        metaDescription: translation.metaDescription.trim() || null,
        promotionText: translation.promotionText.trim() || null,
      }));
    if (localizedContent.some((translation) => !translation.slug || !translation.name)) {
      return fail("Elke ingevulde taal heeft een productnaam en slug nodig.");
    }
    try {
      const response = await fetch(mode === "create" ? "/api/admin/products" : `/api/admin/products/${productId}`, {
        method: mode === "create" ? "POST" : "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: product.version,
          sku: product.sku.trim(),
          slug: translations.nl.slug.trim(),
          basePriceCents,
          salePriceCents,
          unit: product.unit,
          isActive: nextIsActive,
          isSoldOut: product.isSoldOut,
          translations: localizedContent,
          nutrition,
          categories: categoryAssignments,
          categoryPlacementMode,
          recommendationIds: product.recommendationIds.filter(Boolean),
          variants,
        }),
      });
      const body = await response.json().catch(() => null) as {
        productId?: string;
        version?: string;
        undoToken?: string | null;
        variants?: { id: string; sku: string }[];
        translations?: Array<{
          locale: ProductLocale;
          slug: string;
          name: string;
          shortDescription: string | null;
          shortDescriptionHtml: string | null;
          description: string | null;
          descriptionHtml: string | null;
          seoTitle: string | null;
          metaDescription: string | null;
          promotionText: string | null;
        }>;
        frontendSynced?: boolean;
        error?: string;
        message?: string;
        issues?: unknown;
      } | null;
      if (!response.ok) return fail(productSaveErrorMessage(body));
      if (mode === "create" && body?.productId) {
        router.push(`/admin/producten/${body.productId}`);
        return true;
      }
      if (!body?.version) return fail("De server retourneerde geen nieuwe productversie. Herlaad de pagina voordat je verdergaat.");
      const savedTranslations = { ...translations };
      for (const translation of body.translations ?? []) {
        savedTranslations[translation.locale] = {
          locale: translation.locale,
          slug: translation.slug,
          name: translation.name,
          shortDescription: translation.shortDescription ?? "",
          shortDescriptionHtml: translation.shortDescriptionHtml ?? "",
          description: translation.description ?? "",
          descriptionHtml: translation.descriptionHtml ?? "",
          seoTitle: translation.seoTitle ?? "",
          metaDescription: translation.metaDescription ?? "",
          promotionText: translation.promotionText ?? "",
        };
      }
      const savedProduct = {
        ...product,
        isActive: nextIsActive,
        version: body.version,
        variants: product.variants.map((variant) => ({
          ...variant,
          id: body.variants?.find((saved) => saved.sku === variant.sku)?.id ?? variant.id,
        })),
      };
      const savedCategoryAssignments = categoryAssignments.map(
        ({ categoryId, isPrimary, sortOrder }) => ({ categoryId, isPrimary, sortOrder })
      );
      setCategoryAssignments(savedCategoryAssignments);
      setTranslations(savedTranslations);
      setProduct(savedProduct);
      setSavedFingerprint(
        productDraftFingerprint(savedProduct, savedTranslations, nutrition, savedCategoryAssignments, categoryPlacementMode)
      );
      setUndoVisibility(initiatedByVisibility && body.undoToken ? {
        isActive: previousIsActive,
        version: body.version,
        token: body.undoToken,
        expiresAt: Date.now() + VISIBILITY_UNDO_WINDOW_MS,
      } : null);
      if (body?.frontendSynced === false) {
        setStatus("error");
        setMessage("Het product is opgeslagen, maar de webshop kon niet direct worden vernieuwd. Klik opnieuw op ‘Alles opslaan’ om de synchronisatie te herhalen.");
        if (initiatedByVisibility) {
          setVisibilityStatus("error");
          setVisibilityMessage("De status en wijzigingen zijn opgeslagen, maar de webshop kon niet direct worden vernieuwd. Gebruik ‘Alles opslaan’ om opnieuw te synchroniseren.");
        }
        return true;
      }
      setStatus("saved");
      setMessage(
        initiatedByVisibility
          ? `Alle wijzigingen zijn opgeslagen en het product staat nu ${nextIsActive ? "online" : "offline"}.`
          : "Alle productinstellingen zijn opgeslagen."
      );
      if (initiatedByVisibility) {
        setVisibilityStatus("saved");
        setVisibilityMessage(
          `Alle wijzigingen zijn opgeslagen. Het product staat nu ${nextIsActive ? "online" : "offline"}.`
        );
      }
      router.refresh();
      return true;
    } catch (cause) {
      return fail(productSaveErrorMessage(cause));
    }
  }

  async function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await persistProduct();
  }

  return <form onSubmit={saveProduct} className="space-y-6 pb-28">
    <section
      className={`rounded-panel border-2 p-4 shadow-card sm:p-6 ${
        product.isActive
          ? "border-green-300 bg-green-50"
          : "border-red-300 bg-red-50"
      }`}
      aria-labelledby="product-visibility-heading"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
              product.isActive ? "bg-green-700 text-white" : "bg-red-700 text-white"
            }`}
            aria-hidden="true"
          >
            {product.isActive ? <Globe2 className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-heading text-muted">Leidende productstatus</p>
            <h2 id="product-visibility-heading" className="mt-1 text-heading-md text-text">
              {product.isActive ? "Online zichtbaar" : "Niet zichtbaar in de webshop"}
            </h2>
            <p id="product-visibility-description" className="mt-1 max-w-2xl text-body-sm text-muted">
              Markeer een product als uitverkocht om het zichtbaar te houden zonder bestelknop. Gebruik offline alleen als het product niet meer getoond moet worden.
            </p>
            <label className="mt-3 flex min-h-11 items-center gap-3 text-body-sm font-semibold text-text">
              <input type="checkbox" checked={product.isSoldOut} onChange={(event) => setField("isSoldOut", event.target.checked)} className="h-5 w-5" />
              Toon als uitverkocht en blokkeer bestellen
            </label>
          </div>
        </div>
        <button
          type="button"
          onClick={updateVisibility}
          disabled={visibilityStatus === "saving" || status === "saving"}
          aria-pressed={product.isActive}
          aria-describedby="product-visibility-description"
          className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-button px-5 font-heading text-body-sm font-bold text-white shadow-button transition-colors disabled:cursor-wait disabled:opacity-60 ${
            product.isActive
              ? "bg-red-700 hover:bg-red-800"
              : "bg-green-700 hover:bg-green-800"
          }`}
        >
          {visibilityStatus === "saving" ? <LoadingIndicator size="sm" decorative /> : null}
          {visibilityStatus === "saving"
            ? "Status bijwerken…"
            : product.isActive
              ? "Product offline zetten"
              : "Product online zetten"}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p
          role="status"
          aria-live="polite"
          className={`text-body-sm font-semibold ${
            visibilityStatus === "error"
              ? "text-red-800"
              : visibilityStatus === "saved"
                ? product.isActive
                  ? "text-green-800"
                  : "text-red-800"
                : "text-muted"
          }`}
        >
          {visibilityMessage ?? (mode === "edit"
            ? isDirty
              ? "Er zijn niet-opgeslagen wijzigingen. Een statuswijziging slaat eerst het volledige formulier en de nieuwe status samen op."
              : "Er zijn geen open wijzigingen. De status wordt na bevestiging direct opgeslagen."
            : "Deze keuze wordt opgeslagen zodra je het product aanmaakt.")}
        </p>
        {undoVisibility ? (
          <button
            type="button"
            onClick={undoLastVisibilityChange}
            disabled={visibilityStatus === "saving" || status === "saving"}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-button border border-border bg-surface px-4 text-body-sm font-semibold text-text disabled:opacity-60"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            Status ongedaan maken (10 sec.)
          </button>
        ) : null}
      </div>
    </section>
    <section className="rounded-panel border border-border bg-surface p-4 shadow-card sm:p-6">
      <div><h2 className="text-heading-md text-text">Basisgegevens</h2><p className="mt-1 text-body-sm text-muted">Interne SKU en algemene productgegevens.</p></div>
      <label className={`${labelClass} mt-5 max-w-xl`}>Product-SKU<input value={product.sku} onChange={(e) => setField("sku", e.target.value)} className={inputClass} required /></label>
    </section>

    <ProductTranslationsEditor
      translations={translations}
      onChange={updateTranslation}
    />

    <section className="rounded-panel border border-border bg-surface p-4 shadow-card sm:p-6">
      <h2 className="text-heading-md text-text">Prijs en indeling</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelClass}>Normale basisprijs (€)<input inputMode="decimal" value={product.basePriceEuro} onChange={(e) => setField("basePriceEuro", e.target.value)} className={inputClass} /></label>
        <label className={labelClass}>Actieprijs (€) <span className="font-normal text-muted">optioneel</span><input inputMode="decimal" value={product.salePriceEuro} onChange={(e) => setField("salePriceEuro", e.target.value)} className={inputClass} /></label>
        <label className={labelClass}>Eenheid<select value={product.unit} onChange={(e) => setField("unit", e.target.value as InitialProduct["unit"])} className={inputClass}><option value="WEIGHT">Gewicht (gram)</option><option value="VOLUME">Inhoud (ml)</option></select></label>
      </div>

      <div className="mt-6 border-t border-border pt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-heading-sm text-text">Categorieën en positie</h3>
            <p className="mt-1 text-body-sm text-muted">
              Koppel een product aan één of meerdere categorieën (bijvoorbeeld Kiloknallers én Notenmixen) en bepaal per categorie de volgorde.
            </p>
          </div>
          <label className={`${labelClass} w-full sm:w-64`}>
            Plaatsing
            <select
              value={categoryPlacementMode}
              onChange={(e) => {
                setStatus("idle");
                setCategoryPlacementMode(e.target.value as typeof categoryPlacementMode);
              }}
              className={inputClass}
            >
              <option value="auto">Slim automatisch achteraan</option>
              <option value="manual">Handmatige positie</option>
            </select>
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={labelClass}>
            Hoofdcategorie
            <select
              value={pickerMainId}
              onChange={(e) => {
                setPickerMainId(e.target.value);
                setPickerSubId("");
                setPickerGroupId("");
              }}
              className={inputClass}
            >
              <option value="">Kies hoofdcategorie</option>
              {mainCategories.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Subcategorie
            <select
              value={pickerSubId}
              onChange={(e) => {
                setPickerSubId(e.target.value);
                setPickerGroupId("");
              }}
              disabled={!pickerMainId || subCategories.length === 0}
              className={inputClass}
            >
              <option value="">Geen</option>
              {subCategories.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Productgroep
            <select
              value={pickerGroupId}
              onChange={(e) => setPickerGroupId(e.target.value)}
              disabled={!pickerSubId || productGroups.length === 0}
              className={inputClass}
            >
              <option value="">Geen</option>
              {productGroups.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={addPickedCategory}
              disabled={!pickerMainId}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-button bg-accent px-4 font-semibold text-contrast disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Categorie toevoegen
            </button>
          </div>
        </div>

        {categoryNotice ? (
          <p role="status" className="mt-2 text-body-sm font-semibold text-red-700">
            {categoryNotice}
          </p>
        ) : null}

        <div className="mt-4 space-y-2">
          {assignedCategoryLeaves.length === 0 ? (
            <p className="rounded-card border border-dashed border-border bg-background px-4 py-3 text-body-sm text-muted">
              Nog geen categorie gekoppeld. Kies hierboven een categorie en klik op ‘Categorie toevoegen’.
            </p>
          ) : (
            assignedCategoryLeaves.map((assignment) => {
              const breadcrumb = formatCategoryBreadcrumb(assignment.categoryId, categories);
              return (
                <div
                  key={assignment.categoryId}
                  className="flex flex-col gap-3 rounded-card border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-text">{breadcrumb}</span>
                      {assignment.isPrimary ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent/20 px-2.5 py-0.5 text-xs font-bold text-text">
                          <Star className="h-3.5 w-3.5" aria-hidden="true" />
                          Primair
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-2 text-body-sm font-semibold text-text">
                      <span>Positie</span>
                      <input
                        type="number"
                        min="0"
                        value={assignment.sortOrder}
                        disabled={categoryPlacementMode === "auto"}
                        onChange={(e) => setCategoryPosition(assignment.categoryId, Number(e.target.value) || 0, false)}
                        aria-label={`Positie binnen ${breadcrumb}`}
                        className="min-h-11 w-20 rounded-button border border-border bg-white px-2.5 py-1.5 text-body-sm text-text disabled:opacity-50"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setCategoryPosition(assignment.categoryId, 0, true)}
                      className="inline-flex min-h-11 items-center rounded-button border border-border bg-surface px-3 text-body-sm font-semibold text-text hover:border-accent"
                    >
                      Bovenaan
                    </button>
                    {!assignment.isPrimary ? (
                      <button
                        type="button"
                        onClick={() => makePrimaryCategory(assignment.categoryId)}
                        className="inline-flex min-h-11 items-center rounded-button border border-border bg-surface px-3 text-body-sm font-semibold text-text hover:border-accent"
                      >
                        Maak primair
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => removeAssignedCategory(assignment.categoryId)}
                      aria-label={`Categorie ${breadcrumb} verwijderen`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-button border border-red-300 px-3 text-body-sm font-semibold text-red-800 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Verwijderen
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <p className="mt-2 text-body-sm text-muted">
          Lager staat eerder (positie 0 = bovenaan). Klik op ‘Bovenaan’ of kies handmatige positie om de volgorde op de webshop te bepalen.
        </p>
      </div>
    </section>

    <NutritionEditor values={nutrition} onChange={(values) => { setNutrition(values); setStatus("idle"); }} unit={product.unit} />

    <section className="rounded-panel border border-border bg-surface p-4 shadow-card sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-heading-md text-text">Varianten en subvarianten</h2><p className="mt-1 text-body-sm text-muted">Prijs en voorraad zijn per variant instelbaar. Verwijderen wordt pas definitief bij ‘Alles opslaan’. Varianten die in een bestelling staan blijven bewaard; zet die op ‘Niet bestelbaar’.</p></div><button type="button" onClick={() => setField("variants", [...product.variants, createEmptyVariant(product.sku)])} className="inline-flex min-h-11 items-center gap-2 rounded-button bg-accent px-4 font-semibold text-contrast"><Plus className="h-4 w-4" />Variant toevoegen</button></div>
      <div className="mt-5 grid gap-4">{product.variants.map((variant, index) => <article key={variant.clientKey} className="rounded-card border border-border bg-background p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-heading-sm">Variant {index + 1}</h3><div className="flex flex-wrap gap-2"><button type="button" onClick={() => moveVariant(index, -1)} disabled={index === 0} aria-label={`Variant ${variant.sku || index + 1} omhoog verplaatsen`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-button border border-border bg-surface px-3 text-body-sm font-semibold text-text hover:border-accent disabled:opacity-40"><ArrowUp className="h-4 w-4" aria-hidden="true" /></button><button type="button" onClick={() => moveVariant(index, 1)} disabled={index === product.variants.length - 1} aria-label={`Variant ${variant.sku || index + 1} omlaag verplaatsen`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-button border border-border bg-surface px-3 text-body-sm font-semibold text-text hover:border-accent disabled:opacity-40"><ArrowDown className="h-4 w-4" aria-hidden="true" /></button><button type="button" onClick={() => setVariant(variant.clientKey, "isActive", !variant.isActive)} className={`min-h-11 rounded-full px-4 text-body-sm font-semibold ${variant.isActive ? "bg-green-100 text-green-800" : "bg-border text-muted"}`} aria-pressed={variant.isActive}>{variant.isActive ? "Bestelbaar" : "Niet bestelbaar"}</button><button type="button" onClick={() => removeVariant(variant)} className="inline-flex min-h-11 items-center gap-2 rounded-button border border-red-300 px-4 text-body-sm font-semibold text-red-800 hover:bg-red-50" aria-label={`Variant ${variant.sku || index + 1} verwijderen`}><Trash2 className="h-4 w-4" aria-hidden="true" />Verwijderen</button></div></div><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={labelClass}>SKU<input value={variant.sku} onChange={(e) => setVariant(variant.clientKey, "sku", e.target.value)} className={inputClass} /></label><label className={labelClass}>Label<input value={variant.label} onChange={(e) => setVariant(variant.clientKey, "label", e.target.value)} className={inputClass} placeholder={`${variant.weightGrams} ${product.unit === "VOLUME" ? "ml" : "g"}`} /></label><label className={labelClass}>{product.unit === "VOLUME" ? "Hoeveelheid (ml)" : "Gewicht (gram)"}<input inputMode="numeric" value={variant.weightGrams} onChange={(e) => setVariant(variant.clientKey, "weightGrams", e.target.value)} className={inputClass} /></label><label className={labelClass}>Voorraad<input inputMode="numeric" value={variant.stock} onChange={(e) => setVariant(variant.clientKey, "stock", e.target.value)} className={inputClass} /></label>
        <label className={labelClass}>Normale prijs (€)<input inputMode="decimal" value={variant.priceEuro} onChange={(e) => setVariant(variant.clientKey, "priceEuro", e.target.value)} className={inputClass} /></label><label className={labelClass}>Actieprijs (€)<input inputMode="decimal" value={variant.salePriceEuro} onChange={(e) => setVariant(variant.clientKey, "salePriceEuro", e.target.value)} className={inputClass} /></label><label className={labelClass}>Bereiding<select value={variant.preparation} onChange={(e) => setVariant(variant.clientKey, "preparation", e.target.value)} className={inputClass}><option value="RAW">Rauw</option><option value="ROASTED">Gebrand</option></select></label><label className={labelClass}>Zout<select value={variant.salting} onChange={(e) => setVariant(variant.clientKey, "salting", e.target.value)} className={inputClass}><option value="UNSALTED">Ongezouten</option><option value="SALTED">Gezouten</option></select></label><label className={labelClass}>Coating<select value={variant.coating} onChange={(e) => setVariant(variant.clientKey, "coating", e.target.value)} className={inputClass}><option value="NONE">Geen</option><option value="CHOCOLATE">Chocolade</option><option value="YOGHURT">Yoghurt</option><option value="FLAVORED">Gearomatiseerd</option></select></label>
      </div></article>)}</div>
    </section>

    <section className="rounded-panel border border-border bg-surface p-4 shadow-card sm:p-6"><h2 className="text-heading-md text-text">Meepakkers</h2><p className="mt-1 text-body-sm text-muted">Kies maximaal drie aanvullende producten voor de productdetailpagina.</p><div className="mt-4 grid gap-3 md:grid-cols-3">{[0, 1, 2].map((index) => <label key={index} className={labelClass}>Meepakker {index + 1}<select value={product.recommendationIds[index] ?? ""} onChange={(e) => { const next = [...product.recommendationIds]; next[index] = e.target.value; setField("recommendationIds", next); }} className={inputClass}><option value="">Geen</option>{availableRecommendations.map((item) => <option key={item.id} value={item.id} disabled={product.recommendationIds.some((value, selectedIndex) => selectedIndex !== index && value === item.id)}>{item.name}</option>)}</select></label>)}</div></section>

    {mode === "edit" && productId ? (
      <ProductImageStudio
        productId={productId}
        productName={translations.nl.name || product.name}
        initialImages={images}
        onImagesChange={(next) => setImages(next.map((image) => ({ ...image, alt: image.alt ?? "" })))}
      />
    ) : null}

    {mode === "edit" ? <div className="grid gap-3 sm:grid-cols-2"><a href={`/admin/producten/${productId}/audit`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-button border border-accent bg-surface px-4 font-semibold text-text"><Sparkles className="h-5 w-5 text-accent-hover" />AI, SEO en vindbaarheidscontrole</a><a href={`/admin/marketing/advertenties?product=${productId}`} className="inline-flex min-h-12 items-center justify-center rounded-button border border-border bg-surface px-4 font-semibold text-text">Google Ads-instellingen</a></div> : null}
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white/95 p-3 shadow-[0_-8px_24px_rgba(20,20,20,.12)] backdrop-blur sm:sticky sm:bottom-3 sm:rounded-panel sm:border"><div className="mx-auto flex max-w-6xl flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between"><p role="status" aria-live="polite" className={`text-body-sm ${status === "error" ? "text-red-700" : status === "saved" ? "text-green-700" : "text-muted"}`}>{status === "saving" ? "Veilig opslaan en webshop vernieuwen…" : message ?? (isDirty ? "Nog niet opgeslagen wijzigingen blijven lokaal in dit formulier." : "Alle wijzigingen zijn opgeslagen.")}</p><button type="submit" disabled={status === "saving" || visibilityStatus === "saving"} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-button bg-accent px-6 font-heading font-bold text-contrast shadow-button disabled:opacity-60"><Save className="h-5 w-5" />{mode === "create" ? "Product aanmaken" : "Alles opslaan"}</button></div></div>
  </form>;
}

export type { CategoryOption, ProductOption, Variant, ImageData, InitialProduct };
