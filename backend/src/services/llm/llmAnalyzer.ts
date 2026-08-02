import Groq from 'groq-sdk';
import { appendFileSync } from 'fs';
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

const CookieExplanationMapSchema = z.record(
  z.string(),
  z.object({
    description: z.string().min(1),
    confidence: z.coerce.number().min(1).max(10),
  })
);

const ANALYSIS_SYSTEM_PROMPT = `You are a privacy compliance expert analyzing website privacy practices.
Analyze the provided data and return a JSON object with this exact structure:
{
  "overallRisk": "Critical|High|Medium|Low",
  "scores": {
    "privacyTransparency": 0-100,
    "cookieCompliance": 0-100,
    "security": 0-100,
    "thirdPartyRisk": 0-100,
    "dataRetention": 0-100,
    "dataCollection": 0-100,
    "internationalTransfer": 0-100,
    "userRights": 0-100,
    "childrenPrivacy": 0-100,
    "aiDataUsage": 0-100
  },
  "findings": [
    {
      "category": "string",
      "severity": "Critical|High|Medium|Low|Info",
      "title": "string",
      "evidence": "string",
      "recommendation": "string"
    }
  ],
  "summary": "2-3 sentence executive summary",
  "structuredData": {
    "data_collected": {
      "status": "disclosed|explicitly_denied|silent",
      "details": ["list of data points collected"],
      "evidence_quotes": ["exact sentence/clause quotes from the policy supporting this"]
    },
    "purpose": {
      "status": "disclosed|explicitly_denied|silent",
      "details": ["reasons for collection"],
      "evidence_quotes": ["exact sentence/clause quotes from the policy supporting this"]
    },
    "third_party_sharing": {
      "status": "disclosed|explicitly_denied|silent",
      "details": ["entities data is shared with"],
      "evidence_quotes": ["exact sentence/clause quotes from the policy supporting this"]
    },
    "user_rights": {
      "status": "disclosed|explicitly_denied|silent",
      "details": ["rights granted to user"],
      "evidence_quotes": ["exact sentence/clause quotes from the policy supporting this"]
    },
    "retention": {
      "status": "disclosed|explicitly_denied|silent",
      "details": ["data retention periods"],
      "evidence_quotes": ["exact sentence/clause quotes from the policy supporting this"]
    },
    "security": {
      "status": "disclosed|explicitly_denied|silent",
      "details": ["security measures"],
      "evidence_quotes": ["exact sentence/clause quotes from the policy supporting this"]
    },
    "risks": {
      "status": "disclosed|explicitly_denied|silent",
      "details": ["other notable privacy risks STATED IN THE POLICY TEXT ONLY — do not include cookie, tracker, header, or other technical scan findings here; those belong in findings[] and the security/cookieCompliance scores, which already exist for that purpose"],
      "evidence_quotes": ["exact sentence/clause quotes from the policy supporting this"]
    }
  },
  "categoryApplicability": {
    "privacyTransparency": { "applicable": true, "reason": "string" },
    "cookieCompliance": { "applicable": true, "reason": "string" },
    "security": { "applicable": true, "reason": "string" },
    "thirdPartyRisk": { "applicable": true, "reason": "string" },
    "dataRetention": { "applicable": true, "reason": "string" },
    "dataCollection": { "applicable": true, "reason": "string" },
    "internationalTransfer": { "applicable": true, "reason": "string" },
    "userRights": { "applicable": true, "reason": "string" },
    "childrenPrivacy": { "applicable": true, "reason": "string" },
    "aiDataUsage": { "applicable": true, "reason": "string" }
  },
  "cookieExplanations": {
    "cookie_name": {
      "description": "Short friendly 1-sentence explanation of what this cookie is likely used for based on its name, domain, and the site's context.",
      "confidence": 1-10
    }
  }
}

Definitions for status in structuredData:
- "disclosed": The privacy policy actively mentions, addresses, or discloses details for this topic.
- "explicitly_denied": The privacy policy explicitly states that this does NOT happen (e.g., "We do not sell or share your data with third parties" or "We do not use cookies").
- "silent": The privacy policy is completely silent and makes no claim or mention of this topic.

Definitions for categoryApplicability:
- "applicable": true means this category is relevant to this website and should be scored normally.
- "applicable": false means there is no evidence this category applies (e.g., childrenPrivacy for a site with no child-directed content or signals; internationalTransfer for a site with no evidence of cross-border data flow).
- "reason" is REQUIRED in both cases. For applicable:true, briefly state why it applies. For applicable:false, cite the specific absence of evidence. Do not mark a category inapplicable without a concrete justification — default to applicable:true when uncertain.

Scoring guide: 0-30=Critical risk, 31-60=High, 61-80=Medium, 81-100=Low risk.
Focus on: undisclosed trackers, missing policy sections, GDPR/CCPA gaps, insecure cookies, third-party data sharing — these belong in the "findings" array and the numeric scores. The structuredData.risks field is strictly about risks the policy TEXT itself discloses (e.g. vague retention language, broad data-sharing consent, minors' data handling) — never technical/crawl-derived findings.
If no cookies or trackers are detected, reflect this in the summary, findings, and scores (e.g., cookieCompliance and thirdPartyRisk should be 100). Do not mention insecure cookies or trackers in findings or summary if none were detected on the site.
Provide explanations in "cookieExplanations" for any cookies, prioritizing those categorized as "unknown" or general cookies where you can identify their purpose.
For each explanation, specify a "confidence" score from 1 to 10 (use 8-10 for standard well-known cookies, 5-7 for cookies with recognizable patterns, and 1-4 for completely obscure names that are hard to guess).
Return ONLY valid JSON, no markdown.`;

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
      const normQuote = normalize(q);
      // Use a reasonable prefix length to avoid overly long searches, but after normalization
      const prefix = normQuote.slice(0, 100);
      return policyText.includes(prefix);
    });

    if (!hasRealQuote) {
      // Log the demotion for debugging purposes
      logger.info(`[evidence-contract] demoting ${key}: quotes=${JSON.stringify(section.evidence_quotes)} status-before=${section.status}`);
      // Persist a simple debug line (ignore errors)
      try {
        appendFileSync('C:/Users/Jithmi/.gemini/antigravity/debug_evidence.log', `[${new Date().toISOString()}] ${key} prior=${section.status} quotes=${JSON.stringify(section.evidence_quotes)}\n`);
      } catch {}

      // Demote the section: mark as silent and clear evidence and details
      section.status = 'silent';
      section.evidence_quotes = [];
      // @ts-ignore – details exists on all sections per schema
      section.details = [];
    }
  }
  return result;
}

