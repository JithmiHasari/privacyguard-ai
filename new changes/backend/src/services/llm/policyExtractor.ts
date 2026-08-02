/**
 * policyExtractor.ts — Chunked, few-shot LLM-based structured privacy-policy extraction.
 *
 * Replaces the previous "single giant prompt over a truncated 800-word excerpt"
 * approach with a document-aware pipeline:
 *
 *   1. Chunk each discovered policy page into overlapping word windows so long
 *      policies aren't silently truncated (retention/user-rights clauses often
 *      live near the end of a document and were being cut off before).
 *   2. Classify each of the 7 structured-data categories PER CHUNK using a
 *      few-shot prompt (Groq primary, self-correcting retry on schema failure,
 *      Gemini fallback per chunk).
 *   3. Enforce an evidence contract per chunk: every evidence_quote must appear
 *      verbatim (normalized) in that chunk's own source text, or the section is
 *      demoted to "silent". This is what actually guards against hallucinated
 *      disclosures — it matters more than the regex layer.
 *   4. Merge chunk-level results into one StructuredData per site. A real
 *      disclosure found anywhere in the document wins over a denial found
 *      elsewhere (contradictions are preserved as evidence rather than
 *      silently dropped).
 *   5. If every chunk fails across both providers, the caller falls back to
 *      the deterministic regex/keyword extractor (policyAnalyzer.ts) — never
 *      to a crude heuristic stub — so the pipeline always produces a result.
 */

import Groq from 'groq-sdk';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { chunkArray } from '../../utils/helpers.js';
import { callGemini } from './llmAnalyzer.js';
import type { ExtractedContent, StructuredData, PolicySection } from '../../types/index.js';

// ─── Schema ─────────────────────────────────────────────────────────────────

const PolicySectionSchema = z.object({
  status: z.enum(['disclosed', 'explicitly_denied', 'silent']),
  details: z.array(z.string()).default([]),
  evidence_quotes: z.array(z.string()).default([]),
});

const ChunkExtractionSchema = z.object({
  data_collected: PolicySectionSchema,
  purpose: PolicySectionSchema,
  third_party_sharing: PolicySectionSchema,
  user_rights: PolicySectionSchema,
  retention: PolicySectionSchema,
  security: PolicySectionSchema,
  risks: PolicySectionSchema,
});

type ChunkExtraction = z.infer<typeof ChunkExtractionSchema>;
const CATEGORY_KEYS = [
  'data_collected', 'purpose', 'third_party_sharing',
  'user_rights', 'retention', 'security', 'risks',
] as const;

// ─── Groq client ────────────────────────────────────────────────────────────

let groqClient: Groq | null = null;
function getClient(): Groq | null {
  if (!config.GROQ_API_KEY) return null;
  if (!groqClient) groqClient = new Groq({ apiKey: config.GROQ_API_KEY });
  return groqClient;
}

// ─── Chunking ───────────────────────────────────────────────────────────────

const CHUNK_WORDS = 900;
const CHUNK_OVERLAP_WORDS = 120;
const CHUNK_CONCURRENCY = 3;
const MAX_CHUNKS_PER_SCAN = 12; // safety cap so one huge policy can't blow the scan budget

export interface PolicyChunk {
  url: string;
  type: string;
  chunkIndex: number;
  text: string;
}

function buildPageText(content: ExtractedContent): string {
  return [content.title, ...content.headings, ...content.paragraphs].filter(Boolean).join('\n');
}

/** Higher priority pages are kept first, and are the last to be trimmed, when the cap is hit. */
const PAGE_TYPE_PRIORITY: Array<{ match: RegExp; priority: number }> = [
  { match: /privacy/i, priority: 100 },
  { match: /data[_-]?process/i, priority: 95 },
  { match: /cookie/i, priority: 70 },
  { match: /terms/i, priority: 50 },
];

function pageTypePriority(type: string): number {
  for (const { match, priority } of PAGE_TYPE_PRIORITY) {
    if (match.test(type)) return priority;
  }
  return 30; // unknown page types last
}

/**
 * Picks `n` evenly-spaced items from `items`, always including the first and
 * last (when n >= 2). Used instead of a plain slice so that when a single
 * page's chunks must be trimmed to fit the budget, the document's opening
 * AND closing sections are both represented — privacy policies frequently
 * put retention/user-rights clauses near the end, which a head-only slice
 * would have discarded entirely.
 */
function sampleEvenly<T>(items: T[], n: number): T[] {
  if (n <= 0) return [];
  if (n >= items.length) return items;
  if (n === 1) return [items[0]];

  const result: T[] = [];
  const seenIdx = new Set<number>();
  const step = (items.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) {
    let idx = Math.round(i * step);
    while (seenIdx.has(idx) && idx < items.length - 1) idx++;
    seenIdx.add(idx);
    result.push(items[idx]);
  }
  return result;
}

