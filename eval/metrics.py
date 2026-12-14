"""Metric functions for the evaluation. Plain Python, no AI. Each function is small and tested."""
import difflib
import re


def normalize(text: str) -> str:
    text = text.replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    return " ".join(text.split()).lower()


def is_relevant(chunk_text: str, gold_span: str, min_ratio: float = 0.8) -> bool:
    """Does this chunk contain the gold evidence span?

    A span can be cut in two by a chunk boundary, so we do not demand the whole span.
    We look for the longest piece they share. It must cover at least min_ratio of the span
    (but never more than 200 characters are required for very long spans).
    """
    chunk = normalize(chunk_text)
    span = normalize(gold_span)
    if not span:
        return False
    if span in chunk:
        return True
    matcher = difflib.SequenceMatcher(None, chunk, span, autojunk=False)
    longest = matcher.find_longest_match(0, len(chunk), 0, len(span)).size
    needed = min(len(span), 200) * min_ratio
    return longest >= needed


def hit_at_k(retrieved_texts: list[str], gold_spans: list[str], k: int) -> float:
    """1.0 if at least one of the top-k chunks is relevant to any gold span, else 0.0."""
    for text in retrieved_texts[:k]:
        if any(is_relevant(text, span) for span in gold_spans):
            return 1.0
    return 0.0


def recall_at_k(retrieved_texts: list[str], gold_spans: list[str], k: int) -> float:
    """Share of gold spans that are covered by at least one of the top-k chunks."""
    if not gold_spans:
        return 0.0
    covered = 0
    for span in gold_spans:
        if any(is_relevant(text, span) for text in retrieved_texts[:k]):
            covered += 1
    return covered / len(gold_spans)


def reciprocal_rank(retrieved_texts: list[str], gold_spans: list[str]) -> float:
    """1 / rank of the first relevant chunk (rank 1 = best). 0.0 if none is relevant."""
    for position, text in enumerate(retrieved_texts):
        if any(is_relevant(text, span) for span in gold_spans):
            return 1.0 / (position + 1)
    return 0.0


def average(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def token_f1(predicted: str, gold: str) -> float:
    """Word-overlap F1 (the same idea as the SQuAD score)."""
    pred_words = re.findall(r"\w+", predicted.lower())
    gold_words = re.findall(r"\w+", gold.lower())
    if not pred_words or not gold_words:
        return 1.0 if pred_words == gold_words else 0.0
    gold_counts: dict[str, int] = {}
    for word in gold_words:
        gold_counts[word] = gold_counts.get(word, 0) + 1
    overlap = 0
    for word in pred_words:
        if gold_counts.get(word, 0) > 0:
            overlap += 1
            gold_counts[word] -= 1
    if overlap == 0:
        return 0.0
    precision = overlap / len(pred_words)
    recall = overlap / len(gold_words)
    return 2 * precision * recall / (precision + recall)


def precision_recall_f1(true_positive: int, false_positive: int, false_negative: int) -> dict:
    precision = true_positive / (true_positive + false_positive) if (true_positive + false_positive) else 0.0
    recall = true_positive / (true_positive + false_negative) if (true_positive + false_negative) else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    return {"precision": precision, "recall": recall, "f1": f1}
