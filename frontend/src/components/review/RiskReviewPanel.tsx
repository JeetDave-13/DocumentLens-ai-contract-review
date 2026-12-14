import { AlertTriangle, ArrowUpRight, CheckCircle2 } from "lucide-react";
import type { ReviewReport, RiskFlag } from "../../types/contract";
import { formatClauseTitle } from "../../utils/format";
import { DisclaimerBanner } from "../common/DisclaimerBanner";
import { SeverityBadge } from "../common/StatusBadge";

interface RiskReviewPanelProps {
  report: ReviewReport;
  onSelectFlag?: (flag: RiskFlag) => void;
}

export function RiskReviewPanel({ report, onSelectFlag }: RiskReviewPanelProps) {
  return (
    <div className="space-y-6">
      <DisclaimerBanner />

      {report.warnings.length > 0 && (
        <div className="rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#92400E]">
            <AlertTriangle className="h-4 w-4" />
            Unassessed items ({report.warnings.length})
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#92400E]">
            {report.warnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {report.risk_flags.length === 0 ? (
        <div className="flex items-start gap-3 rounded-[6px] border border-hairline bg-white p-5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" />
          <div>
            <p className="text-sm font-medium text-ink">
              No risk flags triggered under the configured rubric
            </p>
            <p className="mt-1 text-xs text-muted">
              This means no predefined risk pattern matched the extracted clauses. Always verify important terms manually.
            </p>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-hairline rounded-[6px] border border-hairline bg-white">
          {report.risk_flags.map((flag, idx) => (
            <div key={`${flag.clause_type}-${flag.risk_name}-${idx}`} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <SeverityBadge severity={flag.severity} />
                    <h3 className="text-sm font-medium text-ink">{flag.risk_name}</h3>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Category: {formatClauseTitle(flag.clause_type)} · Source:{" "}
                    {flag.source === "llm" ? "Wording analysis" : "Deterministic rubric"}
                  </p>
                </div>

                {flag.page_number !== null && onSelectFlag && (
                  <button
                    type="button"
                    onClick={() => onSelectFlag(flag)}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-white px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
                  >
                    Page {flag.page_number}
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                )}
              </div>

              <p className="mt-3 text-sm text-ink">{flag.explanation}</p>

              {flag.evidence_quote && (
                <div className="mt-3 rounded-[4px] border border-hairline bg-surface p-3">
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>Supporting quotation</span>
                    {flag.evidence_chunk_id && (
                      <span className="font-mono">{flag.evidence_chunk_id}</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs italic text-ink">"{flag.evidence_quote}"</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
