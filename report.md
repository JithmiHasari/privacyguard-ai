# PrivacyGuard AI — Test and Evaluation Report

**Test date:** 2026-07-30  
**Workspace:** `G:\D\jj`  
**Application:** PrivacyGuard AI website privacy risk assessment platform

## 1. Executive summary

The application compiles successfully and the backend unit-test suite passes completely.
The local services that were checked are reachable: the frontend responds on port 5174,
the backend health endpoint responds on port 3001, and Redis is reported as connected.

A fresh evaluation-kit run against all ten websites was started, but it could not finish.
The scan pipeline stopped making progress because:

1. PostgreSQL/Supabase was intermittently unreachable.
2. The configured Groq model had exhausted its daily token quota.

Therefore, this report must not be interpreted as a successful fresh ten-site end-to-end
benchmark. The metric tables below are calculated from the existing JSON artifacts in
`module1-eval-kit/eval/outputs`, unless explicitly marked as a live-run result.

## 2. Project structure checked

- `frontend/` — React/Vite user interface.
- `backend/` — Fastify API, Prisma database access, Redis/BullMQ scan queue, crawler,
  tracker detection, AI analysis, and worker process.
- `module1-eval-kit/` — extraction and scoring scripts, test set, ground truth, and
  previously generated output artifacts.
- `extension/` — browser-extension-related project files.

The evaluation kit is primarily a Track 1 clause-extraction evaluator. Its README states
that the backend and worker must be running, and that the evaluator performs real network
requests and uses the configured AI providers.

## 3. Build and automated-test results

### Frontend

Command:

```powershell
cd frontend
npm.cmd run build
```

Result: **PASS**

- TypeScript compilation completed.
- Vite production bundle completed.
- 2,221 modules transformed.
- JavaScript bundle: approximately 692 KB minified, 199 KB gzip.
- Vite emitted a non-blocking warning that one chunk is larger than 500 KB. This is a
  performance/optimization warning, not a build failure.

### Backend

Command:

```powershell
cd backend
npm.cmd run build
```

Result: **PASS**

- TypeScript compilation completed with exit code 0.

### Backend unit tests

Command:

```powershell
cd backend
npm.cmd test -- --run
```

Result: **PASS**

- Test files: 2 passed.
- Tests: **14 passed, 0 failed**.
- URL validation tests: 13 passed.
- Evidence-contract test: 1 passed.

The evidence-contract test also confirms that unsupported risk claims are demoted when
there are no supporting quotes.

## 4. Local service smoke checks

### Backend health

Request:

```text
GET http://127.0.0.1:3001/health
```

Response observed:

```json
{
  "status": "ok",
  "service": "PrivacyGuard AI",
  "version": "1.0.0",
  "redis": "connected"
}
```

Result: **PASS at the time of the check**.

### Frontend HTTP response

Request:

```text
GET http://127.0.0.1:5174
```

Result: **PASS** — HTTP 200 and the Vite HTML entry page was returned.

## 5. Fresh live evaluation attempt

Command executed from `module1-eval-kit/eval`:

```powershell
node.exe G:\D\jj\backend\node_modules\tsx\dist\cli.mjs run-extraction.ts --base http://localhost:3001
```

The evaluator is serial: it submits one site, polls its scan, downloads its report, and
then moves to the next site. The run did not complete the first scan within the allowed
execution window and was stopped after the failure conditions were identified.

### Failure evidence

The backend logs showed the following operational failures:

- Prisma could not consistently reach:
  `aws-0-ap-northeast-1.pooler.supabase.com:5432`.
- Groq returned a daily token limit error for the configured model. The log indicated
  that the daily allowance had already been used and the next request could not be
  accepted.

These are external configuration/service-availability failures. They are separate from
the frontend CORS symptom: once the backend is actually listening and returns a response,
the frontend can reach the API; when the scan fails internally, the browser receives a
500 response.

## 6. Evaluation dataset and artifact coverage

The evaluation test set contains 10 sites:

| ID | URL |
|---|---|
| `site_Amazon` | `https://www.amazon.com` |
| `site_Daraz` | `https://www.daraz.com` |
| `site_Keells` | `https://www.keells.com` |
| `site_Temu` | `https://www.temu.com` |
| `site_ikman_lk` | `https://ikman.lk` |
| `site_pinterest_com` | `https://www.pinterest.com` |
| `site_spaceylon_com` | `https://www.spaceylon.com` |
| `site_talas_lk` | `https://talas.lk` |
| `site_voguejewellers_com` | `https://www.voguejewellers.com` |
| `site_wishque_com` | `https://www.wishque.com` |

The default `ground-truth/` directory contains only three site annotation files used by
the standard extraction scorer: `site_ikman_lk`, `site_odel_lk`, and
`site_voguejewellers_com`. There are ten files under `ground-truth/modern/`, but the
default scorer does not automatically use that directory.

