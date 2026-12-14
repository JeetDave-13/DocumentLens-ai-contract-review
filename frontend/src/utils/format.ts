import type { ChunkInfo, ClauseAssessmentStatus, ExtractedClause } from "../types/contract";

const CLAUSE_LABELS: Record<string, string> = {
  termination: "Termination",
  liability_cap: "Liability Cap",
  indemnification: "Indemnification",
  governing_law: "Governing Law",
  confidentiality: "Confidentiality",
  non_compete: "Non-Compete",
  payment_terms: "Payment Terms",
  renewal_expiration: "Renewal and Expiration",
};

export function formatClauseTitle(clauseType: string): string {
  if (CLAUSE_LABELS[clauseType]) {
    return CLAUSE_LABELS[clauseType];
  }
  return clauseType
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatDate(isoString: string): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(isoString: string): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Distinguish between Found, Not found, and Not assessed based on backend clause fields.
 * In review_graph.py, failed LLM extraction or unvalidated extraction sets note starting with "Extraction".
 */
export function getClauseAssessmentStatus(clause: ExtractedClause): ClauseAssessmentStatus {
  if (clause.found) {
    return "found";
  }
  if (clause.note && clause.note.startsWith("Extraction")) {
    return "not_assessed";
  }
  return "not_found";
}

export interface PageGroup {
  page_number: number;
  chunks: ChunkInfo[];
}

export function groupChunksByPage(chunks: ChunkInfo[]): PageGroup[] {
  const map = new Map<number, ChunkInfo[]>();
  for (const chunk of chunks) {
    const existing = map.get(chunk.page_number) || [];
    existing.push(chunk);
    map.set(chunk.page_number, existing);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([page_number, pageChunks]) => ({
      page_number,
      chunks: pageChunks.sort((a, b) => a.chunk_index - b.chunk_index),
    }));
}
