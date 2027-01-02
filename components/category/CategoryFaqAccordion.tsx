"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { StorefrontCategoryFaq } from "@/lib/category-content";

const headings: Record<Locale, string> = {
  nl: "Veelgestelde vragen",
  en: "Frequently asked questions",
  fr: "Questions fréquentes",
};

/**
 * The FAQ of a category page. Same keyboard behaviour as the product FAQ:
 * arrow keys, Home and End move between the questions, each panel toggles
 * independently so several answers can stay open at once.
 */
export function CategoryFaqAccordion({
  items,
  locale,
}: {
  items: StorefrontCategoryFaq[];
  locale: Locale;
}) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  if (items.length === 0) return null;

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let target = index;
    if (event.key === "ArrowDown") target = (index + 1) % items.length;
    else if (event.key === "ArrowUp") target = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") target = 0;
    else if (event.key === "End") target = items.length - 1;
    else return;
    event.preventDefault();
    buttons.current[target]?.focus();
  }

  function toggle(id: string) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section aria-labelledby="category-faq-title" className="mt-12 max-w-3xl">
      <h2 id="category-faq-title" className="font-heading text-2xl tracking-heading text-text">
        {headings[locale]}
      </h2>
      <div className="mt-4 divide-y divide-border border-y border-border">
        {items.map((item, index) => {
          const open = openIds.has(item.id);
          const panelId = `category-faq-panel-${item.id}`;
          const buttonId = `category-faq-button-${item.id}`;

          return (
            <div key={item.id}>
              <h3>
                <button
                  id={buttonId}
                  ref={(element) => {
                    buttons.current[index] = element;
                  }}
                  type="button"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => toggle(item.id)}
                  onKeyDown={(event) => navigate(event, index)}
                  className="flex min-h-14 w-full items-center justify-between gap-4 py-3 text-left font-heading text-body-md font-bold text-text transition-colors duration-hover-fast hover:text-accent-ink"
                >
                  <span className="min-w-0">{item.question}</span>
                  <ChevronDown
                    className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                hidden={!open}
                className="pb-4"
              >
                <div
                  className="product-rich-text text-muted"
                  dangerouslySetInnerHTML={{ __html: item.answerHtml }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
