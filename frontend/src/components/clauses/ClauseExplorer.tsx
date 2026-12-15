import { ArrowUpRight } from "lucide-react";
import type { ExtractedClause } from "../../types/contract";
import { formatClauseTitle, getClauseAssessmentStatus, normalizeTextForDisplay } from "../../utils/format";
import { ClauseStatusText } from "../common/StatusText";

interface ClauseExplorerProps {
  clauses: ExtractedClause[];
  developerView?: boolean;
  onSelectClause: (clause: ExtractedClause) => void;
}

export function ClauseExplorer({ clauses, developerView = false, onSelectClause }: ClauseExplorerProps) {
  if (clauses.length === 0) {
    return (
      <div className="rounded-[6px] border border-hairline bg-white p-6 text-sm text-muted">
        No clause extraction results are available yet. Run a contract review first.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[6px] border border-hairline bg-white">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-hairline bg-surface text-xs font-medium text-muted">
              <th className="px-4 py-3">Clause</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Page</th>
              <th className="px-4 py-3">Extracted Evidence</th>
              <th className="px-4 py-3 text-right">Navigate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {clauses.map((clause) => {
              const status = getClauseAssessmentStatus(clause);
              return (
                <tr key={clause.clause_type} className="align-top transition-colors duration-150 hover:bg-surface/50">
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-ink">
                      {formatClauseTitle(clause.clause_type)}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted">
                      {clause.clause_type}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <ClauseStatusText
                      status={status}
                      reason={clause.note || (clause.found
                        ? "Evidence was extracted from the contract."
                        : "No matching evidence was returned for this clause.")}
                    />
                  </td>
                  <td className="px-4 py-3.5 text-xs text-muted">
                    {clause.page_number !== null ? `Page ${clause.page_number}` : "N/A"}
                  </td>
                  <td className="max-w-md px-4 py-3.5 text-xs leading-relaxed text-ink">
                    {clause.found ? (
                      <div>
                        <p className="whitespace-pre-line">
                          "{normalizeTextForDisplay(clause.clause_text).text}"
                        </p>
                        {developerView && clause.evidence_chunk_id && (
                          <p className="mt-1 font-mono text-[11px] text-muted">
                            {clause.evidence_chunk_id}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted">
                        {clause.note || "Not identified in the retrieved sections."}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    {clause.found && clause.page_number !== null ? (
                      <button
                        type="button"
                        onClick={() => onSelectClause(clause)}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-white px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
                      >
                        View
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="text-xs text-muted">Unavailable</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