/**
 * Splits each policy page into overlapping word-count windows. Overlap keeps
 * a clause that straddles a chunk boundary readable in at least one full
 * chunk, mirroring the overlap approach already used for chunking in the
 * translation module.
 *
 * If the total chunk count exceeds the per-scan safety cap, pages are kept
 * in priority order (privacy policy > data-processing > cookie policy >
 * terms > other) rather than truncated in raw document order, and any page
 * that still doesn't fully fit is sampled evenly across its own chunks so
 * both the start and end of that page are represented.
 */
export function chunkPolicyContents(
  policyContents: Array<{ type: string; url: string; content: ExtractedContent }>
): PolicyChunk[] {
  const perPage: Array<{ priority: number; chunks: PolicyChunk[] }> = [];

  for (const page of policyContents) {
    const words = buildPageText(page.content).split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    const pageChunks: PolicyChunk[] = [];
    let start = 0;
    let idx = 0;
    while (start < words.length) {
      const end = Math.min(words.length, start + CHUNK_WORDS);
      pageChunks.push({
        url: page.url,
        type: page.type,
        chunkIndex: idx,
        text: words.slice(start, end).join(' '),
      });
      if (end === words.length) break;
      start = end - CHUNK_OVERLAP_WORDS;
      idx += 1;
    }
    perPage.push({ priority: pageTypePriority(page.type), chunks: pageChunks });
  }

  perPage.sort((a, b) => b.priority - a.priority);
  const totalChunks = perPage.reduce((sum, p) => sum + p.chunks.length, 0);

  if (totalChunks <= MAX_CHUNKS_PER_SCAN) {
    return perPage.flatMap((p) => p.chunks);
  }

  logger.warn(
    { totalChunks, cappedAt: MAX_CHUNKS_PER_SCAN },
    'Policy text produced more chunks than the per-scan cap; keeping higher-priority pages (privacy > data-processing > cookie > terms) and sampling evenly within any page that still needs trimming'
  );

  const selected: PolicyChunk[] = [];
  let budget = MAX_CHUNKS_PER_SCAN;
  for (const page of perPage) {
    if (budget <= 0) break;
    if (page.chunks.length <= budget) {
      selected.push(...page.chunks);
      budget -= page.chunks.length;
    } else {
      selected.push(...sampleEvenly(page.chunks, budget));
      budget = 0;
    }
  }
  return selected;
}

// ─── Few-shot prompt ────────────────────────────────────────────────────────

const CHUNK_EXTRACTION_PROMPT = `You are extracting structured privacy-policy facts from a SINGLE CHUNK of a longer privacy policy document. You are NOT scoring risk and NOT writing findings — only classifying and quoting what THIS chunk actually says.

For each of these 7 categories, decide a status using ONLY evidence present in this chunk:
- "disclosed": the chunk states or describes something in this category.
- "explicitly_denied": the chunk explicitly states the practice does NOT happen (e.g. "we do not sell your data").
- "silent": the chunk contains no discussion of this category at all.

Categories: data_collected, purpose, third_party_sharing, user_rights, retention, security, risks

CRITICAL RULES:
1. Every evidence_quote MUST be copied VERBATIM from the chunk text — do not paraphrase, do not invent quotes, do not pull from outside knowledge.
2. If you cannot find a verbatim quote in the chunk supporting a category, its status MUST be "silent".
3. Read full sentences, not just keywords — a sentence containing "third parties" inside a denial ("we do not share with third parties") is explicitly_denied, not disclosed.
4. Return ONLY valid JSON matching the schema below. No markdown, no commentary.

--- WORKED EXAMPLE ---
Chunk:
"Information We Collect: We collect your name, email address, and IP address when you create an account. We do not sell your personal data to third parties under any circumstances. Users may request deletion of their data at any time by contacting support@example.com."

Correct output:
{
  "data_collected": { "status": "disclosed", "details": ["name", "email address", "IP address"], "evidence_quotes": ["We collect your name, email address, and IP address when you create an account."] },
  "purpose": { "status": "silent", "details": [], "evidence_quotes": [] },
  "third_party_sharing": { "status": "explicitly_denied", "details": [], "evidence_quotes": ["We do not sell your personal data to third parties under any circumstances."] },
  "user_rights": { "status": "disclosed", "details": ["right to deletion"], "evidence_quotes": ["Users may request deletion of their data at any time by contacting support@example.com."] },
  "retention": { "status": "silent", "details": [], "evidence_quotes": [] },
  "security": { "status": "silent", "details": [], "evidence_quotes": [] },
  "risks": { "status": "silent", "details": [], "evidence_quotes": [] }
}

Note: "third_party_sharing" is explicitly_denied even though it contains the phrase "third parties", because the sentence denies the practice — read the whole clause. "purpose", "retention", and "security" are silent because this chunk never mentions them, even though it's clearly part of a privacy policy.
--- END EXAMPLE ---

Respond with ONLY a JSON object matching exactly this schema:
{
  "data_collected": {"status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."]},
  "purpose": {"status": "...", "details": [], "evidence_quotes": []},
  "third_party_sharing": {"status": "...", "details": [], "evidence_quotes": []},
  "user_rights": {"status": "...", "details": [], "evidence_quotes": []},
  "retention": {"status": "...", "details": [], "evidence_quotes": []},
  "security": {"status": "...", "details": [], "evidence_quotes": []},
  "risks": {"status": "...", "details": [], "evidence_quotes": []}
}

Now classify this chunk:
---
`;

