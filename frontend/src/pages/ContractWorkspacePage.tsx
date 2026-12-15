import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowUpRight,
  FileText,
  Loader2,
  Play,
  Scale,
} from "lucide-react";
import { QaPanel } from "../components/chat/QaPanel";
import { ClauseStatusText, SeverityText } from "../components/common/StatusText";
import { StatusToast } from "../components/common/StatusToast";
import { AppLayout } from "../components/layout/AppLayout";
import {
  askQuestionStream,
  getContractDetail,
  getQuestionHistory,
  getReview,
  runReview,
  saveQuestionFeedback,
} from "../services/contractService";
import type {
  Citation,
  ContractDetail,
  ExtractedClause,
  QAFeedbackCounts,
  QAHistoryItem,
  ReviewReport,
  RiskFlag,
} from "../types/contract";
import {
  formatClauseTitle,
  formatDate,
  formatPageChunkCounts,
  getClauseAssessmentStatus,
} from "../utils/format";

const DocumentViewer = lazy(() => import("../components/document-viewer/DocumentViewer").then((module) => ({
  default: module.DocumentViewer,
})));

export function ContractWorkspacePage() {
  const { contractId = "" } = useParams<{ contractId: string }>();
  const location = useLocation();

  const [contract, setContract] = useState<ContractDetail | null>(null);
  const [loadingContract, setLoadingContract] = useState(true);
  const [contractError, setContractError] = useState<Error | null>(null);

  const [history, setHistory] = useState<QAHistoryItem[]>([]);
  const [feedbackCounts, setFeedbackCounts] = useState<QAFeedbackCounts>({ up: 0, down: 0, total: 0 });
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<Error | null>(null);
  const [streamingAnswer, setStreamingAnswer] = useState<{
    question: string;
    text: string;
    grounded: boolean | null;
  } | null>(null);

  const [review, setReview] = useState<ReviewReport | null>(null);
  const [runningReview, setRunningReview] = useState(false);
  const [reviewError, setReviewError] = useState<Error | null>(null);

  // Viewer state
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [highlightChunkId, setHighlightChunkId] = useState<string | null>(null);
  const [highlightQuote, setHighlightQuote] = useState<string | null>(null);

  // Tabs
  const [rightTab, setRightTab] = useState<"qa" | "clauses" | "risks">("qa");
  const [mobilePanel, setMobilePanel] = useState<"document" | "nav" | "assistant">("document");
  const [developerView, setDeveloperView] = useState(false);

  // Apply optional navigation state from ReviewPage
  useEffect(() => {
    const state = location.state as {
      page?: number;
      chunkId?: string | null;
      quote?: string | null;
    } | null;
    if (state?.page) setCurrentPage(state.page);
    if (state?.chunkId !== undefined) setHighlightChunkId(state.chunkId);
    if (state?.quote !== undefined) setHighlightQuote(state.quote);
  }, [location.state]);

  useEffect(() => {
    let active = true;
    setLoadingContract(true);
    setContractError(null);

    getContractDetail(contractId, true)
      .then((detail) => {
        if (!active) return;
        setContract(detail);
        if (!location.state) {
          setCurrentPage(1);
        }
      })
      .catch((err) => {
        if (!active) return;
        setContractError(err instanceof Error ? err : new Error("Failed to load contract."));
      })
      .finally(() => {
        if (active) setLoadingContract(false);
      });

    setLoadingHistory(true);
    getQuestionHistory(contractId)
      .then((res) => {
        if (active) {
          setHistory(res.items);
          setFeedbackCounts(res.feedback_counts);
        }
      })
      .catch(() => {
        if (active) {
          setHistory([]);
          setFeedbackCounts({ up: 0, down: 0, total: 0 });
        }
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    getReview(contractId)
      .then((rep) => {
        if (active) setReview(rep);
      })
      .catch(() => {
        // 404 handled as null in getReview; ignore transient here
      });

    return () => {
      active = false;
    };
  }, [contractId, location.state]);

  const handleAsk = useCallback(
    async (question: string) => {
      setAsking(true);
      setAskError(null);
      setStreamingAnswer({ question, text: "", grounded: null });
      try {
        const res = await askQuestionStream(contractId, question, (event) => {
          setStreamingAnswer((current) => {
            if (!current) return current;
            if (event.type === "answer_delta") {
              return { ...current, text: current.text + event.text };
            }
            if (event.type === "answer_reset") {
              return { ...current, text: "", grounded: null };
            }
            return { ...current, grounded: event.grounded };
          });
        });
        const item: QAHistoryItem = {
          question: res.question,
          status: res.status,
          answer: res.answer,
          citations: res.citations,
          grounded: res.grounded,
          attempts: res.attempts,
          reason: res.reason,
          token_usage: res.token_usage,
          run_id: res.run_id,
          retrieval_trace: res.retrieval_trace,
          closest_clauses: res.closest_clauses,
          run_timeline: res.run_timeline,
          created_at: new Date().toISOString(),
        };
        setHistory((prev) => [...prev, item]);
        setStreamingAnswer(null);
      } catch (err) {
        setStreamingAnswer(null);
        const requestError = err instanceof Error ? err : new Error("Failed to process question.");
        setAskError(requestError);
        throw requestError;
      } finally {
        setAsking(false);
      }
    },
    [contractId]
  );

  const handleFeedback = async (
    runId: string,
    vote: "up" | "down",
    comment?: string
  ) => {
    const saved = await saveQuestionFeedback(contractId, runId, vote, comment);
    setFeedbackCounts(saved.feedback_counts);
    setHistory((previous) => previous.map((item) => item.run_id === runId
      ? { ...item, feedback_vote: saved.vote, feedback_comment: saved.comment }
      : item));
  };

  const handleRunReview = async () => {
    setRunningReview(true);
    setReviewError(null);
    try {
      const report = await runReview(contractId);
      setReview(report);
    } catch (err) {
      setReviewError(err instanceof Error ? err : new Error("Review failed."));
    } finally {
      setRunningReview(false);
    }
  };

  const navigateToEvidence = (
    pageNumber: number | null,
    chunkId: string | null,
    quote: string | null
  ) => {
    if (pageNumber !== null && pageNumber >= 1) {
      setCurrentPage(pageNumber);
    }
    setHighlightChunkId(chunkId);
    setHighlightQuote(quote);
    setMobilePanel("document");
  };

  const handleSelectCitation = (citation: Citation) => {
    navigateToEvidence(citation.page_number, citation.chunk_id, citation.quote);
  };

  const handleSelectClause = (clause: ExtractedClause) => {
    if (clause.page_number !== null) {
      navigateToEvidence(clause.page_number, clause.evidence_chunk_id, clause.clause_text);
    }
  };

  const handleSelectFlag = (flag: RiskFlag) => {
    if (flag.page_number !== null) {
      navigateToEvidence(flag.page_number, flag.evidence_chunk_id, flag.evidence_quote);
    }
  };

  if (loadingContract) {
    return (
      <AppLayout title="Contract Workspace" fullWidth>
        <div className="flex h-[calc(100vh-3.5rem)] items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading contract document...
        </div>
      </AppLayout>
    );
  }

  if (contractError || !contract) {
    return (
      <AppLayout title="Contract Workspace">
        <div className="space-y-3">
          <StatusToast
            error={contractError || new Error("Contract not found.")}
            title="Unable to open contract"
            onRetry={() => window.location.reload()}
          />
          <div className="mt-4">
            <Link to="/dashboard" className="btn-secondary btn-lime-hover text-xs">
              Return to contracts
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  const pages = Array.from({ length: contract.num_pages }, (_, i) => i + 1);
  const missingClauseNotices = review?.risk_flags.filter((flag) => flag.risk_name === "Clause not found") ?? [];
  const riskFindings = review?.risk_flags.filter((flag) => flag.risk_name !== "Clause not found") ?? [];

  const renderRiskFlag = (flag: RiskFlag) => (
    <div
      key={`${flag.clause_type}-${flag.risk_name}`}
      className="rounded-[4px] border border-hairline bg-white p-3 transition-colors duration-150 hover:bg-surface/50"
    >
      <div className="flex items-center justify-between gap-2">
        <SeverityText
          severity={flag.severity}
          reason={`${flag.severity.toLowerCase() === "info" ? "Missing-clause notice" : "Finding severity"}: ${flag.explanation}`}
        />
        {flag.page_number !== null && (
          <button
            type="button"
            onClick={() => handleSelectFlag(flag)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-ink hover:underline"
          >
            Page {flag.page_number}
            <ArrowUpRight className="h-3 w-3" />
          </button>
        )}
      </div>
      <h4 className="mt-2 text-xs font-medium text-ink">{flag.risk_name}</h4>
      <p className="mt-1 text-xs leading-relaxed text-muted">{flag.explanation}</p>
      {flag.rule && (
        <p className="mt-1 text-[11px] text-muted">
          Triggered by rule: {flag.rule.replace(/_/g, " ")}
        </p>
      )}
    </div>
  );

  return (
    <AppLayout
      title={contract.filename}
      fullWidth
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRunReview}
            disabled={runningReview}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            {runningReview ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {review ? "Re-run review" : "Run review"}
          </button>
          {review && (
            <Link
              to={`/contracts/${contractId}/review`}
              className="btn-primary px-3 py-1.5 text-xs"
            >
              <Scale className="h-3.5 w-3.5" />
              Review report
            </Link>
          )}
        </div>
      }
    >
      {/* Mobile/Tablet panel switcher */}
      <div className="flex border-b border-hairline bg-white xl:hidden">
        {(
          [
            ["document", "Document"],
            ["nav", "Pages & Clauses"],
            ["assistant", "Q&A & Review"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={mobilePanel === key}
            onClick={() => setMobilePanel(key)}
            className={`flex-1 border-b-2 py-2.5 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink ${
              mobilePanel === key
                ? "border-ink text-ink"
                : "border-transparent text-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Three-panel desktop workspace: Document is always the widest center panel */}
      <div className="grid h-[calc(100vh-3.5rem)] grid-cols-1 xl:grid-cols-[200px_minmax(0,1fr)_320px] 2xl:grid-cols-[250px_minmax(0,1fr)_400px]">
        {/* Left panel: Document navigation */}
        <aside
          className={`flex-col overflow-y-auto border-r border-hairline bg-white p-4 ${
            mobilePanel === "nav" ? "flex" : "hidden xl:flex"
          }`}
        >
          <div className="border-b border-hairline pb-4">
            <div className="flex items-start gap-2">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
              <div className="min-w-0">
                <h2 className="truncate text-sm font-medium text-ink">
                  {contract.filename}
                </h2>
                <p className="mt-0.5 text-[11px] text-muted">
                  Uploaded {formatDate(contract.created_at)}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {formatPageChunkCounts(contract.num_pages, contract.num_chunks)}
                </p>
              </div>
            </div>
            <label className="mt-3 inline-flex items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={developerView}
                onChange={(event) => setDeveloperView(event.target.checked)}
                className="h-3.5 w-3.5 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              />
              Developer view
            </label>
          </div>

          {/* Page navigation */}
          <div className="mt-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Pages
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {pages.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setCurrentPage(p);
                    setMobilePanel("document");
                  }}
                  className={`rounded-[4px] border py-1 text-xs transition-colors ${
                    currentPage === p
                      ? "border-ink bg-obsidian font-medium text-white"
                      : "border-hairline bg-white text-ink hover:bg-surface"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Extracted clause navigation */}
          <div className="mt-6 flex-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
                Clauses
              </span>
              {review && (
                <Link
                  to={`/contracts/${contractId}/review`}
                  className="text-[11px] text-ink hover:underline"
                >
                  Full report
                </Link>
              )}
            </div>

            {!review ? (
              <p className="mt-2 text-xs text-muted">
                Run a review to populate clause navigation.
              </p>
            ) : (
              <div className="mt-2 space-y-1">
                {review.clauses.map((clause) => (
                  <button
                    key={clause.clause_type}
                    type="button"
                    disabled={!clause.found}
                    onClick={() => handleSelectClause(clause)}
                    className="flex w-full items-center justify-between rounded-[4px] px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface disabled:cursor-default disabled:opacity-60"
                  >
                    <span className="truncate text-ink">
                      {formatClauseTitle(clause.clause_type)}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-muted">
                      {clause.found && clause.page_number !== null
                        ? `p.${clause.page_number}`
                        : "N/A"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Center panel: Primary Document Viewer */}
        <section
          className={`min-w-0 overflow-hidden ${
            mobilePanel === "document" ? "block h-full" : "hidden xl:block"
          }`}
        >
          <Suspense
            fallback={
              <div className="h-full min-h-[50vh] animate-pulse bg-surface p-8" role="status">
                <span className="sr-only">Loading extracted document text...</span>
              </div>
            }
          >
            <DocumentViewer
              filename={contract.filename}
              numPages={contract.num_pages}
              chunks={contract.chunks}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
              zoom={zoom}
              onZoomChange={setZoom}
              highlightChunkId={highlightChunkId}
              highlightQuote={highlightQuote}
              developerView={developerView}
              onClearHighlight={() => {
                setHighlightChunkId(null);
                setHighlightQuote(null);
              }}
            />
          </Suspense>
        </section>

        {/* Right panel: AI Assistant, Clauses & Risks */}
        <aside
          className={`flex-col overflow-hidden border-l border-hairline bg-white ${
            mobilePanel === "assistant" ? "flex h-full" : "hidden xl:flex"
          }`}
        >
          <div
            className="flex border-b border-hairline bg-surface px-2 pt-2"
            role="tablist"
            aria-label="Contract workspace panels"
          >
            {(
              [
                ["qa", "Q&A"],
                ["clauses", `Clauses${review ? ` (${review.clauses.filter((c) => c.found).length})` : ""}`],
                ["risks", `Notices & findings${review ? ` (${review.risk_flags.length})` : ""}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                id={`workspace-tab-${key}`}
                role="tab"
                aria-selected={rightTab === key}
                aria-controls="workspace-tabpanel"
                onClick={() => setRightTab(key)}
                className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                  rightTab === key
                    ? "border-ink bg-white text-ink"
                    : "border-transparent text-muted hover:text-ink"
                } focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className="min-h-0 flex-1 overflow-hidden"
            id="workspace-tabpanel"
            role="tabpanel"
            aria-labelledby={`workspace-tab-${rightTab}`}
            tabIndex={0}
          >
            {rightTab === "qa" && (
              <QaPanel
                history={history}
                loadingHistory={loadingHistory}
                submitting={asking}
                error={askError}
                developerView={developerView}
                clauses={review?.clauses ?? []}
                feedbackCounts={feedbackCounts}
                streamingAnswer={streamingAnswer}
                onAsk={handleAsk}
                onFeedback={handleFeedback}
                onSelectCitation={handleSelectCitation}
              />
            )}

            {rightTab === "clauses" && (
              <div className="h-full space-y-3 overflow-y-auto p-4">
                {reviewError && (
                  <StatusToast error={reviewError} title="Review failed" onRetry={handleRunReview} />
                )}
                {!review ? (
                  <div className="rounded-[4px] border border-hairline bg-surface p-4 text-xs text-muted">
                    <p className="font-medium text-ink">No clause extraction yet</p>
                    <p className="mt-1">
                      Run the parallel clause extraction workflow to inspect all eight clause categories.
                    </p>
                    <button
                      type="button"
                      onClick={handleRunReview}
                      disabled={runningReview}
                      className="btn-primary mt-3 px-3 py-1.5 text-xs"
                    >
                      {runningReview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Run contract review
                    </button>
                  </div>
                ) : (
                  review.clauses.map((clause) => {
                    const status = getClauseAssessmentStatus(clause);
                    return (
                      <div
                        key={clause.clause_type}
                        className="rounded-[4px] border border-hairline bg-white p-3 transition-colors duration-150 hover:bg-surface/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-ink">
                            {formatClauseTitle(clause.clause_type)}
                          </span>
                          <ClauseStatusText
                            status={status}
                            reason={clause.note || (clause.found
                              ? "Evidence was extracted from the contract."
                              : "No matching evidence was returned for this clause.")}
                          />
                        </div>
                        {clause.found ? (
                          <>
                            <p className="mt-2 line-clamp-4 text-xs leading-relaxed text-muted">
                              "{clause.clause_text}"
                            </p>
                            <button
                              type="button"
                              onClick={() => handleSelectClause(clause)}
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-ink hover:underline"
                            >
                              Jump to Page {clause.page_number}
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                          </>
                        ) : (
                          <p className="mt-1.5 text-xs text-muted">
                            {clause.note || "Not identified in retrieved passages."}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {rightTab === "risks" && (
              <div className="h-full space-y-3 overflow-y-auto p-4">
                {reviewError && (
                  <StatusToast error={reviewError} title="Review failed" onRetry={handleRunReview} />
                )}
                {!review ? (
                  <div className="rounded-[4px] border border-hairline bg-surface p-4 text-xs text-muted">
                    <p className="font-medium text-ink">No risk review yet</p>
                    <p className="mt-1">
                      Run a contract review to evaluate extracted clauses against the rubric.
                    </p>
                    <button
                      type="button"
                      onClick={handleRunReview}
                      disabled={runningReview}
                      className="btn-primary mt-3 px-3 py-1.5 text-xs"
                    >
                      {runningReview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Run contract review
                    </button>
                  </div>
                ) : review.risk_flags.length === 0 ? (
                  <div className="p-2 text-xs text-muted" role="status">
                    {review.any_clause_found
                      ? "No issues found under the configured rubric."
                      : "Could not assess this document because no clauses were found."}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {missingClauseNotices.length > 0 && (
                      <section className="space-y-2">
                        <h3 className="text-xs font-medium text-ink">Missing-clause notices</h3>
                        {missingClauseNotices.map(renderRiskFlag)}
                      </section>
                    )}
                    {riskFindings.length > 0 && (
                      <section className="space-y-2">
                        <h3 className="text-xs font-medium text-ink">Risk findings</h3>
                        {riskFindings.map(renderRiskFlag)}
                      </section>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </AppLayout>
  );
}
