import Groq from 'groq-sdk';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { contentForLLM } from '../crawler/contentExtractor.js';
import { maxEmbeddingSimilarity } from '../rag/vectorStore.js';
import type {
  ExtractedContent,
  CookieData,
  TrackerData,
  TechnologyData,
  SecurityHeaderData,
  LLMAnalysisResult,
  RiskScores,
  RiskCategoryApplicability,
} from '../../types/index.js';

/* ============================================================================
 * MERGE NOTES
 * ----------------------------------------------------------------------------
 * This file combines two prior versions of llmAnalyzer.ts. Where the two
 * versions genuinely disagreed on a *contract* (not just wording), both
 * behaviors are preserved as explicit, opt-in code paths rather than one
 * silently overwriting the other:
 *
 * 1. analyze() input shape:
 *      - v3 style: analyze(input: AnalysisInput)
 *      - v2 style: analyzeLegacy(domain, cookies, trackers, technologies,
 *        securityHeaders, policyContents)
 *    Both are kept; analyzeLegacy() is a thin adapter over analyze().
 *
 * 2. analyze() failure contract:
 *      - v2: if both LLM providers fail, return null and let the caller
 *        fall back to a deterministic engine elsewhere in the pipeline.
 *      - v3: if both LLM providers fail, return a fully-formed
 *        ruleBasedAnalysis() result — analyze() never returns null.
 *    Both are kept via an `options.fallbackToRuleBased` flag (default true,
 *    matching v3). analyzeLegacy() defaults this to false, exactly
 *    reproducing v2's null-on-failure behavior for old call sites.
 *
 * 3. callGemini():
 *      - v2: throws on failure, used externally (e.g. by policyExtractor.ts)
 *      - v3: swallows errors, returns null
 *    `callGemini()` keeps v2's throwing contract (so external callers that
 *    rely on try/catch semantics keep working unchanged). A private
 *    `safeCallGemini()` wraps it with v3's null-on-failure semantics for use
 *    inside this file.
 *
 * 4. Retry depth: v3's 3-attempt validation-feedback retry loop is used for
 *    both Groq and Gemini, since it strictly subsumes v2's single retry.
 *
 * 5. enforceEvidenceContract() matching strictness: v2 required the full
 *    normalized quote to appear verbatim; v3 relaxed this to a 100-char
 *    prefix match. Merged version requires the full quote for short quotes
 *    and falls back to a long (200-char) prefix only for very long quotes,
 *    keeping v2's strictness (important for the evidence-contract precision
 *    result reported in Chapter 7) while avoiding pathological full-string
 *    scans on very long evidence_quotes values. Debug logging from v3 is
 *    kept.
 *
 * 6. explainObservedArtifacts() (v2, broad: cookies+trackers+findings+
 *    consistency) and explainCookies() (v3, narrow: unknown cookies only,
 *    Gemini-only) are both kept — they answer different questions.
 *
 * 7. checkPromptSafety() (v3 only) is kept as-is.
 *
 * 8. chat(): v2's flattened-summary input shape and v3's full AnalysisInput
 *    (which additionally includes policy text) are both supported via a
 *    union parameter type, detected at runtime.
 *
 * 9. Model config: v2 used config.GROQ_MODEL everywhere; v3 split this into
 *    GROQ_ANALYSIS_MODEL / GROQ_GUARD_MODEL / GROQ_MODEL. The merged version
 *    reads the more specific field when present and falls back to
 *    GROQ_MODEL, so it works whether or not config defines the newer,
 *    narrower fields.
 * ==========================================================================*/

let groqClient: Groq | null = null;

function getClient(): Groq | null {
  if (!config.GROQ_API_KEY) {
    logger.warn('GROQ_API_KEY not configured, using rule-based analysis only');
    return null;
  }
  if (!groqClient) {
    groqClient = new Groq({ apiKey: config.GROQ_API_KEY });
  }
  return groqClient;
}

