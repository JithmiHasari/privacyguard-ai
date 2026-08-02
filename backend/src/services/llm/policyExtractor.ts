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
 * Split a single document's text into overlapping word windows.
 */
export function chunkText(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (words.length <= CHUNK_WORDS) return [text];

  const chunks: string[] = [];
  let start = 0;
  const step = CHUNK_WORDS - CHUNK_OVERLAP_WORDS;

  while (start < words.length) {
    const end = Math.min(start + CHUNK_WORDS, words.length);
    chunks.push(words.slice(start, end).join(' '));
    if (end >= words.length) break;
    start += step;
  }

  return chunks;
}

/**
 * Build chunks across all policy pages and apply the MAX_CHUNKS_PER_SCAN cap cleanly:
 * Pages are kept in priority order (privacy > data-processing > cookie > terms > other).
 * If a single page still produces more chunks than the remaining budget, its chunks are
 * sampled evenly across head, middle, and tail so both the start and end of an oversized
 * policy are analyzed.
 */
export function buildPolicyChunks(
  pages: Array<{ type: string; url: string; content: ExtractedContent }>,
  maxChunks: number = MAX_CHUNKS_PER_SCAN
): PolicyChunk[] {
  // Sort pages by page-type priority descending (stable)
  const sortedPages = [...pages].sort(
    (a, b) => pageTypePriority(b.type) - pageTypePriority(a.type)
  );

  const rawChunks: PolicyChunk[] = [];
  for (const p of sortedPages) {
    const fullText = buildPageText(p.content);
    if (!fullText.trim()) continue;

    const windows = chunkText(fullText);
    windows.forEach((text, idx) => {
      rawChunks.push({ url: p.url, type: p.type, chunkIndex: idx, text });
    });
  }

  if (rawChunks.length <= maxChunks) return rawChunks;

  // Capped path: group by page, take as many whole high-priority pages as fit,
  // then even-sample the page that exceeds the budget.
  const chunksByPage = new Map<string, PolicyChunk[]>();
  for (const chunk of rawChunks) {
    const list = chunksByPage.get(chunk.url) || [];
    list.push(chunk);
    chunksByPage.set(chunk.url, list);
  }

  const selected: PolicyChunk[] = [];

  for (const [, pageChunks] of chunksByPage) {
    const remainingBudget = maxChunks - selected.length;
    if (remainingBudget <= 0) break;

    if (pageChunks.length <= remainingBudget) {
      selected.push(...pageChunks);
    } else {
      // Even head-to-tail sampling of this page's chunks
      const step = (pageChunks.length - 1) / (remainingBudget - 1);
      for (let i = 0; i < remainingBudget; i++) {
        const index = Math.min(pageChunks.length - 1, Math.round(i * step));
        selected.push(pageChunks[index]);
      }
      break; // budget exhausted
    }
  }

  return selected;
}

// ─── Prompts ────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a strict, objective privacy policy analyst. Analyze the provided privacy-policy excerpt and extract structured disclosures for the 7 standard categories.

Return ONLY a JSON object matching this schema:
{
  "data_collected":      { "status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."] },
  "purpose":             { "status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."] },
  "third_party_sharing": { "status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."] },
  "user_rights":         { "status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."] },
  "retention":           { "status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."] },
  "security":            { "status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."] },
  "risks":               { "status": "disclosed|explicitly_denied|silent", "details": ["..."], "evidence_quotes": ["..."] }
}

RULES FOR STATUS:
1. "disclosed" — The excerpt explicitly describes collecting, using, sharing, storing, or securing data for this category.
2. "explicitly_denied" — The excerpt explicitly promises NOT to collect, share, or perform an action (e.g. "We do not sell your personal data", "No analytics trackers are used").
3. "silent" — The excerpt contains no mention, promise, or rule for this category.

RULES FOR EVIDENCE QUOTES:
- EVERY string in "evidence_quotes" MUST be a short, verbatim sentence or phrase extracted DIRECTLY from the provided text.
- NEVER paraphrase or invent evidence_quotes. If you cannot quote the text verbatim, leave "evidence_quotes" empty and set status to "silent".
- "details" should be 1-3 bullet points summarizing what was found.

