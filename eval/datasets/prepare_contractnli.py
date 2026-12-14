"""Turn ContractNLI into CANDIDATE evaluation items. A human must check them before use.

ContractNLI format (different from CUAD!): one JSON file per split (train.json, dev.json,
test.json) shaped like
    {"labels": {"nda-1": {"hypothesis": "..."}, ...},
     "documents": [{"id", "file_name", "text", "spans": [[start, end], ...],
                    "annotation_sets": [{"annotations": {"nda-1": {"choice": "Entailment",
                                         "spans": [index, ...]}}}]}]}
"choice" is Entailment, Contradiction or NotMentioned. Spans are character offsets into "text".
(Check these field names against the file you download; the script stops with a clear message if they differ.)

We use:  the hypothesis as the search question,
         Entailment / Contradiction -> answerable, evidence spans = gold_spans,
         NotMentioned               -> unanswerable (the contract says nothing about it).
ContractNLI already provides official splits, so we keep them as they are (no re-splitting).

    python eval/datasets/prepare_contractnli.py --input path/to/dev.json --split dev
"""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def slug(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_")[:60]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--split", required=True, choices=["train", "dev", "test"])
    parser.add_argument("--max-docs", type=int, default=10)
    parser.add_argument("--per-doc", type=int, default=4, help="answerable AND unanswerable items per document")
    args = parser.parse_args()

    data = json.loads(Path(args.input).read_text(encoding="utf-8"))
    for key in ("labels", "documents"):
        if key not in data:
            raise SystemExit(f"Unexpected file format: top-level key '{key}' is missing")

    contracts_folder = ROOT / "data" / "raw" / "eval_contracts"
    out_folder = ROOT / "eval" / "datasets" / "generated"
    contracts_folder.mkdir(parents=True, exist_ok=True)
    out_folder.mkdir(parents=True, exist_ok=True)

    items = []
    for document in data["documents"][: args.max_docs]:
        text = document["text"]
        name = slug(document.get("file_name") or str(document["id"]))
        contract_path = contracts_folder / f"contractnli_{args.split}_{name}.txt"
        contract_path.write_text(text, encoding="utf-8")

        annotations = document["annotation_sets"][0]["annotations"]
        counts = {True: 0, False: 0}
        for hypothesis_id in sorted(annotations):
            annotation = annotations[hypothesis_id]
            answerable = annotation["choice"] in ("Entailment", "Contradiction")
            if counts[answerable] >= args.per_doc:
                continue
            counts[answerable] += 1
            gold_spans = []
            if answerable:
                for span_index in annotation["spans"]:
                    start, end = document["spans"][span_index]
                    gold_spans.append(text[start:end])
            items.append({
                "id": f"contractnli_{args.split}_{name}_{hypothesis_id}",
                "source": "contractnli",
                "split": args.split,
                "verified": False,
                "contract_file": str(contract_path.relative_to(ROOT)),
                "clause_type": "confidentiality",  # rough label: most hypotheses are about confidentiality
                "question": data["labels"][hypothesis_id]["hypothesis"],
                "answerable": answerable,
                "gold_spans": gold_spans,
            })

    out_path = out_folder / f"contractnli_{args.split}_candidates.jsonl"
    with open(out_path, "w", encoding="utf-8") as out:
        for item in items:
            out.write(json.dumps(item, ensure_ascii=False) + "\n")
    print(f"Wrote {len(items)} candidate items to {out_path.relative_to(ROOT)}")
    print("Next: read each item, check gold_spans, then copy approved items to golden_set.jsonl (verified=true).")


if __name__ == "__main__":
    main()
