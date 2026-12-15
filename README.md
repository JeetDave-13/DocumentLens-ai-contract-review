# DocLens: Evidence-Grounded Contract Review

> **Contract review that cites its sources, and says "not found" when the contract is silent.**

![Python](https://img.shields.io/badge/python-3.11+-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Tests](https://github.com/<your-username>/doclens-contract-review/actions/workflows/ci.yml/badge.svg)

**[Live demo](<url>)** | **[Demo video (3 min)](<url>)** | **[Architecture](docs/architecture.md)** | **[Evaluation report](docs/eval-results.md)**

![Demo](docs/demo.gif)

---

## Why this exists

Reviewing a contract means finding specific clauses (termination, liability cap, governing law) in long documents, and many small businesses sign without reading them. A generic chatbot over a PDF answers fluently but can invent clauses, cannot show which sentence supports an answer, and has no measured accuracy. DocLens treats contract review as an evidence problem: every claim points to the source text, unsupported answers are rejected, and retrieval quality is measured against expert-labeled data.

## What is real, and what I could not verify

- The backend pytest suite currently has 63 passing tests, covering authentication and ownership as well as PDF validation, retrieval, workflows, API behavior, and LLM retry logic. The separate evaluation suite measures retrieval against a small synthetic golden set.
- In those tests the embedding model, reranker and LLM are **replaced by small fakes**. The real models were **not run** while building this (no access to Hugging Face / Gemini / Groq from the build sandbox). The real model paths use standard library calls, but run `python -m eval.run_eval` yourself before you trust any retrieval number.
- The sample golden set has 14 questions on one synthetic NDA. It is a smoke test, **not a benchmark**. Build a real one from CUAD / ContractNLI (see "Evaluation").
- Default Gemini model `gemini-3.8-flash` was listed as free-tier on Google's pricing page when I checked (Dec 2026). The Groq default `llama-3.3-70b-versatile` I could not confirm. Free tiers change: check the provider pages and set the model names in `.env`.

## Architecture

```mermaid
flowchart LR
    U[Client] -->|Bearer JWT| API[FastAPI]
    API --> UP[Upload: validate PDF -> PyMuPDF -> clean -> chunk]
    API --> DB[(SQLite: users and contract ownership)]
    UP --> DB
    UP --> MS[(Contract pages, chunks, reviews and Q&A: local JSON)]
    UP --> CH[(ChromaDB vectors)]
    UP --> ST[(Original files: local disk)]
    API --> QA[LangGraph Q&A]
    API --> RV[LangGraph Review]
    QA --> EV[find_evidence]
    RV --> EV
    EV --> BM[BM25]
    EV --> VS[Vector search]
    BM --> RRF[Reciprocal Rank Fusion]
    VS --> RRF
    RRF --> RR[Cross-encoder rerank]
    RR --> TH{score >= threshold?}
    QA --> LLM[Gemini or Groq]
    RV --> LLM
```

### Q&A graph

```mermaid
flowchart TD
    A[validate_input] --> B[route_query] --> C[retrieve_evidence] --> D{check_evidence}
    D -- enough evidence --> E[generate_answer]
    D -- not enough --> X[abstain]
    E --> F{answer found?}
    F -- no --> X
    F -- yes --> G[grounding_check]
    G -- grounded --> Z[finalize]
    G -- failed, attempts < 2 --> R[retry_answer] --> E
    G -- failed, attempts = 2 --> X
    X --> Z
```
Errors from any node jump straight to `finalize` with `status="error"`. A recursion limit is a second safety net, so the graph can never loop forever.

### Review graph

`load_contract_chunks` -> (parallel, one task per clause type, using `Send`) `extract_one_clause` -> `validate_clauses` -> `score_risks` -> `assemble_report`

It is one workflow with parallel steps, not separate "agents". Most of it is ordinary code. The LLM is used for two things only: reading the clause text, and (for indemnification and non-compete) judging wording.

## How "the LLM cannot invent things" is enforced

The prompt asks nicely, but the **code** does the enforcing:

1. The LLM only sees chunks that scored above the evidence threshold. If none do, the LLM is not called at all, and the answer is "Not found".
2. Every citation must have a `chunk_id` that was really retrieved AND a `quote` that appears word for word in that chunk (`rag/quotes.py`). Otherwise it is thrown away.
3. Page numbers come from our stored chunk data, never from the model.
4. A second LLM call checks that every claim in the answer is supported by the evidence. On failure the answer is regenerated once, then DocLens abstains.
5. Extracted clauses must also be verbatim quotes from a retrieved chunk. Invalid ones are retried once, then reported as not found.
6. Risk flags come from fixed rules (`services/risk_rubric.py`). An LLM-based flag is kept only if its quote is inside the clause. A missing clause is never rated above "low".
7. Contract text is passed inside `<evidence>` tags, marked as untrusted data, to reduce prompt-injection from text hidden inside a contract. Points 2 and 4 also limit the damage if it still works.

## Setup

Requires Python 3.11+.

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt

cp .env.example .env               # then edit .env
python -c "import secrets; print(secrets.token_urlsafe(32))"   # use this as JWT_SECRET_KEY
```

Edit `.env`: set `JWT_SECRET_KEY`, `GEMINI_API_KEY` (default provider) and/or `GROQ_API_KEY`. To use Groq, set `LLM_PROVIDER=groq`. To use one as a backup for the other, set `LLM_FALLBACK_PROVIDER`. `DOCLENS_API_KEY` is optional and only for legacy clients.

The first run downloads two small models (about 100 MB) from Hugging Face.

### Authentication and SQLite

On startup, DocLens creates `DATA_DIR/doclens.db` with `users` and `contracts` tables if they do not exist. Usernames are stored case-insensitively, passwords are bcrypt hashes, and each contract has a foreign key to its owner. The database file is git-ignored.

Contract metadata and ownership are in SQLite. Extracted pages, chunks, reviews, and Q&A history remain in `DATA_DIR/processed`; original uploads remain in `DATA_DIR/raw`; vectors remain in ChromaDB. The API checks ownership before returning or changing contract data.

```bash
cd backend
uvicorn app.main:app --reload
# Interactive docs: http://127.0.0.1:8000/docs
```

For local experiments only, you can set `DOCLENS_AUTH_DISABLED=true` to bypass authentication. Do not use this setting in a shared or deployed environment.

### Try it

```bash
# Sign up once and copy the returned access_token into TOKEN.
curl -X POST -H "Content-Type: application/json" \
  -d '{"username":"alice","password":"a-long-password"}' \
  http://127.0.0.1:8000/auth/signup

TOKEN="your access token"

# 1. Upload PDF or TXT (returns contract_id)
curl -H "Authorization: Bearer $TOKEN" -F "file=@my_contract.pdf" http://127.0.0.1:8000/contracts/upload

# 2. See chunk metadata (add ?include_text=true to see the text)
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8000/contracts/<contract_id>

# 3. Ask a question
curl -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"question": "Which law governs this contract?"}' \
  http://127.0.0.1:8000/contracts/<contract_id>/ask

