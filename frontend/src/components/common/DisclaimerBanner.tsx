import { Info } from "lucide-react";

export function DisclaimerBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-[4px] border border-hairline bg-surface text-muted ${
        compact ? "px-3 py-2 text-xs" : "px-4 py-3 text-xs"
      }`}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
      <p>
        DocLens is a legal document analysis assistant for decision support only. Findings and
        answers do not constitute legal advice and are not a substitute for a qualified lawyer.
      </p>
    </div>
  );
}
