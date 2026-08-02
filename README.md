# PrivacyGuard AI

Production-grade AI-powered Website Privacy Risk Assessment Platform.

## Core Features

- **Multi-Layer Page Discovery**: Automated crawling of sitemaps, homepage footers, and internal page structures to find privacy documents.
- **Cookie Analyzer**: Extracts, categorizes, and audits cookies. Uses an LLM to predict cookie purposes for `UNKNOWN` categories, displaying them alongside green/orange **Confidence Ratings** (Strong vs Tentative).
- **Interactive AI Copilot**: A built-in chat window to ask questions directly about the privacy report, with an automated rescan trigger when more details are requested.
- **Technology Stack Audit**: Auto-detects frameworks, CMS, CDNs, and databases.
- **Security Check**: Analyzes HTTPS/SSL certificates and security headers (CSP, HSTS, CORS).

## Architecture

```
frontend/          React + TypeScript dashboard (Vite)
backend/           Node.js + Fastify REST API
  src/
    api/           REST route handlers
    services/
      discovery/   Multi-layer page discovery engine
      crawler/     Playwright browser automation
      cookieAnalyzer/  Cookie classification
      technologyDetector/  Tech stack detection
      llm/         Groq LLM integration
      riskEngine/  Risk scoring system
      queue/       BullMQ job queue
    workers/       Background scan worker
    database/      Prisma client
    utils/         URL validation, helpers
  prisma/          Database schema
```

## Quick Start

### Prerequisites

- Node.js 20+
- PostgreSQL (or Supabase)
- Redis
- Groq API key

### 1. Start Infrastructure

```bash
cd backend
docker compose up -d postgres redis
```

### 2. Backend Setup

```bash
cd backend
cp .env.example .env
# Edit .env with your DATABASE_URL, REDIS_URL, and GROQ_API_KEY

npm install
npx prisma generate
npx prisma db push
npx playwright install chromium

# Terminal 1: API server
npm run dev

# Terminal 2: Scan worker
npm run worker
```

### 3. Frontend Setup

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:5173

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/scan` | Start a new website scan |
| GET | `/api/scan/:id` | Get scan status and progress |
| GET | `/api/report/:id` | Get full risk assessment report |
| POST | `/api/report/:id/chat` | Chat with AI about the privacy report |
| GET | `/api/scans` | List recent scans |
| GET | `/health` | Health check |
| GET | `/docs` | Swagger API documentation |

### Start a Scan

```bash
curl -X POST http://localhost:3001/api/scan \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"}'
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | required |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `GROQ_API_KEY` | Groq API key for LLM analysis | optional |
| `GEMINI_API_KEY` | Gemini API key for fallback/chat analysis | optional |
| `GROQ_MODEL` | Fast LLM model | `llama-3.1-8b-instant` |
| `GROQ_ANALYSIS_MODEL` | Analysis LLM model | `qwen/qwen3-6-27b` |
| `GROQ_GUARD_MODEL` | Prompt guard model | `meta-llama/llama-prompt-guard-2-22m` |
| `MAX_CRAWL_DEPTH` | Max crawler depth | `2` |
| `MAX_CRAWL_PAGES` | Max pages to scan | `50` |
| `CORS_ORIGIN` | Allowed CORS origin | `http://localhost:5173` |

## Deployment

### Backend (Docker)

```bash
cd backend
docker compose up -d
```

Compatible with Railway, Render, Fly.io, and Oracle Cloud.

### Frontend (Vercel)

```bash
cd frontend
npm run build
# Deploy dist/ to Vercel
# Set VITE_API_URL to your backend URL
```

### Database (Supabase)

Use your Supabase PostgreSQL connection string as `DATABASE_URL`.

## Security

- SSRF protection blocks localhost, private IPs, and internal networks
- Only HTTP/HTTPS URLs allowed
- URL credential embedding blocked
- Prompt guard model for LLM input safety

## Testing

```bash
cd backend
npm test
```

## License

MIT

# PrivacyGuard AI — Module 1 structured-data extraction changes

Drop these files into your local clone of `privacyguard-ai` at the **same
relative paths** shown below (this zip mirrors the repo structure, so you
can extract it directly over your working copy — it will only touch these
4 files).

## Files

```
backend/src/services/llm/policyExtractor.ts   ← NEW FILE
backend/src/services/llm/llmAnalyzer.ts       ← EDITED
backend/src/services/scanService.ts           ← EDITED
backend/tests/policyExtractor.test.ts         ← NEW FILE
```

## What changed and why

1. **`policyExtractor.ts` (new)** — Chunked, few-shot LLM-based structured
   privacy-policy extraction:
   - Splits long policy pages into overlapping 900-word chunks (120-word
     overlap) instead of the old single-pass 800-word truncation, so
     retention/user-rights clauses near the end of long documents aren't
     silently dropped.
   - Classifies each of the 7 categories (`data_collected`, `purpose`,
     `third_party_sharing`, `user_rights`, `retention`, `security`,
     `risks`) per chunk using a few-shot prompt that explicitly
     demonstrates the disclosed vs. explicitly_denied distinction.
   - Groq primary → self-correcting retry on schema failure → Gemini
     fallback, per chunk.
   - Per-chunk evidence-contract enforcement: every quote must appear
     verbatim in that chunk's own source text or the section is demoted
     to `silent`.
   - Merges results across chunks: a real disclosure anywhere wins over a
     denial found elsewhere, but the denial is kept and flagged as a
     contradiction rather than dropped.
   - If the chunk count exceeds a per-scan safety cap (12), pages are kept
     in priority order (privacy policy > data-processing > cookie policy
     > terms > other), and any single page that still doesn't fit is
     sampled evenly across its own chunks (always including the first and
     last) so both the start and end of an oversized document are
     represented.
   - If every chunk fails on both providers, returns the caller-supplied
     deterministic fallback instead of a cruder heuristic stub.

2. **`llmAnalyzer.ts` (edited)**:
   - Extracted the Gemini HTTP call into a shared exported `callGemini()`
     function (previously private to the `LLMAnalyzer` class) so
     `policyExtractor.ts` can reuse it instead of duplicating it.
   - Removed dead/buggy debug code that wrote to a hardcoded Windows path
     (`C:/Users/Jithmi/.gemini/antigravity/debug_evidence.log`) inside
     `enforceEvidenceContract` — silently swallowed by a try/catch but
     broken on non-Windows environments and irrelevant to production.

3. **`scanService.ts` (edited)**:
   - Still runs the deterministic `policyAnalyzer.analyze()` extraction
     first (cheap, always available — this becomes the guaranteed
     fallback).
   - Now also calls `extractStructuredDataFromPolicy()` from the new
     module and prefers its `structuredData` when extraction succeeds via
     an LLM provider.
   - Persists extraction provenance (`llm` vs `deterministic_fallback`,
     chunk success counts) on the saved risk report for traceability.

4. **`policyExtractor.test.ts` (new)** — 13 unit tests covering chunking
   (short/long/empty/capped documents, page-type prioritization, even
   head-to-tail sampling), the per-chunk evidence-contract demotion
   behavior, and all merge-logic branches including the contradiction
   case.

## Before merging

- Run `npm test` in `backend/` — all existing tests plus the 13 new ones
  should pass (27/27 total, verified in the sandbox this was built in).
- Run `npm run lint` (`tsc --noEmit`) — no new type errors were
  introduced by these changes.
- No new dependencies were added; both files use `groq-sdk`, `zod`, and
  the existing `chunkArray` helper already present in the repo.
