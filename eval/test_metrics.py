"""Run from the project root with:  python -m pytest eval -q"""
import json
from pathlib import Path

from eval import metrics

ROOT = Path(__file__).resolve().parents[1]


def test_hit_recall_mrr():
    gold = ["Either party may terminate this Agreement at any time."]
    retrieved = ["Unrelated payment text.", "Either party may terminate this Agreement at any time by notice.", "x"]
    assert metrics.hit_at_k(retrieved, gold, 1) == 0.0
    assert metrics.hit_at_k(retrieved, gold, 2) == 1.0
    assert metrics.reciprocal_rank(retrieved, gold) == 0.5
    assert metrics.recall_at_k(retrieved, gold, 3) == 1.0
    assert metrics.reciprocal_rank(["nothing here"], gold) == 0.0


def test_recall_counts_each_span():
    gold = ["The governing law is Delaware.", "Disputes go to Wilmington courts."]
    retrieved = ["The governing law is Delaware. Other text."]
    assert metrics.recall_at_k(retrieved, gold, 1) == 0.5


def test_span_split_across_two_chunks_still_counts():
    span = "word " * 80 + "END"
    first_half = "word " * 50
    assert metrics.is_relevant(first_half, span.strip()) is True


def test_token_f1():
    assert metrics.token_f1("the law of Delaware", "the law of Delaware") == 1.0
    assert metrics.token_f1("completely different", "the law of Delaware") == 0.0
    assert 0 < metrics.token_f1("law of Delaware applies", "the law of Delaware") < 1


def test_precision_recall_f1():
    result = metrics.precision_recall_f1(8, 2, 2)
    assert abs(result["precision"] - 0.8) < 1e-9 and abs(result["f1"] - 0.8) < 1e-9
    assert metrics.precision_recall_f1(0, 0, 0)["f1"] == 0.0


def test_golden_set_spans_exist_in_the_contract_text():
    lines = (ROOT / "eval/datasets/golden_set.jsonl").read_text(encoding="utf-8").splitlines()
    assert lines
    for line in lines:
        item = json.loads(line)
        assert item["verified"] is True
        text = (ROOT / item["contract_file"]).read_text(encoding="utf-8")
        if item["answerable"]:
            assert item["gold_spans"], item["id"]
        else:
            assert item["gold_spans"] == [], item["id"]
        for span in item["gold_spans"]:
            assert span in text, (item["id"], span)
