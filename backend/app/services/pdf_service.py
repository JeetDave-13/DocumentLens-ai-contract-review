"""Check an uploaded PDF or TXT contract and turn it into cleaned pages."""
from pathlib import Path

from app.core.config import settings
from app.rag.chunking import clean_pages
from app.rag.loaders import PdfError, load_pdf_pages


class PdfTooLargeError(PdfError):
    """The file is bigger than MAX_UPLOAD_MB."""


def validate_pdf_bytes(data: bytes) -> None:
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(data) == 0:
        raise PdfError("The uploaded file is empty")
    if len(data) > max_bytes:
        raise PdfTooLargeError(f"The file is larger than {settings.max_upload_mb} MB")
    # Real PDFs start with "%PDF-". We check the content, not just the file name.
    if not data[:1024].lstrip().startswith(b"%PDF-"):
        raise PdfError("The file is not a PDF")


def read_pdf(data: bytes) -> list[dict]:
    """Validate, extract and clean. Returns pages: [{"page_number", "text"}]."""
    validate_pdf_bytes(data)
    pages = load_pdf_pages(data, settings.max_pdf_pages)
    pages = clean_pages(pages)

    total_chars = sum(len(page["text"]) for page in pages)
    if total_chars < settings.min_text_chars:
        # Most likely a scanned PDF. OCR is out of scope for this project.
        raise PdfError("The PDF has no readable text (it may be a scanned image)")
    return pages


def read_txt(data: bytes) -> list[dict]:
    """Validate and clean a plain-text contract. Returns [{"page_number": 1, "text": "..."}]."""
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(data) == 0:
        raise PdfError("The uploaded file is empty")
    if len(data) > max_bytes:
        raise PdfTooLargeError(f"The file is larger than {settings.max_upload_mb} MB")
    if b"\x00" in data:
        raise PdfError("The text file appears to contain binary data")
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise PdfError("The text file must be UTF-8 encoded")

    pages = clean_pages([{"page_number": 1, "text": text}])
    total_chars = sum(len(page["text"]) for page in pages)
    if total_chars < settings.min_text_chars:
        raise PdfError("The text file does not have enough readable text")
    return pages


def read_contract_file(data: bytes, filename: str | None) -> tuple[list[dict], str]:
    """Read either a .pdf or .txt upload. Returns (pages, extension)."""
    suffix = Path(filename or "").suffix.lower()
    if suffix == ".txt":
        return read_txt(data), ".txt"
    return read_pdf(data), ".pdf"
