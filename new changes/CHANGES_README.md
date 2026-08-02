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
