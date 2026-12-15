"""Endpoints: upload, read and delete contracts."""
import logging

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile

from app.core.config import PROJECT_ROOT, settings
from app.core.security import get_current_user
from app.rag.loaders import PdfError
from app.schemas.contract import ContractDetail, ContractId, ContractInfo, DeleteResponse
from app.services import contract_service
from app.services.pdf_service import PdfTooLargeError

router = APIRouter(prefix="/contracts", tags=["contracts"])
logger = logging.getLogger("doclens.contracts.api")


@router.get("", response_model=list[ContractInfo])
def list_contracts(current_user: dict = Depends(get_current_user)):
    return contract_service.list_contracts(current_user["id"])


@router.post("/upload", response_model=ContractInfo, status_code=201)
def upload_contract(
    request: Request,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    max_bytes = settings.max_upload_mb * 1024 * 1024

    # Quick check with the declared size (a client can lie, so we check the real size below too)
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > max_bytes + 1024 * 100:
        raise HTTPException(status_code=413, detail=f"File is larger than {settings.max_upload_mb} MB")

    # Read at most max_bytes + 1, so a huge file can never fill memory
    data = file.file.read(max_bytes + 1)
    try:
        info = contract_service.create_contract_from_file(data, file.filename, current_user["id"])
    except PdfTooLargeError as error:
        raise HTTPException(status_code=413, detail=str(error))
    except PdfError as error:
        raise HTTPException(status_code=400, detail=str(error))
    return info


@router.post("/sample", response_model=ContractInfo, status_code=201)
def create_sample_contract(current_user: dict = Depends(get_current_user)):
    sample_path = PROJECT_ROOT / "eval" / "datasets" / "sample_nda.txt"
    try:
        data = sample_path.read_bytes()
    except OSError as error:
        logger.error("Could not read bundled sample contract (%s)", type(error).__name__)
        raise HTTPException(status_code=500, detail="The bundled sample contract is unavailable") from error
    try:
        return contract_service.create_contract_from_file(
            data,
            "DocLens Sample NDA.txt",
            current_user["id"],
        )
    except PdfError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/{contract_id}", response_model=ContractDetail)
def get_contract(
    contract_id: ContractId,
    include_text: bool = False,
    current_user: dict = Depends(get_current_user),
):
    detail = contract_service.get_contract_detail(contract_id, include_text, current_user["id"])
    if detail is None:
        raise HTTPException(status_code=404, detail="Contract not found")
    return detail


@router.delete("/{contract_id}", response_model=DeleteResponse)
def delete_contract(contract_id: ContractId, current_user: dict = Depends(get_current_user)):
    deleted = contract_service.remove_contract(contract_id, current_user["id"])
    if not deleted:
        raise HTTPException(status_code=404, detail="Contract not found")
    return {"contract_id": contract_id, "deleted": True}
