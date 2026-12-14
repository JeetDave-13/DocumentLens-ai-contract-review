"""Evaluation script. It is separate from the app and never touches your real contracts.

Run from the project root:
    python -m eval.run_eval                       # retrieval + abstention (no LLM needed)
    python -m eval.run_eval --extraction          # also measure clause extraction (uses the LLM)
    python -m eval.run_eval --split dev --k 5

Results are saved to eval/reports/<time>.json together with the settings used.
"""
import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

# Use separate storage folders, so evaluation never mixes with real contracts.
# This must happen before the app modules are imported.
EVAL_STORAGE = ROOT / "data" / "eval"
os.environ["DATA_DIR"] = str(EVAL_STORAGE / "data")
os.environ["CHROMA_DIR"] = str(EVAL_STORAGE / "chroma")
os.environ.setdefault("DOCLENS_AUTH_DISABLED", "true")

from app.core.config import settings  # noqa: E402
from app.llm.prompts import PROMPT_VERSION  # noqa: E402
from app.rag import reranker  # noqa: E402
from app.rag.chunking import clean_pages  # noqa: E402
from app.rag.evidence import find_evidence  # noqa: E402
from app.rag.retriever import retrieve  # noqa: E402
from app.schemas.clauses import CLAUSE_DEFINITIONS  # noqa: E402
from app.services import contract_service  # noqa: E402
from app.services.pdf_service import read_pdf  # noqa: E402
from eval import metrics  # noqa: E402

# name -> (retrieval mode, use reranker)
CONFIGS = {
    "vector": ("vector", False),
    "bm25": ("bm25", False),
    "hybrid": ("hybrid", False),
    "hybrid_rerank": ("hybrid", True),
}


# ------------------------------------------------------------ loading data
def load_items(path: Path, split: str, allow_unverified: bool) -> list[dict]:
    items = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        if split != "all" and item["split"] != split:
            continue
        if not item.get("verified") and not allow_unverified:
            continue  # only manually checked items are used
        items.append(item)
    return items


def ingest_contract(contract_file: str) -> str:
    path = ROOT / contract_file
    if path.suffix.lower() == ".pdf":
        data = path.read_bytes()
        info = contract_service.ingest_pages(read_pdf(data), path.name)
    else:
        pages = clean_pages([{"page_number": 1, "text": path.read_text(encoding="utf-8")}])
        info = contract_service.ingest_pages(pages, path.name)
    return info["contract_id"]


# ------------------------------------------------------------ retrieval metrics
def ranked_texts(question: str, contract_id: str, mode: str, use_reranker: bool, k: int) -> list[str]:
    if use_reranker:
        candidates = retrieve(question, contract_id, top_k=settings.retrieval_candidates, mode=mode)
        chunks = reranker.rerank(question, candidates, top_k=k)
    else:
        chunks = retrieve(question, contract_id, top_k=k, mode=mode)
    return [chunk["text"] for chunk in chunks]


def evaluate_retrieval(items: list[dict], contract_ids: dict, k_max: int) -> dict:
    answerable = [item for item in items if item["answerable"]]
    k_values = [k for k in (1, 3, 5) if k <= k_max]
    results = {}
    for name, (mode, use_reranker) in CONFIGS.items():
        hit = {k: [] for k in k_values}
        recall = {k: [] for k in k_values}
        mrr = []
        for item in answerable:
            texts = ranked_texts(item["question"], contract_ids[item["contract_file"]], mode, use_reranker, k_max)
            for k in k_values:
                hit[k].append(metrics.hit_at_k(texts, item["gold_spans"], k))
                recall[k].append(metrics.recall_at_k(texts, item["gold_spans"], k))
            mrr.append(metrics.reciprocal_rank(texts, item["gold_spans"]))
        results[name] = {
            **{f"hit_rate@{k}": metrics.average(hit[k]) for k in k_values},
            **{f"recall@{k}": metrics.average(recall[k]) for k in k_values},
            f"mrr@{k_max}": metrics.average(mrr),
            "n_questions": len(answerable),
        }
    return results


# ------------------------------------------------------------ abstention
def evaluate_abstention(items: list[dict], contract_ids: dict) -> dict:
    """Would the evidence check make the system abstain? Uses the reranker score only (no LLM)."""
    rows = []
    for item in items:
        chunks = find_evidence(item["question"], contract_ids[item["contract_file"]], top_k=settings.top_k_default)
        best = max((chunk["rerank_score"] for chunk in chunks), default=0.0)
        rows.append({"answerable": item["answerable"], "best_score": best})

    def summarize(threshold: float) -> dict:
        unanswerable = [r for r in rows if not r["answerable"]]
        answerable = [r for r in rows if r["answerable"]]
        correct_abstain = [r for r in unanswerable if r["best_score"] < threshold]
        wrong_abstain = [r for r in answerable if r["best_score"] < threshold]
        return {
            "threshold": threshold,
            "abstention_accuracy_on_unanswerable": len(correct_abstain) / len(unanswerable) if unanswerable else None,
            "false_abstention_rate_on_answerable": len(wrong_abstain) / len(answerable) if answerable else None,
        }

    return {
        "configured": summarize(settings.evidence_threshold),
        "threshold_sweep": [summarize(t / 10) for t in range(1, 10)],
        "n_answerable": sum(1 for r in rows if r["answerable"]),
        "n_unanswerable": sum(1 for r in rows if not r["answerable"]),
    }


