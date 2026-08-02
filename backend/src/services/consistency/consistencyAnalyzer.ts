import Groq from 'groq-sdk';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';

export interface Inconsistency {
  type: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
}

export interface ConsistencyResult {
  consistency_score: number | null;
  inconsistencies: Inconsistency[];
  inconsistency_count: number;
  summary: string;
}

let groqClient: Groq | null = null;

function getGroqClient(): Groq | null {
  if (!config.GROQ_API_KEY) return null;
  if (!groqClient) {
    groqClient = new Groq({ apiKey: config.GROQ_API_KEY });
  }
  return groqClient;
}

async function callLLM(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const client = getGroqClient();
  if (client) {
    try {
      const completion = await client.chat.completions.create({
        model: config.GROQ_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.1,
        max_tokens: 1500,
        response_format: { type: 'json_object' },
      });
      return completion.choices[0]?.message?.content || null;
    } catch (err) {
      logger.error({ err }, 'Groq consistency analysis failed');
    }
  }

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
          contents: [
            {
              parts: [
                {
                  text: `${systemPrompt}\n\nUser input to analyze:\n${userPrompt}`,
                },
              ],
            },
          ],
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as any;
        return data.candidates?.[0]?.content?.parts?.[0]?.text || null;
      }
    } catch (err) {
      logger.error({ err }, 'Gemini consistency analysis failed');
    }
  }

  return null;
}

