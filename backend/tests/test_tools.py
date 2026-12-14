from app.tools.clause_lookup import clause_lookup_tool
from app.tools.contract_summary import contract_summary_tool
from app.tools.page_fetch import page_fetch_tool
from app.tools.runner import run_tool
from app.storage.metadata_store import metadata_store


def test_page_fetch_returns_text_and_metadata(contract_id):
    result = run_tool(page_fetch_tool, {"contract_id": contract_id, "page_number": 2})
    assert "Termination" in result["text"]
    assert result["num_pages"] == 2
    assert all(chunk["page_number"] == 2 for chunk in result["chunks"])


def test_page_fetch_handles_bad_input(contract_id):
    assert "does not exist" in run_tool(page_fetch_tool, {"contract_id": contract_id, "page_number": 99})["error"]
    assert "error" in run_tool(page_fetch_tool, {"contract_id": contract_id, "page_number": 0})
    assert "error" in run_tool(page_fetch_tool, {"contract_id": "../../etc/passwd", "page_number": 1})
    assert run_tool(page_fetch_tool, {"contract_id": "a" * 32, "page_number": 1})["error"] == "Contract not found"


def test_clause_lookup_finds_clause_and_rejects_bad_input(contract_id):
    result = run_tool(clause_lookup_tool, {"contract_id": contract_id, "clause_type": "governing_law"})
    assert any("Delaware" in chunk["text"] for chunk in result["chunks"])
    assert "error" in run_tool(clause_lookup_tool, {"contract_id": contract_id, "clause_type": "magic"})
    assert "error" in run_tool(clause_lookup_tool, {"contract_id": contract_id, "clause_type": "governing_law", "top_k": 500})
    assert run_tool(clause_lookup_tool, {"contract_id": "a" * 32, "clause_type": "governing_law"})["error"] == "Contract not found"


def test_summary_tool_needs_a_saved_review(contract_id):
    assert "No review" in run_tool(contract_summary_tool, {"contract_id": contract_id})["error"]
    metadata_store.save_review(contract_id, {"clauses": [], "risk_flags": []})
    assert "report" in run_tool(contract_summary_tool, {"contract_id": contract_id})
