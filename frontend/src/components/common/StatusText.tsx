import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ClauseAssessmentStatus } from "../../types/contract";

interface StatusTextProps {
  children: ReactNode;
  reason: string;
  className?: string;
}

export function StatusText({ children, reason, className = "" }: StatusTextProps) {
  const tooltipId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const visible = hovered || focused;

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const tooltip = tooltipRef.current;
    if (!anchor || !tooltip) return;

    const anchorRect = anchor.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const gap = 6;
    const viewportPadding = 8;
    const placeAbove = anchorRect.bottom + tooltipRect.height + gap > window.innerHeight - viewportPadding;
    const top = placeAbove
      ? Math.max(viewportPadding, anchorRect.top - tooltipRect.height - gap)
      : anchorRect.bottom + gap;
    const left = Math.max(
      viewportPadding,
      Math.min(anchorRect.left, window.innerWidth - tooltipRect.width - viewportPadding)
    );

    setPosition({ left, top });
  }, []);

  useLayoutEffect(() => {
    if (!visible) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [updatePosition, visible]);

  return (
    <>
      <span
        ref={anchorRef}
        className="inline-flex max-w-full items-center"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <span
          tabIndex={0}
          aria-describedby={tooltipId}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className={`cursor-help font-normal text-inherit outline-none transition-colors duration-150 focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${className}`}
        >
          {children}
        </span>
      </span>
      {createPortal(
        <span
          ref={tooltipRef}
          id={tooltipId}
          role="tooltip"
          aria-hidden={!visible}
          className={`pointer-events-none fixed w-max max-w-56 whitespace-normal rounded-[4px] border border-[#374151] bg-[#1F2937] px-2 py-1.5 text-[11px] font-normal leading-relaxed text-white shadow-md transition-opacity duration-150 ${
            visible ? "visible opacity-100" : "invisible opacity-0"
          }`}
          style={{ left: position.left, top: position.top, zIndex: 1000 }}
        >
          {reason}
        </span>,
        document.body
      )}
    </>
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
  const statusColor = status === "found"
    ? "text-[#166534]"
    : status === "not_found"
    ? "text-[#B91C1C]"
    : "text-muted";
  return (
    <StatusText className={`text-xs ${statusColor}`} reason={reason}>
      {label}
    </StatusText>
  );
}

export function SeverityText({ severity, reason }: { severity: string; reason: string }) {
  const normalized = severity.toLowerCase();
  const label = normalized === "info"
    ? "INFO"
    : `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}`;
  return <StatusText reason={reason}>{label}</StatusText>;
}
