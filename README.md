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

## What it does

- **Cited Q&A:** ask a question about a contract and get an answer with citations to the exact clauses and pages.
- **Abstention:** if the contract does not contain the answer, DocLens says so and shows the closest clauses, instead of guessing.
- **Structured clause extraction:** pulls parties, term, termination, liability cap and governing law into a validated JSON schema.
- **Risk flags:** marks clauses that match a rubric (for example unlimited liability) with the supporting text beside each flag.
- **Grounding check:** a second pass verifies each claim in an answer is supported by a cited chunk, and regenerates (at most twice) or abstains.
- **Evaluation harness:** one command reproduces retrieval, faithfulness, abstention and extraction metrics against a held-out test set.

## Results

Measured on `<N>` hand-checked questions from CUAD and ContractNLI, split by contract. The test split was used only for these numbers. Reproduce with `make eval` (see [Evaluation](#evaluation)).

> Fill every `<...>` below from your own `eval/reports/` output. Do not publish a number you did not measure.

| Metric | Baseline (BM25 only) | Vector only | DocLens (full) | How measured |
| --- | --- | --- | --- | --- |
| Retrieval hit-rate@5 | `<x%>` | `<x%>` | `<y%>` | `eval/run_eval.py` |
| MRR | `<x>` | `<x>` | `<y>` | `eval/run_eval.py` |
| Faithfulness (claims supported by cited text) | n/a | `<x%>` | `<y%>` | LLM judge calibrated on 20 hand-graded answers |
| Correct abstention on unanswerable questions | n/a | `<x%>` | `<y%>` | Golden set |
| Clause extraction F1 | n/a | `<x>` | `<y>` | CUAD labels |
| p95 latency / cost per query | n/a | `<x s / $x>` | `<y s / $y>` | Langfuse traces |

**Ablation** (one change at a time):

| Configuration | Hit-rate@5 | Faithfulness |
| --- | --- | --- |
| Vector-only retrieval | `<x%>` | `<x%>` |
| + BM25 hybrid with rank fusion | `<x%>` | `<x%>` |
| + cross-encoder reranker | `<x%>` | `<x%>` |
| + grounding check and abstention | `<x%>` | `<x%>` |

## Architecture

```mermaid
flowchart LR
  UI[React app] -->|HTTPS, JWT| API[FastAPI]
  API --> AUTH[Supabase Auth JWT check]
  API --> G[LangGraph workflows]
  G --> LLM[LLM provider via thin adapter]
  G --> RET[Retriever: BM25 plus Chroma plus reranker]
  RET --> CH[(ChromaDB)]
  API --> PG[(Postgres on Supabase)]
  G --> TR[Langfuse or LangSmith traces]
  API --> BG[Background task: ingestion and eval jobs]
  BG --> CH
  BG --> PG
```

A React app calls a FastAPI backend, which verifies the user's JWT and runs the LangGraph workflows. Uploaded contracts are parsed and split into clause-aware chunks (with page and character offsets) by a background task. Chunk text and ownership live in Postgres; vectors live in ChromaDB. At question time, BM25 and vector retrieval run in parallel, their results are merged and reranked, and only chunks above an evidence threshold reach the LLM. Every run is traced for latency and token cost.

### Question-answering workflow (LangGraph)

```mermaid
flowchart TD
  Q[User question] --> V[validate_input]
  V -->|flagged| REJ[reject with message]
  V -->|ok| R[route_query]
  R --> B[retrieve_bm25]
  R --> E[retrieve_vector]
  B --> F[fuse_and_rerank]
  E --> F
  F --> G{evidence_gate: score above threshold?}
  G -->|no| AB[abstain]
  G -->|yes| GEN[generate_answer]
  GEN --> GC{grounding_check}
  GC -->|grounded| FIN[finalize]
  GC -->|not grounded, attempts under 2| GEN
  GC -->|not grounded, attempts 2| AB
  AB --> FIN
  REJ --> FIN
  FIN --> OUT[Answer with citations and trace]
```

| Node | Type | Responsibility |
| --- | --- | --- |
| `validate_input` | Code | Length limits and a basic prompt-injection screen |
| `route_query` | Code | Chooses retrieval depth and model size |
| `retrieve_bm25`, `retrieve_vector` | Code, parallel | Two retrievers over the same chunks |
| `fuse_and_rerank` | Code plus cross-encoder | Rank fusion, then rerank to top 5 |
| `evidence_gate` | Code | Abstains when the best score is below a threshold tuned on the dev set |
| `generate_answer` | LLM | Answers only from the chunks, citing chunk ids |
| `grounding_check` | LLM | Confirms every claim is supported by a cited chunk |
| `abstain`, `finalize` | Code | Fixed "not stated in this contract" response; saves the run |

### Contract review workflow (parallel fan-out)

```mermaid
flowchart LR
  S[Start review] --> L[load_chunks]
  L --> X1[extract termination]
  L --> X2[extract liability cap]
  L --> X3[extract governing law]
  L --> X4[extract other clauses]
  X1 --> VAL[validate and retry once]
  X2 --> VAL
  X3 --> VAL
  X4 --> VAL
  VAL --> RISK[score_risk by rubric]
  RISK --> REP[assemble_report]
```

Retry caps and a graph recursion limit mean no run can loop indefinitely.

## Design decisions and trade-offs

| Decision | Why | Alternative I rejected |
| --- | --- | --- |
| Hybrid retrieval (BM25 plus vectors) with a reranker | Contract language mixes exact legal terms and paraphrase; the ablation table shows what each step bought | Vector-only, the usual tutorial setup |
| Abstain when evidence is weak | A confident wrong answer about a contract is worse than "not found" | Always answer |
| One LangGraph with code nodes and two LLM roles, no multi-agent design | There is one reasoning task; extra agents add latency and cost without accuracy gains | Several cooperating agents |
| Thresholds tuned on a dev set, frozen for the test set | Prevents tuning to the numbers you report | Hand-picked thresholds |
| Local embeddings and an LLM adapter with a fallback model | Saves free-tier quota; swapping providers is a config change | Hard-coded provider |
| Postgres as source of truth, vectors in Chroma | Ownership and text stay consistent; Chroma is simple to run locally | pgvector (kept as the fallback if the host disk is not persistent) |

## Tech stack

| Layer | Choice |
| --- | --- |
| Backend | Python, FastAPI, Pydantic |
| AI orchestration | LangChain, LangGraph |
| LLM | Gemini (free tier) behind an adapter with a fallback model |
| Retrieval | ChromaDB, rank-bm25, local sentence-transformers embeddings, open-source cross-encoder reranker |
| Database and auth | PostgreSQL on Supabase, Supabase Auth (JWT), row-level security |
| Observability | Langfuse or LangSmith |
| Frontend | React with Vite |
| Infra | Docker and Docker Compose, `<backend host>`, `<frontend host>` |

## Getting started

**Prerequisites:** Python 3.11+, Node 18+, Docker, a Gemini API key (or another configured provider).

```bash
git clone https://github.com/<your-username>/doclens-contract-review.git
cd doclens-contract-review
cp .env.example .env        # then fill in your keys; never commit .env
docker compose up --build
```

- App: http://localhost:5173
- API docs: http://localhost:8000/docs

**Without Docker**

```bash
cd backend && pip install -r requirements.txt && uvicorn app.main:app --reload
cd frontend && npm install && npm run dev
```

### Environment variables

| Variable | Purpose |
| --- | --- |
| `LLM_API_KEY` | Provider API key |
| `LLM_MODEL`, `LLM_FALLBACK_MODEL` | Primary and fallback model names |
| `DATABASE_URL` | Postgres connection string |
| `SUPABASE_URL`, `SUPABASE_JWT_SECRET` | Auth verification |

See `.env.example` for the full list.

## API

All endpoints except `/health` require a valid JWT.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/contracts` | Upload a contract and start ingestion |
| GET | `/contracts`, `/contracts/{id}` | List contracts; detail and ingestion status |
| DELETE | `/contracts/{id}` | Delete the contract, its chunks and vectors |
| POST | `/contracts/{id}/ask` | Cited Q&A, streamed over SSE |
| POST, GET | `/contracts/{id}/review` | Start the review graph; fetch clauses and risk flags |
| POST, GET | `/evals`, `/evals/{id}` | Start an evaluation run; fetch metrics |

Interactive docs are at `/docs` when the backend is running.

## Data

| Dataset | Source | License | Used for |
| --- | --- | --- | --- |
| CUAD v1 (510 commercial contracts, 13,000+ expert labels, 41 clause categories) | [Hugging Face](https://huggingface.co/datasets/theatticusproject/cuad), [GitHub](https://github.com/TheAtticusProject/cuad/) | CC BY 4.0 | Retrieval hit-rate, clause extraction F1, unanswerable questions |
| ContractNLI (607 NDAs, 17 fixed hypotheses) | [Stanford NLP](https://stanfordnlp.github.io/contract-nli) | Creative Commons plus Hitachi terms of use (read the download page) | Abstention and faithfulness tests, evidence-span ground truth |

Datasets are **not** stored in this repo. Run `python eval/datasets/prepare_cuad.py` to download and prepare them. Any question wording I paraphrased or generated is marked `source: generated` in the golden set and reported separately.

## Evaluation

1. **Golden set:** `<N>` questions (`<n>` answerable across `<k>` clause categories, `<n>` unanswerable), built by `eval/datasets/prepare_cuad.py`, with `<x%>` hand-checked.
2. **Split:** by contract, never by chunk: `<n>` dev contracts for thresholds and prompts, `<n>` held-out test contracts.
3. **Run:** `make eval` writes a timestamped report to `eval/reports/`, storing config, model, prompt version and dataset hash.
4. **Judge:** faithfulness uses an LLM judge calibrated against 20 answers I graded by hand (agreement `<x%>`).

## Testing

```bash
pytest backend/tests
```

Covers every graph branch (reject, abstain, regenerate, finalize, fallback model) with a scripted fake LLM, API and permission checks (another user's contract returns 403 or 404), and tool failure handling.

## Security and privacy

- Secrets live only in environment variables; `.env` is git-ignored.
- JWT authentication, per-user data isolation, and a `user_id` filter on every database and Chroma query.
- Contract text is treated as untrusted data: delimited in prompts, no side-effect tools, output validated against schemas.
- Contract text is never written to logs.
- **Do not upload confidential contracts while using a free LLM tier.** Provider terms for free tiers may allow prompts to be used to improve products; I developed and tested only on public contracts.
- A delete endpoint removes the contract text and its vectors.

## Limitations and failure analysis

- Labels come from US commercial contracts and NDAs, so results do not automatically transfer to Indian rental or employment contracts.
- The golden set is small (`<N>` questions), which limits statistical confidence; the LLM judge has its own bias, which is why it was calibrated by hand.
- Known failure: `<one concrete example of a question it gets wrong, and the likely cause>`.
- Free-tier operation means rate limits, cold starts, and a Supabase project that pauses when inactive.
- Scanned (image-only) contracts are not supported yet.

## Roadmap

- [ ] OCR for scanned contracts
- [ ] Multi-contract comparison against a standard template
- [ ] India-specific contract set, labeled and evaluated separately
- [ ] Optional human review step for risk flags

## Project structure

```text
doclens-contract-review/
  backend/
    app/
      api/        routers: contracts, qa, review, evals
      core/       config, security, logging
      db/         models, session, migrations
      rag/        loaders, chunking, embeddings, retriever, rerank
      graphs/     qa_graph, review_graph, state
      llm/        adapter (provider plus fallback), structured output
      prompts/    versioned prompt files
      tools/      clause lookup
      schemas/    Pydantic request, response and clause models
    tests/        unit, integration, graph
  eval/           dataset scripts, golden set, metrics, reports
  frontend/       React app
  docs/           architecture, evaluation results, diagrams
```

## License and attribution

Code: MIT (see [LICENSE](LICENSE)). Datasets keep their own licenses. CUAD is CC BY 4.0: Hendrycks, Burns, Chen and Ball, "CUAD: An Expert-Annotated NLP Dataset for Legal Contract Review" (NeurIPS 2021). ContractNLI: Koreeda and Manning (Findings of EMNLP 2021).

## Author

**Jeet Dave**, B.Tech Computer Science | [LinkedIn](<your-linkedin-url>) | [Email](mailto:<your-email>)

> DocLens is a decision aid, not legal advice.
