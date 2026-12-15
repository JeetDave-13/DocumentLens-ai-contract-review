"""Persist contract ownership in SQLite and document artifacts as local JSON."""
import json
import os
import re
import shutil
import threading
from pathlib import Path

from app.core.config import settings
from app.schemas.contract import CONTRACT_ID_PATTERN
from app.storage.database import Database, database


class MetadataStore:
    def __init__(self, base_dir: Path, database_instance: Database = database) -> None:
        self.base_dir = Path(base_dir)
        self.database = database_instance
        self._history_lock = threading.Lock()

    def _contract_dir(self, contract_id: str) -> Path:
        if not re.fullmatch(CONTRACT_ID_PATTERN, contract_id or ""):
            raise ValueError("Invalid contract id")
        return self.base_dir / contract_id

    def _write_json(self, path: Path, data) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        temp_path = path.with_name(f"{path.name}.{threading.get_ident()}.tmp")
        with open(temp_path, "w", encoding="utf-8") as file:
            json.dump(data, file, ensure_ascii=False)
        os.replace(temp_path, path)

    @staticmethod
    def _read_json(path: Path):
        if not path.exists():
            return None
        with open(path, "r", encoding="utf-8") as file:
            return json.load(file)

    def _require_owner(self, contract_id: str, user_id: str | None) -> None:
        if user_id is not None and not self.database.contract_belongs_to_user(contract_id, user_id):
            raise PermissionError("Contract does not belong to this user")

    def save_contract(
        self,
        info: dict,
        pages: list[dict],
        chunks: list[dict],
        user_id: str | None = None,
    ) -> None:
        owner_id = user_id
        if owner_id is None:
            owner_id = self.database.get_or_create_system_user("local-dev")["id"]

        folder = self._contract_dir(info["contract_id"])
        self._write_json(folder / "pages.json", pages)
        self._write_json(folder / "chunks.json", chunks)
        self._write_json(folder / "contract.json", {**info, "user_id": owner_id})
        self.database.create_contract(info, owner_id)

    def list_contracts(self, user_id: str | None = None) -> list[dict]:
        return self.database.list_contracts(user_id)

    def save_source_file(self, contract_id: str, data: bytes, extension: str) -> None:
        self._contract_dir(contract_id)
        if extension not in (".pdf", ".txt"):
            raise ValueError("Unsupported contract file extension")
        settings.raw_dir.mkdir(parents=True, exist_ok=True)
        (settings.raw_dir / f"{contract_id}{extension}").write_bytes(data)

    def delete_source_file(self, contract_id: str) -> None:
        self._contract_dir(contract_id)
        for extension in (".pdf", ".txt"):
            raw_file = settings.raw_dir / f"{contract_id}{extension}"
            if raw_file.exists():
                raw_file.unlink()

    def exists(self, contract_id: str) -> bool:
        try:
            return self.database.get_contract(contract_id) is not None
        except ValueError:
            return False

    def contract_belongs_to_user(self, contract_id: str, user_id: str) -> bool:
        self._contract_dir(contract_id)
        return self.database.contract_belongs_to_user(contract_id, user_id)

    def get_contract(self, contract_id: str) -> dict | None:
        self._contract_dir(contract_id)
        return self.database.get_contract(contract_id)

    def get_contract_for_user(self, contract_id: str, user_id: str) -> dict | None:
        self._contract_dir(contract_id)
        return self.database.get_contract_for_user(contract_id, user_id)

    def get_chunks(self, contract_id: str, user_id: str | None = None) -> list[dict]:
        self._require_owner(contract_id, user_id)
        chunks = self._read_json(self._contract_dir(contract_id) / "chunks.json")
        return chunks if chunks is not None else []

    def get_chunk(
        self,
        contract_id: str,
        chunk_id: str,
        user_id: str | None = None,
    ) -> dict | None:
        for chunk in self.get_chunks(contract_id, user_id):
            if chunk["chunk_id"] == chunk_id:
                return chunk
        return None

    def get_page(
        self,
        contract_id: str,
        page_number: int,
        user_id: str | None = None,
    ) -> dict | None:
        self._require_owner(contract_id, user_id)
        pages = self._read_json(self._contract_dir(contract_id) / "pages.json") or []
        for page in pages:
            if page["page_number"] == page_number:
                return page
        return None

    def delete_contract(self, contract_id: str, user_id: str | None = None) -> bool:
        folder = self._contract_dir(contract_id)
        folder_existed = folder.exists()
        deleted = self.database.delete_contract(contract_id, user_id)
        if user_id is not None and not deleted:
            return False
        if folder_existed:
            shutil.rmtree(folder)
        return deleted or folder_existed

    def save_review(
        self,
        contract_id: str,
        report: dict,
        user_id: str | None = None,
    ) -> None:
        self._require_owner(contract_id, user_id)
        self._write_json(self._contract_dir(contract_id) / "review.json", report)

    def get_review(self, contract_id: str, user_id: str | None = None) -> dict | None:
        self._require_owner(contract_id, user_id)
        return self._read_json(self._contract_dir(contract_id) / "review.json")

    def save_qa_record(
        self,
        contract_id: str,
        record: dict,
        user_id: str | None = None,
    ) -> None:
        self._require_owner(contract_id, user_id)
        path = self._contract_dir(contract_id) / "qa_history.json"
        with self._history_lock:
            history = self._read_json(path)
            if not isinstance(history, list):
                history = []
            history.append(record)
            self._write_json(path, history)

    def get_qa_history(self, contract_id: str, user_id: str | None = None) -> list[dict]:
        self._require_owner(contract_id, user_id)
        path = self._contract_dir(contract_id) / "qa_history.json"
        with self._history_lock:
            history = self._read_json(path)
            return history if isinstance(history, list) else []


metadata_store = MetadataStore(settings.processed_dir, database)
