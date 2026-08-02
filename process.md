# 📑 PrivacyGuard AI: Exhaustive Technical Architecture & Processing Manual (`process.md`)

This document is the **definitive A-to-Z technical manual** for **PrivacyGuard AI**. It explains how every component, algorithm, crawling technology, NLP model, vector embedding store, and scoring formula operates step-by-step from URL ingestion to final report rendering.

---

## 🛠️ 1. Complete Technology Stack Matrix

| Subsystem | Technologies & Libraries | Technical Purpose |
|---|---|---|
| **Frontend UI** | React 18, Vite, TailwindCSS, Lucide Icons, Recharts | Interactive web UI, real-time progress polling, radar charts, PDF exports |
| **Backend Core** | Node.js (ES Modules), TypeScript, Express.js | API routes, controller handling, scan orchestration |
| **Task Queue & Async Jobs**| Redis, BullMQ | Asynchronous job processing, scan task retry handling, concurrency control |
| **Database & ORM** | PostgreSQL, Prisma ORM | Relational data persistence (Scans, Pages, Cookies, Trackers, Reports) |
| **Headless Browser Crawler**| Puppeteer, Chromium, Chrome DevTools Protocol (CDP) | JavaScript execution, network request interception, storage & cookie extraction |
| **Discovery & Scraper** | Axios, Fast-XML-Parser, Zlib (Gzip), Cheerio | `robots.txt` parsing, recursive sitemap XML decompression, DOM parsing |
| **AI / LLM Engines** | Groq SDK (`llama-3.3-70b-versatile`), Google Gemini (`gemini-flash-latest`) | Few-shot chunk policy extraction, zero-shot context evaluation, executive summaries |
| **Vector Search (RAG)** | `@xenova/transformers` (`Xenova/all-MiniLM-L6-v2`) | In-memory 384-dimensional dense vector embeddings & cosine similarity matching |
| **Testing & Quality** | Vitest | Unit testing (evidence contract, URL validator, policy extractor) |

---

## 🔄 2. Complete End-to-End Execution Flowchart

```text
 [User Enters URL]
        │
        ▼
 ┌─────────────────────────┐
 │ 1. URL Validation       │ ──► [SSRF Check & Domain Sanitation]
 └─────────────────────────┘
        │
        ▼
 ┌─────────────────────────┐
 │ 2. Queue & DB Entry     │ ──► [Prisma creates Scan (PENDING) -> BullMQ pushes to Redis]
 └─────────────────────────┘
        │
        ▼
 ┌─────────────────────────┐
 │ 3. Site Discovery       │ ──► [Fetch robots.txt & Recursive sitemap.xml Decompression]
 └─────────────────────────┘
        │
        ▼
 ┌─────────────────────────┐
 │ 4. Puppeteer Crawl      │ ──► [Network Interception + Cookie CDP + Storage & DOM Scraping]
 └─────────────────────────┘
        │
        ▼
 ┌─────────────────────────┐
 │ 5. Technical Analysis   │ ──► [Cookie Classifier + Tracker Detector + Security Headers]
 └─────────────────────────┘
        │
        ▼
 ┌─────────────────────────┐
 │ 6. Chunked Few-Shot LLM │ ──► [900-Word Sliding Windows + Evidence Contract + Contradiction Merge]
 └─────────────────────────┘
        │
        ▼
 ┌─────────────────────────┐
 │ 7. Hybrid 50/50 Scoring │ ──► [Zero-Shot Domain Context + 10-Subscore Engine + RAG Vector Distance]
 └─────────────────────────┘
        │
        ▼
 ┌─────────────────────────┐
 │ 8. Behavioral Audit     │ ──► [Discrepancy Check: Policy Promises vs Observed Network Trackers]
 └─────────────────────────┘
        │
        ▼
 [PostgreSQL Saved -> React Dashboard Rendered & PDF Exported]
```

---

## 📡 3. Step-by-Step Technical Deep-Dive