interface AnalysisInput {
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
    const trackerSummary = input.trackers
      .map((t) => `${t.name} (${t.type}): ${t.risk}`)
      .join('\n');
    parts.push(`--- DETECTED TRACKERS ---\n${trackerSummary}\n`);
  } else {
    parts.push(`--- DETECTED TRACKERS ---\nNo trackers were detected on this website.\n`);
  }

  if (input.technologies.length > 0) {
    parts.push(
      `--- TECHNOLOGIES ---\n${input.technologies.map((t) => `${t.name} (${t.category})`).join(', ')}\n`
    );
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
    if (validated.success) {
      return validated.data;
    } else {
      logger.warn({ error: validated.error.format() }, 'JSON structure did not match Zod schema');
      return null;
    }
  } catch {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        const validated = LLMAnalysisResultSchema.safeParse(parsed);
        if (validated.success) {
          return validated.data;
        } else {
          logger.warn({ error: validated.error.format() }, 'Regex-matched JSON structure did not match Zod schema');
          return null;
        }
      } catch {
        return null;
      }
    }
    return null;
  }
}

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
    childrenPrivacy: null,
    aiDataUsage: null,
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

  const measuredScores = Object.values(scores).filter((score): score is number => score !== null);
  const avgScore = measuredScores.reduce((a, b) => a + b, 0) / measuredScores.length;
  let overallRisk: 'Critical' | 'High' | 'Medium' | 'Low' = 'Medium';
  if (avgScore <= 30) overallRisk = 'Critical';
  else if (avgScore <= 60) overallRisk = 'High';
  else if (avgScore >= 81) overallRisk = 'Low';

  const categoryApplicability = (Object.keys(scores) as Array<keyof RiskScores>)
    .reduce((acc, key) => {
      acc[key] = {
        applicable: scores[key] !== null,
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
        details: input.cookies.map(c => c.name),
        evidence_quotes: [],
      },
      purpose: {
        status: hasPrivacyPolicy ? 'disclosed' : 'silent',
        details: hasPrivacyPolicy ? ['website operation', 'analytics'] : [],
        evidence_quotes: [],
      },
      third_party_sharing: {
        status: input.trackers.length > 0 ? 'disclosed' : 'silent',
        details: input.trackers.map(t => t.name),
        evidence_quotes: [],
      },
      user_rights: {
        status: hasTerms ? 'disclosed' : 'silent',
        details: hasTerms ? ['terms of service'] : [],
        evidence_quotes: [],
      },
      retention: {
        status: 'silent',
        details: [],
        evidence_quotes: [],
      },
      security: {
        status: input.securityHeaders.some(h => h.present) ? 'disclosed' : 'silent',
        details: input.securityHeaders.filter(h => h.present).map(h => h.name),
        evidence_quotes: [],
      },
      risks: {
        status: findings.length > 0 ? 'disclosed' : 'silent',
        details: findings.map(f => f.title),
        evidence_quotes: [],
      },
    },
    cookieExplanations: {},
    analysisMode: 'rule_based',
  };
}

