import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  categoryContentInputSchema,
  normalizeCategoryFaqTranslations,
  plainTextFromCategoryHtml,
  sanitizeCategoryHtml,
} from "../lib/category-content";

test("sanitizeCategoryHtml keeps editorial markup and drops anything executable", () => {
  const sanitized = sanitizeCategoryHtml(
    '<h2>Onze noten</h2><p>Vers <strong>gebrand</strong>.</p><script>alert(1)</script><img src="x" onerror="alert(1)">'
  );

  assert.match(sanitized, /<h2>Onze noten<\/h2>/);
  assert.match(sanitized, /<strong>gebrand<\/strong>/);
  assert.doesNotMatch(sanitized, /script/);
  assert.doesNotMatch(sanitized, /onerror/);
  assert.doesNotMatch(sanitized, /<img/);
});

test("sanitizeCategoryHtml forces rel on links so an editor cannot open a tab-napping target", () => {
  const sanitized = sanitizeCategoryHtml('<p><a href="https://example.com">Meer</a></p>');
  assert.match(sanitized, /rel="noopener noreferrer"/);

  // A javascript: href is dropped entirely; only the link text survives.
  assert.doesNotMatch(sanitizeCategoryHtml('<p><a href="javascript:alert(1)">x</a></p>'), /href/);
});

test("plainTextFromCategoryHtml gives the answer text the FAQPage markup needs", () => {
  assert.equal(
    plainTextFromCategoryHtml("<p>Binnen  <strong>1-2</strong>\nwerkdagen.</p>"),
    "Binnen 1-2 werkdagen."
  );
  assert.equal(plainTextFromCategoryHtml("<p><br></p>"), "");
});

test("normalizeCategoryFaqTranslations stores only languages with both a question and an answer", () => {
  const normalized = normalizeCategoryFaqTranslations([
    { locale: "nl", question: "Hoe lang blijven noten goed?", answerHtml: "<p>Ongeopend een jaar.</p>" },
    { locale: "en", question: "How long do nuts keep?", answerHtml: "<p><br></p>" },
    { locale: "fr", question: "", answerHtml: "<p>Un an.</p>" },
  ]);

  assert.deepEqual(
    normalized.map((translation) => translation.locale),
    ["nl"]
  );
  assert.equal(normalized[0].answerHtml, "<p>Ongeopend een jaar.</p>");
});

test("categoryContentInputSchema requires Dutch and rejects duplicate languages or question ids", () => {
  const dutch = { locale: "nl" as const, name: "Noten", description: "", bodyHtml: "" };

  assert.equal(categoryContentInputSchema.safeParse({ translations: [dutch], faqs: [] }).success, true);

  assert.equal(
    categoryContentInputSchema.safeParse({
      translations: [{ locale: "en" as const, name: "Nuts", description: "", bodyHtml: "" }],
      faqs: [],
    }).success,
    false
  );

  assert.equal(
    categoryContentInputSchema.safeParse({ translations: [dutch, dutch], faqs: [] }).success,
    false
  );

  assert.equal(
    categoryContentInputSchema.safeParse({
      translations: [dutch],
      faqs: [
        { id: "same", isActive: true, translations: [] },
        { id: "same", isActive: true, translations: [] },
      ],
    }).success,
    false
  );
});

test("every category page renders the editable body and FAQ, with FAQPage markup from the same answers", async () => {
  const source = await readFile("app/[locale]/categories/[category]/page.tsx", "utf8");

  assert.match(source, /CategoryFaqAccordion/);
  assert.match(source, /data\.bodyHtml/);
  assert.match(source, /buildFaqStructuredData/);
  // Page 2 and up must not repeat the text or the FAQ markup.
  assert.match(source, /const showsPageContent = page === 1;/);
});

test("the category admin edits text and FAQ per language, main categories included", async () => {
  const form = await readFile(
    "app/admin/(dashboard)/categorieen/[id]/CategoryEditForm.tsx",
    "utf8"
  );

  assert.match(form, /RichTextEditor/);
  assert.match(form, /FaqRichTextEditor/);
  assert.match(form, /localeOrder\.map/);
  assert.match(form, /Vraag toevoegen/);
  assert.match(form, /faqs: faqs\.map/);

  const route = await readFile("app/api/admin/categories/[id]/route.ts", "utf8");
  assert.match(route, /categoryContentInputSchema/);
  assert.match(route, /categoryFaq\.deleteMany/);
  assert.match(route, /sanitizeCategoryHtml/);
});
