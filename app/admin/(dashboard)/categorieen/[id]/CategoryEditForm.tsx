"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Locale } from "@/lib/i18n";
import { CATEGORY_FAQ_MAX_ITEMS } from "@/lib/category-content";
import { FaqRichTextEditor } from "@/components/admin-panel/FaqRichTextEditor";
import { RichTextEditor } from "@/components/admin-panel/RichTextEditor";

export type CategoryLocaleContent = {
  name: string;
  description: string;
  bodyHtml: string;
};

export type CategoryFaqDraft = {
  id: string;
  isActive: boolean;
  translations: Record<Locale, { question: string; answerHtml: string }>;
};

type CategoryFormData = {
  id: string;
  sortOrder: number;
  isActive: boolean;
  parentId: string | null;
  locales: Record<Locale, CategoryLocaleContent>;
  faqs: CategoryFaqDraft[];
};

type ParentOption = {
  id: string;
  name: string;
};

type SaveState = "idle" | "saving" | "saved" | "error";

const NO_PARENT_VALUE = "__none__";

const localeLabels: Record<Locale, string> = {
  nl: "Nederlands",
  en: "Engels",
  fr: "Frans",
};

const localeOrder: Locale[] = ["nl", "en", "fr"];

function emptyFaqTranslations(): CategoryFaqDraft["translations"] {
  return {
    nl: { question: "", answerHtml: "" },
    en: { question: "", answerHtml: "" },
    fr: { question: "", answerHtml: "" },
  };
}

