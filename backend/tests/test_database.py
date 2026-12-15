import sqlite3
import uuid

import pytest

from app.storage.database import Database


def test_users_are_case_insensitive_and_contracts_are_owned(tmp_path):
    database = Database(tmp_path / "data" / "doclens.db")
    owner = database.create_user("Alice", "hashed-password")
    other_user = database.create_user(f"other-{uuid.uuid4().hex[:8]}", "hashed-password")
    contract = {
        "contract_id": uuid.uuid4().hex,
        "filename": "nda.pdf",
        "num_pages": 2,
        "num_chunks": 4,
        "num_characters": 120,
        "created_at": "2026-12-14T00:00:00+00:00",
    }

    database.create_contract(contract, owner["id"])

    assert database.get_user_by_username("aLiCe")["id"] == owner["id"]
    assert database.list_contracts(owner["id"])[0]["contract_id"] == contract["contract_id"]
    assert database.list_contracts(other_user["id"]) == []
    assert not database.delete_contract(contract["contract_id"], other_user["id"])
    assert database.contract_belongs_to_user(contract["contract_id"], owner["id"])

    with pytest.raises(sqlite3.IntegrityError):
        database.create_user("ALICE", "another-hash")


def test_contract_requires_existing_user(tmp_path):
    database = Database(tmp_path / "doclens.db")
    contract = {
        "contract_id": uuid.uuid4().hex,
        "filename": "nda.pdf",
        "num_pages": 1,
        "num_chunks": 1,
        "num_characters": 10,
        "created_at": "2026-12-14T00:00:00+00:00",
    }

    with pytest.raises(sqlite3.IntegrityError):
        database.create_contract(contract, "missing-user")
