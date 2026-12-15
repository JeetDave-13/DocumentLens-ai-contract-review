import { AlertTriangle, ArrowUpRight, CheckCircle2 } from "lucide-react";
import type { ReviewReport, RiskFlag } from "../../types/contract";
import { formatClauseTitle, normalizeTextForDisplay } from "../../utils/format";
import { DisclaimerBanner } from "../common/DisclaimerBanner";
import { SeverityText } from "../common/StatusText";

interface RiskReviewPanelProps {
  report: ReviewReport;
  developerView?: boolean;
  onSelectFlag?: (flag: RiskFlag) => void;
}

function RiskFlagCard({
  flag,
  developerView,
  onSelectFlag,
}: {
  flag: RiskFlag;
  developerView: boolean;
  onSelectFlag?: (flag: RiskFlag) => void;
}) {
  const compact = flag.risk_name === "Clause not found";
  return (
    <article
      className={`border border-hairline bg-white transition-colors duration-150 hover:bg-surface/50 ${
        compact ? "rounded-[4px] p-3" : "rounded-[6px] p-5"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className={`flex items-center gap-2.5 ${compact ? "text-xs" : ""}`}>
            <SeverityText
              severity={flag.severity}
              reason={`${flag.severity.toLowerCase() === "info" ? "Missing-clause notice" : "Finding severity"}: ${flag.explanation}`}
            />
            <h4 className={`${compact ? "text-xs" : "text-sm"} font-medium text-ink`}>
              {flag.risk_name}
            </h4>
          </div>
          <p className="mt-1 text-xs text-muted">
            Category: {formatClauseTitle(flag.clause_type)} ·{" "}
            {flag.rationale_source === "llm" ? "LLM-written rationale" : "Rule rationale"}
          </p>
          {flag.rule && (
            <p className="mt-1 text-xs text-muted">
              Triggered by rule: {flag.rule.replace(/_/g, " ")}
            </p>
          )}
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

      <p className={`${compact ? "mt-2 text-xs" : "mt-3 text-sm"} text-ink`}>
        {flag.explanation}
      </p>

      {flag.evidence_quote && (
        <div className={`${compact ? "mt-2 p-2" : "mt-3 p-3"} rounded-[4px] border border-hairline bg-surface`}>
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>Supporting quotation</span>
            {developerView && flag.evidence_chunk_id && (
              <span className="font-mono">{flag.evidence_chunk_id}</span>
            )}
          </div>
          <p className="mt-1 whitespace-pre-line text-xs italic text-ink">
            "{normalizeTextForDisplay(flag.evidence_quote).text}"
          </p>
        </div>
      )}
    </article>
  );
}

export function RiskReviewPanel({ report, developerView = false, onSelectFlag }: RiskReviewPanelProps) {
  const missingNotices = report.risk_flags.filter((flag) => flag.risk_name === "Clause not found");
  const findings = report.risk_flags.filter((flag) => flag.risk_name !== "Clause not found");

  return (
    <div className="space-y-6">
      <DisclaimerBanner />

      {report.warnings.length > 0 && (
        <div className="text-sm text-muted" role="status">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Unassessed items ({report.warnings.length})
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {report.warnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {report.risk_flags.length === 0 ? (
        <div className="flex items-start gap-3 rounded-[6px] border border-hairline bg-white p-5">
          {report.any_clause_found ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
          )}
          <div>
            <p className="text-sm font-medium text-ink">
              {report.any_clause_found ? "No issues found" : "Could not assess this document"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {report.any_clause_found
                ? "No configured risk rules matched the clauses that were found. Verify important terms manually."
                : "No clauses were found in the retrieved text, so the document could not be assessed."}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {missingNotices.length > 0 && (
            <section className="space-y-3">
              <h4 className="text-sm font-medium text-ink">Missing-clause notices</h4>
              {missingNotices.map((flag) => (
                <RiskFlagCard
                  key={`${flag.clause_type}-${flag.risk_name}`}
                  flag={flag}
                  developerView={developerView}
                  onSelectFlag={onSelectFlag}
                />
              ))}
            </section>
          )}
          {findings.length > 0 && (
            <section className="space-y-3">
              <h4 className="text-sm font-medium text-ink">Risk findings</h4>
              {findings.map((flag) => (
                <RiskFlagCard
                  key={`${flag.clause_type}-${flag.risk_name}`}
                  flag={flag}
                  developerView={developerView}
                  onSelectFlag={onSelectFlag}
                />
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
