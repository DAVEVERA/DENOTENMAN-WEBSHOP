"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import {
  renderCancellationEmail,
  type CancellationFlowConfig,
  type CancellationStepConfig,
} from "@/lib/aftersales/cancellation-flow";

type Props = {
  initialConfig: CancellationFlowConfig;
};

type StepKey = "fullCancellation" | "partialCancellation";

const STEP_META: Record<StepKey, { title: string; description: string; previewKind: "full" | "partial" }> = {
  fullCancellation: {
    title: "Volledige annulering",
    description: "Wordt automatisch verstuurd zodra een volledige bestelling wordt geannuleerd of volledig wordt terugbetaald.",
    previewKind: "full",
  },
  partialCancellation: {
    title: "Gedeeltelijke annulering",
    description: "Wordt automatisch verstuurd zodra één of meer artikelen van een bestelling worden geannuleerd en terugbetaald.",
    previewKind: "partial",
  },
};

export function CancellationFlowEditor({ initialConfig }: Props) {
  const router = useRouter();
  const [config, setConfig] = useState<CancellationFlowConfig>(initialConfig);
  const [activeTab, setActiveTab] = useState<StepKey>("fullCancellation");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const step = config[activeTab];
  const meta = STEP_META[activeTab];

  function updateStep(patch: Partial<CancellationStepConfig>) {
    setConfig((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], ...patch },
    }));
    setNotice(null);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);

    try {
      const response = await fetch("/api/admin/marketing/aftersales/cancellation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(
          body?.error === "VALIDATION_ERROR"
            ? "Controleer de verplichte velden in beide stappen."
            : "Opslaan mislukt. Probeer het opnieuw."
        );
        return;
      }
      setNotice("Annuleringsflow opgeslagen.");
      router.refresh();
    } catch {
      setError("Opslaan mislukt door een netwerkfout.");
    } finally {
      setSaving(false);
    }
  }

  const preview = renderCancellationEmail(
    { ...config, isActive: true, [activeTab]: { ...step, enabled: true } },
    meta.previewKind,
    {
      customerName: "Sanne de Vries",
      orderNumber: "DN-2026-00412",
      refundAmountCents: meta.previewKind === "full" ? 3495 : 1250,
      reason: meta.previewKind === "full" ? "Op verzoek van klant" : "Artikel tijdelijk niet op voorraad",
      cancelledItems:
        meta.previewKind === "full"
          ? [
              { name: "Amandelen gebrand 500 g", quantity: 2 },
              { name: "Cashewnoten gezouten 250 g", quantity: 1 },
            ]
          : [{ name: "Cashewnoten gezouten 250 g", quantity: 1 }],
    }
  );

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-6">
      <div className="rounded-panel border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-heading text-heading-sm text-text">Status van deze mail flow</h2>
            <p className="mt-1 text-body-sm text-muted">
              Zet deze flow aan om klanten automatisch per e-mail te informeren bij een volledige of gedeeltelijke annulering.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.isActive}
            onClick={() => {
              setConfig((prev) => ({ ...prev, isActive: !prev.isActive }));
              setNotice(null);
            }}
            className={cn(
              "inline-flex min-h-11 items-center gap-3 rounded-button border px-4 text-body-sm font-semibold transition-colors duration-hover-fast",
              config.isActive
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border-border bg-background text-muted"
            )}
          >
            {config.isActive ? "Actief" : "Inactief"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Annuleringsstappen">
        {(["fullCancellation", "partialCancellation"] as const).map((key) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(key)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-button border px-4 font-heading text-body-sm font-semibold transition-colors duration-hover-fast",
                active
                  ? "border-accent bg-accent text-contrast"
                  : "border-border bg-surface text-text hover:border-border-hover"
              )}
            >
              {STEP_META[key].title}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs",
                  active ? "bg-contrast/15" : "bg-background text-muted"
                )}
              >
                {config[key].enabled ? "Aan" : "Uit"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-panel border border-border bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-heading text-heading-sm text-text">{meta.title}</h3>
              <p className="mt-1 text-body-sm text-muted">{meta.description}</p>
            </div>
            <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-body-sm font-semibold text-text">
              <input
                type="checkbox"
                checked={step.enabled}
                onChange={(event) => updateStep({ enabled: event.target.checked })}
                className="h-5 w-5"
              />
              Stap actief
            </label>
          </div>

          <div>
            <label htmlFor="cancel-subject" className="font-heading text-body-sm font-semibold text-text">
              Onderwerp
            </label>
            <input
              id="cancel-subject"
              type="text"
              required
              value={step.subject}
              onChange={(event) => updateStep({ subject: event.target.value })}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
            <label htmlFor="cancel-heading" className="font-heading text-body-sm font-semibold text-text">
              Koptekst
            </label>
            <input
              id="cancel-heading"
              type="text"
              required
              value={step.heading}
              onChange={(event) => updateStep({ heading: event.target.value })}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
            <label htmlFor="cancel-intro" className="font-heading text-body-sm font-semibold text-text">
              Introductie
            </label>
            <textarea
              id="cancel-intro"
              rows={2}
              required
              value={step.intro}
              onChange={(event) => updateStep({ intro: event.target.value })}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
            <label htmlFor="cancel-body" className="font-heading text-body-sm font-semibold text-text">
              Berichttekst
            </label>
            <textarea
              id="cancel-body"
              rows={4}
              required
              value={step.body}
              onChange={(event) => updateStep({ body: event.target.value })}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
            <label htmlFor="cancel-footer" className="font-heading text-body-sm font-semibold text-text">
              Voettekst
            </label>
            <textarea
              id="cancel-footer"
              rows={2}
              value={step.footer}
              onChange={(event) => updateStep({ footer: event.target.value })}
              className="mt-1 w-full rounded-button border border-border bg-background px-3 py-2 text-body-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <p className="text-xs text-muted">
            Beschikbare variabelen:{" "}
            <code>{"{{customerName}}"}</code>, <code>{"{{orderNumber}}"}</code>,{" "}
            <code>{"{{refundAmount}}"}</code>, <code>{"{{reasonLine}}"}</code>,{" "}
            <code>{"{{cancelledItems}}"}</code>
          </p>
        </div>

        <div className="rounded-panel border border-border bg-surface p-5">
          <h3 className="font-heading text-heading-sm text-text">Voorbeeldweergave</h3>
          <p className="mt-1 text-xs text-muted">
            Onderwerp: <span className="font-semibold text-text">{preview?.subject ?? "—"}</span>
          </p>
          {preview ? (
            <iframe
              title="Voorbeeld annuleringsmail"
              srcDoc={preview.html}
              sandbox=""
              className="mt-3 h-[420px] w-full rounded-button border border-border bg-background"
            />
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-11 items-center justify-center rounded-button border border-accent bg-accent px-5 font-heading text-body-sm font-semibold text-contrast shadow-button transition-colors duration-hover-fast hover:border-accent-hover hover:bg-accent-hover disabled:opacity-60"
        >
          {saving ? "Opslaan…" : "Wijzigingen opslaan"}
        </button>
        {notice ? (
          <span role="status" className="text-body-sm font-semibold text-emerald-700">
            {notice}
          </span>
        ) : null}
        {error ? (
          <span role="alert" className="text-body-sm font-semibold text-red-700">
            {error}
          </span>
        ) : null}
      </div>
    </form>
  );
}
