import { useState, type FormEvent } from "react";
import {
  ArrowUp,
  BookOpen,
  Loader2,
  Send,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type {
  Citation,
  ClosestClause,
  ExtractedClause,
  QAFeedbackCounts,
  QAHistoryItem,
  TracePassage,
} from "../../types/contract";
import {
  formatClauseTitle,
  formatDateTime,
  getClauseAssessmentStatus,
  normalizeTextForDisplay,
} from "../../utils/format";
import { StatusText } from "../common/StatusText";
import { StatusToast } from "../common/StatusToast";

interface QaPanelProps {
  history: QAHistoryItem[];
  loadingHistory: boolean;
  submitting: boolean;
  error: Error | null;
  developerView: boolean;
  clauses: ExtractedClause[];
  feedbackCounts: QAFeedbackCounts;
  streamingAnswer: {
    question: string;
    text: string;
    grounded: boolean | null;
  } | null;
  onAsk: (question: string) => Promise<void>;
  onFeedback: (runId: string, vote: "up" | "down", comment?: string) => Promise<void>;
  onSelectCitation: (citation: Citation) => void;
}

const DEFAULT_SUGGESTIONS = [
  "What notice period is needed to end this agreement?",
  "What is the liability cap?",
  "Which law governs this agreement?",
];

const CLAUSE_SUGGESTIONS: Record<string, { found: string; missing: string }> = {
  termination: {
    found: "What notice period does the termination clause require?",
    missing: "Does this agreement include a termination clause?",
  },
  liability_cap: {
    found: "What limit does the liability clause set?",
    missing: "Does this agreement set a liability cap?",
  },
  governing_law: {
    found: "Which law governs this agreement?",
    missing: "Does this agreement specify governing law?",
  },
  payment_terms: {
    found: "When are payments due, and are late charges specified?",
    missing: "What payment terms does this agreement include?",
  },
  renewal_expiration: {
    found: "Does this agreement renew automatically, and how can renewal be stopped?",
    missing: "Does this agreement include a renewal or expiration term?",
  },
  confidentiality: {
    found: "How long do the confidentiality obligations last?",
    missing: "Does this agreement include confidentiality obligations?",
  },
};

function getSuggestedQuestions(clauses: ExtractedClause[]): string[] {
  if (clauses.length === 0) return DEFAULT_SUGGESTIONS;
  return clauses
    .filter((clause) => getClauseAssessmentStatus(clause) !== "not_assessed")
    .map((clause) => CLAUSE_SUGGESTIONS[clause.clause_type]?.[clause.found ? "found" : "missing"])
    .filter((question): question is string => Boolean(question))
    .slice(0, 3);
}

function TraceResults({
  title,
  passages,
  scoreKey,
  developerView,
}: {
  title: string;
  passages: TracePassage[];
  scoreKey: "score" | "rrf_score" | "rerank_score";
  developerView: boolean;
}) {
  return (
    <section>
      <h5 className="text-xs font-medium text-ink">{title}</h5>
      {passages.length === 0 ? (
        <p className="mt-1 text-xs text-muted">No results.</p>
      ) : (
        <ol className="mt-1 space-y-2">
          {passages.map((passage, index) => (
            <li key={`${passage.chunk_id}-${index}`} className="rounded-[4px] bg-surface p-2 text-xs">
              <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                <span>Page {passage.page_number}{developerView ? ` · ${passage.chunk_id}` : ""}</span>
                {developerView && typeof passage[scoreKey] === "number" && (
                  <span>{scoreKey.replace("_", " ")}: {passage[scoreKey]?.toFixed(3)}</span>
                )}
              </div>
              <p className="mt-1 whitespace-pre-line text-ink">
                {normalizeTextForDisplay(passage.text).text}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ClosestClauseButton({
  clause,
  onSelect,
}: {
  clause: ClosestClause;
  onSelect: (citation: Citation) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(clause)}
      className="block w-full rounded-[4px] border border-hairline p-2 text-left transition-colors duration-150 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <span className="text-xs font-medium text-ink">
        {formatClauseTitle(clause.clause_type)} · Page {clause.page_number}
      </span>
      <span className="mt-1 block text-xs text-muted">
        {normalizeTextForDisplay(clause.quote).text}
      </span>
    </button>
  );
}

export function QaPanel({
  history,
  loadingHistory,
  submitting,
  error,
  developerView,
  clauses,
  feedbackCounts,
  streamingAnswer,
  onAsk,
  onFeedback,
  onSelectCitation,
}: QaPanelProps) {
  const [question, setQuestion] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [retryQuestion, setRetryQuestion] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<Error | null>(null);
  const [savingFeedbackId, setSavingFeedbackId] = useState<string | null>(null);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [feedbackDraftVotes, setFeedbackDraftVotes] = useState<Record<string, "up" | "down">>({});
  const [feedbackRetry, setFeedbackRetry] = useState<{
    runId: string;
    vote: "up" | "down";
    comment: string;
  } | null>(null);
  const suggestedQuestions = getSuggestedQuestions(clauses);

  const retryAsk = async () => {
    if (!retryQuestion) return;
    try {
      await onAsk(retryQuestion);
      setRetryQuestion(null);
    } catch {
      setRetryQuestion(retryQuestion);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3) {
      setValidationError("Enter at least 3 characters.");
      return;
    }
    if (trimmed.length > 500) {
      setValidationError("Questions must be 500 characters or fewer.");
      return;
    }
    setValidationError(null);
    try {
      await onAsk(trimmed);
      setQuestion("");
      setRetryQuestion(null);
    } catch {
      setRetryQuestion(trimmed);
    }
  };

  const askSuggestedQuestion = async (suggested: string) => {
    try {
      await onAsk(suggested);
      setRetryQuestion(null);
    } catch {
      setRetryQuestion(suggested);
    }
  };

  const submitFeedback = async (
    runId: string | null | undefined,
    vote: "up" | "down",
    comment = ""
  ) => {
    if (!runId) return;
    setSavingFeedbackId(runId);
    setFeedbackError(null);
    try {
      await onFeedback(runId, vote, comment);
      setFeedbackRetry(null);
    } catch (cause) {
      setFeedbackError(cause instanceof Error ? cause : new Error("Could not save answer feedback."));
      setFeedbackRetry({ runId, vote, comment });
    } finally {
      setSavingFeedbackId(null);
    }
  };

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="border-b border-hairline px-4 py-3">
        <h2 className="text-sm font-medium text-ink">Contract Q&A</h2>
        <p className="mt-0.5 text-xs text-muted">
          Answers are generated only from retrieved contract text with verbatim citations.
        </p>
      </div>

      {/* History stream */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {loadingHistory ? (
          <div className="flex items-center gap-2 py-8 text-xs text-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading question history...
          </div>
        ) : history.length === 0 ? (
          <div className="rounded-[4px] border border-hairline bg-surface p-4 text-xs text-muted">
            <p className="font-medium text-ink">Ask a question about this contract</p>
            <p className="mt-1">Suggested questions based on the contract clauses:</p>
            <div className="mt-3 space-y-1.5">
              {suggestedQuestions.map((suggested) => (
                <button
                  key={suggested}
                  type="button"
                  disabled={submitting}
                  onClick={() => void askSuggestedQuestion(suggested)}
                  className="block w-full rounded-[4px] border border-hairline bg-white px-2.5 py-2 text-left text-xs text-ink transition-colors duration-150 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
                >
                  {suggested}
                </button>
              ))}
            </div>
          </div>
        ) : (
          history.map((item, index) => (
            <div key={`${item.created_at}-${index}`} className="space-y-3 rounded-sm border-b border-hairline pb-5 transition-colors duration-150 hover:bg-surface/50 last:border-b-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-ink">{item.question}</p>
                <span className="shrink-0 text-[11px] text-muted">
                  {formatDateTime(item.created_at)}
                </span>
              </div>

              {/* 1. Answer / Abstention */}
              {item.status === "abstained" ? (
                <div className="space-y-2 py-1 text-sm text-ink">
                  <div className="flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <StatusText
                      className="text-sm"
                      reason={item.reason || "The evidence gate did not find a sufficiently relevant passage."}
                    >
                      Abstained (insufficient evidence)
                    </StatusText>
                  </div>
                  <p>{item.answer}</p>
                  {item.reason && (
                    <div className="text-xs text-muted">
                      <span className="font-medium">Reason: </span>
                      {item.reason}
                    </div>
                  )}
                  {item.retrieval_trace?.evidence_gate && (
                    <p className="text-xs text-muted">
                      Evidence gate: best reranker score{" "}
                      {item.retrieval_trace.evidence_gate.best_score.toFixed(3)}; threshold{" "}
                      {item.retrieval_trace.evidence_gate.threshold.toFixed(3)}.
                    </p>
                  )}
                  {(item.closest_clauses?.length ?? 0) > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-ink">Closest found clauses</p>
                      {item.closest_clauses?.map((clause) => (
                        <ClosestClauseButton
                          key={`${clause.clause_type}-${clause.chunk_id}`}
                          clause={clause}
                          onSelect={onSelectCitation}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Answer
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-ink">{item.answer}</p>
                  </div>

                  {/* 2 & 3. Supporting evidence and source page */}
                  {item.citations.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-muted">
                        Supporting Evidence &amp; Source Page
                      </div>
                      {item.citations.map((cit, cIdx) => (
                        <button
                          key={`${cit.chunk_id}-${cIdx}`}
                          type="button"
                          onClick={() => onSelectCitation(cit)}
                          className="block w-full rounded-[4px] border border-hairline bg-surface p-2.5 text-left transition-colors hover:border-ink"
                        >
                          <div className="flex items-center justify-between text-[11px] text-muted">
                            <span className="inline-flex items-center gap-1 font-medium text-ink">
                              <BookOpen className="h-3 w-3" />
                              Page {cit.page_number}
                            </span>
                            {developerView && <span className="font-mono">{cit.chunk_id}</span>}
                          </div>
                          <p className="mt-1 whitespace-pre-line text-xs italic text-ink">
                            "{normalizeTextForDisplay(cit.quote).text}"
                          </p>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* 4. Limitations / grounding metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                    <span>
                      Grounding check:{" "}
                      <StatusText
                        className="text-[11px]"
                        reason={item.grounded
                          ? "The answer passed the grounding check."
                          : "The answer was not confirmed by the grounding check."}
                      >
                        {item.grounded ? "Passed" : "Unverified"}
                      </StatusText>
                      {developerView && ` · Attempts: ${item.attempts}`}
                    </span>
                    {developerView && item.token_usage?.total_tokens > 0 && (
                      <span>{item.token_usage.total_tokens} tokens</span>
                    )}
                  </div>
                </div>
              )}

              {item.retrieval_trace && (
                <details className="rounded-[4px] border border-hairline p-2.5">
                  <summary className="cursor-pointer text-xs font-medium text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                    How was this answered?
                  </summary>
                  <div className="mt-3 space-y-3">
                    <TraceResults
                      title="BM25 top results"
                      passages={item.retrieval_trace.bm25 ?? []}
                      scoreKey="score"
                      developerView={developerView}
                    />
                    <TraceResults
                      title="Vector top results"
                      passages={item.retrieval_trace.vector ?? []}
                      scoreKey="score"
                      developerView={developerView}
                    />
                    <TraceResults
                      title="Fused ranking"
                      passages={item.retrieval_trace.fused ?? []}
                      scoreKey="rrf_score"
                      developerView={developerView}
                    />
                    <TraceResults
                      title="Reranked top 5"
                      passages={item.retrieval_trace.reranked_top5 ?? []}
                      scoreKey="rerank_score"
                      developerView={developerView}
                    />
                    {item.retrieval_trace.evidence_gate && (
                      <p className="text-xs text-muted">
                        Evidence gate: {item.retrieval_trace.evidence_gate.passed ? "passed" : "abstained"} at threshold{" "}
                        {item.retrieval_trace.evidence_gate.threshold.toFixed(3)}
                        {developerView && ` · best score ${item.retrieval_trace.evidence_gate.best_score.toFixed(3)}`}
                      </p>
                    )}
                  </div>
                </details>
              )}

              {item.run_timeline && item.run_timeline.length > 0 && (
                <details className="rounded-[4px] border border-hairline p-2.5">
                  <summary className="cursor-pointer text-xs font-medium text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                    LangGraph run timeline
                  </summary>
                  <ol className="mt-2 space-y-1.5">
                    {item.run_timeline.map((entry, traceIndex) => (
                      <li key={`${entry.node}-${traceIndex}`} className="flex justify-between gap-3 text-xs">
                        <span className="text-ink">
                          {entry.node}{entry.attempt ? ` · attempt ${entry.attempt}` : ""}
                        </span>
                        <span className="shrink-0 text-muted">
                          {entry.latency_ms.toFixed(1)} ms
                          {developerView && (
                            entry.llm_calls > 0 && entry.total_tokens === 0
                              ? " · token usage unavailable"
                              : ` · ${entry.input_tokens} in / ${entry.output_tokens} out tokens`
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                </details>
              )}

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>Was this answer helpful?</span>
                <button
                  type="button"
                  onClick={() => void submitFeedback(item.run_id, "up", feedbackDrafts[item.run_id ?? ""])}
                  disabled={!item.run_id || savingFeedbackId === item.run_id}
                  aria-label="Mark answer helpful"
                  aria-pressed={item.feedback_vote === "up"}
                  className="inline-flex items-center gap-1 px-1 py-1 text-ink underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-50"
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  Helpful
                </button>
                <button
                  type="button"
                  onClick={() => void submitFeedback(item.run_id, "down", feedbackDrafts[item.run_id ?? ""])}
                  disabled={!item.run_id || savingFeedbackId === item.run_id}
                  aria-label="Mark answer not helpful"
                  aria-pressed={item.feedback_vote === "down"}
                  className="inline-flex items-center gap-1 px-1 py-1 text-ink underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-50"
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  Not helpful
                </button>
                {developerView && (
                  <span className="ml-auto">
                    Feedback: {feedbackCounts.total} ({feedbackCounts.up} up, {feedbackCounts.down} down)
                  </span>
                )}
              </div>
              {item.run_id && (
                <details className="text-xs">
                  <summary className="w-fit cursor-pointer text-muted underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
                    Add optional feedback comment
                  </summary>
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!item.run_id) return;
                      const runId = item.run_id;
                      void submitFeedback(
                        runId,
                        feedbackDraftVotes[runId] ?? item.feedback_vote ?? "up",
                        feedbackDrafts[runId] ?? ""
                      );
                    }}
                  >
                    <label className="block text-muted">
                      Rating
                      <select
                        value={feedbackDraftVotes[item.run_id] ?? item.feedback_vote ?? "up"}
                        onChange={(event) => {
                          const vote = event.currentTarget.value;
                          if (vote === "up" || vote === "down") {
                            setFeedbackDraftVotes((votes) => ({ ...votes, [item.run_id ?? ""]: vote }));
                          }
                        }}
                        className="input-field mt-1"
                      >
                        <option value="up">Helpful</option>
                        <option value="down">Not helpful</option>
                      </select>
                    </label>
                    <label className="block text-muted">
                      Comment
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={feedbackDrafts[item.run_id] ?? item.feedback_comment ?? ""}
                        onChange={(event) => setFeedbackDrafts((drafts) => ({
                          ...drafts,
                          [item.run_id ?? ""]: event.target.value,
                        }))}
                        className="input-field mt-1"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingFeedbackId === item.run_id}
                      className="inline-flex items-center gap-1 text-ink underline underline-offset-2 disabled:opacity-50"
                    >
                      <Send className="h-3 w-3" />
                      Save comment
                    </button>
                  </form>
                </details>
              )}
            </div>
          ))
        )}

        {streamingAnswer && (
          <article className="min-h-36 space-y-3 rounded-sm border-b border-hairline pb-5" aria-live="polite">
            <p className="text-sm font-medium text-ink">{streamingAnswer.question}</p>
            <div className="min-h-24 max-h-48 overflow-y-auto rounded-[4px] bg-surface p-3">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                {streamingAnswer.text || "Preparing a grounded answer..."}
              </p>
            </div>
            <StatusText
              className="text-xs"
              reason={streamingAnswer.grounded === null
                ? "The answer is provisional until the grounding check returns."
                : streamingAnswer.grounded
                ? "The answer passed the grounding check."
                : "This attempt did not pass grounding and may be regenerated."}
            >
              Grounding check:{" "}
              {streamingAnswer.grounded === null
                ? "Checking..."
                : streamingAnswer.grounded
                ? "Passed"
                : "Not passed"}
            </StatusText>
          </article>
        )}

        {error && (
          <StatusToast
            error={error}
            onRetry={retryQuestion ? retryAsk : undefined}
            retryLabel="Retry question"
          />
        )}
        {feedbackError && (
          <StatusToast
            error={feedbackError}
            title="Could not save feedback"
            onRetry={feedbackRetry
              ? () => void submitFeedback(feedbackRetry.runId, feedbackRetry.vote, feedbackRetry.comment)
              : undefined}
            retryLabel="Retry"
          />
        )}
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="border-t border-hairline p-3">
        {validationError && (
          <p className="mb-1.5 text-xs text-muted" role="alert">{validationError}</p>
        )}
        <div className="flex items-end gap-2 rounded-[4px] border border-hairline bg-surface p-2 focus-within:border-ink">
          <textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question about this contract..."
            disabled={submitting}
            className="w-full resize-none bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none disabled:opacity-50"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
          />
          <button
            type="submit"
            disabled={submitting || question.trim().length < 3}
            className="btn-primary shrink-0 px-2.5 py-2"
            aria-label="Submit question"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-muted">
          Decision support only. Unsupported claims are rejected automatically.
        </p>
      </form>
    </div>
  );
}