There were 24 JSON files in `outputs/` at the time of inspection. Several of the ten
modern-site artifacts had timestamps from the current date, but they were not generated
by the incomplete live run documented above. They should be treated as existing artifacts,
not as a clean reproducible benchmark run.

## 7. Track 1 — clause extraction scores

Command:

```powershell
cd module1-eval-kit\eval
node.exe G:\D\jj\backend\node_modules\tsx\dist\cli.mjs score-extraction.ts
```

Result: **3 sites scored**.

| Category | TP | FP | FN | TN | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|---:|
| data_collected | 3 | 0 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| purpose | 3 | 0 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| third_party_sharing | 3 | 0 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| user_rights | 2 | 1 | 0 | 0 | 0.667 | 1.000 | 0.800 |
| retention | 1 | 0 | 0 | 2 | 1.000 | 1.000 | 1.000 |
| security | 3 | 0 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| risks | 2 | 1 | 0 | 0 | 0.667 | 1.000 | 0.800 |
| **Macro average** | — | — | — | — | **0.905** | **1.000** | **0.943** |
| **Micro average** | — | — | — | — | **0.895** | **1.000** | **0.944** |

Aggregate matrix:

```text
TP = 17    FP = 2
FN = 0     TN = 2
```

The sample is small and has no negative examples for most categories, so the perfect
precision/recall values for those categories are not broadly representative.

The two false positives were in `user_rights` and `risks`.

## 8. Track 1 per-site matrix

The unified scorer produced this matrix from the same in-memory ground-truth/output
snapshot. `T` means true positive, `F` false positive, `N` false negative, and `_` true
negative.

| Site | data | purpose | sharing | rights | retention | security | risks |
|---|---|---|---|---|---|---|---|
| `site_ikman_lk` | T | T | T | T | _ | T | T |
| `site_odel_lk` | T | T | T | T | T | T | F |
| `site_voguejewellers_com` | T | T | T | F | _ | T | T |

## 9. Track 2 — tracker detection

The evaluation scripts describe tracker detection as network-request interception through
the Playwright crawler, combined with HTML/script matching against a curated tracker
signature map.

The documented artifact result is:

- Precision: **100%**.
- Recall: approximately **61.8%**.

The principal limitations identified by the evaluation kit are bot mitigation, lazy-loaded
trackers that require scrolling or interaction, and the finite curated signature list. A
tracker outside that list cannot be detected even if its request is observed.

This result is methodology output from the repository’s evaluation material; it was not
re-established by the incomplete fresh live run.

## 10. Track 3 — consistency finding

Command:

```powershell
node.exe G:\D\jj\backend\node_modules\tsx\dist\cli.mjs score-consistency.ts
```

Result from the current `outputs/` artifacts:

```text
TP = 0
FP = 0
FN = 8
TN = 2
Precision = 0.000
Recall = 0.000
F1 = 0.000
```

The eight false negatives were Amazon, Daraz, Keells, Pinterest, Spaceylon, Talas, Temu,
and Wishque. Ikman and Vogue Jewellers were true negatives.

This differs from the separate `score-matrices.ts` summary, which reports `TP=0, FP=0,
FN=0, TN=2`, because that script only counts the two sites for which its selected ground
truth files are present. The complete consistency script applies the ten-domain tracker
ground truth and exposes the missing policy annotations as negative/disclosure defaults.
This inconsistency in evaluator assumptions must be resolved before publishing a final
consistency benchmark.

## 11. Discovery and risk checks

The discovery check marked a crawl as a failure when at least six of seven privacy
categories were silent. Based on the existing artifacts:

- Clear/usable examples included `site_ikman_lk`, `site_Keells`,
  `site_voguejewellers_com`, and `site_odel_lk`.
- Several sites were marked as discovery failures, including Amazon, Booking, eBay,
  Etsy, Flipkart, Lazada, MyDeal, Myntra, Nykaa, Pinterest, Shopee, Spaceylon, Talas,
  and Wishque.

The risk-annotation helper could only read `site_ikman_lk` from the default ground-truth
directory. The other requested site files were absent there, so those entries reported
file-not-found rather than a risk judgment.

## 12. Problems found during testing

### A. Live scan dependency failure

The backend depends on PostgreSQL/Supabase for scan persistence. Intermittent database
connectivity prevents scan status and report data from being reliably stored or retrieved.

### B. AI quota exhaustion

The live worker reached the Groq daily token quota. This causes scan processing to fail or
remain pending when AI analysis is required.

### C. Stale/pending scan appearance

The UI can show `pending` with zero counters when a queued job cannot complete. The worker
is not the root cause in this run; the worker was blocked by downstream database/AI
dependencies. The UI should still receive and display a terminal `failed` state with a
human-readable reason and allow a new scan.

