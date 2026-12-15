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

const SECTION_HEADINGS = [
  "Confidential Information",
  "Return of Materials",
  "Limitation of Liability",
  "Renewal and Expiration",
  "Entire Agreement",
  "Governing Law",
  "Ownership of Work",
  "Confidentiality",
  "Indemnification",
  "Termination",
  "Obligations",
  "Exclusions",
  "Assignment",
  "Definitions",
  "Services",
  "Payment",
  "Notices",
  "Remedies",
  "No License",
  "Liability Cap",
  "Payment Terms",
  "Late Fees",
  "Term",
];
const SECTION_HEADING_PATTERN = new RegExp(
  `\\b\\d+(?:\\.\\d+)*[.)]?\\s+(?:${SECTION_HEADINGS
    .map((heading) => heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")})(?:[.:])?(?=\\s|$)`,
  "gi"
);

export interface DisplayText {
  text: string;
  sourceOffsets: number[];
}

export function normalizeTextForDisplay(value: string): DisplayText {
  let collapsed = "";
  const collapsedOffsets: number[] = [];
  let previousWasSpace = true;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (/\s/.test(character)) {
      if (!previousWasSpace) {
        collapsed += " ";
        collapsedOffsets.push(index);
      }
      previousWasSpace = true;
      continue;
    }
    collapsed += character;
    collapsedOffsets.push(index);
    previousWasSpace = false;
  }

  if (collapsed.endsWith(" ")) {
    collapsed = collapsed.slice(0, -1);
    collapsedOffsets.pop();
  }

  let text = "";
  const sourceOffsets: number[] = [];
  let cursor = 0;
  const appendRange = (start: number, end: number) => {
    text += collapsed.slice(start, end);
    sourceOffsets.push(...collapsedOffsets.slice(start, end));
  };
  const appendNewline = (sourceOffset: number) => {
    text += "\n";
    sourceOffsets.push(sourceOffset);
  };

  for (const match of collapsed.matchAll(SECTION_HEADING_PATTERN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (start < cursor) continue;

    appendRange(cursor, start);
    if (text.endsWith(" ")) {
      text = text.slice(0, -1);
      sourceOffsets.pop();
    }
    if (text && !text.endsWith("\n")) {
      appendNewline(collapsedOffsets[start]);
    }
    appendRange(start, end);
    appendNewline(collapsedOffsets[end - 1]);
    cursor = end + (collapsed[end] === " " ? 1 : 0);
  }
  appendRange(cursor, collapsed.length);

  return { text, sourceOffsets };
}

export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatPageChunkCounts(pageCount: number, chunkCount: number): string {
  return `${formatCount(pageCount, "page")}, ${formatCount(chunkCount, "chunk")}`;
}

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
