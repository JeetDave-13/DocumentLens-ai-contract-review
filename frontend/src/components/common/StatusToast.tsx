import type { ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { ApiError } from "../../services/api";

interface StatusToastProps {
  error: Error;
  title?: string;
  onRetry?: () => void | Promise<void>;
  retryLabel?: string;
  action?: ReactNode;
}

export function StatusToast({
  error,
  title,
  onRetry,
  retryLabel = "Retry",
  action,
}: StatusToastProps) {
  const status = error instanceof ApiError ? error.status : null;
  const heading = status === 429
    ? "Rate limit reached"
    : status === 0
      ? "Backend unavailable"
      : status === 408
        ? "Request timed out"
        : title || "Request could not be completed";

  return (
    <div
      className="flex flex-wrap items-start justify-between gap-3 rounded-[6px] border border-hairline bg-white p-4 text-sm text-ink"
      role="alert"
      aria-live="assertive"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-medium">{heading}</p>
          <p className="mt-0.5 break-words text-xs text-muted">{error.message}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {action}
        {onRetry && (
          <button type="button" onClick={onRetry} className="btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {retryLabel}
          </button>
        )}
      </div>
    </div>
  );
}
