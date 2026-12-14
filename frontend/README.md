# DocLens Frontend

React, Vite, TypeScript, and Tailwind CSS frontend for the DocLens FastAPI backend.

## Setup

Requires Node.js `^20.19.0` or `>=22.12.0`.

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

By default, Vite proxies `/api/*` requests to `http://127.0.0.1:8000`. Make sure the FastAPI backend is running (`cd backend && uvicorn app.main:app --reload`).

## Authentication

Create an account from `/signin` or sign in with an existing username and password. The backend stores bcrypt password hashes in SQLite and returns a short-lived JWT. The browser keeps the token in `sessionStorage`, attaches it as a Bearer token, and clears it when the backend responds with `401`.

## Backend Integration Notes

- **Document Viewer**: Displays extracted page text and chunks from `GET /contracts/{contract_id}?include_text=true` (the backend does not expose a raw PDF binary stream endpoint).
- **Dashboard List**: Loads the signed-in user's contracts from `GET /contracts` and review status from `GET /contracts/{contract_id}/review`.
- **Report Export**: PDF report export is omitted because the backend does not provide a report export endpoint.

SQLite stores accounts and contract ownership at `DATA_DIR/doclens.db`. Extracted text, chunks, reviews, and Q&A history remain in the backend's per-contract data directory; ChromaDB remains the vector index.
