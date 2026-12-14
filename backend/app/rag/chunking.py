"""Clean page text and split it into chunks with metadata."""
import re
import unicodedata

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.core.config import settings


def clean_text(text: str) -> str:
    """Make PDF text easier to search. Offsets (start_index) refer to this cleaned text."""
    text = unicodedata.normalize("NFKC", text)  # turns ligatures like "ﬁ" into "fi"
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)  # remove control characters
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)  # join words split by a line-end hyphen
    text = re.sub(r"[ \t]+", " ", text)  # many spaces -> one space
    text = re.sub(r" ?\n ?", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)  # many blank lines -> one blank line
    return text.strip()


def clean_pages(pages: list[dict]) -> list[dict]:
    """Clean every page and drop pages that become empty."""
    cleaned = []
    for page in pages:
        text = clean_text(page["text"])
        if text:
            cleaned.append({"page_number": page["page_number"], "text": text})
    return cleaned


def split_pages_into_chunks(
    contract_id: str,
    pages: list[dict],
    chunk_size: int | None = None,
    chunk_overlap: int | None = None,
) -> list[dict]:
    """Split each page into chunks. A chunk never crosses a page, so page numbers stay exact."""
    size = chunk_size or settings.chunk_size
    overlap = settings.chunk_overlap if chunk_overlap is None else chunk_overlap
    if overlap >= size:
        raise ValueError("chunk_overlap must be smaller than chunk_size")

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=size,
        chunk_overlap=overlap,
        separators=["\n\n", "\n", ". ", "; ", " ", ""],  # try paragraph breaks first
        add_start_index=True,  # remember where each chunk starts
    )

    chunks = []
    chunk_index = 0  # counts chunks over the whole contract
    for page in pages:
        pieces = splitter.create_documents([page["text"]])
        for piece in pieces:
            chunks.append(
                {
                    "chunk_id": f"{contract_id}_p{page['page_number']}_c{chunk_index}",
                    "contract_id": contract_id,
                    "page_number": page["page_number"],
                    "chunk_index": chunk_index,
                    "start_index": piece.metadata["start_index"],  # position inside the page text
                    "text": piece.page_content,
                }
            )
            chunk_index += 1
    return chunks
