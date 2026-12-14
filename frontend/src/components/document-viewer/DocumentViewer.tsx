import { useEffect, useMemo, useRef } from "react";
import { ChevronLeft, ChevronRight, FileText, X, ZoomIn, ZoomOut } from "lucide-react";
import type { ChunkInfo } from "../../types/contract";
import { groupChunksByPage } from "../../utils/format";

interface DocumentViewerProps {
  filename: string;
  numPages: number;
  chunks: ChunkInfo[];
  currentPage: number;
  onPageChange: (page: number) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  highlightChunkId: string | null;
  highlightQuote: string | null;
  onClearHighlight: () => void;
}

function renderHighlightedText(text: string, quote: string | null) {
  if (!quote || quote.trim().length < 6) {
    return text;
  }
  const cleanQuote = quote.trim();
  const lowerText = text.toLowerCase();
  const lowerQuote = cleanQuote.toLowerCase();
  const directIdx = lowerText.indexOf(lowerQuote);

  if (directIdx !== -1) {
    const before = text.slice(0, directIdx);
    const match = text.slice(directIdx, directIdx + cleanQuote.length);
    const after = text.slice(directIdx + cleanQuote.length);
    return (
      <>
        {before}
        <mark className="rounded-[2px] bg-lime/50 px-0.5 text-ink">{match}</mark>
        {after}
      </>
    );
  }

  // Fallback: match the first 40 characters if whitespace differs slightly
  const prefix = lowerQuote.slice(0, 40).trim();
  const prefixIdx = prefix.length >= 10 ? lowerText.indexOf(prefix) : -1;
  if (prefixIdx !== -1) {
    const endIdx = Math.min(text.length, prefixIdx + cleanQuote.length);
    return (
      <>
        {text.slice(0, prefixIdx)}
        <mark className="rounded-[2px] bg-lime/50 px-0.5 text-ink">
          {text.slice(prefixIdx, endIdx)}
        </mark>
        {text.slice(endIdx)}
      </>
    );
  }

  return text;
}

export function DocumentViewer({
  filename,
  numPages,
  chunks,
  currentPage,
  onPageChange,
  zoom,
  onZoomChange,
  highlightChunkId,
  highlightQuote,
  onClearHighlight,
}: DocumentViewerProps) {
  const pageGroups = useMemo(() => groupChunksByPage(chunks), [chunks]);
  const activePageGroup = pageGroups.find((g) => g.page_number === currentPage);
  const highlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (highlightChunkId && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightChunkId, currentPage]);

  return (
    <div className="flex h-full flex-col bg-surface">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-white px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-muted">
          <FileText className="h-3.5 w-3.5 text-ink" />
          <span className="max-w-[200px] truncate font-medium text-ink">{filename}</span>
          <span>Extracted text view</span>
        </div>

        <div className="flex items-center gap-3">
          {/* Page navigation */}
          <div className="flex items-center gap-1 rounded-[4px] border border-hairline bg-white px-1.5 py-1">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              className="rounded-[2px] p-1 text-ink hover:bg-surface disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-xs font-medium text-ink">
              Page {currentPage} of {numPages}
            </span>
            <button
              type="button"
              onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}
              disabled={currentPage >= numPages}
              className="rounded-[2px] p-1 text-ink hover:bg-surface disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Zoom controls */}
          <div className="flex items-center gap-1 rounded-[4px] border border-hairline bg-white px-1.5 py-1">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(85, zoom - 15))}
              disabled={zoom <= 85}
              className="rounded-[2px] p-1 text-ink hover:bg-surface disabled:opacity-40"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-10 text-center text-xs text-muted">{zoom}%</span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(130, zoom + 15))}
              disabled={zoom >= 130}
              className="rounded-[2px] p-1 text-ink hover:bg-surface disabled:opacity-40"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Active evidence banner */}
      {(highlightChunkId || highlightQuote) && (
        <div className="flex items-center justify-between gap-3 border-b border-hairline bg-lime/20 px-4 py-2 text-xs text-ink">
          <div className="truncate">
            <span className="font-medium">Selected evidence:</span>{" "}
            {highlightQuote ? `"${highlightQuote.slice(0, 110)}${highlightQuote.length > 110 ? "..." : ""}"` : highlightChunkId}
          </div>
          <button
            type="button"
            onClick={onClearHighlight}
            className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-white px-2 py-0.5 text-[11px] font-medium hover:bg-surface"
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        </div>
      )}

      {/* Document page canvas */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8">
        <div
          className="mx-auto max-w-3xl rounded-[6px] border border-hairline bg-white p-6 shadow-sm sm:p-10"
          style={{ fontSize: `${zoom}%` }}
        >
          <div className="mb-6 flex items-center justify-between border-b border-hairline pb-3 text-xs text-muted">
            <span>{filename}</span>
            <span>Page {currentPage}</span>
          </div>

          {!activePageGroup || activePageGroup.chunks.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted">
              No extracted text chunks are available for page {currentPage}.
            </div>
          ) : (
            <div className="space-y-4">
              {activePageGroup.chunks.map((chunk) => {
                const isHighlighted = highlightChunkId === chunk.chunk_id;
                const text = chunk.text || "";
                return (
                  <div
                    key={chunk.chunk_id}
                    ref={isHighlighted ? highlightRef : null}
                    className={`rounded-[4px] border p-3 transition-colors ${
                      isHighlighted
                        ? "border-ink bg-lime/15"
                        : "border-transparent hover:border-hairline"
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
                      <span className="font-mono">{chunk.chunk_id}</span>
                      <span>
                        Chunk {chunk.chunk_index + 1} · {chunk.char_count} chars
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-[0.92em] leading-relaxed text-ink">
                      {isHighlighted || (highlightQuote && text.toLowerCase().includes(highlightQuote.trim().toLowerCase().slice(0, 25)))
                        ? renderHighlightedText(text, highlightQuote)
                        : text}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
