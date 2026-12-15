import { useCallback, useEffect, useState } from "react";
import { BarChart3, Download } from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { StatusToast } from "../components/common/StatusToast";
import { API_BASE_URL } from "../services/api";
import { listEvaluationReports, type EvaluationReportRecord } from "../services/evalService";

const RETRIEVAL_CONFIGS: Record<string, string> = {
  bm25: "BM25 only",
  vector: "Vector only",
  hybrid: "Hybrid",
  hybrid_rerank: "Hybrid + reranker",
  full_pipeline: "Full pipeline with grounding and abstention",
};

function valueAt(record: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => {
    if (!value || typeof value !== "object") return undefined;
    return (value as Record<string, unknown>)[key];
  }, record);
}

function formatMetric(value: unknown, asPercent = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Not reported";
  return asPercent ? `${(value * 100).toFixed(1)}%` : value.toFixed(3);
}

function formatDuration(value: unknown): string {
  const formatted = formatMetric(value);
  return formatted === "Not reported" ? formatted : `${formatted} ms`;
}

function formatCost(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Not reported";
  return `$${value.toFixed(6)}`;
}

function RunMetadata({ report }: { report: Record<string, unknown> }) {
  const settings = (report.settings ?? {}) as Record<string, unknown>;
  const meta: Array<[string, unknown]> = [
    ["Dataset", report.dataset],
    ["Test-set size", report.n_items],
    ["Prompt version", settings.prompt_version],
    ["Dataset SHA-256", report.dataset_sha256],
  ];
  return (
    <dl className="grid gap-3 border-t border-hairline pt-4 sm:grid-cols-2 lg:grid-cols-4">
      {meta.map(([label, value]) => (
        <div key={label}>
          <dt className="text-[11px] text-muted">{label}</dt>
          <dd className="mt-1 break-all text-xs text-ink">
            {value === undefined || value === null || value === "" ? "Not reported" : String(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function EvaluationRun({
  record,
  interactive = true,
}: {
  record: EvaluationReportRecord;
  interactive?: boolean;
}) {
  const report = record.report;
  const retrieval = (report.retrieval ?? {}) as Record<string, Record<string, unknown>>;
  const abstentionAccuracy = valueAt(report, "abstention.configured.abstention_accuracy_on_unanswerable");
  const clauseF1 = valueAt(report, "extraction.clause_detection.f1");
  const rows = Object.entries(RETRIEVAL_CONFIGS).map(([key, label]) => [
    key,
    label,
    retrieval[key] && typeof retrieval[key] === "object" ? retrieval[key] : {},
  ] as const);
  const measuredRows = rows.filter(([, , metrics]) => (
    typeof metrics["hit_rate@5"] === "number" || typeof metrics["mrr@5"] === "number"
  ));
  const downloadUrl = `${API_BASE_URL}/evals/reports/${encodeURIComponent(record.file)}`;

  return (
    <article className="space-y-5 rounded-[6px] border border-hairline bg-white p-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h3 className="text-base font-medium text-ink">{String(report.dataset || record.file)}</h3>
          <p className="mt-1 text-xs text-muted">
            {report.created_at ? `Run ${String(report.created_at)}` : "Evaluation run"}
          </p>
        </div>
        <a
          href={downloadUrl}
          tabIndex={interactive ? undefined : -1}
          className="inline-flex w-fit items-center gap-1.5 text-xs text-ink underline underline-offset-2 hover:no-underline"
        >
          <Download className="h-3.5 w-3.5" />
          Download report JSON
        </a>
      </header>

      <RunMetadata report={report} />

      <div>
        <h4 className="mb-2 text-sm font-medium text-ink">Retrieval ablation</h4>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">This report has no retrieval configuration metrics.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline text-muted">
                  <th className="py-2 pr-3 font-medium">Configuration</th>
                  <th className="py-2 pr-3 font-medium">Hit-rate@5</th>
                  <th className="py-2 pr-3 font-medium">MRR@5</th>
                  <th className="py-2 pr-3 font-medium">Clause F1 (run)</th>
                  <th className="py-2 pr-3 font-medium">Abstention accuracy (run)</th>
                  <th className="py-2 pr-3 font-medium">Faithfulness</th>
                  <th className="py-2 pr-3 font-medium">p95 latency</th>
                  <th className="py-2 font-medium">Cost/query</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map(([key, label, metrics]) => (
                  <tr key={key}>
                    <th className="py-2.5 pr-3 font-medium text-ink">{label}</th>
                    <td className="py-2.5 pr-3 text-ink">{formatMetric(metrics["hit_rate@5"], true)}</td>
                    <td className="py-2.5 pr-3 text-ink">{formatMetric(metrics["mrr@5"])}</td>
                    <td className="py-2.5 pr-3 text-muted">{formatMetric(clauseF1, true)}</td>
                    <td className="py-2.5 pr-3 text-muted">{formatMetric(abstentionAccuracy, true)}</td>
                    <td className="py-2.5 pr-3 text-muted">
                      {formatMetric(metrics.faithfulness ?? valueAt(report, "faithfulness"), true)}
                    </td>
                    <td className="py-2.5 pr-3 text-muted">
                      {formatDuration(metrics.p95_latency_ms ?? valueAt(report, "latency.p95_ms"))}
                    </td>
                    <td className="py-2.5 text-muted">
                      {formatCost(metrics.cost_per_query_usd ?? metrics.cost_per_query ?? valueAt(report, "cost_per_query_usd"))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {measuredRows.some(([, , metrics]) => typeof metrics["hit_rate@5"] === "number") && (
        <div aria-label="Hit-rate at 5 by retrieval configuration" className="space-y-2">
          <h4 className="text-sm font-medium text-ink">Hit-rate@5 comparison</h4>
          {measuredRows.map(([key, label, metrics]) => {
            const hitRate = metrics["hit_rate@5"];
            if (typeof hitRate !== "number" || !Number.isFinite(hitRate)) return null;
            return (
              <div key={key} className="grid grid-cols-[150px_1fr_48px] items-center gap-3 text-xs">
                <span className="text-muted">{label}</span>
                <div className="h-2 overflow-hidden rounded-sm bg-surface">
                  <div
                    className="h-full bg-ink"
                    style={{ width: `${Math.min(100, Math.max(0, hitRate * 100))}%` }}
                    role="img"
                    aria-label={`${RETRIEVAL_CONFIGS[key]} hit-rate at 5: ${formatMetric(hitRate, true)}`}
                  />
                </div>
                <span className="text-right text-ink">{formatMetric(hitRate, true)}</span>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-muted">
        Run-level measurements are shared across the retrieval rows. Metrics absent from the source report are shown as “Not reported”.
      </p>
    </article>
  );
}

export function EvaluationsPage() {
  const [reports, setReports] = useState<EvaluationReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const loadReports = useCallback(() => {
    setLoading(true);
    setError(null);
    void listEvaluationReports()
      .then(setReports)
      .catch((cause) => setError(cause instanceof Error ? cause : new Error("Could not load evaluation reports.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  return (
    <AppLayout title="Evaluations">
      <div className="space-y-6">
        <header className="border-b border-hairline pb-5">
          <div className="flex items-center gap-2 text-xs text-muted">
            <BarChart3 className="h-4 w-4" />
            Measured system behavior
          </div>
          <h2 className="mt-2 font-serif text-3xl text-ink">Evaluation reports</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Compare retrieval configurations and inspect the dataset and prompt version used for each run.
            Values are read directly from saved evaluation report files.
          </p>
        </header>

        {loading ? (
          <div className="space-y-3" role="status" aria-label="Loading evaluation reports" aria-busy="true">
            {[0, 1].map((item) => (
              <div key={item} className="animate-pulse rounded-[6px] border border-hairline bg-white p-5">
                <div className="h-4 w-1/3 rounded bg-surface" />
                <div className="mt-5 h-24 rounded bg-surface" />
              </div>
            ))}
            <span className="sr-only">Loading evaluation reports...</span>
          </div>
        ) : error ? (
          <StatusToast
            error={error}
            title="Could not load evaluation reports"
            onRetry={loadReports}
            retryLabel="Retry"
          />
        ) : (
          <div className="relative isolate min-h-[320px] overflow-hidden rounded-[6px]">
            <div
              aria-hidden="true"
              className="pointer-events-none select-none blur-[3px]"
            >
              {reports.length === 0 ? (
                <div className="rounded-[6px] border border-hairline bg-white p-10 text-center">
                  <h3 className="text-base font-medium text-ink">No evaluation reports yet</h3>
                  <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
                    Run the evaluation harness from the repository root to create a report. No metrics are displayed until a real report exists.
                  </p>
                  <code className="mt-4 inline-block rounded bg-surface px-3 py-2 text-xs text-ink">
                    python -m eval.run_eval
                  </code>
                </div>
              ) : (
                <div className="space-y-4">
                  {reports.map((record) => (
                    <EvaluationRun key={record.file} record={record} interactive={false} />
                  ))}
                </div>
              )}
            </div>
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/40 backdrop-blur-sm">
              <p
                role="status"
                className="animate-coming-soon font-serif text-3xl font-medium text-ink"
              >
                Coming Soon
              </p>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
