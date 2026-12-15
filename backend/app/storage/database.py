"""SQLite database for users and contract ownership."""
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from app.core.config import settings


class Database:
    def __init__(self, path: Path) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.initialize()

    @contextmanager
    def _connect(self):
        connection = sqlite3.connect(self.path, timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def initialize(self) -> None:
        with self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS contracts (
                    contract_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    filename TEXT NOT NULL,
                    num_pages INTEGER NOT NULL,
                    num_chunks INTEGER NOT NULL,
                    num_characters INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS contracts_user_created_idx
                    ON contracts(user_id, created_at DESC);
                """
            )

    @staticmethod
    def normalize_username(username: str) -> str:
        return username.strip().casefold()

    def create_user(self, username: str, password_hash: str) -> dict:
        user_id = uuid.uuid4().hex
        normalized_username = self.normalize_username(username)
        created_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO users (id, username, password_hash, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (user_id, normalized_username, password_hash, created_at),
            )
        return self.get_user_by_id(user_id)

    def get_user_by_username(self, username: str) -> dict | None:
        normalized_username = self.normalize_username(username)
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT id, username, password_hash, created_at
                FROM users
                WHERE username = ? COLLATE NOCASE
                """,
                (normalized_username,),
            ).fetchone()
        return dict(row) if row else None

    def get_user_by_id(self, user_id: str) -> dict | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id, username, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        return dict(row) if row else None

    def get_or_create_system_user(self, username: str) -> dict:
        user = self.get_user_by_username(username)
        if user:
            return {key: user[key] for key in ("id", "username", "created_at")}
        try:
            return self.create_user(username, "!system-account!")
        except sqlite3.IntegrityError:
            user = self.get_user_by_username(username)
            if user:
                return {key: user[key] for key in ("id", "username", "created_at")}
            raise

    def create_contract(self, info: dict, user_id: str) -> dict:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO contracts (
                    contract_id, user_id, filename, num_pages, num_chunks,
                    num_characters, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    info["contract_id"],
                    user_id,
                    info["filename"],
                    info["num_pages"],
                    info["num_chunks"],
                    info["num_characters"],
                    info["created_at"],
                ),
            )
        return self.get_contract(info["contract_id"])

    def get_contract(self, contract_id: str) -> dict | None:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT contract_id, user_id, filename, num_pages, num_chunks,
                       num_characters, created_at
                FROM contracts
                WHERE contract_id = ?
                """,
                (contract_id,),
            ).fetchone()
        return dict(row) if row else None

    def get_contract_for_user(self, contract_id: str, user_id: str) -> dict | None:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT contract_id, user_id, filename, num_pages, num_chunks,
                       num_characters, created_at
                FROM contracts
                WHERE contract_id = ? AND user_id = ?
                """,
                (contract_id, user_id),
            ).fetchone()
        return dict(row) if row else None

    def list_contracts(self, user_id: str | None = None) -> list[dict]:
        query = """
            SELECT contract_id, user_id, filename, num_pages, num_chunks,
                   num_characters, created_at
            FROM contracts
        """
        parameters: tuple[str, ...] = ()
        if user_id is not None:
            query += " WHERE user_id = ?"
            parameters = (user_id,)
        query += " ORDER BY created_at DESC, contract_id DESC"
        with self._connect() as connection:
            rows = connection.execute(query, parameters).fetchall()
        return [dict(row) for row in rows]

    def contract_belongs_to_user(self, contract_id: str, user_id: str) -> bool:
        return self.get_contract_for_user(contract_id, user_id) is not None

    def delete_contract(self, contract_id: str, user_id: str | None = None) -> bool:
        with self._connect() as connection:
            if user_id is None:
                cursor = connection.execute(
                    "DELETE FROM contracts WHERE contract_id = ?",
                    (contract_id,),
                )
            else:
                cursor = connection.execute(
                    "DELETE FROM contracts WHERE contract_id = ? AND user_id = ?",
                    (contract_id, user_id),
                )
            deleted = cursor.rowcount > 0
        return deleted
database = Database(settings.data_dir / "doclens.db")
