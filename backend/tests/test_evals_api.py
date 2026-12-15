import json

from fastapi.testclient import TestClient

from app.api import evals
from app.main import app


def test_eval_reports_are_read_only_and_link_to_the_saved_file(monkeypatch, tmp_path):
    monkeypatch.setattr(evals, "REPORTS_DIR", tmp_path)
    client = TestClient(app)

    empty = client.get("/evals")
    assert empty.status_code == 200
    assert empty.json() == {"reports": []}

    report = {
        "dataset": "eval/datasets/test.jsonl",
        "n_items": 3,
        "dataset_sha256": "real-file-hash",
        "settings": {"prompt_version": "1.0.0"},
        "retrieval": {"hybrid": {"hit_rate@5": 0.75, "mrr@5": 0.5}},
    }
    (tmp_path / "run.json").write_text(json.dumps(report), encoding="utf-8")

    response = client.get("/evals")
    assert response.status_code == 200
    assert response.json()["reports"] == [{"file": "run.json", "report": report}]

    download = client.get("/evals/reports/run.json")
    assert download.status_code == 200
    assert download.json() == report
    assert client.get("/evals/reports/%2e%2e%2fsecret.json").status_code == 404
