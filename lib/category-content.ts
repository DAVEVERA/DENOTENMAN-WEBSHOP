import sanitizeHtml from "sanitize-html";
import { z } from "zod";
import { locales, type Locale } from "@/lib/i18n";

/**
 * The editable content of a category page: per-locale name, intro, body text
 * and the FAQ set. Every category can carry it, main categories included —
 * the storefront renders the body below the product grid and the FAQ as an
 * accordion with FAQPage structured data.
 */

export const CATEGORY_FAQ_MAX_ITEMS = 25;

const CATEGORY_BODY_ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "a",
  "blockquote",
  "h2",
  "h3",
  "h4",
];

/** Same allowlist as the product FAQ answers, plus the headings an editorial
 * category text needs. No images, scripts, styles or ids. */
export function sanitizeCategoryHtml(value: string): string {
  return sanitizeHtml(value, {
    allowedTags: CATEGORY_BODY_ALLOWED_TAGS,
    allowedAttributes: { a: ["href", "title", "rel"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attributes) => ({
        tagName: "a",
        attribs: { ...attributes, rel: "noopener noreferrer" },
      }),
    },
  }).trim();
}

export function plainTextFromCategoryHtml(value: string): string {
  return sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, " ")
    .trim();
}

export const categoryTranslationInputSchema = z
  .object({
    locale: z.enum(["nl", "en", "fr"]),
    name: z.string().trim().min(1, "Naam mag niet leeg zijn.").max(120),
    description: z.string().trim().max(2000),
    bodyHtml: z.string().trim().max(60_000),
  })
  .strict();

export const categoryFaqInputSchema = z
  .object({
    /** A cuid of an existing row, or any client-side id for a new question. */
    id: z.string().trim().min(1).max(60),
    isActive: z.boolean(),
    translations: z.array(
      z
        .object({
          locale: z.enum(["nl", "en", "fr"]),
          question: z.string().trim().max(240),
          answerHtml: z.string().trim().max(30_000),
        })
        .strict()
    ).max(locales.length),
  })
  .strict()
  .superRefine((value, context) => {
    if (new Set(value.translations.map((entry) => entry.locale)).size !== value.translations.length) {
      context.addIssue({ code: "custom", message: "Elke taal mag maar eenmaal voorkomen." });
    }
  });

export const categoryContentInputSchema = z
  .object({
    translations: z.array(categoryTranslationInputSchema).min(1).max(locales.length),
    faqs: z.array(categoryFaqInputSchema).max(CATEGORY_FAQ_MAX_ITEMS),
  })
  .strict()
  .superRefine((value, context) => {
    if (new Set(value.translations.map((entry) => entry.locale)).size !== value.translations.length) {
      context.addIssue({ code: "custom", path: ["translations"], message: "Elke taal mag maar eenmaal voorkomen." });
    }
    if (!value.translations.some((entry) => entry.locale === "nl")) {
      context.addIssue({ code: "custom", path: ["translations"], message: "De Nederlandse vertaling is verplicht." });
    }
    if (new Set(value.faqs.map((entry) => entry.id)).size !== value.faqs.length) {
      context.addIssue({ code: "custom", path: ["faqs"], message: "Vraag-ID's moeten uniek zijn." });
    }
  });

export type CategoryContentInput = z.infer<typeof categoryContentInputSchema>;
export type CategoryFaqInput = z.infer<typeof categoryFaqInputSchema>;

export type NormalizedCategoryFaqTranslation = {
  locale: Locale;
  question: string;
  answerHtml: string;
};

/** Drops half-filled languages: a question without an answer (or the other
 * way round) would render as an empty accordion row and as invalid FAQPage
 * markup, so it is not stored at all. */
export function normalizeCategoryFaqTranslations(
  translations: CategoryFaqInput["translations"]
): NormalizedCategoryFaqTranslation[] {
  return translations
    .map((translation) => ({
      locale: translation.locale,
      question: translation.question.trim(),
      answerHtml: sanitizeCategoryHtml(translation.answerHtml),
    }))
    .filter(
      (translation) =>
        translation.question.length > 0 && plainTextFromCategoryHtml(translation.answerHtml).length > 0
    );
}

export type StorefrontCategoryFaq = {
  id: string;
  question: string;
  answerHtml: string;
  answerText: string;
};