function parseChunkResponse(text: string): ChunkExtraction | null {
  const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    const validated = ChunkExtractionSchema.safeParse(parsed);
    if (validated.success) return validated.data;
    logger.warn({ error: validated.error.format() }, '[policyExtractor] chunk JSON failed schema validation');
    return null;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      const validated = ChunkExtractionSchema.safeParse(parsed);
      return validated.success ? validated.data : null;
    } catch {
      return null;
    }
  }
}

/** Normalizes whitespace/casing so quote matching is robust to minor formatting drift. */
function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Per-chunk evidence contract: any category whose evidence_quotes don't
 * actually appear (as a normalized prefix match) in THIS chunk's own text
 * gets demoted to silent. Checking against the chunk it was extracted from
 * (rather than the whole document) keeps the check tight and avoids a quote
 * from one page accidentally validating a claim about another.
 */
export function enforceChunkEvidenceContract(extraction: ChunkExtraction, chunkText: string): ChunkExtraction {
  const normalizedChunk = normalize(chunkText);

  for (const key of CATEGORY_KEYS) {
    const section = extraction[key];
    if (section.status === 'silent') continue;

    const hasRealQuote = section.evidence_quotes.some((q) => {
      if (!q) return false;
      const prefix = normalize(q).slice(0, 100);
      return prefix.length > 0 && normalizedChunk.includes(prefix);
    });

    if (!hasRealQuote) {
      logger.info(
        { key, statusBefore: section.status, quotes: section.evidence_quotes },
        '[policyExtractor] demoting chunk section — evidence quote not found verbatim in chunk'
      );
      section.status = 'silent';
      section.details = [];
      section.evidence_quotes = [];
    }
  }

  return extraction;
}

// ─── Per-chunk extraction with provider fallback + self-correcting retry ────

async function extractChunkViaGroq(chunk: PolicyChunk): Promise<ChunkExtraction | null> {
  const client = getClient();
  if (!client) return null;

  const maxAttempts = 2;
  let messages: any[] = [
    { role: 'system', content: 'You are a precise, literal privacy-policy clause extractor. You never invent facts not present in the given text.' },
    { role: 'user', content: CHUNK_EXTRACTION_PROMPT + chunk.text },
  ];
  let lastResponse = '';
  let lastError = '';

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const currentMessages = attempt === 0 ? messages : [
        ...messages,
        { role: 'assistant', content: lastResponse },
        { role: 'user', content: `Your previous response failed validation. Errors:\n${lastError}\n\nReturn the corrected, complete JSON matching the schema precisely. Return ONLY valid JSON.` },
      ];

      const completion = await client.chat.completions.create({
        model: config.GROQ_ANALYSIS_MODEL,
        messages: currentMessages,
        temperature: 0,
        max_tokens: 1200,
        response_format: { type: 'json_object' },
      });

      const responseText = completion.choices[0]?.message?.content || '';
      lastResponse = responseText;
      const parsed = parseChunkResponse(responseText);
      if (parsed) return parsed;

      lastError = 'JSON did not match the required schema.';
    } catch (err: any) {
      logger.warn({ err, attempt: attempt + 1, url: chunk.url, chunkIndex: chunk.chunkIndex }, '[policyExtractor] Groq chunk attempt failed');
      lastError = err?.message || 'Unknown request error.';
    }
  }
  return null;
}

async function extractChunkViaGemini(chunk: PolicyChunk): Promise<ChunkExtraction | null> {
  const response = await callGemini([
    { role: 'user', parts: [{ text: CHUNK_EXTRACTION_PROMPT + chunk.text }] },
  ]);
  if (!response) return null;
  return parseChunkResponse(response);
}

