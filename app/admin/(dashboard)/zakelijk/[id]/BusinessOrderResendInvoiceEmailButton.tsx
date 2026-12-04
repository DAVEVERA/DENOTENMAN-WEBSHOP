"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function BusinessOrderResendInvoiceEmailButton({
  businessAccountId,
  orderId,
}: {
  businessAccountId: string;
  orderId: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy">("idle");
  const [message, setMessage] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  async function resend() {
    if (!window.confirm("Factuur opnieuw naar de klant mailen? De interne kopie voor Fedor wordt niet opnieuw verstuurd.")) return;
    setState("busy");
    setMessage(null);
    try {
      const response = await fetch(
        `/api/admin/business-accounts/${businessAccountId}/orders/${orderId}/resend-invoice-email`,
        { method: "POST" },
      );
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; reason?: string | null; recipientEmail?: string }
        | null;
      if (!response.ok) {
        setMessage({
          text:
            data?.error === "INVOICE_EMAIL_NOT_ACCEPTED"
              ? `De provider nam de mail niet aan${data.reason ? `: ${data.reason}` : ""}. Controleer het e-mailadres van de klant of het Maillogboek.`
              : "Opnieuw versturen is mislukt.",
          tone: "error",
        });
        return;
      }
      setMessage({
        text: data?.recipientEmail ? `Factuur opnieuw verstuurd naar ${data.recipientEmail}.` : "Factuur opnieuw verstuurd naar de klant.",
        tone: "success",
      });
      router.refresh();
    } catch {
      setMessage({ text: "De verbinding viel weg. Controleer het Maillogboek voordat je opnieuw probeert.", tone: "error" });
    } finally {
      setState("idle");
    }
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={resend}
        disabled={state === "busy"}
        className="inline-flex min-h-9 items-center rounded-button border border-border bg-white px-3 text-xs font-semibold text-text disabled:cursor-not-allowed disabled:opacity-50"
      >
        {state === "busy" ? "Bezig…" : "Factuur opnieuw naar klant mailen"}
      </button>
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={`mt-1 text-xs font-semibold ${message.tone === "error" ? "text-red-700" : "text-green-700"}`}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