# 3b. Read Q&A history for this contract
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8000/contracts/<contract_id>/questions

# 4. Run the clause review, then read it again later
curl -X POST -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8000/contracts/<contract_id>/review
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8000/contracts/<contract_id>/review

# 5. Delete everything stored for this contract
curl -X DELETE -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8000/contracts/<contract_id>
```

Asking "what does page 3 say about X?" makes the Q&A graph call `page_fetch_tool`. Asking for a "summary" uses `contract_summary_tool` if a review exists.

### Docker

```bash
docker build -t doclens .
docker run -p 8000:8000 --env-file .env \
  -v doclens_data:/app/data -v doclens_chroma:/app/chroma_db doclens
```
`.env` is excluded from the image by `.dockerignore`; secrets are only passed at run time.

## Tests

```bash
cd backend && python -m pytest -q      # app tests (no internet or API keys needed)
cd .. && python -m pytest eval -q      # metric tests and golden-set checks
```

## Evaluation

1. **Golden set:** `<N>` questions (`<n>` answerable across `<k>` clause categories, `<n>` unanswerable), built by `eval/datasets/prepare_cuad.py`, with `<x%>` hand-checked.
2. **Split:** by contract, never by chunk: `<n>` dev contracts for thresholds and prompts, `<n>` held-out test contracts.
3. **Run:** `make eval` writes a timestamped report to `eval/reports/`, storing config, model, prompt version and dataset hash.
4. **Judge:** faithfulness uses an LLM judge calibrated against 20 answers I graded by hand (agreement `<x%>`).

## Testing

```bash
python -m eval.run_eval                     # Hit Rate@K, Recall@K, MRR for vector / bm25 / hybrid / hybrid+rerank, plus abstention
python -m eval.run_eval --extraction --limit 10   # also clause-extraction scores (uses your LLM quota)
```

Each run saves `eval/reports/<time>.json` with the settings, model names and a hash of the dataset, so results can be reproduced.

**What is measured**
- Retrieval: Hit Rate@1/3/5, Recall@1/3/5, MRR@5. A chunk counts as relevant if it contains (most of) a gold evidence span.
- Abstention: share of unanswerable questions where DocLens abstains, and share of answerable questions wrongly refused, at the configured threshold and at nine other thresholds.
- Extraction (optional): clause found / not found precision, recall, F1, and word-overlap F1 against the gold span. Reported separately from retrieval.

**Building a real golden set**
1. Download CUAD (`CUAD_v1.json`) and the ContractNLI split files yourself. They are not stored in this repo.
2. `python eval/datasets/prepare_cuad.py --input CUAD_v1.json`
   `python eval/datasets/prepare_contractnli.py --input dev.json --split dev`
   The two formats differ, so there are two scripts. Both write candidates with `verified: false` into `eval/datasets/generated/` (git-ignored).
3. Read every candidate, check that its `gold_spans` are right, and copy approved ones into `golden_set.jsonl` with `verified: true`. The runner ignores unverified items.
4. **Avoid leakage**: CUAD is split by contract (hash of the title), never by question. Tune `EVIDENCE_THRESHOLD` and chunk size on `dev` only. Run `--split test` once at the end.
5. CUAD has no labels for indemnification, confidentiality or payment terms. Use ContractNLI for confidentiality-style questions and label the rest yourself.

The default `EVIDENCE_THRESHOLD=0.30` is a starting guess. Use the threshold sweep in the report to choose a value on your dev set. Do not write a metric on your resume until you have run this yourself.

## Security checklist

| Risk | What the code does |
| --- | --- |
| Unauthorised access | Expiring JWT bearer tokens on protected endpoints; passwords are bcrypt hashes; optional constant-time legacy API-key check; `DOCLENS_AUTH_DISABLED=true` is only for local experiments |
| Hostile uploads | Checks `%PDF-` content (not file name), size limit read in a bounded way, page limit, password-protected and text-less PDFs rejected; file name is sanitised and never used as a path |
| Path traversal | Contract ids must match `^[a-f0-9]{32}$` in URLs, tools and the storage layer |
| Leaking secrets | Keys only from environment; `.env` is git-ignored and docker-ignored; settings object prints as hidden; errors and logs show only the error type, never messages that could contain keys or contract text |
| Contract text in logs | Not logged anywhere |
| Cross-user leakage | SQLite associates every contract with a user; contract, review, and Q&A endpoints check ownership before access; vector search filters on `contract_id` |
| Prompt injection | Contract text is wrapped as untrusted data; answers must be verbatim-quoted; claims are fact-checked |
| LLM rate limits / outages | Retry with 1s, 2s, 4s waits on 429/5xx/timeouts, optional second provider, clear 503 to the caller |
| Runaway workflows | Max 2 answer attempts, recursion limit, limited concurrency for parallel extraction |
| Container | Non-root user, no secrets in image |
| Telemetry | ChromaDB telemetry disabled |

**Not covered (by design, for this project's scope)**: no password reset or email verification; legacy API-key clients share one compatibility account; no request rate limiting (put the API behind a reverse proxy for that); local files are not encrypted by the app; contracts are sent to Google / Groq for answering, so do not upload documents you are not allowed to share with them. Free tiers may use your prompts to improve their products. Check their terms.

## Project layout

```
backend/app/
  main.py                FastAPI app, /health, error handling
  api/                   contracts.py, qa.py, review.py (thin: validate, call, map errors)
  core/                  config.py (all settings), security.py (API key)
  schemas/               Pydantic shapes (contract, question, clauses)
  services/              pdf_service, contract_service, risk_rubric
  rag/                   loaders, chunking, embeddings, vector_store, bm25_retriever,
                         retriever (hybrid + RRF), reranker, evidence, quotes
  llm/                   adapter (Gemini/Groq, retries, fallback), prompts
  graphs/                state, qa_graph, review_graph
  tools/                 clause_lookup, page_fetch, contract_summary, runner
  storage/               database (SQLite users/ownership), metadata_store (contract artifacts)
