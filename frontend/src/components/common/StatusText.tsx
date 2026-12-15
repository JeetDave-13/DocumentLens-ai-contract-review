import { useId, type ReactNode } from "react";
import type { ClauseAssessmentStatus } from "../../types/contract";

interface StatusTextProps {
  children: ReactNode;
  reason: string;
  className?: string;
}

export function StatusText({ children, reason, className = "" }: StatusTextProps) {
  const tooltipId = useId();

  return (
    <span className="group relative inline-flex max-w-full items-center">
      <span
        tabIndex={0}
        aria-describedby={tooltipId}
        className={`cursor-help font-normal text-inherit outline-none transition-colors duration-150 focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${className}`}
      >
        {children}
      </span>
      <span
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none invisible absolute left-0 top-full z-30 mt-1.5 w-max max-w-64 whitespace-normal rounded-[4px] border border-[#374151] bg-[#1F2937] px-2.5 py-2 text-xs font-normal leading-relaxed text-white opacity-0 shadow-md transition-[opacity,visibility] duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
      >
        {reason}
      </span>
    </span>
  );
}

export function ClauseStatusText({
  status,
  reason,
}: {
  status: ClauseAssessmentStatus;
  reason: string;
}) {
  const label = status === "not_assessed" ? "Not assessed" : status === "found" ? "Found" : "Not found";
  return <StatusText reason={reason}>{label}</StatusText>;
}

export function SeverityText({ severity, reason }: { severity: string; reason: string }) {
  const normalized = severity.toLowerCase();
  const label = normalized === "info"
    ? "INFO"
    : `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}`;
  return <StatusText reason={reason}>{label}</StatusText>;
}
