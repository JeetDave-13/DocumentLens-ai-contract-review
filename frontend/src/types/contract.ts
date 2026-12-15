export interface ChunkInfo {
  chunk_id: string;
  contract_id: string;
  page_number: number;
  chunk_index: number;
  start_index: number;
  char_count: number;
  text: string | null;
}

export interface ContractInfo {
  contract_id: string;
  filename: string;
  num_pages: number;
  num_chunks: number;
  num_characters: number;
  created_at: string;
}

export interface ContractDetail extends ContractInfo {
  chunks: ChunkInfo[];
}

export interface DeleteResponse {
  contract_id: string;
  deleted: boolean;
}

export interface Citation {
  chunk_id: string;
  page_number: number;
  quote: string;
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  llm_calls: number;
}

export interface AskResponse {
  contract_id: string;
  question: string;
  status: "answered" | "abstained";
  answer: string;
  citations: Citation[];
  grounded: boolean;
  attempts: number;
  reason: string;
  token_usage: TokenUsage;
  run_id: string;
  retrieval_trace: RetrievalTrace;
  closest_clauses: ClosestClause[];
  run_timeline: QARunTimelineEntry[];
  disclaimer: string;
}

export interface TracePassage {
  chunk_id: string;
  page_number: number;
  text: string;
  score?: number | null;
  rrf_score?: number | null;
  rerank_score?: number | null;
  passes_threshold?: boolean;
}

export interface RetrievalTrace {
  bm25: TracePassage[];
  vector: TracePassage[];
  fused: TracePassage[];
  reranked_top5: TracePassage[];
  timings_ms: Record<string, number>;
  evidence_gate: {
    threshold: number;
    best_score: number;
    passed: boolean;
    accepted_chunk_ids: string[];
    rejected_chunk_ids: string[];
  };
}

export interface ClosestClause extends Citation {
  clause_type: string;
  score: number;
}

export interface QARunTimelineEntry {
  node: string;
  latency_ms: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  llm_calls: number;
  attempt?: number | null;
}

export interface QAFeedbackCounts {
  up: number;
  down: number;
  total: number;
}

export interface QAHistoryItem {
  question: string;
  status: "answered" | "abstained";
  answer: string;
  citations: Citation[];
  grounded: boolean;
  attempts: number;
  reason: string;
  token_usage: TokenUsage;
  run_id?: string | null;
  retrieval_trace?: RetrievalTrace;
  closest_clauses?: ClosestClause[];
  run_timeline?: QARunTimelineEntry[];
  feedback_vote?: "up" | "down" | null;
  feedback_comment?: string | null;
  created_at: string;
}

export interface QAHistoryResponse {
  contract_id: string;
  total: number;
  items: QAHistoryItem[];
  feedback_counts: QAFeedbackCounts;
}

export interface ExtractedClause {
  clause_type: string;
  clause_text: string;
  page_number: number | null;
  evidence_chunk_id: string | null;
  found: boolean;
  confidence: number;
  note: string;
}

export interface RiskFlag {
  clause_type: string;
  risk_name: string;
  severity: "high" | "medium" | "low" | "info" | string;
  explanation: string;
  evidence_chunk_id: string | null;
  page_number: number | null;
  evidence_quote: string;
  source: "rule" | "llm" | string;
  rule?: string | null;
  rationale_source?: "rule" | "llm" | string;
}

export interface ReviewReport {
  contract_id: string;
  generated_at: string;
  clauses: ExtractedClause[];
  risk_flags: RiskFlag[];
  any_clause_found: boolean;
  warnings: string[];
  token_usage: TokenUsage;
  disclaimer: string;
}

export type ClauseAssessmentStatus = "found" | "not_found" | "not_assessed";

export interface DashboardContractItem extends ContractInfo {
  review_status: "reviewed" | "pending" | "unavailable";
  risk_count: number;
  review_severity_counts: Record<"high" | "medium" | "low" | "info", number>;
  review_any_clause_found: boolean | null;
}
