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
