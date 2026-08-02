import Groq from 'groq-sdk';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { contentForLLM } from '../crawler/contentExtractor.js';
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
      confidence: z.number().min(1).max(10)
    })
  ).optional().default({}),
});

const SYSTEM_PROMPT = `You are a privacy policy and web security expert analyzing website scan results. Analyze the provided technical telemetry and policy text, then output a structured JSON analysis.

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
    "risks":               { "status": "disclosed" | "explicitly_denied" | "silent", "details": string[], "evidence_quotes": string[] }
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

/**
 * Shared Gemini text-generation call, usable outside the LLMAnalyzer class
 * (e.g. by policyExtractor.ts) so both modules follow the same provider
 * fallback pattern without duplicating the HTTP call.
 */
export async function callGemini(promptOrMessages: any): Promise<string> {
  if (!config.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const contents = typeof promptOrMessages === 'string'
    ? [{ role: 'user', parts: [{ text: promptOrMessages }] }]
    : promptOrMessages;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.GEMINI_MODEL || 'gemini-flash-latest'}:generateContent`;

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

export function enforceEvidenceContract(result: LLMAnalysisResult, policyContents: Array<{ content: ExtractedContent }>): LLMAnalysisResult {
  // Combine all policy text into a single lower‑cased string for matching,
  // using EXACTLY the same string the LLM was fed to avoid false mismatches.
  const rawPolicyText = policyContents.map(p => contentForLLM(p.content, 800)).join('\n');
  // Normalization removes extra whitespace and lower‑cases for robust comparison
  const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const policyText = normalize(rawPolicyText);

  // Iterate over each structured data section
  for (const key in result.structuredData) {
    const section = result.structuredData[key as keyof typeof result.structuredData];
    // Sections already marked silent are assumed to have no evidence to validate
    if (section.status === 'silent') continue;

    // Determine whether any quoted evidence actually appears in the policy text
    const hasRealQuote = section.evidence_quotes.some((q) => {
      if (!q) return false;
      // Normalize the quote and check for its presence in the normalized policy text
      const nq = normalize(q);
      return nq.length >= 8 && policyText.includes(nq);
    });

    // If no quotes match the source document text, the LLM hallucinated
    // the disclosure. Demote the section status to "silent", clear details and quotes.
    if (!hasRealQuote) {
      section.status = 'silent';
      section.details = [];
      section.evidence_quotes = [];
    }
  }

  return result;
}

export class LLMAnalyzer {
  async analyze(
    domain: string,
    cookies: CookieData[],
    trackers: TrackerData[],
    technologies: TechnologyData[],
    securityHeaders: SecurityHeaderData[],
    policyContents: Array<{ type: string; url: string; content: ExtractedContent }>
  ): Promise<LLMAnalysisResult | null> {
    const client = getClient();

    // Prepare context
    const policySummaries = policyContents.map((p) => {
      return `--- PAGE: ${p.type} (${p.url}) ---\n${contentForLLM(p.content, 800)}`;
    }).join('\n\n');

    const prompt = `Analyze website privacy & security for domain: ${domain}

TECHNICAL SCAN DATA:
- Cookies (${cookies.length}): ${JSON.stringify(cookies.map((c) => ({ name: c.name, category: c.category, isThirdParty: c.isThirdParty, secure: c.secure, httpOnly: c.httpOnly })))}
- Trackers (${trackers.length}): ${JSON.stringify(trackers.map((t) => ({ name: t.name, domain: t.domain, type: t.type })))}
- Technologies (${technologies.length}): ${JSON.stringify(technologies.map((t) => ({ name: t.name, category: t.category })))}
- Security Headers (${securityHeaders.length}): ${JSON.stringify(securityHeaders.map((s) => ({ name: s.name, value: s.value })))}

PRIVACY POLICY EXTRACTS:
${policySummaries || 'No privacy policy pages found.'}`;

    // Try Groq first if client is available
    if (client) {
      try {
        logger.info('Calling Groq LLM for privacy analysis...');
        const completion = await client.chat.completions.create({
          model: config.GROQ_MODEL || 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
          temperature: 0.1,
          response_format: { type: 'json_object' },
        });

        const content = completion.choices[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          const validated = LLMAnalysisResultSchema.parse(parsed);

          // Enforce quote evidence contract
          const cleanValidated = enforceEvidenceContract(validated as LLMAnalysisResult, policyContents);

          logger.info('Groq LLM analysis successful');
          return cleanValidated as LLMAnalysisResult;
        }
      } catch (err) {
        logger.warn({ err }, 'Groq API call failed, attempting self-correcting retry or fallback');
        // Try self-correcting retry on Groq
        try {
          const retryCompletion = await client.chat.completions.create({
            model: config.GROQ_MODEL || 'llama-3.3-70b-versatile',
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
              { role: 'user', content: 'Your previous output failed JSON validation. Please return ONLY valid JSON matching the exact schema.' }
            ],
            temperature: 0.0,
            response_format: { type: 'json_object' },
          });
          const retryContent = retryCompletion.choices[0]?.message?.content;
          if (retryContent) {
            const parsed = JSON.parse(retryContent);
            const validated = LLMAnalysisResultSchema.parse(parsed);

            const cleanValidated = enforceEvidenceContract(validated as LLMAnalysisResult, policyContents);

            logger.info('Groq LLM self-correcting retry successful');
            return cleanValidated as LLMAnalysisResult;
          }
        } catch (retryErr) {
          logger.warn({ retryErr }, 'Groq self-correcting retry failed, falling back to Gemini');
        }
      }
    }

