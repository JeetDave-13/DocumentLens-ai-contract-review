"""Read-only access to evaluation reports produced by eval/run_eval.py."""
import json
import logging
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.core.config import PROJECT_ROOT

logger = logging.getLogger("doclens.evals")
router = APIRouter(prefix="/evals", tags=["evaluations"])
REPORTS_DIR = PROJECT_ROOT / "eval" / "reports"


class EvaluationReport(BaseModel):
    file: str
    report: dict


class EvaluationReportsResponse(BaseModel):
    reports: list[EvaluationReport]


def _report_path(file_name: str) -> Path:
    if Path(file_name).name != file_name or not file_name.endswith(".json"):
        raise HTTPException(status_code=404, detail="Evaluation report not found")
    root = REPORTS_DIR.resolve()
    path = (REPORTS_DIR / file_name).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise HTTPException(status_code=404, detail="Evaluation report not found")
    return path


@router.get("", response_model=EvaluationReportsResponse)
def list_evaluation_reports():
    reports = []
    for path in sorted(REPORTS_DIR.glob("*.json"), key=lambda item: item.name, reverse=True):
        safe_path = _report_path(path.name)
        try:
            with safe_path.open("r", encoding="utf-8") as file:
                report = json.load(file)
        except (OSError, json.JSONDecodeError) as error:
            logger.error("Could not read evaluation report %s (%s)", path.name, type(error).__name__)
            raise HTTPException(status_code=500, detail="An evaluation report could not be read") from error
        if not isinstance(report, dict):
            raise HTTPException(status_code=500, detail="An evaluation report has an invalid shape")
        reports.append({"file": path.name, "report": report})
    return {"reports": reports}


@router.get("/reports/{file_name}", response_class=FileResponse)
def download_evaluation_report(file_name: str):
    return FileResponse(
        _report_path(file_name),
        media_type="application/json",
        filename=file_name,
    )
