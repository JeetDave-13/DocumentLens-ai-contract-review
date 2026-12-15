import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, Loader2, Play } from "lucide-react";
import { ClauseExplorer } from "../components/clauses/ClauseExplorer";
import { AppLayout } from "../components/layout/AppLayout";
import { StatusToast } from "../components/common/StatusToast";
import { RiskReviewPanel } from "../components/review/RiskReviewPanel";
import { getContractDetail, getReview, runReview } from "../services/contractService";
import type { ContractDetail, ExtractedClause, ReviewReport, RiskFlag } from "../types/contract";
import { formatDateTime, getClauseAssessmentStatus } from "../utils/format";
import { downloadReviewMarkdown } from "../utils/reviewExport";

export function ReviewPage() {
  const { contractId = "" } = useParams<{ contractId: string }>();
  const navigate = useNavigate();

  const [contract, setContract] = useState<ContractDetail | null>(null);
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [developerView, setDeveloperView] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([getContractDetail(contractId, false), getReview(contractId)])
      .then(([detail, rev]) => {
        if (!active) return;
        setContract(detail);
        setReport(rev);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err : new Error("Could not load review report."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [contractId]);

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    try {
      const next = await runReview(contractId);
      setReport(next);
    } catch (err) {
      setError(err instanceof Error ? err : new Error("Failed to run contract review."));
    } finally {
      setRunning(false);
    }
  };

  const openInWorkspace = (page: number | null, chunkId: string | null, quote: string | null) => {
    navigate(`/contracts/${contractId}`, {
      state: { page: page || 1, chunkId, quote },
    });
  };

  const handleSelectClause = (clause: ExtractedClause) => {
    openInWorkspace(clause.page_number, clause.evidence_chunk_id, clause.clause_text);
  };

  const handleSelectFlag = (flag: RiskFlag) => {
    openInWorkspace(flag.page_number, flag.evidence_chunk_id, flag.evidence_quote);
  };

  return (
    <AppLayout
      title="Contract Review Report"
      actions={
        <div className="flex items-center gap-2">
          {report && (
            <button
              type="button"
              onClick={() => downloadReviewMarkdown(report, contract?.filename || report.contract_id)}
              className="btn-secondary btn-lime-hover px-3 py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export Markdown
            </button>
          )}
          <Link to={`/contracts/${contractId}`} className="btn-secondary btn-lime-hover px-3 py-1.5 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Workspace
          </Link>
          <button
            type="button"
            onClick={handleRun}
            disabled={running}
            className="btn-primary px-3 py-1.5 text-xs"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {report ? "Re-run review" : "Run review"}
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading review report...
        </div>
      ) : error ? (
        <StatusToast
          error={error}
          title="Could not load the review report"
          onRetry={() => window.location.reload()}
        />
      ) : !report ? (
        <div className="rounded-[6px] border border-hairline bg-white p-10 text-center">
          <h2 className="font-serif text-3xl text-ink">No review generated yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            Run the clause extraction and rubric risk review for {contract?.filename || "this contract"}.
          </p>
          <button type="button" onClick={handleRun} disabled={running} className="btn-primary mt-6">
            {running && <Loader2 className="h-4 w-4 animate-spin" />}
            Run contract review
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Overview */}
          <div className="rounded-[6px] border border-hairline bg-white p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted">
                  Structured Review Report
                </div>
                <h2 className="mt-1 font-serif text-3xl text-ink">
                  {contract?.filename || report.contract_id}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Generated {formatDateTime(report.generated_at)}
                  {developerView && report.token_usage?.total_tokens > 0 &&
                    ` · ${report.token_usage.total_tokens} tokens across ${report.token_usage.llm_calls} model calls`}
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-hairline pt-5 sm:grid-cols-4">
              <div>
                <div className="text-xs text-muted">Pages</div>
                <div className="mt-1 text-lg font-medium text-ink">
                  {contract?.num_pages ?? "N/A"}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted">Clauses Found</div>
                <div className="mt-1 text-lg font-medium text-ink">
                  {report.clauses.filter((c) => getClauseAssessmentStatus(c) === "found").length} /{" "}
                  {report.clauses.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted">Not Assessed</div>
                <div className="mt-1 text-lg font-medium text-ink">
                  {report.clauses.filter((c) => getClauseAssessmentStatus(c) === "not_assessed").length}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted">Rubric &amp; Wording Flags</div>
                <div className="mt-1 text-lg font-medium text-ink">
                  {report.risk_flags.length}
                </div>
              </div>
            </div>
          </div>

          {/* Risk Review */}
          <section className="space-y-3">
            <h3 className="text-base font-medium text-ink">Missing-clause notices &amp; risk findings</h3>
            <RiskReviewPanel
              report={report}
              developerView={developerView}
              onSelectFlag={handleSelectFlag}
            />
          </section>

          {/* Extracted Clauses */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-medium text-ink">Extracted Clauses</h3>
              <label className="inline-flex items-center gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={developerView}
                  onChange={(event) => setDeveloperView(event.target.checked)}
                  className="h-3.5 w-3.5 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                />
                Developer view
              </label>
            </div>
            <ClauseExplorer
              clauses={report.clauses}
              developerView={developerView}
              onSelectClause={handleSelectClause}
            />
          </section>
        </div>
      )}
    </AppLayout>
  );
}
