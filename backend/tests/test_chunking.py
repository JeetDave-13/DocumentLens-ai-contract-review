from app.rag.chunking import clean_text, split_pages_into_chunks


def test_clean_text_fixes_common_pdf_problems():
    raw = "termi-\nnation   clause\r\n\r\n\r\n\r\nnext   paragraph\x00"
    cleaned = clean_text(raw)
    assert "termination clause" in cleaned
    assert "\x00" not in cleaned
    assert "\n\n\n" not in cleaned


def test_chunks_have_required_metadata_and_correct_offsets():
    page_text = ("This is a sentence about payment terms. " * 40).strip()
    pages = [{"page_number": 1, "text": page_text}, {"page_number": 2, "text": "Short second page text."}]
    chunks = split_pages_into_chunks("c" * 32, pages, chunk_size=300, chunk_overlap=50)

    assert len(chunks) > 3
    for expected_index, chunk in enumerate(chunks):
        assert chunk["chunk_index"] == expected_index
        assert chunk["contract_id"] == "c" * 32
        assert chunk["chunk_id"] == f"{'c' * 32}_p{chunk['page_number']}_c{expected_index}"
        assert len(chunk["text"]) <= 300

    # start_index must point to the real position of the chunk inside its page
    for chunk in chunks:
        page = pages[chunk["page_number"] - 1]["text"]
        start = chunk["start_index"]
        assert page[start : start + len(chunk["text"])] == chunk["text"]

    assert {chunk["page_number"] for chunk in chunks} == {1, 2}


def test_chunk_never_crosses_a_page():
    pages = [{"page_number": 1, "text": "Alpha " * 100}, {"page_number": 2, "text": "Beta " * 100}]
    for chunk in split_pages_into_chunks("d" * 32, pages, chunk_size=200, chunk_overlap=20):
        assert not ("Alpha" in chunk["text"] and "Beta" in chunk["text"])