function parseJsonResponse(text: string): {
  consistency_score: number;
  inconsistencies: Inconsistency[];
  summary: string;
} | null {
  try {
    const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(cleaned);
  } catch {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalise(text: string): string {
  return text.toLowerCase().trim();
}

function anyMatch(needles: string[], haystackItems: string[]): boolean {
  if (!haystackItems) return false;
  const haystack = haystackItems.map(normalise).join(' ');
  return needles.some(n => haystack.includes(normalise(n)));
}

function checkCookieDisclosure(policy: any, behavior: any): Inconsistency[] {
  const issues: Inconsistency[] = [];
  if ((behavior.cookie_count || 0) === 0) return issues;

  const cookieKeywords = ["cookie", "cookies", "tracking cookie", "browser storage"];
  const collected = policy.data_collected;
  const purpose = policy.purpose;
  
  const isCollectedSilent = !collected || collected.status === 'silent';
  const isPurposeSilent = !purpose || purpose.status === 'silent';

  const collectedDetails = collected?.details || [];
  const purposeDetails = purpose?.details || [];
  const haystack = [...collectedDetails, ...purposeDetails];
  
  if (collected?.status === 'explicitly_denied' || purpose?.status === 'explicitly_denied') {
    issues.push({
      type: "contradictory_cookies",
      severity: "HIGH",
      description: `The privacy policy explicitly claims that cookies or browser storage are not used, but the site sets ${behavior.cookie_count} cookie(s).`
    });
  } else if (isCollectedSilent && isPurposeSilent) {
    issues.push({
      type: "undisclosed_cookies",
      severity: "HIGH",
      description: `The site sets ${behavior.cookie_count} cookie(s) but the privacy policy is silent on cookies and browser tracking.`
    });
  } else if (!anyMatch(cookieKeywords, haystack)) {
    issues.push({
      type: "undisclosed_cookies",
      severity: "HIGH",
      description: `The site sets ${behavior.cookie_count} cookie(s) but the privacy policy disclosures do not mention cookies or browser tracking.`
    });
  }
  return issues;
}

function checkThirdPartyDisclosure(policy: any, behavior: any): Inconsistency[] {
  const issues: Inconsistency[] = [];
  const tpCount = behavior.third_party_domain_count || 0;
  if (tpCount === 0) return issues;

  const tpKeywords = [
    "third party", "third-party", "partners", "share data",
    "shared with", "service providers", "vendors"
  ];
  const sharing = policy.third_party_sharing;
  const isSilent = !sharing || sharing.status === 'silent';
  const details = sharing?.details || [];

  if (sharing?.status === 'explicitly_denied') {
    issues.push({
      type: "contradictory_third_parties",
      severity: "HIGH",
      description: `The privacy policy explicitly claims that personal data is not shared with third parties, but the site contacted ${tpCount} third-party domain(s).`
    });
  } else if (isSilent) {
    issues.push({
      type: "undisclosed_third_parties",
      severity: "HIGH",
      description: `The site contacted ${tpCount} third-party domain(s) but the privacy policy is silent on third-party data sharing.`
    });
  } else if (!anyMatch(tpKeywords, details)) {
    const domainsStr = behavior.third_party_domains ? behavior.third_party_domains.slice(0, 5).join(', ') : '';
    const ellipsis = tpCount > 5 ? '…' : '';
    issues.push({
      type: "undisclosed_third_parties",
      severity: "HIGH",
      description: `The site contacted ${tpCount} third-party domain(s) (${domainsStr}${ellipsis}) but the privacy policy disclosures do not mention third-party data sharing.`
    });
  }
  return issues;
}

function checkTrackerDisclosure(policy: any, behavior: any): Inconsistency[] {
  const issues: Inconsistency[] = [];
  const trackerCount = behavior.tracker_count || 0;
  if (trackerCount === 0) return issues;

  const trackerKeywords = [
    "analytics", "tracking", "tracker", "advertising", "ad networks",
    "marketing", "pixel", "beacon"
  ];
  const collectedDetails = policy.data_collected?.details || [];
  const purposeDetails = policy.purpose?.details || [];
  const sharingDetails = policy.third_party_sharing?.details || [];
  const haystack = [...collectedDetails, ...purposeDetails, ...sharingDetails];

  const isSilent = 
    (!policy.data_collected || policy.data_collected.status === 'silent') &&
    (!policy.purpose || policy.purpose.status === 'silent') &&
    (!policy.third_party_sharing || policy.third_party_sharing.status === 'silent');

  if (isSilent) {
    issues.push({
      type: "undisclosed_trackers",
      severity: "HIGH",
      description: `The site loaded ${trackerCount} known tracker script(s) / beacon(s) but the privacy policy is silent on analytics, advertising, or tracking.`
    });
  } else if (!anyMatch(trackerKeywords, haystack)) {
    issues.push({
      type: "undisclosed_trackers",
      severity: "HIGH",
      description: `The site loaded ${trackerCount} known tracker script(s) / beacon(s) but the privacy policy disclosures do not cover analytics or advertising tracking.`
    });
  } else if (trackerCount >= 5) {
    issues.push({
      type: "excessive_trackers",
      severity: "MEDIUM",
      description: `The policy discloses tracking, but ${trackerCount} distinct tracker(s) were detected — unusually high for most websites.`
    });
  }
  return issues;
}

function checkStorageDisclosure(policy: any, behavior: any): Inconsistency[] {
  const issues: Inconsistency[] = [];
  const storageKeys = behavior.storage_keys || [];
  if (storageKeys.length === 0) return issues;

  const storageKeywords = [
    "local storage", "localstorage", "session storage",
    "browser storage", "web storage"
  ];
  const collectedDetails = policy.data_collected?.details || [];
  const purposeDetails = policy.purpose?.details || [];
  const haystack = [...collectedDetails, ...purposeDetails];

  const isSilent = 
    (!policy.data_collected || policy.data_collected.status === 'silent') &&
    (!policy.purpose || policy.purpose.status === 'silent');

  if (isSilent) {
    issues.push({
      type: "undisclosed_storage",
      severity: "LOW",
      description: `The site wrote ${storageKeys.length} key(s) to browser storage (localStorage/sessionStorage) but the policy is silent on local storage or web storage usage.`
    });
  } else if (!anyMatch(storageKeywords, haystack)) {
    issues.push({
      type: "undisclosed_storage",
      severity: "LOW",
      description: `The site wrote ${storageKeys.length} key(s) to browser storage (localStorage/sessionStorage) but the policy does not mention this.`
    });
  }
  return issues;
}

function checkSecureCookies(policy: any, behavior: any): Inconsistency[] {
  const issues: Inconsistency[] = [];
  const cookies = behavior.cookies || [];
  if (cookies.length === 0) return issues;

  const insecure = cookies.filter((c: any) => !c.secure || !c.httpOnly);
  if (insecure.length === 0) return issues;

  const security = policy.security;
  const isSilent = !security || security.status === 'silent';
  const details = security?.details || [];
  const strongClaimKeywords = ["encrypt", "secure", "https", "ssl", "tls", "protection"];
  const claimsStrong = anyMatch(strongClaimKeywords, details);

  if (claimsStrong && insecure.length > 0) {
    issues.push({
      type: "insecure_cookies_vs_policy",
      severity: "MEDIUM",
      description: `The policy claims strong security measures, yet ${insecure.length} cookie(s) are missing the Secure and/or HttpOnly flags, making them accessible via JavaScript or plain HTTP.`
    });
  }
  return issues;
}

const SEVERITY_DEDUCTIONS = { HIGH: 20, MEDIUM: 10, LOW: 5 };

function computeScore(inconsistencies: Inconsistency[]): number {
  const totalDeduction = inconsistencies.reduce((sum, i) => sum + (SEVERITY_DEDUCTIONS[i.severity] || 5), 0);
  return Math.max(0, 100 - totalDeduction);
}

function ruleBasedConsistency(policyData: any, behaviorData: any): ConsistencyResult {
  const inconsistencies: Inconsistency[] = [
    ...checkCookieDisclosure(policyData, behaviorData),
    ...checkThirdPartyDisclosure(policyData, behaviorData),
    ...checkTrackerDisclosure(policyData, behaviorData),
    ...checkStorageDisclosure(policyData, behaviorData),
    ...checkSecureCookies(policyData, behaviorData),
  ];

  const score = computeScore(inconsistencies);
  const highCount = inconsistencies.filter(i => i.severity === 'HIGH').length;
  const medCount = inconsistencies.filter(i => i.severity === 'MEDIUM').length;

  let verdict = '';
  if (score >= 80) {
    verdict = "✅ Good consistency — the website's behavior largely matches its privacy policy.";
  } else if (score >= 50) {
    verdict = `⚠️ Moderate issues — ${highCount} high-severity and ${medCount} medium-severity discrepancies found between the policy and actual site behavior.`;
  } else {
    verdict = `🚨 Poor consistency — ${highCount} high-severity discrepancies detected. The site's actual behavior significantly diverges from its stated privacy policy.`;
  }

  return {
    consistency_score: score,
    inconsistencies,
    inconsistency_count: inconsistencies.length,
    summary: verdict,
  };
}

export async function analyzeConsistency(policyData: any, behaviorData: any): Promise<ConsistencyResult> {
  const ruleBased = ruleBasedConsistency(policyData, behaviorData);

  // If no API keys are available, fall back immediately to rule-based results
  if (!config.GROQ_API_KEY && !config.GEMINI_API_KEY) {
    return ruleBased;
  }

  const systemPrompt = `You are a privacy policy compliance consistency auditor.
Compare the website's stated Privacy Policy Claims against the Observed Browser Behavior to find any inconsistencies, omissions, or conflicts.
Eliminate any false positives from the rule-based scanner if the policy disclosures (e.g. data categories or third parties mentioned) logically cover the observed behavior.
Also identify any new semantic inconsistencies (e.g., policy explicitly promising no tracking, yet trackers are loaded).

You MUST return a JSON object with this exact structure:
{
  "consistency_score": 0-100,
  "inconsistencies": [
    {
      "type": "string",
      "severity": "HIGH|MEDIUM|LOW",
      "description": "string"
    }
  ],
  "summary": "1-2 sentence final consistency verdict."
}`;

  const defaultSection = { status: 'silent', details: [], evidence_quotes: [] };
  const userPrompt = `
--- POLICY DISCLOSURES ---
Data Collected: ${JSON.stringify(policyData.data_collected || defaultSection)}
Purposes: ${JSON.stringify(policyData.purpose || defaultSection)}
Third Party Sharing: ${JSON.stringify(policyData.third_party_sharing || defaultSection)}
Security Claims: ${JSON.stringify(policyData.security || defaultSection)}

--- OBSERVED BEHAVIOR ---
Total Cookies: ${behaviorData.cookie_count || 0}
Cookies: ${JSON.stringify((behaviorData.cookies || []).map((c: any) => ({ name: c.name, category: c.category, isThirdParty: c.isThirdParty, secure: c.secure })))}
Total Trackers: ${behaviorData.tracker_count || 0}
Trackers: ${JSON.stringify((behaviorData.trackers || []).map((t: any) => ({ name: t.name, type: t.type, domain: t.domain })))}
Storage Keys: ${JSON.stringify(behaviorData.storage_keys || [])}

--- RULE-BASED SUSPECTED INCONSISTENCIES ---
${JSON.stringify(ruleBased.inconsistencies.map(i => ({ type: i.type, severity: i.severity, description: i.description })))}

Audit these inputs. Return the verified and new inconsistencies list, a computed score, and a final summary. Return ONLY valid JSON.`;

  const response = await callLLM(systemPrompt, userPrompt);
  if (response) {
    const parsed = parseJsonResponse(response);
    if (parsed && typeof parsed.consistency_score === 'number' && Array.isArray(parsed.inconsistencies)) {
      return {
        consistency_score: parsed.consistency_score,
        inconsistencies: parsed.inconsistencies,
        inconsistency_count: parsed.inconsistencies.length,
        summary: parsed.summary || ruleBased.summary
      };
    }
  }

  logger.warn('Failed to run LLM consistency analysis, using rule-based results');
  return ruleBased;
}
