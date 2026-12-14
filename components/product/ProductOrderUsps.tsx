import { Package, Store, Truck } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { cn } from "@/lib/cn";

const orderUspCopy: Record<
  Locale,
  { shippingTime: string; freeShipping: string; marketPickup: string }
> = {
  nl: {
    shippingTime: "Voor 12:00 besteld, binnen 24 uur verzonden",
    freeShipping: "Gratis verzending vanaf € 50 (NL) en € 70 (BE)",
    marketPickup: "Of gratis afhalen op de markt",
  },
  en: {
    shippingTime: "Ordered before 12:00, shipped within 24 hours",
    freeShipping: "Free shipping from € 50 (NL) and € 70 (BE)",
    marketPickup: "Or free pickup at the market",
  },
  fr: {
    shippingTime: "Commandé avant 12h00, expédié sous 24 heures",
    freeShipping: "Livraison gratuite dès 50 € (NL) et 70 € (BE)",
    marketPickup: "Ou retrait gratuit au marché",
  },
};

export function ProductOrderUsps({
  locale,
  compact = false,
  className,
}: {
  locale: Locale;
  compact?: boolean;
  className?: string;
}) {
  const copy = orderUspCopy[locale];
  const items = [
    { key: "shippingTime", icon: Truck, text: copy.shippingTime },
    { key: "freeShipping", icon: Package, text: copy.freeShipping },
    { key: "marketPickup", icon: Store, text: copy.marketPickup },
  ];

  return (
    <ul
      className={cn(
        "rounded-card border border-border bg-background/70 text-text",
        compact ? "mt-3 space-y-1.5 px-3 py-2.5 text-xs" : "mt-5 space-y-2.5 px-4 py-3.5 text-body-sm",
        className
      )}
    >
      {items.map(({ key, icon: Icon, text }) => (
        <li key={key} className="flex items-start gap-2.5">
          <Icon
            className={cn(
              "shrink-0 text-amber-600",
              compact ? "mt-0.5 h-4 w-4" : "mt-0.5 h-4 w-4 sm:h-[1.125rem] sm:w-[1.125rem]"
            )}
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span className="leading-snug text-text">{text}</span>
        </li>
      ))}
    </ul>
  );
}
