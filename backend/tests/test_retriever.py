from app.rag.evidence import find_evidence
from app.rag.retriever import reciprocal_rank_fusion, retrieve
from app.services import contract_service
from tests.conftest import PAGE_ONE, make_pdf_bytes


def test_rrf_rewards_chunks_found_by_both_searches():
    scores = reciprocal_rank_fusion([["a", "b", "c"], ["c", "a", "d"]], k=60)
    ranking = sorted(scores, key=lambda key: scores[key], reverse=True)
    assert ranking[0] == "a"  # rank 1 and rank 2
    assert ranking.index("c") < ranking.index("b")  # c is in both lists, b only in one
    assert abs(scores["a"] - (1 / 61 + 1 / 62)) < 1e-9


def test_all_modes_find_the_governing_law_chunk(contract_id):
    for mode in ("vector", "bm25", "hybrid"):
        results = retrieve("Which state law governs the agreement?", contract_id, top_k=3, mode=mode)
        assert results, mode
        assert any("Delaware" in chunk["text"] for chunk in results), mode


def test_hybrid_results_have_metadata_and_scores(contract_id):
    chunk = retrieve("termination notice", contract_id, top_k=2, mode="hybrid")[0]
    for key in ("chunk_id", "contract_id", "page_number", "chunk_index", "start_index", "text", "rrf_score"):
        assert key in chunk
    assert chunk["contract_id"] == contract_id


def test_search_never_returns_chunks_of_another_contract(contract_id):
    other_pdf = make_pdf_bytes([PAGE_ONE.replace("Delaware", "Texas") + " Extra words about marmalade production."])
    other = contract_service.create_contract_from_pdf(other_pdf, "other.pdf")
    try:
        for mode in ("vector", "bm25", "hybrid"):
            for chunk in retrieve("Which state law governs?", contract_id, top_k=5, mode=mode):
                assert chunk["contract_id"] == contract_id
            for chunk in retrieve("marmalade", other["contract_id"], top_k=5, mode=mode):
                assert chunk["contract_id"] == other["contract_id"]
    finally:
        contract_service.remove_contract(other["contract_id"])


def test_evidence_threshold_blocks_unrelated_questions(contract_id):
    related = find_evidence("governing law Delaware", contract_id, top_k=3)
    assert related[0]["passes_threshold"] is True

    unrelated = find_evidence("quantum spaceship propulsion", contract_id, top_k=3)
    assert not any(chunk["passes_threshold"] for chunk in unrelated)


def test_unknown_contract_returns_nothing():
    assert retrieve("anything", "f" * 32, top_k=3, mode="hybrid") == []


def test_invalid_arguments_are_rejected(contract_id):
    import pytest
    with pytest.raises(ValueError):
        retrieve("x", contract_id, top_k=0)
    with pytest.raises(ValueError):
        retrieve("x", contract_id, top_k=3, mode="magic")
