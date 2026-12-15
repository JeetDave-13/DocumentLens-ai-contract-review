# DocLens architecture

DocLens is a React/Vite client and FastAPI service for evidence-grounded contract review. It is decision support, not legal advice.

## Storage and request flow

- SQLite stores users, contract ownership, QA run traces and per-answer feedback (`qa_runs`, `qa_feedback`).
- Original uploads and processed pages, chunks, reviews and Q&A history are stored under `DATA_DIR`; ChromaDB stores embeddings. The current backend is not PostgreSQL.
- Protected contract endpoints check ownership. Evaluation reports are read-only aggregate JSON files under `eval/reports/`.
- The sample-contract endpoint only reads `eval/datasets/sample_nda.txt` bundled in this repository.

## Question answering

1. Validate and route the question, then retrieve candidates with BM25 and vector search.
2. Merge hybrid rankings with reciprocal-rank fusion, rerank candidates with the cross-encoder, and apply the configured evidence threshold.
3. If no evidence passes the gate (and no explicit page/summary tool supplied evidence), abstain without asking the LLM to answer.
4. Generate a structured answer. The API's SSE endpoint forwards answer text chunks before the grounding result; the final response is authoritative if an attempt is rejected or retried.
5. Verify every citation against retrieved chunk text, then ask the grounding check to verify every answer claim. Retry once when configured; otherwise abstain.
6. Save a retrieval trace, stage timings, token-usage deltas when reported by the provider, and the final Q&A record.

`POST /contracts/{contract_id}/ask` remains available for a non-streaming response. `POST /contracts/{contract_id}/ask/stream` emits `answer_delta`, `answer_reset`, `grounding_result`, `qa_result` or `error` SSE events.

## Contract review

The review graph fans out one extraction task per configured clause type, validates extracted text against source chunks, then applies deterministic rules. For found clauses, an LLM may write a one-sentence rationale for a rule that was already triggered. Separate wording checks are retained only when their evidence quote is found in the clause. Missing-clause notices remain distinct from findings about found clauses.

## Evaluation and visible traces

The Evaluations page reads only files returned by `GET /evals`. Each report supplies the dataset, item count, hash, prompt version and whichever metrics the run actually calculated. Missing metrics are displayed as unreported; there are no fallback values.

Each saved Q&A answer includes BM25, vector, fused and reranked candidates, evidence-gate details, closest previously extracted clauses, and a LangGraph stage timeline. `qa_runs` stores the trace and token-usage summary; the contract's JSON history stores the displayable answer and citations. Feedback is persisted separately and summarized in Q&A history.

The client lazy-loads the Evaluations page and extracted-text document viewer. Q&A is delivered over SSE; the underlying structured model call completes before its returned answer is chunked for delivery, while the grounding check runs afterward.

## Deliberate limitations

- Evaluation reports do not currently calculate faithfulness, p95 latency or cost/query. The UI leaves these unreported unless a real report contains them.
- The current evaluation runner reports vector, BM25, hybrid and hybrid-plus-reranker retrieval. It does not claim that these are separate grounded end-to-end configurations.
- The rule for flagging certain offshore governing-law jurisdictions is a small explicit heuristic, not a legal determination or an exhaustive jurisdiction list.
- Provider behavior, legal risk interpretation and the bundled synthetic sample require human verification. Do not treat generated findings as legal advice.
