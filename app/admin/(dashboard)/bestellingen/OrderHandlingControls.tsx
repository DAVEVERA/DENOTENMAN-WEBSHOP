"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { OrderStatus } from "@prisma/client";
import { cn } from "@/lib/cn";

type Props = {
  orderId: string;
  status: OrderStatus;
  isPickup: boolean;
  hasTrackingCode: boolean;
  /** Pre-formatted "Naam, 07-10 10:00" lines, empty when not set. */
  processedNote: string | null;
  readyNote: string | null;
  processed: boolean;
  ready: boolean;
};

type PatchOrderResult = {
  aftersalesStatus?: "sent" | "failed" | "disabled" | "no-step" | "duplicate" | null;
  message?: string;
  error?: string;
};

const segment =
  "inline-flex min-h-11 items-center justify-center px-3 font-heading text-xs font-semibold transition-colors duration-hover-fast disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-contrast";

/** Openstaand / Verwerkt toggle, quick Verstuurd action, and for market pickups a "Staat klaar" toggle. */
export function OrderHandlingControls({
  orderId,
  status,
  isPickup,
  hasTrackingCode,
  processedNote,
  readyNote,
  processed,
  ready,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [optimisticShipped, setOptimisticShipped] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isShipped = optimisticShipped || status === "FULFILLED";
  const canMarkShipped = !isShipped && status === "PAID" && (isPickup || hasTrackingCode);
  const shippedLabel = isPickup ? "Afgehaald" : "Verstuurd";

  async function update(body: { processed?: boolean; readyForPickup?: boolean }) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/orders/${orderId}/handling`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { message?: string } | null;
        setError(data?.message ?? "Opslaan mislukt. Probeer opnieuw.");
        return;
      }
      router.refresh();
    } catch {
      setError("Opslaan mislukt door een netwerkfout.");
    } finally {
      setBusy(false);
    }
  }

  async function markShipped() {
    const confirmText = isPickup
      ? "Weet je zeker dat je deze bestelling wilt markeren als afgehaald?"
      : "Weet je zeker dat je deze bestelling wilt markeren als verstuurd? De klant ontvangt eventueel een verzendmail.";
    if (!window.confirm(confirmText)) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "FULFILLED" }),
      });
      const data = (await response.json().catch(() => null)) as PatchOrderResult | null;
      if (!response.ok) {
        setError(data?.message ?? "Markeren als verstuurd mislukt.");
        return;
      }
      setOptimisticShipped(true);
      setNotice(
        data?.aftersalesStatus === "sent"
          ? `${shippedLabel} · verzendmail verzonden.`
          : data?.aftersalesStatus === "failed"
            ? `${shippedLabel}, maar verzendmail mislukt.`
            : `${shippedLabel} opgeslagen.`
      );
      router.refresh();
    } catch {
      setError("Opslaan mislukt door een netwerkfout.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-[16rem]">
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label="Afhandeling" className="inline-flex overflow-hidden rounded-button border border-border">
          <button
            type="button"
            aria-pressed={!processed}
            disabled={busy || !processed}
            onClick={() => update({ processed: false })}
            className={cn(segment, !processed ? "bg-amber-100 text-amber-900" : "bg-surface text-muted hover:bg-background")}
          >
            Openstaand
          </button>
          <button
            type="button"
            aria-pressed={processed}
            disabled={busy || processed}
            onClick={() => update({ processed: true })}
            className={cn(segment, "border-l border-border", processed ? "bg-emerald-100 text-emerald-900" : "bg-surface text-muted hover:bg-background")}
          >
            Verwerkt
          </button>
        </div>

        <button
          type="button"
          aria-pressed={isShipped}
          disabled={busy || !canMarkShipped}
          title={
            !isShipped && !isPickup && !hasTrackingCode
              ? "Maak eerst een verzendlabel aan of vul een trackingcode in."
              : undefined
          }
          onClick={markShipped}
          className={cn(
            segment,
            "rounded-button border",
            isShipped
              ? "border-emerald-300 bg-emerald-100 text-emerald-900"
              : canMarkShipped
                ? "border-accent bg-accent text-contrast hover:border-accent-hover hover:bg-accent-hover"
                : "border-border bg-surface text-muted"
          )}
        >
          {isShipped ? `✓ ${shippedLabel}` : shippedLabel}
        </button>
      </div>
      {processedNote ? <p className="mt-1 text-xs text-muted">Verwerkt door {processedNote}</p> : null}

      {isPickup ? (
        <div className="mt-2">
          <button
            type="button"
            aria-pressed={ready}
            disabled={busy}
            onClick={() => update({ readyForPickup: !ready })}
            className={cn(segment, "rounded-button border", ready ? "border-sky-300 bg-sky-100 text-sky-900" : "border-border bg-surface text-text hover:bg-background")}
          >
            {ready ? "✓ Staat klaar in de wagen" : "Markeer als staat klaar"}
          </button>
          {readyNote ? <p className="mt-1 text-xs text-muted">Klaargezet door {readyNote}</p> : null}
        </div>
      ) : null}
      {notice ? <p role="status" className="mt-1 text-xs font-semibold text-emerald-800">{notice}</p> : null}
      {error ? <p role="alert" className="mt-1 text-xs font-semibold text-red-700">{error}</p> : null}
    </div>
  );
}