    // Try Gemini fallback if Groq failed or key is missing
    if (config.GEMINI_API_KEY) {
      try {
        logger.info('Attempting Gemini API fallback for LLM analysis...');
        const fullPrompt = `${SYSTEM_PROMPT}\n\n${prompt}`;
        const text = await callGemini(fullPrompt);

        // Strip markdown blocks if returned
        const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        const parsed = JSON.parse(cleaned);
        const validated = LLMAnalysisResultSchema.parse(parsed);

        const cleanValidated = enforceEvidenceContract(validated as LLMAnalysisResult, policyContents);

        logger.info('Gemini LLM analysis fallback successful');
        return cleanValidated as LLMAnalysisResult;
      } catch (err) {
        logger.error({ err }, 'Gemini API fallback failed');
      }
    }

    logger.error('All LLM providers failed or missing API keys. Falling back to rule-based engine.');
    return null;
  }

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
- Cookies: ${JSON.stringify(input.cookies.map(c => ({ name: c.name, category: c.category, isThirdParty: c.isThirdParty, provider: c.provider })))}
- Trackers: ${JSON.stringify(input.trackers.map(t => ({ name: t.name, domain: t.domain, type: t.type })))}
- Risk Findings: ${JSON.stringify(input.findings.map(f => ({ category: f.category, title: f.title, evidence: f.evidence })))}
- Inconsistencies: ${JSON.stringify(input.inconsistencies.map(i => ({ type: i.type, description: i.description })))}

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
          model: config.GROQ_MODEL || 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You explain web tracking artifacts and privacy risks in plain language. Return ONLY valid JSON.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.1,
          response_format: { type: 'json_object' }
        });
        const text = completion.choices[0]?.message?.content;
        if (text) {
          return JSON.parse(text);
        }
      } catch (err) {
        logger.warn({ err }, 'Groq explainObservedArtifacts failed, trying Gemini');
      }
    }

    if (config.GEMINI_API_KEY) {
      try {
        const text = await callGemini(prompt);
        const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        return JSON.parse(cleaned);
      } catch (err) {
        logger.warn({ err }, 'Gemini explainObservedArtifacts failed');
      }
    }

    return defaultResponse;
  }

  async chat(
    input: {
      domain: string;
      cookies: Array<{ name: string; category: string; isThirdParty: boolean; provider?: string }>;
      trackers: Array<{ name: string; domain: string; type: string }>;
      technologies: Array<{ name: string; category: string }>;
      securityHeaders: Array<{ name: string; value?: string }>;
    },
    message: string,
    history: Array<{ role: 'user' | 'model'; content: string }>
  ): Promise<{ message: string; triggerRescan: boolean }> {
    const client = getClient();

    const systemPrompt = `You are PrivacyGuard AI Assistant, an expert advisor on web privacy, security, and data protection compliance (GDPR, CCPA, ePrivacy).
Answer user questions specifically about the scanned domain: ${input.domain}.
Be concise, professional, clear, and actionable.

Scan Summary for ${input.domain}:
- Cookies (${input.cookies.length}): ${input.cookies.map(c => c.name).slice(0, 15).join(', ')}
- Trackers (${input.trackers.length}): ${input.trackers.map(t => `${t.name} (${t.domain})`).slice(0, 10).join(', ')}
- Tech Stack (${input.technologies.length}): ${input.technologies.map(t => t.name).slice(0, 10).join(', ')}
- Security Headers (${input.securityHeaders.length}): ${input.securityHeaders.map(s => s.name).slice(0, 10).join(', ')}

IF the user asks you to "rescan", "crawl again", "refresh data", "scan again", or update the analysis:
You MUST set "triggerRescan": true in your JSON response.

Return JSON in this format ONLY:
{
  "message": "your helpful response text here",
  "triggerRescan": boolean
}`;

    // Format chat history for LLM
    const fullHistory = history.map((h) => ({
      role: h.role === 'model' ? 'assistant' : 'user',
      content: h.content,
    }));

    if (client) {
      try {
        const response = await client.chat.completions.create({
          model: config.GROQ_MODEL || 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: systemPrompt },
            ...(fullHistory as any),
            { role: 'user', content: message },
          ],
          temperature: 0.3,
          response_format: { type: 'json_object' },
        });

        const content = response.choices[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          if (parsed && typeof parsed.message === 'string') {
            return {
              message: parsed.message,
              triggerRescan: !!parsed.triggerRescan,
            };
          }
        }
      } catch (err) {
        logger.warn({ err }, 'Groq Chat failed, trying Gemini');
      }
    }

    if (config.GEMINI_API_KEY) {
      try {
        const prompt = `${systemPrompt}\n\nUser Question:\n${message}`;
        const text = await callGemini(prompt);
        const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        const parsed = JSON.parse(cleaned);
        if (parsed && typeof parsed.message === 'string') {
          return {
            message: parsed.message,
            triggerRescan: !!parsed.triggerRescan,
          };
        }
      } catch (err) {
        logger.error({ err }, 'Gemini Chat failed');
      }
    }

    // Default rule-based response if key is missing or API fails
    const isRescanRequest = /rescan|re-scan|scan again|refresh|update|crawl again/i.test(message);
    if (isRescanRequest) {
      return {
        message: "I will start a fresh rescan of the website to crawl deeper and gather the latest privacy data. Redirecting you now...",
        triggerRescan: true
      };
    }
    return {
      message: `I'm here to help you understand the privacy risks for ${input.domain}. Based on our scan, we found ${input.cookies.length} cookies and ${input.trackers.length} trackers. Let me know if you would like me to trigger a fresh scan!`,
      triggerRescan: false
    };
  }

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
        model: config.GROQ_MODEL,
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
