"""Clause categories, and the shapes used by the review workflow."""
from pydantic import BaseModel, Field, model_validator

from app.schemas.question import DISCLAIMER, TokenUsage

# clause_type -> a short description. It is used as the search query and in the prompt.
CLAUSE_DEFINITIONS = {
    "termination": "termination of the agreement, termination for convenience or cause, notice period to terminate",
    "liability_cap": "limitation of liability, cap on damages, maximum liability amount, exclusion of consequential damages",
    "indemnification": "indemnification, indemnify and hold harmless, indemnified party obligations",
    "governing_law": "governing law, jurisdiction, which state or country law applies, venue for disputes",
    "confidentiality": "confidential information, obligation not to disclose, non-disclosure, how long confidentiality lasts",
    "non_compete": "non-compete, restriction on competing business, non-solicitation, exclusivity",
    "payment_terms": "payment terms, fees, invoices, due date, late payment interest, refunds",
    "renewal_expiration": "term of the agreement, expiration date, automatic renewal, renewal notice",
}


class ExtractedClause(BaseModel):
    clause_type: str
    clause_text: str = ""
    page_number: int | None = None
    evidence_chunk_id: str | None = None
    found: bool
    confidence: float = Field(ge=0.0, le=1.0)
    note: str = ""  # for example "No relevant text retrieved"

    @model_validator(mode="after")
    def found_clause_needs_evidence(self):
        # A clause that is "found" must always point to real text
        if self.found:
            if not self.clause_text.strip():
                raise ValueError("found=True needs clause_text")
            if not self.evidence_chunk_id or self.page_number is None:
                raise ValueError("found=True needs evidence_chunk_id and page_number")
        return self


class RiskFlag(BaseModel):
    clause_type: str
    risk_name: str
    severity: str  # high, medium, low or info
    explanation: str
    evidence_chunk_id: str | None = None
    page_number: int | None = None
    evidence_quote: str = ""
    source: str  # "rule" (fixed rubric) or "llm" (interpretation)
    rule: str | None = None
    rationale_source: str = "rule"


class ReviewReport(BaseModel):
    contract_id: str
    generated_at: str
    clauses: list[ExtractedClause]
    risk_flags: list[RiskFlag]
    any_clause_found: bool = False
    warnings: list[str] = []
    token_usage: TokenUsage = Field(default_factory=TokenUsage)
    disclaimer: str = DISCLAIMER


# ---- Shapes the LLM must fill in ----
class ClauseLLMOutput(BaseModel):
    found: bool = Field(description="True only if the evidence clearly contains this clause")
    clause_text: str = Field(description="The clause, copied word for word from ONE chunk. Empty if not found")
    evidence_chunk_id: str = Field(description="chunk_id of the chunk the text was copied from. Empty if not found")
    confidence: float = Field(description="Number from 0 to 1: how sure you are")


class RiskLLMOutput(BaseModel):
    concern_found: bool = Field(description="True only if the clause text itself shows a possible risk")
    explanation: str = Field(description="One or two sentences describing the concern. Empty if none")
    quote: str = Field(description="Words copied exactly from the clause that show the concern. Empty if none")


class RiskRationaleOutput(BaseModel):
    rationale: str = Field(description="One plain-language sentence explaining the triggered rule")
