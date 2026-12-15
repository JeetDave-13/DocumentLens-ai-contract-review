"""Shared state for both graphs. Every node reads the state and returns the keys it changes."""
import operator
from typing import Annotated, TypedDict


class QAState(TypedDict, total=False):
    question: str
    contract_id: str
    retrieved_chunks: list[dict]
    answer: str
    citations: list[dict]
    grounded: bool
    attempts: int
    status: str  # running -> answered / abstained / error
    error: str
    # extra helper keys
    error_code: str  # invalid_input, llm_unavailable or internal
    top_k: int
    page_number: int
    wants_summary: bool
    has_evidence: bool
    answer_found: bool
    raw_citations: list[dict]
    feedback: str
    reason: str
    retrieval_trace: dict
    closest_clauses: list[dict]
    run_timeline: list[dict]


class ReviewState(TypedDict, total=False):
    contract_id: str
    clause_types: list[str]
    # Parallel branches each add one item. operator.add joins the lists together.
    raw_clauses: Annotated[list[dict], operator.add]
    clauses: list[dict]
    risk_flags: list[dict]
    warnings: list[str]
    report: dict
    status: str  # running / done / error
    error: str
