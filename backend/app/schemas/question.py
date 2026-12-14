"""Shapes for the question-answering endpoint and for the LLM's structured output."""
from pydantic import BaseModel, Field

from app.core.config import settings

DISCLAIMER = "DocLens is a decision-support tool. It is not legal advice."


class AskRequest(BaseModel):
    question: str = Field(min_length=3, max_length=settings.max_question_chars)


class Citation(BaseModel):
    chunk_id: str
    page_number: int
    quote: str  # exact text copied from the contract


class TokenUsage(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    llm_calls: int = 0


class AskResponse(BaseModel):
    contract_id: str
    question: str
    status: str  # "answered" or "abstained"
    answer: str
    citations: list[Citation]
    grounded: bool
    attempts: int
    reason: str = ""
    token_usage: TokenUsage = Field(default_factory=TokenUsage)
    disclaimer: str = DISCLAIMER




class QAHistoryItem(BaseModel):
    question: str
    status: str
    answer: str
    citations: list[Citation]
    grounded: bool
    attempts: int
    reason: str = ""
    token_usage: TokenUsage = Field(default_factory=TokenUsage)
    created_at: str


class QAHistoryResponse(BaseModel):
    contract_id: str
    total: int
    items: list[QAHistoryItem]


# ---- Shapes the LLM must fill in (no value limits, so every provider accepts them) ----
class LLMCitation(BaseModel):
    chunk_id: str = Field(description="The chunk_id exactly as shown in the evidence")
    quote: str = Field(description="Words copied exactly from that chunk that support the answer")


class AnswerOutput(BaseModel):
    found: bool = Field(description="True only if the evidence clearly answers the question")
    answer: str = Field(description="The answer, using only the evidence. Empty if found is false")
    citations: list[LLMCitation] = Field(description="Supporting quotes. Empty if found is false")


class GroundingOutput(BaseModel):
    supported: bool = Field(description="True only if EVERY claim in the answer is supported by the evidence")
    unsupported_claims: list[str] = Field(description="Claims that the evidence does not support")
