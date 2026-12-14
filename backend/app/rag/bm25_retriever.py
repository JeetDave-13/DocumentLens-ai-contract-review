"""Keyword search with BM25. It is good at exact words such as "indemnify" or "Delaware"."""
import re
import threading

from rank_bm25 import BM25Okapi

from app.storage.metadata_store import metadata_store

# Very common words carry no meaning for keyword search
STOP_WORDS = {
    "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "is", "are", "be", "by",
    "with", "as", "at", "this", "that", "it", "does", "do", "what", "which", "who", "can",
    "any", "if", "from", "shall", "will", "may",
}

_indexes: dict[str, tuple] = {}  # contract_id -> (BM25 index, list of chunk_ids, list of word sets)
_lock = threading.Lock()


def tokenize(text: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return [word for word in words if word not in STOP_WORDS]


def _get_index(contract_id: str):
    with _lock:
        if contract_id not in _indexes:
            chunks = metadata_store.get_chunks(contract_id)
            if not chunks:
                return None
            tokenized = [tokenize(chunk["text"]) for chunk in chunks]
            index = BM25Okapi(tokenized)
            word_sets = [set(words) for words in tokenized]
            _indexes[contract_id] = (index, [chunk["chunk_id"] for chunk in chunks], word_sets)
        return _indexes[contract_id]


def search_bm25(question: str, contract_id: str, n_results: int) -> list[tuple[str, float]]:
    """Return [(chunk_id, bm25_score)], best first. Chunks sharing no word with the question are skipped."""
    found = _get_index(contract_id)
    if found is None:
        return []
    index, chunk_ids, word_sets = found

    query_words = tokenize(question)
    if not query_words:
        return []

    scores = index.get_scores(query_words)
    query_set = set(query_words)

    # Keep only chunks that share at least one word with the question. (We do not filter on the
    # score itself: in small documents BM25 can give a score of 0 to words found in many chunks.)
    matches = []
    for chunk_id, score, words in zip(chunk_ids, scores, word_sets):
        if query_set & words:
            matches.append((chunk_id, float(score)))
    matches.sort(key=lambda pair: pair[1], reverse=True)
    return matches[:n_results]


def drop_index(contract_id: str) -> None:
    with _lock:
        _indexes.pop(contract_id, None)