### D. Evaluation-data mismatch

The root ground-truth directory, `ground-truth/modern`, `score-extraction.ts`,
`score-consistency.ts`, and `score-matrices.ts` do not all use the same site set. This can
produce different totals from the same output directory.

### E. Evaluation script portability issue

Running `node.exe score-matrices.ts` directly failed because the TypeScript file uses
`__dirname` while being interpreted as an ES module. Running it through the repository’s
`tsx` executable succeeded.

### F. Bundle-size warning

The frontend build passes, but Vite reports a JavaScript chunk above 500 KB. Code splitting
or manual chunk configuration would improve initial-load performance.

## 13. Recommended fixes before a final benchmark

1. Restore and verify PostgreSQL/Supabase connectivity from the backend machine.
2. Replace or replenish the exhausted Groq quota, or configure a documented fallback AI
   provider for evaluation runs.
3. Make worker failures terminal: persist `FAILED`, `errorMessage`, and completion time;
   release the worker slot in a `finally` block; and let the next scan start immediately.
4. Add a backend endpoint or startup check that reports database, Redis, and AI-provider
   readiness separately.
5. Choose one canonical ground-truth directory and update every scorer to use the same
   ten-site manifest.
6. Add at least one true inconsistency case to the consistency ground truth so precision,
   recall, and F1 are meaningful.
7. Re-run the ten-site evaluator from a clean output directory and preserve its logs,
   timestamps, configuration, and exact dependency versions.
8. Consider frontend code splitting to address the Vite chunk warning.

## 14. Reproduction commands

From separate terminals:

```powershell
cd G:\D\jj\backend
npm.cmd install
npm.cmd run dev
```

```powershell
cd G:\D\jj\backend
npm.cmd run worker
```

```powershell
cd G:\D\jj\frontend
npm.cmd install
npm.cmd run dev
```

Then open `http://localhost:5174`.

Evaluation commands:

```powershell
cd G:\D\jj\module1-eval-kit\eval
node.exe G:\D\jj\backend\node_modules\tsx\dist\cli.mjs run-extraction.ts --base http://localhost:3001
node.exe G:\D\jj\backend\node_modules\tsx\dist\cli.mjs score-extraction.ts
node.exe G:\D\jj\backend\node_modules\tsx\dist\cli.mjs score-consistency.ts
node.exe G:\D\jj\backend\node_modules\tsx\dist\cli.mjs score-matrices.ts
node.exe unified-score.js
node.exe verified-eval-report.cjs
node.exe check-discovery.cjs
node.exe check-risks.cjs
```

## 15. Final status

| Area | Status |
|---|---|
| Frontend TypeScript + production build | PASS |
| Backend TypeScript build | PASS |
| Backend unit tests | PASS — 14/14 |
| Frontend HTTP smoke check | PASS |
| Backend health/Redis smoke check | PASS at check time |
| Fresh ten-site live evaluation | BLOCKED — database and Groq quota |
| Default extraction artifact score | AVAILABLE — 3 sites |
| Consistency artifact score | AVAILABLE but evaluator coverage is inconsistent |
| Final production readiness | NOT YET VERIFIED |

## 16. Production-hardening changes applied after the baseline report

The following changes were implemented in the current workspace:

- Added `http://localhost:5174` to the backend’s default CORS allow-list, matching the
  Vite development frontend and preventing the original preflight failure.
- Changed scan failure ownership so `scanService` rethrows errors and the worker marks a
  scan `FAILED` only on the final BullMQ attempt. Retries no longer make the UI stop
  polling prematurely.
- Added terminal failure persistence including a bounded error message and
  `completedAt`, so failed scans do not remain indefinitely pending.
- Added queue-enqueue error handling. If Redis/BullMQ cannot accept a new job, the API
  returns HTTP 503 and persists a failed scan instead of leaving an orphaned `PENDING`
  record.
- Added `/ready`, a dependency-readiness endpoint checking PostgreSQL, Redis, and the
  presence of an AI provider key. It returns HTTP 503 when the service should not receive
  scan traffic.
- Added graceful shutdown cleanup for the worker queue, browser resources, Prisma, and
  both SIGTERM and SIGINT paths.
- Added a frontend polling circuit breaker. After five consecutive API failures, the UI
  stops showing an endless spinner and displays a terminal service-unavailable failure.

### Verification after hardening

- Frontend production build: **PASS**.
- Backend TypeScript build: **PASS**.
- Backend automated tests: **14 passed, 0 failed**.

These changes materially improve production behavior, but a production deployment still
requires a reachable managed database, Redis, valid AI credentials with sufficient quota,
HTTPS, secret management, authentication/rate limiting, and a clean ten-site benchmark.
The correct status is now **production-hardening in progress**, not a claim that external
infrastructure has been fully validated.