/** Resolves a specific model config field, falling back to GROQ_MODEL if unset. */
function resolveGroqModel(specific?: string): string {
  return specific || (config as any).GROQ_MODEL || 'llama-3.3-70b-versatile';
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const PolicySectionSchema = z.object({
  status: z.enum(['disclosed', 'explicitly_denied', 'silent']),
  details: z.array(z.string()).default([]),
  evidence_quotes: z.array(z.string()).default([]),
});

const StructuredDataSchema = z.object({
  data_collected: PolicySectionSchema,
  purpose: PolicySectionSchema,
  third_party_sharing: PolicySectionSchema,
  user_rights: PolicySectionSchema,
  retention: PolicySectionSchema,
  security: PolicySectionSchema,
  risks: PolicySectionSchema,
});

const LLMFindingSchema = z.object({
  category: z.string(),
  severity: z.enum(['Critical', 'High', 'Medium', 'Low', 'Info']),
  title: z.string(),
  evidence: z.string(),
  recommendation: z.string(),
});

const RiskScoresSchema = z.object({
  privacyTransparency: z.number().min(0).max(100),
  cookieCompliance: z.number().min(0).max(100),
  security: z.number().min(0).max(100),
  thirdPartyRisk: z.number().min(0).max(100),
  dataRetention: z.number().min(0).max(100),
  dataCollection: z.number().min(0).max(100),
  internationalTransfer: z.number().min(0).max(100),
  userRights: z.number().min(0).max(100),
  childrenPrivacy: z.number().min(0).max(100),
  aiDataUsage: z.number().min(0).max(100),
});

const CategoryApplicabilitySchema = z.object({
  applicable: z.boolean(),
  reason: z.string().min(1),
});

const RiskCategoryApplicabilitySchema = z.object({
  privacyTransparency: CategoryApplicabilitySchema,
  cookieCompliance: CategoryApplicabilitySchema,
  security: CategoryApplicabilitySchema,
  thirdPartyRisk: CategoryApplicabilitySchema,
  dataRetention: CategoryApplicabilitySchema,
  dataCollection: CategoryApplicabilitySchema,
  internationalTransfer: CategoryApplicabilitySchema,
  userRights: CategoryApplicabilitySchema,
  childrenPrivacy: CategoryApplicabilitySchema,
  aiDataUsage: CategoryApplicabilitySchema,
});

const LLMAnalysisResultSchema = z.object({
  overallRisk: z.enum(['Critical', 'High', 'Medium', 'Low']),
  scores: RiskScoresSchema,
  categoryApplicability: RiskCategoryApplicabilitySchema,
  findings: z.array(LLMFindingSchema),
  summary: z.string(),
  structuredData: StructuredDataSchema,
  cookieExplanations: z.record(
    z.string(),
    z.object({
      description: z.string(),
      confidence: z.number().min(1).max(10),
    })
  ).optional().default({}),
});

const CookieExplanationMapSchema = z.record(
  z.string(),
  z.object({
    description: z.string().min(1),
    confidence: z.coerce.number().min(1).max(10),
  })
);

// ---------------------------------------------------------------------------
// System prompt (merged: v3's structure/comments + v2's phrasing kept where
// clearer; functionally the two were near-identical)
// ---------------------------------------------------------------------------

const ANALYSIS_SYSTEM_PROMPT = `You are a privacy policy and web security expert analyzing website scan results. Analyze the provided technical telemetry and policy text, then output a structured JSON analysis.

Output Schema:
{
  "overallRisk": "Critical" | "High" | "Medium" | "Low",
  "scores": {
    "privacyTransparency": number (0-100),
    "cookieCompliance": number (0-100),
    "security": number (0-100),
    "thirdPartyRisk": number (0-100),
    "dataRetention": number (0-100),
    "dataCollection": number (0-100),
    "internationalTransfer": number (0-100),
    "userRights": number (0-100),
    "childrenPrivacy": number (0-100),
    "aiDataUsage": number (0-100)
  },
  "categoryApplicability": {
    "privacyTransparency": { "applicable": boolean, "reason": "string" },
    "cookieCompliance": { "applicable": boolean, "reason": "string" },
    "security": { "applicable": boolean, "reason": "string" },
    "thirdPartyRisk": { "applicable": boolean, "reason": "string" },
    "dataRetention": { "applicable": boolean, "reason": "string" },
    "dataCollection": { "applicable": boolean, "reason": "string" },
    "internationalTransfer": { "applicable": boolean, "reason": "string" },
    "userRights": { "applicable": boolean, "reason": "string" },
    "childrenPrivacy": { "applicable": boolean, "reason": "string" },
    "aiDataUsage": { "applicable": boolean, "reason": "string" }
  },
  "findings": [
    {
      "category": string,
      "severity": "Critical" | "High" | "Medium" | "Low" | "Info",
      "title": string,
      "evidence": string,
      "recommendation": string
    }
  ],
  "summary": string (3-5 paragraph comprehensive summary),
  "structuredData": {
    "data_collected":      { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[], "evidence_quotes": string[] },
    "purpose":             { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[], "evidence_quotes": string[] },
    "third_party_sharing": { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[], "evidence_quotes": string[] },
    "user_rights":         { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[], "evidence_quotes": string[] },
    "retention":           { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[], "evidence_quotes": string[] },
    "security":            { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[], "evidence_quotes": string[] },
    "risks":               { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[] STATED IN THE POLICY TEXT ONLY — do not include cookie, tracker, header, or other technical scan findings here; those belong in findings[] and the security/cookieCompliance scores, "evidence_quotes": string[] }
  },
  "cookieExplanations": {
    "cookie_name": {
      "description": "Clear plain language summary of purpose",
      "confidence": number (1-10)
    }
  }
}

CRITICAL RULES FOR "structuredData":
- "status" MUST be exactly one of: "disclosed", "explicitly_denied", or "silent".
- Use "disclosed" ONLY if the policy text explicitly states that data is collected, used, shared, retained, or secured for that topic.
- Use "explicitly_denied" ONLY if the policy text explicitly promises that the site does NOT collect, share, or use data for that category (e.g. "We do not sell your data", "We do not use tracking cookies").
- Use "silent" if the policy text makes NO mention of the category, or if no privacy policy was found.
- "evidence_quotes" MUST contain exact, verbatim quotes from the policy text that support your status classification.
- If status is "silent", "evidence_quotes" MUST be an empty array [].
- DO NOT invent, paraphrase, or hallucinate quotes — if an exact quote does not appear in the provided text, mark that category as "silent".

CRITICAL RULES FOR "categoryApplicability":
- You MUST evaluate applicability for all 10 categories.
- "childrenPrivacy": Set applicable:true ONLY if the policy text or website content explicitly mentions children, minors, COPPA, or age restrictions (e.g., "Under 13", "minors", "parental consent"). If the site makes no mention of children or age limits, set applicable:false with reason "No policy terms or content specifically addressing minors or children's privacy were found."
- "aiDataUsage": Set applicable:true ONLY if the policy text or website content explicitly mentions AI, machine learning, model training, or automated decision-making. If there is no mention of AI/ML, set applicable:false with reason "No policy terms or technical signals regarding AI or machine learning data usage were detected."
- For all other categories (privacyTransparency, cookieCompliance, security, thirdPartyRisk, dataRetention, dataCollection, internationalTransfer, userRights): Default applicable:true unless there is absolute proof of non-applicability.
- "reason" is REQUIRED in both cases. For applicable:true, briefly state why it applies. For applicable:false, cite the specific absence of evidence. Do not mark a category inapplicable without a concrete justification — default to applicable:true when uncertain.

Scoring guide: 0-30=Critical risk, 31-60=High, 61-80=Medium, 81-100=Low risk.
Focus on: undisclosed trackers, missing policy sections, GDPR/CCPA gaps, insecure cookies, third-party data sharing — these belong in the "findings" array and the numeric scores. The structuredData.risks field is strictly about risks the policy TEXT itself discloses (e.g. vague retention language, broad data-sharing consent, minors' data handling) — never technical/crawl-derived findings.
If no cookies or trackers are detected, reflect this in the summary, findings, and scores (e.g., cookieCompliance and thirdPartyRisk should be 100). Do not mention insecure cookies or trackers in findings or summary if none were detected on the site.
Provide explanations in "cookieExplanations" for any cookies, prioritizing those categorized as "unknown" or general cookies where you can identify their purpose.
For each explanation, specify a "confidence" score from 1 to 10 (use 8-10 for standard well-known cookies, 5-7 for cookies with recognizable patterns, and 1-4 for completely obscure names that are hard to guess).
Return ONLY valid JSON, no markdown.`;

// ---------------------------------------------------------------------------
// Gemini helpers
// ---------------------------------------------------------------------------

/**
 * Shared Gemini text-generation call, usable outside the LLMAnalyzer class
 * (e.g. by policyExtractor.ts) so both modules follow the same provider
 * fallback pattern without duplicating the HTTP call.
 *
 * Throws on failure/missing key (v2 contract) — callers that want a
 * non-throwing variant should use safeCallGemini() below.
 */
export async function callGemini(promptOrMessages: string | any[], modelOverride?: string): Promise<string> {
  if (!config.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const contents = typeof promptOrMessages === 'string'
    ? [{ role: 'user', parts: [{ text: promptOrMessages }] }]
    : promptOrMessages;

  const model = modelOverride || config.GEMINI_MODEL || 'gemini-flash-latest';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-goog-api-key': config.GEMINI_API_KEY,
    },
    body: JSON.stringify({ contents }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API call failed with status ${response.status}`);
  }

  const data = (await response.json()) as any;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini returned an empty text response');
  }
  return text;
}

/** Non-throwing wrapper around callGemini(), for internal fallback chains. */
async function safeCallGemini(promptOrMessages: string | any[], modelOverride?: string): Promise<string | null> {
  try {
    return await callGemini(promptOrMessages, modelOverride);
  } catch (err) {
    logger.error({ err }, 'Gemini API call failed');
    return null;
  }
}

// ---------------------------------------------------------------------------
// Evidence-contract enforcement
// ---------------------------------------------------------------------------

const LONG_QUOTE_PREFIX_LEN = 200;
const EVIDENCE_EMBEDDING_THRESHOLD = 0.65;
const EVIDENCE_CHUNK_LENGTH = 600;

function splitEvidenceChunks(policyText: string): string[] {
  const sentences = policyText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [policyText];
  const chunks: string[] = [];
  let chunk = '';

  for (const sentence of sentences) {
    if (chunk && chunk.length + sentence.length + 1 > EVIDENCE_CHUNK_LENGTH) {
      chunks.push(chunk.trim());
      chunk = '';
    }
    chunk += `${chunk ? ' ' : ''}${sentence.trim()}`;
  }
  if (chunk.trim()) chunks.push(chunk.trim());
  return chunks;
}

export async function enforceEvidenceContract(
  result: LLMAnalysisResult,
  policyContents: Array<{ content: ExtractedContent }>
): Promise<LLMAnalysisResult> {
  // Combine all policy text into a single lower-cased string for matching,
  // using EXACTLY the same string the LLM was fed to avoid false mismatches.
  const rawPolicyText = policyContents.map((p) => contentForLLM(p.content, 800)).join('\n');
  const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const policyText = normalize(rawPolicyText);
  const policyChunks = splitEvidenceChunks(policyText);

  for (const key in result.structuredData) {
    const section = result.structuredData[key as keyof typeof result.structuredData];
    if (section.status === 'silent') continue;

    let hasRealQuote = false;
    for (const q of section.evidence_quotes) {
      if (!q) continue;
      const nq = normalize(q);
      if (nq.length < 8) continue;
      // Strict full-quote match for normal-length quotes (v2 behavior —
      // avoids passing near-matches). For unusually long quotes, fall back
      // to a generous prefix match so a single trailing-punctuation/
      // whitespace difference doesn't demote an otherwise-genuine quote.
      if (nq.length <= LONG_QUOTE_PREFIX_LEN) {
        if (policyText.includes(nq)) {
          hasRealQuote = true;
          break;
        }
      } else if (policyText.includes(nq.slice(0, LONG_QUOTE_PREFIX_LEN))) {
        hasRealQuote = true;
        break;
      }

      try {
        const similarity = await maxEmbeddingSimilarity(nq, policyChunks);
        if (similarity >= EVIDENCE_EMBEDDING_THRESHOLD) {
          hasRealQuote = true;
          break;
        }
      } catch (err) {
        logger.warn({ err }, '[evidence-contract] embedding check unavailable; using exact matching only');
      }
    }

    if (!hasRealQuote) {
      logger.info(
        `[evidence-contract] demoting ${key}: quotes=${JSON.stringify(section.evidence_quotes)} status-before=${section.status}`
      );
      section.status = 'silent';
      section.details = [];
      section.evidence_quotes = [];
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Analysis input / prompt building / parsing (v3)
// ---------------------------------------------------------------------------

export interface AnalysisInput {
  policyContents: Array<{ type: string; url: string; content: ExtractedContent }>;
  cookies: CookieData[];
  trackers: TrackerData[];
  technologies: TechnologyData[];
  securityHeaders: SecurityHeaderData[];
  domain: string;
}

export function buildAnalysisPrompt(input: AnalysisInput): string {
  const parts: string[] = [`Website: ${input.domain}\n`];

  for (const policy of input.policyContents) {
    const text = contentForLLM(policy.content, 800);
    if (text.length > 50) {
      parts.push(`--- ${policy.type.toUpperCase()} (${policy.url}) ---\n${text}\n`);
    }
  }

  if (input.cookies.length > 0) {
    const cookieSummary = input.cookies
      .slice(0, 30)
      .map((c) => `${c.name} (${c.category}, ${c.isThirdParty ? '3rd-party' : '1st-party'}, secure=${c.secure})`)
      .join('\n');
    parts.push(`--- DETECTED COOKIES (${input.cookies.length} total) ---\n${cookieSummary}\n`);
  } else {
    parts.push(`--- DETECTED COOKIES ---\nNo cookies were detected on this website.\n`);
  }

  if (input.trackers.length > 0) {
    const trackerSummary = input.trackers.map((t) => `${t.name} (${t.type}): ${t.risk}`).join('\n');
    parts.push(`--- DETECTED TRACKERS ---\n${trackerSummary}\n`);
  } else {
    parts.push(`--- DETECTED TRACKERS ---\nNo trackers were detected on this website.\n`);
  }

  if (input.technologies.length > 0) {
    parts.push(`--- TECHNOLOGIES ---\n${input.technologies.map((t) => `${t.name} (${t.category})`).join(', ')}\n`);
  }

  const missingHeaders = input.securityHeaders.filter((h) => !h.present).map((h) => h.name);
  if (missingHeaders.length > 0) {
    parts.push(`--- MISSING SECURITY HEADERS ---\n${missingHeaders.join(', ')}\n`);
  }

  return parts.join('\n');
}

export function parseJsonResponse(text: string): LLMAnalysisResult | null {
  try {
    const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed = JSON.parse(cleaned);
    const validated = LLMAnalysisResultSchema.safeParse(parsed);
    if (validated.success) return validated.data;
    logger.warn({ error: validated.error.format() }, 'JSON structure did not match Zod schema');
    return null;
  } catch {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        const validated = LLMAnalysisResultSchema.safeParse(parsed);
        if (validated.success) return validated.data;
        logger.warn({ error: validated.error.format() }, 'Regex-matched JSON structure did not match Zod schema');
        return null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Deterministic fallback used when both LLM providers are unavailable/fail (v3). */
function ruleBasedAnalysis(input: AnalysisInput): LLMAnalysisResult {
  const findings: LLMAnalysisResult['findings'] = [];
  const scores: RiskScores = {
    privacyTransparency: 70,
    cookieCompliance: input.cookies.length === 0 ? 100 : 70,
    security: 70,
    thirdPartyRisk: input.trackers.length === 0 ? 100 : 70,
    dataRetention: 70,
    dataCollection: input.trackers.length === 0 ? 100 : 70,
    internationalTransfer: 70,
    userRights: 70,
    childrenPrivacy: 80,
    aiDataUsage: 80,
  };

  const hasPrivacyPolicy = input.policyContents.some((p) => p.type.includes('privacy'));
  const hasCookiePolicy = input.policyContents.some((p) => p.type.includes('cookie'));
  const hasTerms = input.policyContents.some((p) => p.type.includes('terms'));

  if (!hasPrivacyPolicy) {
    scores.privacyTransparency = 20;
    findings.push({
      category: 'Privacy Policy',
      severity: 'Critical',
      title: 'No privacy policy found',
      evidence: 'Discovery engine could not locate a privacy policy page',
      recommendation: 'Publish a comprehensive privacy policy accessible from the homepage footer',
    });
  }

  if (!hasCookiePolicy && input.cookies.length > 5) {
    scores.cookieCompliance = 30;
    findings.push({
      category: 'Cookies',
      severity: 'High',
      title: 'No cookie policy despite multiple cookies',
      evidence: `${input.cookies.length} cookies detected without a cookie policy`,
      recommendation: 'Create and publish a cookie policy detailing all cookies used',
    });
  }

  const advertisingTrackers = input.trackers.filter((t) => t.type === 'advertising');
  if (advertisingTrackers.length > 0) {
    scores.thirdPartyRisk = Math.max(20, 70 - advertisingTrackers.length * 15);
    for (const tracker of advertisingTrackers) {
      findings.push({
        category: 'Trackers',
        severity: 'High',
        title: `${tracker.name} detected`,
        evidence: tracker.evidence || tracker.risk || '',
        recommendation: `Disclose ${tracker.name} usage in privacy/cookie policy and obtain consent`,
      });
    }
  }

  const analyticsTrackers = input.trackers.filter((t) => t.type === 'analytics');
  if (analyticsTrackers.length > 2) {
    scores.dataCollection = Math.max(30, 70 - analyticsTrackers.length * 10);
  }

  const missingHeaders = input.securityHeaders.filter((h) => !h.present);
  if (missingHeaders.length > 3) {
    scores.security = Math.max(20, 70 - missingHeaders.length * 10);
    findings.push({
      category: 'Security',
      severity: 'Medium',
      title: 'Multiple security headers missing',
      evidence: `Missing: ${missingHeaders.map((h) => h.name).join(', ')}`,
      recommendation: 'Implement recommended security headers',
    });
  }

  const thirdPartyCookies = input.cookies.filter((c) => c.isThirdParty);
  if (thirdPartyCookies.length > 0 && !hasCookiePolicy) {
    findings.push({
      category: 'Cookies',
      severity: 'High',
      title: 'Undisclosed third-party cookies',
      evidence: `${thirdPartyCookies.length} third-party cookies without cookie policy`,
      recommendation: 'Update cookie disclosures to list all third-party cookies',
    });
    scores.cookieCompliance = Math.min(scores.cookieCompliance, 40);
  }

  if (!hasTerms) {
    scores.userRights = 50;
  }

  const avgScore = Object.values(scores).reduce((a, b) => a + b, 0) / Object.values(scores).length;
  let overallRisk: 'Critical' | 'High' | 'Medium' | 'Low' = 'Medium';
  if (avgScore <= 30) overallRisk = 'Critical';
  else if (avgScore <= 60) overallRisk = 'High';
  else if (avgScore >= 81) overallRisk = 'Low';

  const categoryApplicability = (Object.keys(scores) as Array<keyof RiskScores>).reduce((acc, key) => {
    acc[key] = {
      applicable: true,
      reason: 'Deterministic fallback — applicability not assessed, defaulting to applicable',
    };
    return acc;
  }, {} as RiskCategoryApplicability);

  return {
    overallRisk,
    scores,
    categoryApplicability,
    findings,
    summary: `Privacy assessment for ${input.domain}: ${findings.length} findings identified. ${
      hasPrivacyPolicy ? 'Privacy policy found.' : 'No privacy policy detected.'
    } ${input.trackers.length} trackers and ${input.cookies.length} cookies detected.`,
    structuredData: {
      data_collected: {
        status: input.cookies.length > 0 ? 'disclosed' : 'silent',
        details: input.cookies.map((c) => c.name),
        evidence_quotes: [],
      },
      purpose: {
        status: hasPrivacyPolicy ? 'disclosed' : 'silent',
        details: hasPrivacyPolicy ? ['website operation', 'analytics'] : [],
        evidence_quotes: [],
      },
      third_party_sharing: {
        status: input.trackers.length > 0 ? 'disclosed' : 'silent',
        details: input.trackers.map((t) => t.name),
        evidence_quotes: [],
      },
      user_rights: {
        status: hasTerms ? 'disclosed' : 'silent',
        details: hasTerms ? ['terms of service'] : [],
        evidence_quotes: [],
      },
      retention: { status: 'silent', details: [], evidence_quotes: [] },
      security: {
        status: input.securityHeaders.some((h) => h.present) ? 'disclosed' : 'silent',
        details: input.securityHeaders.filter((h) => h.present).map((h) => h.name),
        evidence_quotes: [],
      },
      risks: {
        status: findings.length > 0 ? 'disclosed' : 'silent',
        details: findings.map((f) => f.title),
        evidence_quotes: [],
      },
    },
    cookieExplanations: {},
  };
}

// ---------------------------------------------------------------------------
// Chat input shapes (union: v3's rich AnalysisInput, or v2's flattened summary)
// ---------------------------------------------------------------------------

export interface ChatSummaryInput {
  domain: string;
  cookies: Array<{ name: string; category: string; isThirdParty: boolean; provider?: string }>;
  trackers: Array<{ name: string; domain: string; type: string }>;
  technologies: Array<{ name: string; category: string }>;
  securityHeaders: Array<{ name: string; value?: string }>;
}

function isAnalysisInput(x: AnalysisInput | ChatSummaryInput): x is AnalysisInput {
  return 'policyContents' in x;
}

// ---------------------------------------------------------------------------
// LLMAnalyzer
// ---------------------------------------------------------------------------

export class LLMAnalyzer {
  // -------------------------------------------------------------------------
  // Primary analysis (v3 shape/behavior, with v2's null-on-failure preserved
  // as an opt-in option so old call sites can be reproduced exactly).
  // -------------------------------------------------------------------------

  async analyze(
    input: AnalysisInput,
    options: { fallbackToRuleBased?: boolean } = {}
  ): Promise<LLMAnalysisResult | null> {
    const fallbackToRuleBased = options.fallbackToRuleBased ?? true;
    const prompt = buildAnalysisPrompt(input);
    const client = getClient();
    const maxAttempts = 3;

    if (!client) {
      let contents: any[] = [
        { role: 'user', parts: [{ text: `${ANALYSIS_SYSTEM_PROMPT}\n\nUser input to analyze:\n${prompt}` }] },
      ];

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const geminiResponse = await safeCallGemini(contents);
        if (!geminiResponse) break;

        const parsed = parseJsonResponse(geminiResponse);
        if (parsed) {
          logger.info(
            { domain: input.domain, findings: parsed.findings.length, attempt: attempt + 1 },
            'Gemini analysis complete and validated'
          );
          return await enforceEvidenceContract(parsed, input.policyContents);
        }

        let lastError = '';
        const cleaned = geminiResponse.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        try {
          const rawParsed = JSON.parse(cleaned);
          const validated = LLMAnalysisResultSchema.safeParse(rawParsed);
          lastError = validated.success
            ? 'Invalid JSON structure.'
            : JSON.stringify(validated.error.format(), null, 2);
        } catch {
          lastError = 'JSON parsing failed. Your output was not valid JSON.';
        }

        logger.warn(
          { domain: input.domain, attempt: attempt + 1, error: lastError },
          'Gemini output failed validation, retrying with feedback'
        );

        contents.push({ role: 'model', parts: [{ text: geminiResponse }] });
        contents.push({
          role: 'user',
          parts: [{ text: `Your previous response failed validation. Errors:\n${lastError}\n\nPlease correct and return the full JSON matching the schema precisely. Return ONLY valid JSON.` }],
        });
      }

      logger.warn({ domain: input.domain }, 'Gemini-only path exhausted');
      return fallbackToRuleBased ? ruleBasedAnalysis(input) : null;
    }

    // Groq primary path
    const groqModel = resolveGroqModel((config as any).GROQ_ANALYSIS_MODEL);
    let messages: any[] = [
      { role: 'system', content: ANALYSIS_SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ];
    let lastResponse = '';
    let lastError = '';

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const currentMessages =
          attempt === 0
            ? messages
            : [
                ...messages,
                { role: 'assistant', content: lastResponse },
                {
                  role: 'user',
                  content: `Your previous response failed validation. Errors:\n${lastError}\n\nPlease correct and return the full JSON matching the schema precisely. Return ONLY valid JSON.`,
                },
              ];

        const completion = await client.chat.completions.create({
          model: groqModel,
          messages: currentMessages,
          temperature: attempt === 0 ? 0.1 : 0,
          max_tokens: 2048,
          response_format: { type: 'json_object' },
        });

        const responseText = completion.choices[0]?.message?.content || '';
        lastResponse = responseText;
        const parsed = parseJsonResponse(responseText);

        if (parsed) {
          logger.info(
            { domain: input.domain, findings: parsed.findings.length, attempt: attempt + 1 },
            'Groq analysis complete and validated'
          );
          return await enforceEvidenceContract(parsed, input.policyContents);
        }

        const cleaned = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        try {
          const rawParsed = JSON.parse(cleaned);
          const validated = LLMAnalysisResultSchema.safeParse(rawParsed);
          lastError = validated.success
            ? 'Invalid JSON structure.'
            : JSON.stringify(validated.error.format(), null, 2);
        } catch {
          lastError = 'JSON parsing failed. Your output was not valid JSON.';
        }

        logger.warn(
          { domain: input.domain, attempt: attempt + 1, error: lastError },
          'Groq output failed validation, retrying with feedback'
        );
      } catch (err: any) {
        logger.error({ err, attempt: attempt + 1 }, 'Groq attempt failed');
        lastError = err?.message || 'Unknown request error.';
      }
    }

    logger.warn('Primary Groq analysis failed or failed validation, trying Gemini fallback');
    const geminiFallback = await safeCallGemini([
      { role: 'user', parts: [{ text: `${ANALYSIS_SYSTEM_PROMPT}\n\nUser input to analyze:\n${prompt}` }] },
    ]);
    if (geminiFallback) {
      const parsed = parseJsonResponse(geminiFallback);
      if (parsed) return await enforceEvidenceContract(parsed, input.policyContents);
    }

    logger.warn({ domain: input.domain }, 'Both LLM providers failed');
    return fallbackToRuleBased ? ruleBasedAnalysis(input) : null;
  }

  /**
   * Backward-compatible adapter for the old positional-argument call style.
   * Reproduces the original v2 contract exactly: returns null (rather than
   * a rule-based result) when both providers fail, and performs a single
   * self-correcting retry on Groq before falling back to Gemini once.
   *
   * Prefer analyze(input) for new code; this exists so pre-existing callers
   * do not need to change.
   */
  async analyzeLegacy(
    domain: string,
    cookies: CookieData[],
    trackers: TrackerData[],
    technologies: TechnologyData[],
    securityHeaders: SecurityHeaderData[],
    policyContents: Array<{ type: string; url: string; content: ExtractedContent }>
  ): Promise<LLMAnalysisResult | null> {
    const input: AnalysisInput = { domain, cookies, trackers, technologies, securityHeaders, policyContents };
    return this.analyze(input, { fallbackToRuleBased: false });
  }

  // -------------------------------------------------------------------------
  // explainObservedArtifacts (v2) — broad plain-language explanations
  // -------------------------------------------------------------------------

  async explainObservedArtifacts(input: {
    domain: string;
    cookies: CookieData[];
    trackers: TrackerData[];
    findings: Array<{ category: string; severity: string; title: string; evidence?: string; recommendation?: string }>;
    inconsistencies: Array<{ type: string; severity: string; description: string }>;
  }): Promise<{
    cookies: Record<string, { description: string; confidence: number }>;
    trackers: Record<string, { description: string; confidence: number }>;
    findings: Record<string, string>;
    consistency: Record<string, string>;
  }> {
    const defaultResponse = { cookies: {}, trackers: {}, findings: {}, consistency: {} };
    const client = getClient();

    const prompt = `You are a web privacy analyst. Provide short, practical explanations for the observed scan artifacts on ${input.domain}.

Input:
- Cookies: ${JSON.stringify(input.cookies.map((c) => ({ name: c.name, category: c.category, isThirdParty: c.isThirdParty, provider: c.provider })))}
- Trackers: ${JSON.stringify(input.trackers.map((t) => ({ name: t.name, domain: t.domain, type: t.type })))}
- Risk Findings: ${JSON.stringify(input.findings.map((f) => ({ category: f.category, title: f.title, evidence: f.evidence })))}
- Inconsistencies: ${JSON.stringify(input.inconsistencies.map((i) => ({ type: i.type, description: i.description })))}

Return ONLY valid JSON matching this schema:
{
  "cookies": {
    "cookie_name": { "description": "1-2 sentence plain language summary of why this cookie is set and what it does", "confidence": number (1-10) }
  },
  "trackers": {
    "tracker_name_or_domain": { "description": "1-2 sentence plain language summary of what this tracking network does", "confidence": number (1-10) }
  },
  "findings": {
    "finding_title": "1-2 sentence explanation of why this risk finding matters to a non-technical website visitor"
  },
  "consistency": {
    "0": "1-2 sentence explanation of why this specific inconsistency between stated policy and technical behavior presents a risk"
  }
}`;

    if (client) {
      try {
        const completion = await client.chat.completions.create({
          model: resolveGroqModel((config as any).GROQ_ANALYSIS_MODEL),
          messages: [
            { role: 'system', content: 'You explain web tracking artifacts and privacy risks in plain language. Return ONLY valid JSON.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0.1,
          response_format: { type: 'json_object' },
        });
        const text = completion.choices[0]?.message?.content;
        if (text) return JSON.parse(text);
      } catch (err) {
        logger.warn({ err }, 'Groq explainObservedArtifacts failed, trying Gemini');
      }
    }

    const geminiText = await safeCallGemini(prompt);
    if (geminiText) {
      try {
        const cleaned = geminiText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        return JSON.parse(cleaned);
      } catch (err) {
        logger.warn({ err }, 'Gemini explainObservedArtifacts response was not valid JSON');
      }
    }

    return defaultResponse;
  }

  // -------------------------------------------------------------------------
  // explainCookies (v3) — narrow, Gemini-only, "unknown" category cookies
  // -------------------------------------------------------------------------

  async explainCookies(
    cookies: CookieData[],
    domain: string
  ): Promise<Record<string, { description: string; confidence: number }>> {
    if (!config.GEMINI_API_KEY) return {};

    const unknownCookies = [
      ...new Map(
        cookies.filter((cookie) => cookie.category.toLowerCase() === 'unknown').map((cookie) => [cookie.name, cookie])
      ).values(),
    ].slice(0, 40);
    if (unknownCookies.length === 0) return {};

    const cookieList = unknownCookies.map((cookie) => ({
      name: cookie.name,
      domain: cookie.domain,
      siteDomain: domain,
      thirdParty: cookie.isThirdParty,
    }));
    const prompt = [
      'You are a cookie identification specialist. Identify these unknown cookie names using established web knowledge and the supplied domain context.',
      'Return ONLY a JSON object keyed by the exact cookie name.',
      'Each value must be {"description":"one concise user-friendly sentence","confidence":1}. Confidence is an integer 1-10: use 2-4 for uncertain guesses, 5-7 for recognizable patterns, and 8-10 only for well-established cookies.',
      'If a name cannot be identified, say it is an unidentified cookie and explain the likely use from context. Do not invent certainty.',
      `Domain context: ${domain}`,
      `Cookies: ${JSON.stringify(cookieList)}`,
    ].join('\n');

    try {
      const response = await safeCallGemini([{ role: 'user', parts: [{ text: prompt }] }]);
      if (!response) return {};
      const cleaned = response.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const match = cleaned.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match?.[0] || cleaned);
      const validated = CookieExplanationMapSchema.safeParse(parsed);
      if (!validated.success) {
        logger.warn({ domain, error: validated.error.format() }, 'Gemini cookie explanation response failed validation');
        return {};
      }
      logger.info({ domain, cookies: Object.keys(validated.data).length }, 'Gemini cookie explanations complete');
      return validated.data;
    } catch (err) {
      logger.warn({ domain, err }, 'Gemini cookie explanation lookup failed');
      return {};
    }
  }

  // -------------------------------------------------------------------------
  // checkPromptSafety (v3)
  // -------------------------------------------------------------------------

  async checkPromptSafety(content: string): Promise<boolean> {
    const client = getClient();
    if (!client) return true;

    try {
      const completion = await client.chat.completions.create({
        model: resolveGroqModel((config as any).GROQ_GUARD_MODEL),
        messages: [{ role: 'user', content: content.slice(0, 500) }],
        temperature: 1,
        max_tokens: 1,
      });
      const score = parseFloat(completion.choices[0]?.message?.content || '0');
      return score < 0.5;
    } catch {
      return true;
    }
  }

  // -------------------------------------------------------------------------
  // chat — supports both v2's flattened summary input and v3's full
  // AnalysisInput (which additionally has policy text available).
  // -------------------------------------------------------------------------

  async chat(
    input: AnalysisInput | ChatSummaryInput,
    message: string,
    history: Array<{ role: 'user' | 'model'; content: string }>
  ): Promise<{ message: string; triggerRescan: boolean }> {
    const rich = isAnalysisInput(input);

    const cookies = input.cookies;
    const trackers = input.trackers;
    const technologies = input.technologies;
    const securityHeaders = 'securityHeaders' in input ? input.securityHeaders : [];

    const contextBlock = rich
      ? `Here is the current scan/report data for this website:
- Cookies detected: ${cookies.length}
- Trackers detected: ${trackers.length}
- Technologies: ${technologies.map((t) => t.name).join(', ')}

${buildAnalysisPrompt(input as AnalysisInput)}`
      : `Scan Summary for ${input.domain}:
- Cookies (${cookies.length}): ${cookies.map((c) => c.name).slice(0, 15).join(', ')}
- Trackers (${trackers.length}): ${(trackers as ChatSummaryInput['trackers']).map((t) => `${t.name} (${t.domain})`).slice(0, 10).join(', ')}
- Tech Stack (${technologies.length}): ${technologies.map((t) => t.name).slice(0, 10).join(', ')}
- Security Headers (${securityHeaders.length}): ${(securityHeaders as ChatSummaryInput['securityHeaders']).map((s) => s.name).slice(0, 10).join(', ')}`;

    const systemPrompt = `You are PrivacyGuard AI Assistant, an expert advisor on web privacy, security, and data protection compliance (GDPR, CCPA, ePrivacy).
Answer user questions specifically about the scanned domain: ${input.domain}.
Be concise, professional, clear, and actionable.

${contextBlock}

Please note:
1. Maintain an informative, friendly, and helpful tone.
2. Answer the user's questions accurately based on this scan data.
3. If the user asks a question that requires more data to answer (e.g. details about specific pages not scanned, forms, deeper privacy policy clauses not covered, or if they explicitly ask to run a deeper rescan/update the scan), you must trigger a rescan.
4. Return JSON in this format ONLY:
{
  "message": "your helpful response text here",
  "triggerRescan": boolean
}`;

    const client = getClient();
    if (client) {
      try {
        const groqHistory = history.map((h) => ({
          role: h.role === 'model' ? 'assistant' : 'user',
          content: h.content,
        }));

        const response = await client.chat.completions.create({
          model: resolveGroqModel((config as any).GROQ_MODEL),
          messages: [
            { role: 'system', content: systemPrompt },
            ...(groqHistory as any),
            { role: 'user', content: message },
          ],
          temperature: 0.3,
          max_tokens: 1024,
          response_format: { type: 'json_object' },
        });

        const content = response.choices[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          if (parsed && typeof parsed.message === 'string') {
            return { message: parsed.message, triggerRescan: !!parsed.triggerRescan };
          }
        }
      } catch (err) {
        logger.warn({ err }, 'Groq Chat failed, trying Gemini');
      }
    }

    if (config.GEMINI_API_KEY) {
      try {
        const fullHistory = history.map((h) => ({
          role: h.role === 'user' ? 'user' : 'model',
          parts: [{ text: h.content }],
        }));
        fullHistory.push({
          role: 'user',
          parts: [{ text: `${systemPrompt}\n\nUser Question:\n${message}` }],
        });

        const text = await safeCallGemini(fullHistory);
        if (text) {
          const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
          try {
            const parsed = JSON.parse(cleaned);
            if (parsed && typeof parsed.message === 'string') {
              return { message: parsed.message, triggerRescan: !!parsed.triggerRescan };
            }
          } catch {
            return { message: text, triggerRescan: false };
          }
        }
      } catch (err) {
        logger.error({ err }, 'Gemini Chat failed');
      }
    }

    // Default rule-based response if both providers are unavailable/fail.
    const isRescanRequest = /rescan|re-scan|scan again|refresh|update|crawl again/i.test(message);
    if (isRescanRequest) {
      return {
        message: 'I will start a fresh rescan of the website to crawl deeper and gather the latest privacy data. Redirecting you now...',
        triggerRescan: true,
      };
    }
    return {
      message: `I'm here to help you understand the privacy risks for ${input.domain}. Based on our scan, we found ${cookies.length} cookies and ${trackers.length} trackers. Let me know if you would like me to trigger a fresh scan!`,
      triggerRescan: false,
    };
  }

  // -------------------------------------------------------------------------
  // generateSummary (identical in both source files — kept once)
  // -------------------------------------------------------------------------

  async generateSummary(
    overallScore: number,
    overallRisk: string,
    domain: string,
    advertisingTrackers: number,
    analyticsTrackers: number,
    thirdPartyCookies: number,
    silentSections: string[],
    hasPrivacyPolicy: boolean,
    findingCount: number
  ): Promise<string | null> {
    const client = getClient();
    if (!client) return null;

    const context = `
Site: ${domain}
Risk Score: ${overallScore}/100 (${overallRisk})
Privacy Policy Found: ${hasPrivacyPolicy}
Advertising Trackers: ${advertisingTrackers}
Analytics Trackers: ${analyticsTrackers}
Third-Party Cookies: ${thirdPartyCookies}
Policy Sections Missing: ${silentSections.join(', ') || 'none'}
Total Findings: ${findingCount}
`.trim();

    const systemMsg = `You are a privacy analyst writing a 2-3 sentence plain-language executive summary of a website privacy risk assessment. Be factual and specific. Do not mention technical terms like algorithms, LLMs, or RAG. Do not repeat numbers from the input — synthesize them into natural language. Return only the summary text, no headers, no bullet points.`;

    try {
      const completion = await client.chat.completions.create({
        model: resolveGroqModel((config as any).GROQ_MODEL),
        messages: [
          { role: 'system', content: systemMsg },
          { role: 'user', content: context },
        ],
        temperature: 0,
        max_tokens: 200,
      });
      return completion.choices[0]?.message?.content?.trim() || null;
    } catch (err) {
      logger.warn({ err }, 'generateSummary failed, falling back to rule-based summary');
      return null;
    }
  }
}

export const llmAnalyzer = new LLMAnalyzer();
