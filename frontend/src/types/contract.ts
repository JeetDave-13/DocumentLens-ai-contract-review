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
  disclaimer: string;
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
  created_at: string;
}

export interface QAHistoryResponse {
  contract_id: string;
  total: number;
  items: QAHistoryItem[];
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
  review_any_clause_found: boolean | null;
}
