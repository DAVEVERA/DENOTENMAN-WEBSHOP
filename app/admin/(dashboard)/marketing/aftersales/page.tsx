import Link from "next/link";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAftersalesSchemaUnavailable } from "@/lib/aftersales/database";
import { backfillAftersalesFlows, backfillAftersalesSteps } from "@/lib/aftersales/defaults";
import { loadCancellationFlowConfig } from "@/lib/aftersales/cancellation-service";
import { AftersalesFlowList, type AftersalesFlowSummary } from "./AftersalesFlowList";

export default async function AftersalesListPage() {
  await connection();
  let flows;
  try {
    await backfillAftersalesFlows();
    flows = await prisma.aftersalesFlow.findMany({
      orderBy: { flowType: "asc" },
      include: { steps: { select: { trigger: true } } },
    });
    for (const flow of flows) {
      await backfillAftersalesSteps(flow.id, flow.flowType, flow.steps.map((step) => step.trigger));
    }
    if (flows.some((flow) => flow.steps.length === 0)) {
      flows = await prisma.aftersalesFlow.findMany({
        orderBy: { flowType: "asc" },
        include: { steps: { select: { trigger: true } } },
      });
    }
  } catch (error) {
    if (!isAftersalesSchemaUnavailable(error)) throw error;
    return (
      <div>
        <Link href="/admin/marketing" className="text-body-sm text-accent-hover underline underline-offset-4">
          ← Terug naar marketing
        </Link>
        <h1 className="mt-3 text-heading-xl text-text">Mail flows niet geïnstalleerd</h1>
        <div className="mt-6 rounded-panel border border-amber-300 bg-amber-50 p-5 text-body-sm text-amber-950">
          <p className="font-semibold">De applicatiecode is nieuwer dan het databaseschema.</p>
          <p className="mt-2">
            Voer de openstaande Aftersales-migraties gecontroleerd uit via de releasepipeline.
            Tot die tijd blijft de bestaande bestelbevestiging actief.
          </p>
        </div>
      </div>
    );
  }

  const [{ config: cancellationConfig, updatedAt: cancellationUpdatedAt }] = await Promise.all([
    loadCancellationFlowConfig(),
  ]);
  const activeCancellationSteps =
    Number(cancellationConfig.fullCancellation.enabled) +
    Number(cancellationConfig.partialCancellation.enabled);

  const summaries: AftersalesFlowSummary[] = flows.map((flow) => ({
    id: flow.id,
    name: flow.name,
    flowType: flow.flowType,
    isActive: flow.isActive,
    stepCount: flow.steps.length,
    updatedAt: flow.updatedAt.toISOString(),
  }));

  return (
    <div>
      <Link href="/admin/marketing" className="text-body-sm text-accent-hover underline underline-offset-4">
        ← Terug naar marketing
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-heading-xl text-text">Mail flows</h1>
          <p className="mt-1 max-w-2xl text-body-sm text-muted">
            Beheer automatische klantmails per moment in het bestelproces. Elke mail flow is
            gekoppeld aan een vaste trigger (betaling, verzending, voorraadmelding, reviewverzoek
            of annulering). Klik op een flow om de teksten aan te passen en de flow aan of uit te
            zetten.
          </p>
        </div>
        <Link
          href="/admin/marketing/aftersales/annulering"
          className="inline-flex min-h-11 items-center rounded-button bg-accent px-4 font-heading text-body-sm font-bold text-contrast shadow-button"
        >
          Annuleringsflow beheren
        </Link>
      </div>

      <AftersalesFlowList flows={summaries} />

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Link
          href="/admin/marketing/aftersales/annulering"
          className="block rounded-panel border border-border bg-surface p-5 transition-colors duration-hover-fast hover:border-accent"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-900">
              Annulering
            </span>
            <span
              className={`text-xs font-semibold ${cancellationConfig.isActive ? "text-emerald-700" : "text-muted"}`}
            >
              {cancellationConfig.isActive ? "Actief" : "Inactief"}
            </span>
          </div>
          <h2 className="mt-3 font-heading text-heading-md text-text">
            Volledige &amp; gedeeltelijke annulering
          </h2>
          <p className="mt-1 text-body-sm text-muted">
            {activeCancellationSteps} van 2 mailstappen actief (volledige annulering en deelannulering)
          </p>
          <p className="mt-3 text-xs text-muted">
            {cancellationUpdatedAt
              ? `Laatst gewijzigd: ${new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "long", year: "numeric" }).format(cancellationUpdatedAt)}`
              : "Standaardconfiguratie actief — klik om teksten aan te passen"}
          </p>
        </Link>
      </div>
    </div>
  );
}
