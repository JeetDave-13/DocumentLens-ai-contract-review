import { useState, type FormEvent } from "react";
import { ArrowUp, BookOpen, Loader2, ShieldAlert } from "lucide-react";
import type { Citation, QAHistoryItem } from "../../types/contract";
import { formatDateTime, normalizeTextForDisplay } from "../../utils/format";
import { StatusText } from "../common/StatusText";
import { StatusToast } from "../common/StatusToast";

interface QaPanelProps {
  history: QAHistoryItem[];
  loadingHistory: boolean;
  submitting: boolean;
  error: Error | null;
  developerView: boolean;
  onAsk: (question: string) => Promise<void>;
  onSelectCitation: (citation: Citation) => void;
}

export function QaPanel({
  history,
  loadingHistory,
  submitting,
  error,
  developerView,
  onAsk,
  onSelectCitation,
}: QaPanelProps) {
  const [question, setQuestion] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [retryQuestion, setRetryQuestion] = useState<string | null>(null);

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
            <p className="mt-1">
              Examples: "Which law governs this agreement?", "What is the notice period to terminate?", or "What does page 2 say?"
            </p>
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
            </div>
          ))
        )}

        {error && (
          <StatusToast
            error={error}
            onRetry={retryQuestion ? retryAsk : undefined}
            retryLabel="Retry question"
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