FEW-SHOT EXAMPLES:

Example 1 — Clear disclosures & explicit denial:
TEXT: "We collect your email address and IP location to provide our chat service. We store account data for 30 days after cancellation. We never sell your personal data to third-party ad networks."
OUTPUT:
{
  "data_collected":      { "status": "disclosed", "details": ["Email address", "IP location"], "evidence_quotes": ["We collect your email address and IP location to provide our chat service."] },
  "purpose":             { "status": "disclosed", "details": ["To provide chat service"], "evidence_quotes": ["to provide our chat service."] },
  "third_party_sharing": { "status": "explicitly_denied", "details": ["No third-party ad network sales"], "evidence_quotes": ["We never sell your personal data to third-party ad networks."] },
  "user_rights":         { "status": "silent", "details": [], "evidence_quotes": [] },
  "retention":           { "status": "disclosed", "details": ["Stored 30 days after cancellation"], "evidence_quotes": ["We store account data for 30 days after cancellation."] },
  "security":            { "status": "silent", "details": [], "evidence_quotes": [] },
  "risks":               { "status": "silent", "details": [], "evidence_quotes": [] }
}

Example 2 — Silent excerpt:
TEXT: "Welcome to our website. Please read these terms carefully before navigating our pages."
OUTPUT:
{
  "data_collected":      { "status": "silent", "details": [], "evidence_quotes": [] },
  "purpose":             { "status": "silent", "details": [], "evidence_quotes": [] },
  "third_party_sharing": { "status": "silent", "details": [], "evidence_quotes": [] },
  "user_rights":         { "status": "silent", "details": [], "evidence_quotes": [] },
  "retention":           { "status": "silent", "details": [], "evidence_quotes": [] },
  "security":            { "status": "silent", "details": [], "evidence_quotes": [] },
  "risks":               { "status": "silent", "details": [], "evidence_quotes": [] }
}`;

// ─── Single Chunk Classification ────────────────────────────────────────────

function normalize(str: string): string {
  return str.toLowerCase().replace(/[\s\r\n\t]+/g, ' ').replace(/[^\w\s]/g, '').trim();
}

/**
 * Verifies every evidence_quote appears in the source text. If a quote is
 * missing (hallucinated), drops the quote and demotes the category to "silent".
 */
export function validateChunkEvidenceContract(
  extraction: ChunkExtraction,
  chunkTextContent: string
): ChunkExtraction {
  const normChunk = normalize(chunkTextContent);
  const cleaned = JSON.parse(JSON.stringify(extraction)) as ChunkExtraction;

  for (const key of CATEGORY_KEYS) {
    const sec = cleaned[key];
    if (sec.status === 'silent') continue;

    const validQuotes = (sec.evidence_quotes || []).filter((q) => {
      const nq = normalize(q);
      return nq.length >= 8 && normChunk.includes(nq);
    });

    if (validQuotes.length === 0) {
      // Demote to silent — no valid verbatim evidence
      sec.status = 'silent';
      sec.details = [];
      sec.evidence_quotes = [];
    } else {
      sec.evidence_quotes = validQuotes;
    }
  }

  return cleaned;
}

async function extractSingleChunkGroq(chunk: PolicyChunk): Promise<ChunkExtraction | null> {
  const client = getClient();
  if (!client) return null;

  const prompt = `EXCERPT FROM (${chunk.url}, chunk ${chunk.chunkIndex + 1}):\n\n${chunk.text}`;

  try {
    const completion = await client.chat.completions.create({
      model: config.GROQ_MODEL || 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
      temperature: 0.0,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) return null;

    const parsed = ChunkExtractionSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;

    // Retry once with schema-fix hint on Groq
    const retryCompletion = await client.chat.completions.create({
      model: config.GROQ_MODEL || 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
        { role: 'assistant', content: raw },
        { role: 'user', content: 'Your previous response did not match the JSON schema. Return valid JSON matching the exact schema.' },
      ],
      temperature: 0.0,
      response_format: { type: 'json_object' },
    });
    const retryRaw = retryCompletion.choices[0]?.message?.content;
    if (!retryRaw) return null;

    const retryParsed = ChunkExtractionSchema.safeParse(JSON.parse(retryRaw));
    return retryParsed.success ? retryParsed.data : null;
  } catch (error) {
    logger.warn(`Groq chunk extraction failed for ${chunk.url} [${chunk.chunkIndex}]: ${(error as Error).message}`);
    return null;
  }
}

async function extractSingleChunkGemini(chunk: PolicyChunk): Promise<ChunkExtraction | null> {
  const prompt = `${SYSTEM_PROMPT}\n\nEXCERPT FROM (${chunk.url}, chunk ${chunk.chunkIndex + 1}):\n\n${chunk.text}`;
  try {
    const raw = await callGemini(prompt);
    const parsed = ChunkExtractionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch (error) {
    logger.warn(`Gemini chunk extraction failed for ${chunk.url} [${chunk.chunkIndex}]: ${(error as Error).message}`);
    return null;
  }
}

export async function extractSingleChunk(chunk: PolicyChunk): Promise<ChunkExtraction | null> {
  // Groq primary → Gemini fallback
  let raw = await extractSingleChunkGroq(chunk);
  if (!raw) {
    raw = await extractSingleChunkGemini(chunk);
  }
  if (!raw) return null;

  // Enforce evidence contract against THIS chunk's source text
  return validateChunkEvidenceContract(raw, chunk.text);
}

// ─── Chunk Merger ───────────────────────────────────────────────────────────

/**
 * Merges chunk-level extractions into a single site-wide StructuredData.
 *
 * MERGE LOGIC FOR EACH CATEGORY:
 * 1. "disclosed" anywhere beats "explicitly_denied" or "silent" elsewhere.
 * 2. If disclosures exist AND explicit denials also exist across different chunks,
 *    status = "disclosed", details are merged, and an info flag is recorded so
 *    contradictions aren't silently erased.
 * 3. If no "disclosed" chunks exist, but at least one "explicitly_denied" chunk
 *    exists, status = "explicitly_denied".
 * 4. Otherwise status = "silent".
 */
export function mergeChunkExtractions(extractions: ChunkExtraction[]): StructuredData {
  const result: StructuredData = {
    data_collected:      { status: 'silent', details: [], evidence_quotes: [] },
    purpose:             { status: 'silent', details: [], evidence_quotes: [] },
    third_party_sharing: { status: 'silent', details: [], evidence_quotes: [] },
    user_rights:         { status: 'silent', details: [], evidence_quotes: [] },
    retention:           { status: 'silent', details: [], evidence_quotes: [] },
    security:            { status: 'silent', details: [], evidence_quotes: [] },
    risks:               { status: 'silent', details: [], evidence_quotes: [] },
  };

  for (const key of CATEGORY_KEYS) {
    const disclosedChunks = extractions.filter((e) => e[key]?.status === 'disclosed');
    const deniedChunks = extractions.filter((e) => e[key]?.status === 'explicitly_denied');

    if (disclosedChunks.length > 0) {
      const details = dedupeStrings(disclosedChunks.flatMap((c) => c[key].details));
      const quotes = dedupeStrings(disclosedChunks.flatMap((c) => c[key].evidence_quotes));

      if (deniedChunks.length > 0) {
        const denialQuotes = dedupeStrings(deniedChunks.flatMap((c) => c[key].evidence_quotes));
        details.push(
          `Note: Contradictory clauses detected across sections (${deniedChunks.length} denial mention(s): "${denialQuotes[0] || 'see policy'}")`
        );
      }

      result[key] = {
        status: 'disclosed',
        details,
        evidence_quotes: quotes,
      };
    } else if (deniedChunks.length > 0) {
      result[key] = {
        status: 'explicitly_denied',
        details: dedupeStrings(deniedChunks.flatMap((c) => c[key].details)),
        evidence_quotes: dedupeStrings(deniedChunks.flatMap((c) => c[key].evidence_quotes)),
      };
    } else {
      result[key] = { status: 'silent', details: [], evidence_quotes: [] };
    }
  }

  return result;
}

function dedupeStrings(arr: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const str of arr) {
    const norm = normalize(str);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(str.trim());
    }
  }
  return out;
}

// ─── Entry Point ─────────────────────────────────────────────────────────────

export interface StructuredExtractionResult {
  structuredData: StructuredData;
  source: 'llm' | 'deterministic_fallback';
  chunksProcessed: number;
  chunksSucceeded: number;
}

/**
 * Extracts structured data from discovered policy pages using chunked few-shot LLM inference.
 *
 * If every chunk fails across both providers (or if no API keys are present),
 * falls back cleanly to the provided `deterministicFallback` structuredData.
 */
export async function extractStructuredDataFromPolicy(
  pages: Array<{ type: string; url: string; content: ExtractedContent }>,
  deterministicFallback: StructuredData
): Promise<StructuredExtractionResult> {
  const chunks = buildPolicyChunks(pages);

  if (chunks.length === 0 || (!config.GROQ_API_KEY && !config.GEMINI_API_KEY)) {
    return {
      structuredData: deterministicFallback,
      source: 'deterministic_fallback',
      chunksProcessed: 0,
      chunksSucceeded: 0,
    };
  }

  logger.info(`Extracting structured policy data across ${chunks.length} chunk(s) (concurrency=${CHUNK_CONCURRENCY})...`);

  // Process chunks in small concurrent batches
  const successful: ChunkExtraction[] = [];
  const batches = chunkArray(chunks, CHUNK_CONCURRENCY);

  for (const batch of batches) {
    const results = await Promise.all(batch.map((c) => extractSingleChunk(c)));
    for (const r of results) {
      if (r) successful.push(r);
    }
  }

  if (successful.length === 0) {
    logger.warn('All LLM policy chunks failed or returned empty. Using deterministic fallback extraction.');
    return {
      structuredData: deterministicFallback,
      source: 'deterministic_fallback',
      chunksProcessed: chunks.length,
      chunksSucceeded: 0,
    };
  }

  logger.info(`LLM policy extraction complete: ${successful.length}/${chunks.length} chunk(s) succeeded.`);

  const merged = mergeChunkExtractions(successful);

  return {
    structuredData: merged,
    source: 'llm',
    chunksProcessed: chunks.length,
    chunksSucceeded: successful.length,
  };
}

// ─── Vitest Test Aliases ───────────────────────────────────────────────────

export const chunkPolicyContents = buildPolicyChunks;
export const enforceChunkEvidenceContract = validateChunkEvidenceContract;
export function mergeCategory(disclosed: PolicySection[], denied: PolicySection[]): PolicySection {
  const mockExtractions: ChunkExtraction[] = [
    ...disclosed.map((sec) => ({
      data_collected: sec,
      purpose: { status: 'silent' as const, details: [], evidence_quotes: [] },
      third_party_sharing: { status: 'silent' as const, details: [], evidence_quotes: [] },
      user_rights: { status: 'silent' as const, details: [], evidence_quotes: [] },
      retention: { status: 'silent' as const, details: [], evidence_quotes: [] },
      security: { status: 'silent' as const, details: [], evidence_quotes: [] },
      risks: { status: 'silent' as const, details: [], evidence_quotes: [] },
    })),
    ...denied.map((sec) => ({
      data_collected: sec,
      purpose: { status: 'silent' as const, details: [], evidence_quotes: [] },
      third_party_sharing: { status: 'silent' as const, details: [], evidence_quotes: [] },
      user_rights: { status: 'silent' as const, details: [], evidence_quotes: [] },
      retention: { status: 'silent' as const, details: [], evidence_quotes: [] },
      security: { status: 'silent' as const, details: [], evidence_quotes: [] },
      risks: { status: 'silent' as const, details: [], evidence_quotes: [] },
    })),
  ];
  return mergeChunkExtractions(mockExtractions).data_collected;
}