export class LLMAnalyzer {
  private async callGeminiWithHistory(contents: any[]): Promise<string | null> {
    if (!config.GEMINI_API_KEY) {
      return null;
    }
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent';
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-goog-api-key': config.GEMINI_API_KEY,
        },
        body: JSON.stringify({ contents }),
      });

      if (!response.ok) {
        logger.error({ status: response.status }, 'Gemini API call failed');
        return null;
      }

      const data = (await response.json()) as any;
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      return text || null;
    } catch (err) {
      logger.error({ err }, 'Failed to call Gemini API');
      return null;
    }
  }

  async explainCookies(cookies: CookieData[], domain: string): Promise<Record<string, { description: string; confidence: number }>> {
    if (!config.GEMINI_API_KEY) return {};

    const unknownCookies = [...new Map(
      cookies
        .filter((cookie) => cookie.category.toLowerCase() === 'unknown')
        .map((cookie) => [cookie.name, cookie])
    ).values()].slice(0, 40);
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
      const response = await this.callGeminiWithHistory([{ role: 'user', parts: [{ text: prompt }] }]);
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

  async explainObservedArtifacts(input: {
    domain: string;
    cookies: CookieData[];
    trackers: Array<{ name: string; domain: string; type: string; risk?: string; evidence?: string }>;
    findings: Array<{ category: string; severity: string; title: string; evidence?: string; recommendation?: string }>;
    inconsistencies: Array<{ type: string; severity: string; description: string }>;
  }): Promise<{
    cookies: Record<string, { description: string; confidence: number }>;
    trackers: Record<string, { description: string; confidence: number }>;
    findings: Record<string, string>;
    consistency: Record<string, string>;
  }> {
    const empty = { cookies: {}, trackers: {}, findings: {}, consistency: {} };
    const hasArtifacts = input.cookies.length || input.trackers.length || input.findings.length || input.inconsistencies.length;
    if (!hasArtifacts) return empty;

    const artifactInput = {
      domain: input.domain,
      cookies: input.cookies.slice(0, 50).map((c) => ({
        key: c.name,
        name: c.name,
        category: c.category,
        provider: c.provider || null,
        domain: c.domain,
        firstParty: !c.isThirdParty,
        secure: c.secure,
      })),
      trackers: input.trackers.slice(0, 50).map((t) => ({
        key: `${t.name}|${t.domain}`,
        name: t.name,
        domain: t.domain,
        type: t.type,
        observedRisk: t.risk || null,
        evidence: t.evidence || null,
      })),
      findings: input.findings.slice(0, 50).map((f, index) => ({
        key: String(index),
        category: f.category,
        severity: f.severity,
        title: f.title,
        evidence: f.evidence || null,
        recommendation: f.recommendation || null,
      })),
      consistency: input.inconsistencies.slice(0, 50).map((issue, index) => ({
        key: String(index),
        type: issue.type,
        severity: issue.severity,
        existingDescription: issue.description,
      })),
    };

    const prompt = `You are writing evidence-based explanations for a privacy scan of ${input.domain}.
Return ONLY valid JSON with exactly these objects: cookies, trackers, findings, consistency.
For cookies and trackers return {"key":{"description":"...","confidence":1-10}}.
For findings and consistency return {"key":"..."}.
Use the supplied observed evidence. Explain what was observed and its privacy relevance.
Do not invent vendor behavior, legal conclusions, data collection, or certainty that is not supported.
For a cookie such as _ga, explain its known Google Analytics measurement purpose while making clear that the scan observed the cookie, not its complete server-side behavior.
Keep each explanation concise (one or two sentences).

Observed artifacts:
${JSON.stringify(artifactInput, null, 2)}`;

    const buildFallback = () => {
      const cookieFallback: Record<string, { description: string; confidence: number }> = {};
      for (const cookie of input.cookies) {
        const name = cookie.name.toLowerCase();
        let description = `${cookie.name} was observed as a ${cookie.category.toLowerCase()} cookie${cookie.provider ? ` associated with ${cookie.provider}` : ''}. Its exact behavior should be confirmed from the site's vendor documentation.`;
        let confidence = 3;
        if (name === '_ga' || name.startsWith('_ga_') || cookie.provider === 'Google Analytics') {
          description = `${cookie.name} is a Google Analytics measurement cookie used to distinguish visitors and maintain analytics session information. The scan observed the cookie; it cannot confirm every server-side use.`;
          confidence = 8;
        }
        cookieFallback[cookie.name] = { description, confidence };
      }
      return {
        cookies: cookieFallback,
        trackers: Object.fromEntries(input.trackers.map((tracker) => [
          `${tracker.name}|${tracker.domain}`,
          { description: `${tracker.name} was observed contacting ${tracker.domain} as a ${tracker.type} tracker. ${tracker.risk || "Review the site's disclosure and consent controls for this service."}`, confidence: 4 },
        ])),
        findings: Object.fromEntries(input.findings.map((finding, index) => [
          String(index), `${finding.title}. Observed evidence: ${finding.evidence || 'No additional evidence was recorded.'} Recommended action: ${finding.recommendation || "Review this finding against the site's documented practices."}`,
        ])),
        consistency: Object.fromEntries(input.inconsistencies.map((issue, index) => [
          String(index), `${issue.type.replace(/_/g, ' ')} (${issue.severity}): ${issue.description}`,
        ])),
      };
    };

    let raw: string | null = null;
    const client = getClient();
    if (client) {
      try {
        const completion = await client.chat.completions.create({
          model: config.GROQ_ANALYSIS_MODEL,
          messages: [{ role: 'system', content: 'Return only the requested JSON.' }, { role: 'user', content: prompt }],
          temperature: 0,
          max_tokens: 1400,
          response_format: { type: 'json_object' },
        });
        raw = completion.choices[0]?.message?.content || null;
      } catch (error) {
        logger.warn({ err: error, domain: input.domain }, 'Observed artifact LLM enrichment failed');
      }
    }

    if (!raw && config.GEMINI_API_KEY) {
      raw = await this.callGeminiWithHistory([{ role: 'user', parts: [{ text: prompt }] }]);
    }
    if (!raw) return buildFallback();

    try {
      const parsed = parseJsonResponse(raw) as any;
      const cleanText = (value: unknown, fallback = '') => typeof value === 'string' ? value.trim().slice(0, 1200) : fallback;
      const cleanConfidence = (value: unknown) => {
        const number = typeof value === 'number' ? value : Number(value);
        return Number.isFinite(number) ? Math.max(1, Math.min(10, Math.round(number))) : 1;
      };
      const cookieMap: Record<string, { description: string; confidence: number }> = {};
      for (const [key, value] of Object.entries(parsed?.cookies || {})) {
        const item = value as any;
        const description = cleanText(typeof item === 'string' ? item : item?.description);
        if (description) cookieMap[key] = { description, confidence: cleanConfidence(item?.confidence) };
      }
      const trackerMap: Record<string, { description: string; confidence: number }> = {};
      for (const [key, value] of Object.entries(parsed?.trackers || {})) {
        const item = value as any;
        const description = cleanText(typeof item === 'string' ? item : item?.description);
        if (description) trackerMap[key] = { description, confidence: cleanConfidence(item?.confidence) };
      }
      const textMap = (value: unknown) => Object.fromEntries(
        Object.entries((value || {}) as Record<string, unknown>)
          .map(([key, text]) => [key, cleanText(text)])
          .filter(([, text]) => text)
      );
      // Keep evidence-based descriptions for artifacts the model omitted. This
      // prevents a valid-but-incomplete provider response from producing blank
      // cells in the report.
      const fallback = buildFallback();
      return {
        cookies: { ...fallback.cookies, ...cookieMap },
        trackers: { ...fallback.trackers, ...trackerMap },
        findings: { ...fallback.findings, ...textMap(parsed?.findings) },
        consistency: { ...fallback.consistency, ...textMap(parsed?.consistency) },
      };
    } catch (error) {
      logger.warn({ err: error, domain: input.domain }, 'Observed artifact LLM response was invalid');
      return buildFallback();
    }
  }

  async analyze(input: AnalysisInput): Promise<LLMAnalysisResult> {
    const prompt = buildAnalysisPrompt(input);
    const client = getClient();
    const maxAttempts = 3;

    if (!client) {
      // Use Gemini
      let contents: any[] = [
        {
          role: 'user',
          parts: [{ text: `${ANALYSIS_SYSTEM_PROMPT}\n\nUser input to analyze:\n${prompt}` }]
        }
      ];

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const geminiResponse = await this.callGeminiWithHistory(contents);
        if (geminiResponse) {
          const parsed = parseJsonResponse(geminiResponse);
          if (parsed) {
            logger.info({ domain: input.domain, findings: parsed.findings.length, attempt: attempt + 1 }, 'Gemini analysis complete and validated');
            // TEMPORARY LOG FOR DIAGNOSIS
            logger.info('--- RAW PARSED RESULT (PRE-CONTRACT) ---');
            logger.info(JSON.stringify(parsed.structuredData, null, 2));
            const fixed = enforceEvidenceContract(parsed, input.policyContents);
            return fixed;
          }

          // Generate validation error message
          let lastError = '';
          const cleaned = geminiResponse.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
          try {
            const rawParsed = JSON.parse(cleaned);
            const validated = LLMAnalysisResultSchema.safeParse(rawParsed);
            if (!validated.success) {
              lastError = JSON.stringify(validated.error.format(), null, 2);
            } else {
              lastError = 'Invalid JSON structure.';
            }
          } catch {
            lastError = 'JSON parsing failed. Your output was not valid JSON.';
          }

          logger.warn({ domain: input.domain, attempt: attempt + 1, error: lastError }, 'Gemini output failed validation, retrying with feedback');

          contents.push({
            role: 'model',
            parts: [{ text: geminiResponse }]
          });
          contents.push({
            role: 'user',
            parts: [{ text: `Your previous response failed validation. Errors:\n${lastError}\n\nPlease correct and return the full JSON matching the schema precisely. Return ONLY valid JSON.` }]
          });
        } else {
          break;
        }
      }
      logger.warn({ domain: input.domain }, '[fallback] Both LLM providers failed — using ruleBasedAnalysis');
    return ruleBasedAnalysis(input);
    }

    // Use Groq
    let messages = [
      { role: 'system', content: ANALYSIS_SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ];
    let lastResponse = '';
    let lastError = '';

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const currentMessages = attempt === 0 ? messages : [
          ...messages,
          { role: 'assistant', content: lastResponse },
          { role: 'user', content: `Your previous response failed validation. Errors:\n${lastError}\n\nPlease correct and return the full JSON matching the schema precisely. Return ONLY valid JSON.` }
        ];

        const completion = await client.chat.completions.create({
          model: config.GROQ_ANALYSIS_MODEL,
          messages: currentMessages as any,
          temperature: 0,
          max_tokens: 2048,
          response_format: { type: 'json_object' },
        });

        const responseText = completion.choices[0]?.message?.content || '';
        lastResponse = responseText;
        const parsed = parseJsonResponse(responseText);

        if (parsed) {
          logger.info({ domain: input.domain, findings: parsed.findings.length, attempt: attempt + 1 }, 'Groq analysis complete and validated');
          // TEMPORARY LOG FOR DIAGNOSIS
          logger.info('--- RAW PARSED RESULT (PRE-CONTRACT) ---');
          logger.info(JSON.stringify(parsed.structuredData, null, 2));
          const fixed = enforceEvidenceContract(parsed, input.policyContents);
          return fixed;
        }

        const cleaned = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        try {
          const rawParsed = JSON.parse(cleaned);
          const validated = LLMAnalysisResultSchema.safeParse(rawParsed);
          if (!validated.success) {
            lastError = JSON.stringify(validated.error.format(), null, 2);
          } else {
            lastError = 'Invalid JSON structure.';
          }
        } catch {
          lastError = 'JSON parsing failed. Your output was not valid JSON.';
        }

        logger.warn({ domain: input.domain, attempt: attempt + 1, error: lastError }, 'Groq output failed validation, retrying with feedback');
      } catch (err: any) {
        logger.error({ err, attempt: attempt + 1 }, 'Groq attempt failed');
        lastError = err?.message || 'Unknown request error.';
      }
    }

    // Try fallback fast model on Groq or Gemini fallback if primary failed
    logger.warn('Primary Groq analysis failed or failed validation, trying Gemini fallback');
    let fallbackContents: any[] = [
      {
        role: 'user',
        parts: [{ text: `${ANALYSIS_SYSTEM_PROMPT}\n\nUser input to analyze:\n${prompt}` }]
      }
    ];
    const geminiFallback = await this.callGeminiWithHistory(fallbackContents);
    if (geminiFallback) {
      const parsed = parseJsonResponse(geminiFallback);
      if (parsed) {
        // TEMPORARY LOG FOR DIAGNOSIS
        logger.info('--- RAW PARSED RESULT (PRE-CONTRACT) ---');
        logger.info(JSON.stringify(parsed.structuredData, null, 2));
        return enforceEvidenceContract(parsed, input.policyContents);
      }
    }

    logger.warn({ domain: input.domain }, '[fallback] Both LLM providers failed — using ruleBasedAnalysis');
    return ruleBasedAnalysis(input);
  }

  async checkPromptSafety(content: string): Promise<boolean> {
    const client = getClient();
    if (!client) return false;

    try {
      const completion = await client.chat.completions.create({
        model: config.GROQ_GUARD_MODEL,
        messages: [{ role: 'user', content: content.slice(0, 500) }],
        temperature: 1,
        max_tokens: 1,
      });

      const score = parseFloat(completion.choices[0]?.message?.content || '0');
      return score < 0.5;
    } catch {
      return false;
    }
  }

  async chat(
    input: AnalysisInput,
    message: string,
    history: Array<{ role: 'user' | 'model'; content: string }>
  ): Promise<{ message: string; triggerRescan: boolean }> {
    const prompt = buildAnalysisPrompt(input);
    const systemPrompt = `You are a friendly, informative, and helpful privacy compliance assistant for PrivacyGuard AI.
You are chatting with a user about the privacy risk report of the website: ${input.domain}.
Here is the current scan/report data for this website:
- Overall Risk: ${input.policyContents.length > 0 ? 'Analyzed' : 'Not Analyzed'}
- Cookies detected: ${input.cookies.length}
- Trackers detected: ${input.trackers.length}
- Technologies: ${input.technologies.map(t => t.name).join(', ')}

Please note:
1. Maintain an informative, friendly, and helpful tone.
2. Answer the user's questions accurately based on this scan data.
3. If the user asks a question that requires more data to answer (e.g. details about specific pages not scanned, forms, deeper privacy policy clauses not covered, or if they explicitly ask to run a deeper rescan/update the scan), you must trigger a rescan.
4. To trigger a rescan, your response MUST be a JSON object containing:
   {
     "message": "friendly explanation of why a rescan is being started to answer their question...",
     "triggerRescan": true
   }
5. If a rescan is NOT needed, return:
   {
     "message": "your friendly answer to their question...",
     "triggerRescan": false
   }
6. Do NOT output markdown outside of the JSON. Return only the JSON object.`;

    const client = getClient();
    if (client) {
      try {
        const groqHistory = history.map(h => ({
          role: h.role === 'user' ? 'user' : 'assistant',
          content: h.content
        })) as any[];
        
        groqHistory.push({
          role: 'user',
          content: `Context:\n${prompt}\n\nUser Question:\n${message}`
        });

        const completion = await client.chat.completions.create({
          model: config.GROQ_MODEL,
          messages: [
            { role: 'system', content: systemPrompt },
            ...groqHistory
          ],
          temperature: 0.7,
          max_tokens: 1024,
          response_format: { type: 'json_object' },
        });

        const responseText = completion.choices[0]?.message?.content || '';
        try {
          const parsed = JSON.parse(responseText);
          if (parsed && typeof parsed.message === 'string') {
            return {
              message: parsed.message,
              triggerRescan: !!parsed.triggerRescan
            };
          }
        } catch {
          // Ignore parse errors and fall through
        }
      } catch (err) {
        logger.error({ err }, 'Groq Chat failed');
      }
    }

    const fullHistory = history.map(h => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: h.content }]
    }));

    // Add current context and message to the request
    fullHistory.push({
      role: 'user',
      parts: [{ text: `${systemPrompt}\n\nContext:\n${prompt}\n\nUser Question:\n${message}` }]
    });

    if (config.GEMINI_API_KEY) {
      try {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent';
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-goog-api-key': config.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: fullHistory
          }),
        });

        if (response.ok) {
          const data = await response.json() as any;
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
          try {
            const parsed = JSON.parse(cleaned);
            if (parsed && typeof parsed.message === 'string') {
              return {
                message: parsed.message,
                triggerRescan: !!parsed.triggerRescan
              };
            }
          } catch {
            // If JSON parsing fails, treat the whole response as the message
            return { message: text || "I'm sorry, I couldn't process that response.", triggerRescan: false };
          }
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
  /**
   * Generates an optional human-readable 2-3 sentence summary narrative.
   * This is purely cosmetic — it is NOT used in scoring.
   * Falls back gracefully if no API key is configured.
   */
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
