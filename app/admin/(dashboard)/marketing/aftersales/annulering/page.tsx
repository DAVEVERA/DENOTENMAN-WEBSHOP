import Link from "next/link";
import { connection } from "next/server";
import { loadCancellationFlowConfig } from "@/lib/aftersales/cancellation-service";
import { CancellationFlowEditor } from "./CancellationFlowEditor";

export default async function CancellationFlowPage() {
  await connection();
  const { config } = await loadCancellationFlowConfig();

  return (
    <div>
      <Link
        href="/admin/marketing/aftersales"
        className="text-body-sm text-accent-hover underline underline-offset-4"
      >
        ← Terug naar mail flows
      </Link>
      <div className="mt-3">
        <h1 className="text-heading-xl text-text">Annulering &amp; deelannulering</h1>
        <p className="mt-1 max-w-2xl text-body-sm text-muted">
          Automatische e-mails naar de klant zodra een volledige bestelling of een deel van een
          bestelling wordt geannuleerd.
        </p>
      </div>
      <CancellationFlowEditor initialConfig={config} />
    </div>
  );
}