export function CategoryEditForm({
  category,
  parentOptions,
}: {
  category: CategoryFormData;
  parentOptions: ParentOption[];
}) {
  const router = useRouter();

  const [locale, setLocale] = useState<Locale>("nl");
  const [locales, setLocales] = useState(category.locales);
  const [faqs, setFaqs] = useState<CategoryFaqDraft[]>(category.faqs);
  const [sortOrder, setSortOrder] = useState(String(category.sortOrder));
  const [isActive, setIsActive] = useState(category.isActive);
  const [parentId, setParentId] = useState(category.parentId ?? NO_PARENT_VALUE);

  const [state, setState] = useState<SaveState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const current = locales[locale];

  function resetFeedback() {
    setState("idle");
    setErrorMessage(null);
  }

  function updateLocale(patch: Partial<CategoryLocaleContent>) {
    setLocales((previous) => ({ ...previous, [locale]: { ...previous[locale], ...patch } }));
    resetFeedback();
  }

  function updateFaq(id: string, updater: (faq: CategoryFaqDraft) => CategoryFaqDraft) {
    setFaqs((previous) => previous.map((faq) => (faq.id === id ? updater(faq) : faq)));
    resetFeedback();
  }

  function addFaq() {
    if (faqs.length >= CATEGORY_FAQ_MAX_ITEMS) return;
    setFaqs((previous) => [
      ...previous,
      {
        id: `new-${Date.now()}-${previous.length}`,
        isActive: true,
        translations: emptyFaqTranslations(),
      },
    ]);
    resetFeedback();
  }

  function removeFaq(id: string) {
    setFaqs((previous) => previous.filter((faq) => faq.id !== id));
    resetFeedback();
  }

  function moveFaq(id: string, delta: number) {
    setFaqs((previous) => {
      const index = previous.findIndex((faq) => faq.id === id);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= previous.length) return previous;
      const next = [...previous];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    resetFeedback();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (locales.nl.name.trim().length === 0) {
      setState("error");
      setErrorMessage("De Nederlandse naam mag niet leeg zijn.");
      return;
    }

    const parsedSortOrder = Number(sortOrder);
    if (!Number.isFinite(parsedSortOrder) || !Number.isInteger(parsedSortOrder)) {
      setState("error");
      setErrorMessage("Sortering moet een geheel getal zijn.");
      return;
    }

    setState("saving");
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/admin/categories/${category.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sortOrder: parsedSortOrder,
          isActive,
          parentId: parentId === NO_PARENT_VALUE ? null : parentId,
          translations: localeOrder
            // A language nobody filled in is left untouched rather than stored
            // as an empty page.
            .filter((item) => locales[item].name.trim().length > 0)
            .map((item) => ({
              locale: item,
              name: locales[item].name.trim(),
              description: locales[item].description.trim(),
              bodyHtml: locales[item].bodyHtml.trim(),
            })),
          faqs: faqs.map((faq) => ({
            id: faq.id,
            isActive: faq.isActive,
            translations: localeOrder.map((item) => ({
              locale: item,
              question: faq.translations[item].question.trim(),
              answerHtml: faq.translations[item].answerHtml.trim(),
            })),
          })),
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as
          | { error?: string; issues?: string[] }
          | null;
        setState("error");
        setErrorMessage(data?.issues?.[0] ?? errorMessageFor(data?.error));
        return;
      }

      const data = (await response.json().catch(() => null)) as {
        frontendSynced?: boolean;
      } | null;
      if (data?.frontendSynced === false) {
        setState("error");
        setErrorMessage(
          "De categorie is opgeslagen, maar de webshop kon niet direct worden vernieuwd. Sla opnieuw op om de synchronisatie te herhalen."
        );
        router.refresh();
        return;
      }

      setState("saved");
      router.refresh();
    } catch {
      setState("error");
      setErrorMessage("Opslaan mislukt door een netwerkfout. Probeer het opnieuw.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <section className="rounded-panel border border-border bg-surface p-6 shadow-card">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Taal van de categoriepagina">
          {localeOrder.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={locale === item}
              onClick={() => setLocale(item)}
              className={cn(
                "min-h-11 rounded-button px-4 font-heading text-body-sm font-semibold",
                locale === item
                  ? "bg-contrast text-white"
                  : "border border-border bg-background text-text"
              )}
            >
              {localeLabels[item]}
            </button>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5">
          <div>
            <label htmlFor="category-name" className="font-heading text-body-sm font-semibold text-text">
              Naam
            </label>
            <input
              id="category-name"
              type="text"
              value={current.name}
              onChange={(event) => updateLocale({ name: event.target.value })}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
            <label
              htmlFor="category-description"
              className="font-heading text-body-sm font-semibold text-text"
            >
              Introtekst
            </label>
            <textarea
              id="category-description"
              value={current.description}
              onChange={(event) => updateLocale({ description: event.target.value })}
              rows={4}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <p className="mt-1 text-body-sm text-muted">
              Staat bovenaan de categoriepagina, onder de titel, en wordt ook als
              meta-omschrijving gebruikt.
            </p>
          </div>

          <div>
            <span className="font-heading text-body-sm font-semibold text-text">
              Tekst onder de producten
            </span>
            <RichTextEditor
              id={`category-body-${locale}`}
              value={current.bodyHtml}
              onChange={(value) => updateLocale({ bodyHtml: value })}
              ariaLabel="Categorietekst"
            />
            <p className="mt-1 text-body-sm text-muted">
              Het verhaal onder het productoverzicht. Leeg laten betekent geen tekst in deze taal.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-heading-md text-text">Veelgestelde vragen</h2>
            <p className="mt-1 text-body-sm text-muted">
              {faqs.length} {faqs.length === 1 ? "vraag" : "vragen"} — getoond onderaan de
              categoriepagina, in deze volgorde.
            </p>
          </div>
          <button
            type="button"
            onClick={addFaq}
            disabled={faqs.length >= CATEGORY_FAQ_MAX_ITEMS}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-button border border-border bg-background px-4 font-heading text-body-sm font-semibold text-text disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Plus size={16} aria-hidden="true" />
            Vraag toevoegen
          </button>
        </div>

        {faqs.length === 0 ? (
          <p className="mt-4 text-body-sm text-muted">Nog geen vragen voor deze categorie.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {faqs.map((faq, index) => (
              <li key={faq.id} className="rounded-panel border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-heading text-body-sm font-semibold text-text">
                    Vraag {index + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="flex min-h-9 items-center gap-2 text-body-sm text-text">
                      <input
                        type="checkbox"
                        checked={faq.isActive}
                        onChange={(event) =>
                          updateFaq(faq.id, (item) => ({ ...item, isActive: event.target.checked }))
                        }
                        className="h-4 w-4 accent-amber-500"
                      />
                      Zichtbaar
                    </label>
                    <button
                      type="button"
                      onClick={() => moveFaq(faq.id, -1)}
                      disabled={index === 0}
                      aria-label={`Vraag ${index + 1} omhoog`}
                      className="inline-grid size-9 place-items-center rounded-button border border-border bg-surface disabled:opacity-30"
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveFaq(faq.id, 1)}
                      disabled={index === faqs.length - 1}
                      aria-label={`Vraag ${index + 1} omlaag`}
                      className="inline-grid size-9 place-items-center rounded-button border border-border bg-surface disabled:opacity-30"
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFaq(faq.id)}
                      aria-label={`Vraag ${index + 1} verwijderen`}
                      className="inline-grid size-9 place-items-center rounded-button border border-border bg-surface text-red-700"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mt-3">
                  <label
                    htmlFor={`faq-question-${faq.id}`}
                    className="font-heading text-body-sm font-semibold text-text"
                  >
                    Vraag ({localeLabels[locale]})
                  </label>
                  <input
                    id={`faq-question-${faq.id}`}
                    type="text"
                    maxLength={240}
                    value={faq.translations[locale].question}
                    onChange={(event) =>
                      updateFaq(faq.id, (item) => ({
                        ...item,
                        translations: {
                          ...item.translations,
                          [locale]: { ...item.translations[locale], question: event.target.value },
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-button border border-border bg-surface px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="mt-3">
                  <span className="font-heading text-body-sm font-semibold text-text">
                    Antwoord ({localeLabels[locale]})
                  </span>
                  <FaqRichTextEditor
                    id={`faq-answer-${faq.id}-${locale}`}
                    value={faq.translations[locale].answerHtml}
                    onChange={(value) =>
                      updateFaq(faq.id, (item) => ({
                        ...item,
                        translations: {
                          ...item.translations,
                          [locale]: { ...item.translations[locale], answerHtml: value },
                        },
                      }))
                    }
                    label="Antwoord"
                  />
                  <p className="mt-1 text-body-sm text-muted">
                    Vraag en antwoord horen samen: vul ze allebei in, anders slaan we deze taal
                    niet op.
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-panel border border-border bg-surface p-6 shadow-card">
        <h2 className="text-heading-md text-text">Instellingen</h2>
        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="category-sort-order"
              className="font-heading text-body-sm font-semibold text-text"
            >
              Sortering
            </label>
            <input
              id="category-sort-order"
              type="number"
              step={1}
              value={sortOrder}
              onChange={(event) => {
                setSortOrder(event.target.value);
                resetFeedback();
              }}
              required
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
            <label
              htmlFor="category-parent"
              className="font-heading text-body-sm font-semibold text-text"
            >
              Bovenliggende categorie
            </label>
            <select
              id="category-parent"
              value={parentId}
              onChange={(event) => {
                setParentId(event.target.value);
                resetFeedback();
              }}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value={NO_PARENT_VALUE}>Geen (top-niveau)</option>
              {parentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5">
          <span className="font-heading text-body-sm font-semibold text-text">Status</span>
          <button
            type="button"
            role="switch"
            aria-checked={isActive}
            onClick={() => {
              setIsActive((currentValue) => !currentValue);
              resetFeedback();
            }}
            className={cn(
              "mt-2 flex items-center gap-3 rounded-button border px-3 py-2 text-body-sm font-semibold transition-colors duration-hover-fast",
              isActive
                ? "border-accent bg-accent/10 text-accent-hover"
                : "border-border bg-background text-muted"
            )}
          >
            <span
              className={cn(
                "inline-flex h-5 w-9 items-center rounded-full border border-border-hover transition-colors duration-hover-fast",
                isActive ? "bg-accent" : "bg-border"
              )}
            >
              <span
                className={cn(
                  "h-4 w-4 rounded-full bg-surface shadow-card transition-transform duration-hover-fast",
                  isActive ? "translate-x-4" : "translate-x-0.5"
                )}
              />
            </span>
            {isActive ? "Actief (zichtbaar op de site)" : "Inactief (verborgen op de site)"}
          </button>
        </div>
      </section>

      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={state === "saving"}
          className="inline-flex items-center justify-center rounded-button border border-accent bg-accent px-5 py-2.5 font-heading text-body-sm font-semibold text-contrast shadow-button transition-colors duration-hover-fast hover:border-accent-hover hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {state === "saving" ? "Opslaan…" : "Opslaan"}
        </button>

        {state === "saved" ? (
          <span className="text-body-sm font-semibold text-accent-hover">Opgeslagen.</span>
        ) : null}
        {state === "error" ? (
          <span className="text-body-sm font-semibold text-red-700">{errorMessage}</span>
        ) : null}
      </div>
    </form>
  );
}

function errorMessageFor(code: string | undefined): string {
  switch (code) {
    case "INVALID_NAME":
      return "Naam mag niet leeg zijn.";
    case "INVALID_DESCRIPTION":
      return "Beschrijving is ongeldig.";
    case "INVALID_CONTENT":
      return "Controleer de teksten en de veelgestelde vragen.";
    case "INVALID_SORT_ORDER":
      return "Sortering moet een geheel getal zijn.";
    case "INVALID_IS_ACTIVE":
      return "Status is ongeldig.";
    case "INVALID_PARENT":
      return "Bovenliggende categorie is ongeldig.";
    case "SELF_PARENT":
      return "Een categorie kan niet zijn eigen bovenliggende categorie zijn.";
    case "PARENT_NOT_FOUND":
      return "De gekozen bovenliggende categorie bestaat niet.";
    case "CATEGORY_CYCLE":
      return "Deze keuze maakt een cirkel in de categorieboom. Kies een andere bovenliggende categorie.";
    case "CATEGORY_TOO_DEEP":
      return "De categorieboom mag maximaal drie niveaus bevatten.";
    case "NOT_FOUND":
      return "Categorie niet gevonden.";
    case "UNAUTHORIZED":
      return "Sessie verlopen. Log opnieuw in.";
    default:
      return "Opslaan is mislukt. Probeer het opnieuw.";
  }
}