eval/                    metrics, run_eval, datasets/ (golden set + prepare scripts), reports/
```

## Decisions worth explaining in an interview

- **Why hybrid search?** BM25 finds exact legal words ("indemnify", "Delaware"); embeddings find paraphrases. RRF merges the two rankings using only ranks, so their different score scales do not matter.
- **Why rerank?** The cross-encoder reads question and chunk together, which is more accurate than comparing two separate vectors, but too slow for every chunk, so it only sees the top 20 candidates.
- **Why is the evidence threshold applied after reranking?** Raw BM25 and RRF scores are not comparable across questions. The reranker score (0 to 1) is a steadier signal.
- **Why does the clause lookup keep low-scoring chunks?** Its query is a keyword list, not a question, so reranker scores are less reliable there. The extraction step and its verbatim-quote check decide found / not found instead.
- **Why are tools called by the graph and not chosen by the LLM?** Which tool to use is decided by simple rules (a "page N" in the question, a request for a summary). That is predictable and cannot be steered by text hidden in a contract. The tools still have names, schemas and validated inputs, so they could be handed to an LLM later.
- **Why does a chunk never cross a page?** So that page references are always exact.
- **Why a metadata store class?** Only `storage/metadata_store.py` knows about the folder layout. A database version needs the same method names.