# ------------------------------------------------------------ extraction (needs an LLM)
def evaluate_extraction(items: list[dict], contract_ids: dict) -> dict:
    from app.graphs.review_graph import extract_single_clause

    true_pos = false_pos = false_neg = true_neg = 0
    f1_scores = []
    skipped_errors = 0
    for item in items:
        clause_type = item.get("clause_type")
        if clause_type not in CLAUSE_DEFINITIONS:
            continue
        clause = extract_single_clause(contract_ids[item["contract_file"]], clause_type)
        if clause.note.startswith("Extraction"):
            skipped_errors += 1  # LLM problem: do not count it as a wrong answer
            continue
        if item["answerable"] and clause.found:
            true_pos += 1
            f1_scores.append(metrics.token_f1(clause.clause_text, " ".join(item["gold_spans"])))
        elif item["answerable"] and not clause.found:
            false_neg += 1
            f1_scores.append(0.0)
        elif not item["answerable"] and clause.found:
            false_pos += 1
        else:
            true_neg += 1
    detection = metrics.precision_recall_f1(true_pos, false_pos, false_neg)
    total = true_pos + false_pos + false_neg + true_neg
    return {
        "clause_detection": detection,
        "detection_accuracy": (true_pos + true_neg) / total if total else None,
        "mean_token_f1_on_answerable": metrics.average(f1_scores),
        "counts": {"tp": true_pos, "fp": false_pos, "fn": false_neg, "tn": true_neg},
        "skipped_because_llm_failed": skipped_errors,
    }


# ------------------------------------------------------------ main
def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default="eval/datasets/golden_set.jsonl")
    parser.add_argument("--split", default="dev", choices=["train", "dev", "test", "all"])
    parser.add_argument("--k", type=int, default=5)
    parser.add_argument("--extraction", action="store_true", help="also evaluate clause extraction (uses the LLM)")
    parser.add_argument("--limit", type=int, default=0, help="use only the first N items (saves LLM quota)")
    parser.add_argument("--allow-unverified", action="store_true")
    args = parser.parse_args()

    dataset_path = ROOT / args.dataset
    items = load_items(dataset_path, args.split, args.allow_unverified)
    if args.limit:
        items = items[: args.limit]
    if not items:
        sys.exit("No evaluation items found (check --split, and that items have verified=true).")

    contract_ids: dict[str, str] = {}
    try:
        for item in items:
            if item["contract_file"] not in contract_ids:
                contract_ids[item["contract_file"]] = ingest_contract(item["contract_file"])

        report = {
            "created_at": datetime.now(timezone.utc).isoformat(),
            "dataset": args.dataset,
            "dataset_sha256": hashlib.sha256(dataset_path.read_bytes()).hexdigest(),
            "split": args.split,
            "n_items": len(items),
            "settings": {
                "chunk_size": settings.chunk_size,
                "chunk_overlap": settings.chunk_overlap,
                "embedding_model": settings.embedding_model,
                "reranker_model": settings.reranker_model,
                "retrieval_candidates": settings.retrieval_candidates,
                "evidence_threshold": settings.evidence_threshold,
                "prompt_version": PROMPT_VERSION,
            },
            "retrieval": evaluate_retrieval(items, contract_ids, args.k),
            "abstention": evaluate_abstention(items, contract_ids),
        }
        if args.extraction:
            report["settings"]["llm_provider"] = settings.llm_provider
            report["settings"]["llm_model"] = settings.gemini_model if settings.llm_provider == "gemini" else settings.groq_model
            report["extraction"] = evaluate_extraction(items, contract_ids)
    finally:
        for contract_id in contract_ids.values():
            contract_service.remove_contract(contract_id)

    reports_folder = ROOT / "eval" / "reports"
    reports_folder.mkdir(exist_ok=True)
    out_path = reports_folder / (datetime.now().strftime("%Y%m%d_%H%M%S") + f"_{args.split}.json")
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"\nItems: {len(items)}   split: {args.split}   saved to: {out_path.relative_to(ROOT)}\n")
    for name, row in report["retrieval"].items():
        print(f"{name:14s}", "  ".join(f"{key}={value:.3f}" for key, value in row.items() if key != "n_questions"))
    print("\nAbstention at configured threshold:", report["abstention"]["configured"])


if __name__ == "__main__":
    main()
