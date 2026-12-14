"""Turn CUAD into CANDIDATE evaluation items. A human must check them before use.

CUAD (SQuAD-style JSON): data -> [{title, paragraphs: [{context, qas: [{id, question,
answers: [{text, answer_start}], is_impossible}]}]}]. The question id looks like
"<contract title>__<category>".

Download CUAD_v1.json yourself (it is not stored in this repo) and run:
    python eval/datasets/prepare_cuad.py --input path/to/CUAD_v1.json

Output (both folders are git-ignored):
    eval/datasets/generated/cuad_candidates.jsonl   items with verified=false
    data/raw/eval_contracts/cuad_<title>.txt        full contract texts

After you read an item and confirm its gold_spans, copy it to golden_set.jsonl and set verified=true.
CUAD has no official dev split here, so we split by CONTRACT (never by question) using a hash of
the title: 80% train / 10% dev / 10% test. All questions of one contract stay in one split.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# CUAD category -> (our clause type, question we ask)
CATEGORIES = {
    "Governing Law": ("governing_law", "Which law governs this contract?"),
    "Termination For Convenience": ("termination", "Can a party terminate this contract for convenience, without giving a reason?"),
    "Cap On Liability": ("liability_cap", "Is there a cap on liability, and what is it?"),
    "Non-Compete": ("non_compete", "Does the contract restrict a party from competing?"),
    "Renewal Term": ("renewal_expiration", "Does the contract renew, and for how long?"),
    "Expiration Date": ("renewal_expiration", "When does the contract expire or end?"),
}
# CUAD has no labels for indemnification, confidentiality or payment terms.
# For confidentiality-like questions use prepare_contractnli.py.


def split_for(title: str) -> str:
    number = int(hashlib.sha256(title.encode("utf-8")).hexdigest(), 16) % 100
    if number < 80:
        return "train"
    if number < 90:
        return "dev"
    return "test"


def slug(title: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "_", title).strip("_")[:80]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="path to CUAD_v1.json")
    parser.add_argument("--max-contracts", type=int, default=30)
    parser.add_argument("--per-category", type=int, default=2, help="answerable AND unanswerable items per category and split")
    args = parser.parse_args()

    data = json.loads(Path(args.input).read_text(encoding="utf-8"))["data"]
    contracts_folder = ROOT / "data" / "raw" / "eval_contracts"
    out_folder = ROOT / "eval" / "datasets" / "generated"
    contracts_folder.mkdir(parents=True, exist_ok=True)
    out_folder.mkdir(parents=True, exist_ok=True)

    taken: dict[tuple, int] = {}  # (split, category, answerable) -> how many we already took
    items = []
    for contract in sorted(data, key=lambda c: c["title"])[: args.max_contracts]:
        title = contract["title"]
        split = split_for(title)
        paragraph = contract["paragraphs"][0]
        contract_path = contracts_folder / f"cuad_{slug(title)}.txt"
        wrote_contract = False

        for qa in paragraph["qas"]:
            category = qa["id"].split("__")[-1]
            if category not in CATEGORIES:
                continue
            gold_spans = [answer["text"] for answer in qa["answers"]]
            answerable = len(gold_spans) > 0 and not qa.get("is_impossible", False)
            key = (split, category, answerable)
            if taken.get(key, 0) >= args.per_category:
                continue
            taken[key] = taken.get(key, 0) + 1

            if not wrote_contract:
                contract_path.write_text(paragraph["context"], encoding="utf-8")
                wrote_contract = True
            clause_type, question = CATEGORIES[category]
            items.append({
                "id": f"cuad_{slug(title)}_{slug(category)}",
                "source": "cuad",
                "split": split,
                "verified": False,
                "contract_file": str(contract_path.relative_to(ROOT)),
                "clause_type": clause_type,
                "question": question,
                "answerable": answerable,
                "gold_spans": gold_spans if answerable else [],
            })

    out_path = out_folder / "cuad_candidates.jsonl"
    with open(out_path, "w", encoding="utf-8") as out:
        for item in items:
            out.write(json.dumps(item, ensure_ascii=False) + "\n")
    print(f"Wrote {len(items)} candidate items to {out_path.relative_to(ROOT)}")
    print("Next: read each item, check gold_spans, then copy approved items to golden_set.jsonl (verified=true).")


if __name__ == "__main__":
    main()
