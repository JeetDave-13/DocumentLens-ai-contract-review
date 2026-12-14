"""Read text from a PDF with PyMuPDF."""
import pymupdf  # PyMuPDF


class PdfError(ValueError):
    """The uploaded file is not a usable PDF."""


def load_pdf_pages(pdf_bytes: bytes, max_pages: int) -> list[dict]:
    """Return [{"page_number": 1, "text": "..."}, ...]. Page numbers start at 1."""
    try:
        document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception:
        raise PdfError("The file could not be opened as a PDF")

    try:
        if document.needs_pass:
            raise PdfError("Password-protected PDFs are not supported")
        if document.page_count == 0:
            raise PdfError("The PDF has no pages")
        if document.page_count > max_pages:
            raise PdfError(f"The PDF has too many pages (limit is {max_pages})")

        pages = []
        for index in range(document.page_count):
            page = document.load_page(index)
            pages.append({"page_number": index + 1, "text": page.get_text("text")})
        return pages
    finally:
        document.close()
