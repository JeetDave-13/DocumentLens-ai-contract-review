import type { ClauseAssessmentStatus } from "../../types/contract";

export function ClauseStatusBadge({ status }: { status: ClauseAssessmentStatus }) {
  if (status === "found") {
    return (
      <span className="inline-flex items-center rounded-[4px] border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-xs font-medium text-[#166534]">
        Found
      </span>
    );
  }
  if (status === "not_assessed") {
    return (
      <span className="inline-flex items-center rounded-[4px] border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-medium text-[#92400E]">
        Not assessed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-[4px] border border-hairline bg-surface px-2 py-0.5 text-xs font-medium text-muted">
      Not found
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const normalized = severity.toLowerCase();
  if (normalized === "high") {
    return (
      <span className="inline-flex items-center rounded-[4px] border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-[#991B1B]">
        High
      </span>
    );
  }
  if (normalized === "medium") {
    return (
      <span className="inline-flex items-center rounded-[4px] border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-[#92400E]">
        Medium
      </span>
    );
  }
  if (normalized === "low") {
    return (
      <span className="inline-flex items-center rounded-[4px] border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-[#475569]">
        Low
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-[4px] border border-hairline bg-surface px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-muted">
      Info
    </span>
  );
}