### 3.1 Step 1: URL Submission, Security Sanitation & Queue Management
*Files*: [`urlValidator.ts`](file:///g:/D/jj/backend/src/utils/urlValidator.ts), [`scanController.ts`](file:///g:/D/jj/backend/src/controllers/scanController.ts), [`scanQueue.ts`](file:///g:/D/jj/backend/src/queue/scanQueue.ts)

1. **User Action**: The user inputs a target URL (e.g. `https://example.com`) on the React interface.
2. **SSRF Prevention & Sanitation**:
   - `urlValidator.ts` uses JavaScript's `URL` API to verify protocol whitelist (`http:` and `https:`).
   - Rejects local/private CIDR IP blocks to prevent Server-Side Request Forgery (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`).
   - Extracts the clean eTLD+1 root domain via `extractDomain()`.
3. **Database Scan Record Creation**:
   - Prisma inserts a row into the `Scan` table in PostgreSQL with:
     - `status`: `PENDING`
     - `progress`: `0`
     - `progressMsg`: `"Scan initialized..."`
4. **BullMQ Task Dispatch**:
   - The job is pushed to the Redis `scan-queue`. The background worker picks up the job asynchronously, preventing UI timeouts.

---

### 3.2 Step 2: Site Discovery, Robots.txt Directive & Sitemap XML Expansion
*File*: [`discoveryEngine.ts`](file:///g:/D/jj/backend/src/services/discovery/discoveryEngine.ts)

1. **Robots.txt Directive Inspection**:
   - Makes an HTTP GET request to `${origin}/robots.txt`.
   - Parses directives line-by-line:
     - `Disallow:` rules (respects site crawling restrictions).
     - `Crawl-delay:` (throttles crawler requests).
     - `Sitemap:` directives (extracts explicit sitemap location URIs).
2. **Recursive Sitemap XML & Gzip Decompression**:
   - Fetches standard sitemaps (`/sitemap.xml`, `/sitemap_index.xml`).
   - If compressed (`.xml.gz`), uses Node's `zlib.gunzipSync` stream decompression.
   - Uses `fast-xml-parser` to extract all `<loc>` page URLs.
3. **Heuristic URL Priority Scoring**:
   - Evaluates discovered URLs with regex patterns and assigns priority scores:
     - **Priority 100**: Privacy Policy (`/privacy`, `/privacy-policy`, `/legal/privacy`).
     - **Priority 80**: Terms of Service (`/terms`, `/terms-of-service`, `/tos`).
     - **Priority 70**: Cookie Policy (`/cookie-policy`, `/cookies`).
     - **Priority 50**: Security Policy (`/security`, `/data-protection`).
     - **Priority 10**: General Content Pages.
   - Filters and selects top candidates up to `MAX_CRAWL_PAGES` (default 25-50 pages).

---

### 3.3 Step 3: Puppeteer Headless Browser Crawling & Real-Time Interception
*File*: [`browserCrawler.ts`](file:///g:/D/jj/backend/src/services/crawler/browserCrawler.ts)

1. **Headless Chromium Execution**:
   - Spawns headless Chromium via `puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] })`.
   - Sets custom desktop User-Agent and viewport dimensions (`1920x1080`).
   - Navigates to pages using `waitUntil: 'networkidle2'` with a strict `SCAN_TIMEOUT_MS` timeout.
2. **Network Request Interception**:
   - Listens to `page.on('request')` and `page.on('response')`.
   - Captures all third-party XHR/Fetch network calls, tracking beacons, and external script loads.
3. **Cookie Extraction via Chrome DevTools Protocol (CDP)**:
   - Queries browser cookie store via CDP.
   - Captures: `name`, `domain`, `path`, `expires`, `secure`, `httpOnly`, `sameSite`.
   - Computes `isThirdParty`: Compares cookie domain with site root domain.
4. **Web Storage & DOM Extraction**:
   - Executes `page.evaluate()` inside page context:
     - Reads `window.localStorage` and `window.sessionStorage` key names.
     - Scrapes page title, `<h1>`-`<h6>` headings, `<p>` paragraphs, and text content.
   - Computes SHA-256 `contentHash` (`crypto.createHash('sha256')`) to avoid duplicate processing.
5. **Security Header Inspection**:
   - Evaluates homepage HTTP headers: `Strict-Transport-Security` (HSTS), `Content-Security-Policy` (CSP), `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`.

---

### 3.4 Step 4: Technical Component Categorization
*Files*: [`cookieAnalyzer.ts`](file:///g:/D/jj/backend/src/services/cookieAnalyzer/cookieAnalyzer.ts), [`trackerDetector.ts`](file:///g:/D/jj/backend/src/services/crawler/trackerDetector.ts), [`technologyDetector.ts`](file:///g:/D/jj/backend/src/services/technologyDetector/technologyDetector.ts)

1. **Cookie Categorization**:
   - Classifies cookies into **`ESSENTIAL`**, **`ANALYTICS`**, **`ADVERTISING`**, **`FUNCTIONAL`**, **`AUTHENTICATION`**, or **`UNKNOWN`**.
2. **Tracker Detection**:
   - Compares intercepted network domains against filter lists (e.g. Google DoubleClick, Meta Pixel, Hotjar, Criteo) and categorizes trackers into **Advertising** vs **Analytics**.
3. **Technology Detector**:
   - Analyzes HTML DOM signatures, meta tags, and loaded JS libraries to detect web frameworks (React, Next.js, WordPress, Shopify) and web servers.

---

### 3.5 Step 5: Chunked Few-Shot LLM Policy Extraction & Evidence Contract Validation
*File*: [`policyExtractor.ts`](file:///g:/D/jj/backend/src/services/llm/policyExtractor.ts)

1. **Sliding-Window Document Chunking**:
   - Splits long legal texts into **900-word chunks with 120-word overlap** so clauses near document ends (retention, user rights) are never truncated.
2. **Multi-Provider Few-Shot AI Classification**:
   - Sends each chunk to **Groq** (`llama-3.3-70b-versatile`) or **Gemini** (`gemini-flash-latest`) to extract JSON disclosures across 7 legal categories:
     1. `data_collected`
     2. `third_party_sharing`
     3. `purpose`
     4. `user_rights`
     5. `retention`
     6. `security`
     7. `risks`
3. **Evidence Contract Verification (`validateChunkEvidenceContract`)**:
   - Verifies that quoted evidence strings genuinely exist in the source chunk text.
   - If an LLM hallucinated a quote that is missing from the source text, the disclosure is demoted to `silent` and details are cleared.
4. **Contradiction-Aware Chunk Merging (`mergeChunkExtractions`)**:
   - Merges findings from all chunks.
   - If Chunk 1 states *"We do not share data with third parties"* (`explicitly_denied`) while Chunk 3 states *"We share data with ad brokers"* (`disclosed`), it flags a **Contradictory Clause** and retains the higher-risk disclosure.

---

### 3.6 Step 6: Zero-Shot Domain Context & Hybrid 50/50 Risk Engine

#### 6.1 Zero-Shot Dynamic Domain Sensitivity Evaluator (`contextEvaluator.ts`)
Evaluates the website domain context without hardcoded category lists. Computes a continuous Sensitivity Multiplier ($S_{\text{context}} \in [1.0, 2.5]$):
- **General E-Commerce (Daraz)**: $S_{\text{context}} = 1.0\times$ *(Standard Baseline)*
- **Financial / Crypto**: $S_{\text{context}} = 1.55\times$
- **Confidential Health / STI Testing / Mental Health**: $S_{\text{context}} = 2.1\times - 2.5\times$ *(Critical Harm Risk)*

#### 6.2 Algorithmic Risk Engine (`riskEngine.ts`)
Computes 10 normalized sub-scores ($0 - 10$ risk scale):

| Sub-Score | Weight ($W_i$) | Variable Meaning |
|---|---|---|
| **DS** | **18%** (`0.18`) | Data Sensitivity (biometric, health, location, SSN) |
| **TS** | **16%** (`0.16`) | Third-Party Sharing & Ad Trackers |
| **CS** | **14%** (`0.14`) | Collection Scope (device & telemetry data) |
| **PL** | **10%** (`0.10`) | Purpose Limitation (vague usage terms) |
| **CM** | **10%** (`0.10`) | Consent Mechanism (opt-in / opt-out controls) |
| **RP** | **8%** (`0.08`) | Retention Period (cookie lifetimes $>365$ days) |
| **UR** | **8%** (`0.08`) | User Rights (deletion, access, portability) |
| **SM** | **6%** (`0.06`) | Security Safeguards (missing CSP, HSTS headers) |
| **RC** | **6%** (`0.06`) | Regulatory Compliance (clause coverage) |
| **TR** | **4%** (`0.04`) | Transparency (verifiable quote evidence) |

- **Context Amplification**: $DS_{\text{final}} = \text{clamp}(DS_{\text{base}} \times S_{\text{context}})$, $TS_{\text{final}} = \text{clamp}(TS_{\text{base}} \times S_{\text{context}})$.
- **Interaction Multiplier ($\mu = 1.25$)**: Applied when both Data Sensitivity ($DS \ge 8.0$) and Third-Party Sharing ($TS \ge 7.0$) occur simultaneously.
- **Raw Algorithmic Score**: $R_{\text{algo}} = \min\left(100, 10 \times \mu \times \sum_{i=1}^{10} (W_i \times S_i)\right)$.

#### 6.3 RAG Semantic Risk Engine (`riskScorer.ts`)
- Embeds policy content into 384-dimensional dense vectors using `@xenova/transformers` (`Xenova/all-MiniLM-L6-v2`).
- Calculates **Cosine Similarity Distance** against 27 legal benchmark documents in `knowledgeBase.ts`.

#### 6.4 Hybrid 50/50 Aggregation Formula
$$\text{Final Summary Risk Score} = \text{round}\left(50\% \times R_{\text{algo}} + 50\% \times R_{\text{RAG}}\right)$$

---

### 3.7 Step 7: Behavioral Consistency Audit & Report Synthesis
*Files*: [`consistencyAnalyzer.ts`](file:///g:/D/jj/backend/src/services/consistency/consistencyAnalyzer.ts), [`llmAnalyzer.ts`](file:///g:/D/jj/backend/src/services/llm/llmAnalyzer.ts), [`scanService.ts`](file:///g:/D/jj/backend/src/services/scanService.ts)

1. **Behavioral Consistency Audit**:
   - Cross-references policy commitments against Puppeteer crawler observations.
   - Detects discrepancies (e.g. policy promises *"No third-party tracking"*, but crawler captured 4 Facebook tracking scripts).
2. **LLM Executive Summary Generation**:
   - Synthesizes technical findings into plain-language executive summaries for non-technical users.
3. **Database Save & React UI Rendering**:
   - Saves full audit payload into PostgreSQL via Prisma (`RiskReport` table).
   - Scan status updates to **`COMPLETED`** (Progress: `100%`).
   - Web dashboard renders interactive radar charts, severity badges, quote evidence cards, tracker listings, and provides **1-Click PDF Report Export**!