async function extractChunk(chunk: PolicyChunk): Promise<ChunkExtraction | null> {
  let result = await extractChunkViaGroq(chunk);
  if (!result) {
    logger.warn({ url: chunk.url, chunkIndex: chunk.chunkIndex }, '[policyExtractor] Groq failed for chunk, trying Gemini fallback');
    result = await extractChunkViaGemini(chunk);
  }
  if (!result) return null;
  return enforceChunkEvidenceContract(result, chunk.text);
}

// ─── Merge across chunks ────────────────────────────────────────────────────

function emptySection(): PolicySection {
  return { status: 'silent', details: [], evidence_quotes: [] };
}

function dedupe(items: string[], cap: number): string[] {
  return [...new Set(items.filter(Boolean))].slice(0, cap);
}

/**
 * Merges one category's results across all successfully-extracted chunks.
 * A genuine disclosure found anywhere in the document outranks a denial
 * found elsewhere — but the denial evidence is kept and surfaced as a
 * flagged contradiction rather than silently discarded, since a policy
 * contradicting itself between sections is itself useful risk signal.
 */
export function mergeCategory(perChunkSections: PolicySection[]): PolicySection {
  const disclosed = perChunkSections.filter((s) => s.status === 'disclosed');
  const denied = perChunkSections.filter((s) => s.status === 'explicitly_denied');

  if (disclosed.length === 0 && denied.length === 0) {
    return emptySection();
  }

  if (disclosed.length > 0) {
    const details = dedupe(disclosed.flatMap((s) => s.details), 10);
    const evidence = dedupe(disclosed.flatMap((s) => s.evidence_quotes), 6);

    if (denied.length > 0) {
      // Self-contradiction within the document: flag it rather than pick silently.
      const denialEvidence = dedupe(denied.flatMap((s) => s.evidence_quotes), 2);
      return {
        status: 'disclosed',
        details: ['⚠ contradicts a denial found elsewhere in the policy', ...details].slice(0, 11),
        evidence_quotes: [...evidence, ...denialEvidence.map((q) => `[denial elsewhere] ${q}`)].slice(0, 8),
      };
    }

    return { status: 'disclosed', details, evidence_quotes: evidence };
  }

  // Only denials found, no disclosure anywhere.
  return {
    status: 'explicitly_denied',
    details: [],
    evidence_quotes: dedupe(denied.flatMap((s) => s.evidence_quotes), 4),
  };
}

function mergeChunkExtractions(extractions: ChunkExtraction[]): StructuredData {
  const merged = {} as StructuredData;
  for (const key of CATEGORY_KEYS) {
    merged[key] = mergeCategory(extractions.map((e) => e[key]));
  }
  return merged;
}

// ─── Public entry point ─────────────────────────────────────────────────────

export interface ExtractionResult {
  structuredData: StructuredData;
  source: 'llm' | 'deterministic_fallback';
  chunksTotal: number;
  chunksSucceeded: number;
}

/**
 * Chunked, few-shot LLM extraction of the 7 structured-data categories.
 * Returns `source: 'deterministic_fallback'` and the caller's supplied
 * fallback StructuredData if every chunk fails on both providers (e.g. no
 * API key configured, or both providers down) — the deterministic
 * regex/keyword extractor (policyAnalyzer.ts) is the correct fallback here,
 * not a cruder heuristic, since it already reads the actual policy text.
 */
export async function extractStructuredDataFromPolicy(
  policyContents: Array<{ type: string; url: string; content: ExtractedContent }>,
  deterministicFallback: StructuredData
): Promise<ExtractionResult> {
  const chunks = chunkPolicyContents(policyContents);

  if (chunks.length === 0 || (!config.GROQ_API_KEY && !config.GEMINI_API_KEY)) {
    return {
      structuredData: deterministicFallback,
      source: 'deterministic_fallback',
      chunksTotal: chunks.length,
      chunksSucceeded: 0,
    };
  }

  const batches = chunkArray(chunks, CHUNK_CONCURRENCY);
  const results: ChunkExtraction[] = [];

  for (const batch of batches) {
    const settled = await Promise.all(batch.map((c) => extractChunk(c)));
    for (const r of settled) {
      if (r) results.push(r);
    }
  }

  if (results.length === 0) {
    logger.warn({ chunksTotal: chunks.length }, '[policyExtractor] all chunks failed on both providers, using deterministic fallback');
    return {
      structuredData: deterministicFallback,
      source: 'deterministic_fallback',
      chunksTotal: chunks.length,
      chunksSucceeded: 0,
    };
  }

  return {
    structuredData: mergeChunkExtractions(results),
    source: 'llm',
    chunksTotal: chunks.length,
    chunksSucceeded: results.length,
  };
}
