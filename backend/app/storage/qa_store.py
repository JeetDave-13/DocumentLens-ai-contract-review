"""Persist QA run traces and per-answer feedback in the application's SQLite database."""
import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from app.storage.database import database


class QAStore:
    def __init__(self, path: Path | None = None) -> None:
        self.path = Path(path or database.path)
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
                CREATE TABLE IF NOT EXISTS qa_runs (
                    run_id TEXT PRIMARY KEY,
                    contract_id TEXT NOT NULL REFERENCES contracts(contract_id) ON DELETE CASCADE,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    question TEXT NOT NULL,
                    status TEXT NOT NULL,
                    trace_json TEXT NOT NULL,
                    timeline_json TEXT NOT NULL,
                    token_usage_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS qa_runs_contract_created_idx
                    ON qa_runs(contract_id, created_at DESC);

                CREATE TABLE IF NOT EXISTS qa_feedback (
                    run_id TEXT NOT NULL REFERENCES qa_runs(run_id) ON DELETE CASCADE,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    vote TEXT NOT NULL CHECK (vote IN ('up', 'down')),
                    comment TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (run_id, user_id)
                );
                """
            )

    def save_run(self, contract_id: str, user_id: str, record: dict) -> str:
        run_id = uuid.uuid4().hex
        with self._connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO qa_runs (
                    run_id, contract_id, user_id, question, status,
                    trace_json, timeline_json, token_usage_json, created_at
                )
                SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
                WHERE EXISTS (
                    SELECT 1 FROM contracts WHERE contract_id = ? AND user_id = ?
                )
                """,
                (
                    run_id,
                    contract_id,
                    user_id,
                    record["question"],
                    record["status"],
                    json.dumps(record.get("retrieval_trace", {})),
                    json.dumps(record.get("run_timeline", [])),
                    json.dumps(record.get("token_usage", {})),
                    record["created_at"],
                    contract_id,
                    user_id,
                ),
            )
            if cursor.rowcount != 1:
                raise PermissionError("Contract does not belong to this user")
        return run_id

    @staticmethod
    def _feedback_counts(connection: sqlite3.Connection, contract_id: str) -> dict[str, int]:
        rows = connection.execute(
            """
            SELECT vote, COUNT(*) AS count
            FROM qa_feedback
            JOIN qa_runs USING (run_id)
            WHERE contract_id = ?
            GROUP BY vote
            """,
            (contract_id,),
        ).fetchall()
        counts = {"up": 0, "down": 0}
        counts.update({row["vote"]: row["count"] for row in rows})
        counts["total"] = counts["up"] + counts["down"]
        return counts

    def save_feedback(
        self,
        contract_id: str,
        run_id: str,
        user_id: str,
        vote: str,
        comment: str | None,
    ) -> dict | None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as connection:
            owned_run = connection.execute(
                """
                SELECT run_id FROM qa_runs
                WHERE run_id = ? AND contract_id = ? AND user_id = ?
                """,
                (run_id, contract_id, user_id),
            ).fetchone()
            if owned_run is None:
                return None
            connection.execute(
                """
                INSERT INTO qa_feedback (run_id, user_id, vote, comment, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(run_id, user_id) DO UPDATE SET
                    vote = excluded.vote,
                    comment = excluded.comment,
                    updated_at = excluded.updated_at
                """,
                (run_id, user_id, vote, comment, now, now),
            )
            counts = self._feedback_counts(connection, contract_id)
        return {"run_id": run_id, "vote": vote, "comment": comment, "feedback_counts": counts}

    def get_feedback(self, contract_id: str, user_id: str) -> tuple[dict[str, dict], dict[str, int]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT feedback.run_id, feedback.vote, feedback.comment
                FROM qa_feedback AS feedback
                JOIN qa_runs AS runs USING (run_id)
                WHERE runs.contract_id = ? AND feedback.user_id = ?
                """,
                (contract_id, user_id),
            ).fetchall()
            counts = self._feedback_counts(connection, contract_id)
        return {
            row["run_id"]: {"vote": row["vote"], "comment": row["comment"]}
            for row in rows
        }, counts


qa_store = QAStore()
