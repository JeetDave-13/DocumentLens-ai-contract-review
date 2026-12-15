from fastapi.testclient import TestClient

from app.main import app


def test_sample_mode_ingests_the_bundled_contract_only():
    client = TestClient(app)

    response = client.post("/contracts/sample")

    assert response.status_code == 201
    contract = response.json()
    assert contract["filename"] == "DocLens Sample NDA.txt"
    assert contract["num_pages"] == 1
    assert contract["num_chunks"] > 0

    detail = client.get(f"/contracts/{contract['contract_id']}?include_text=true")
    assert detail.status_code == 200
    assert detail.json()["chunks"][0]["text"]
