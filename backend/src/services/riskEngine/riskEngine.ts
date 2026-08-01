import type {
  LLMAnalysisResult,
} from '../../types/index.js';
import type { CookieAnalysisResult } from '../cookieAnalyzer/cookieAnalyzer.js';
import type { SecurityAnalysisResult } from '../crawler/securityAnalyzer.js';
import type { TrackerAnalysisResult } from '../crawler/trackerDetector.js';

export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface PolicySubScores {
  DS: number; // Data Sensitivity
  TS: number; // Third-Party Sharing
  CS: number; // Collection Scope
  PL: number; // Purpose Limitation
  CM: number; // Consent Mechanism
  RP: number; // Retention Period
  UR: number; // User Rights
  SM: number; // Security Measures
  RC: number; // Regulatory Compliance
  TR: number; // Transparency
}

export interface RiskReportResult {
  overallRisk: RiskLevel;
  overallScore: number;
  scores: PolicySubScores;
  // Legacy-compatible flat score map for UI and DB (mapped from sub-scores)
  legacyScores: Record<string, number>;
  findings: Array<{
    category: string;
    severity: string;
    title: string;
    description?: string;
    evidence?: string;
    recommendation?: string;
    pageUrl?: string;
  }>;
  summary: string;
  interactionMultiplierApplied: boolean;
}

// ─── PDF Framework: Variable Weights (sum = 1.0) ───────────────────────────
const VARIABLE_WEIGHTS: Record<keyof PolicySubScores, number> = {
  DS: 0.18, // Data Sensitivity
  TS: 0.16, // Third-Party Sharing
  CS: 0.14, // Collection Scope
  PL: 0.10, // Purpose Limitation
  CM: 0.10, // Consent Mechanism
  RP: 0.08, // Retention Period
  UR: 0.08, // User Rights
  SM: 0.06, // Security Measures
  RC: 0.06, // Regulatory Compliance
  TR: 0.04, // Transparency
};

// ─── PDF Framework: Derive sub-scores from LLM structuredData & crawl data ──
//
// The LLM's job is to extract and categorize policy text (status + evidence_quotes).
// This engine converts those categorical extractions into numeric sub-scores (0–10).
// All scoring logic is deterministic and authored in this file.

function deriveDSScore(
  structuredData: LLMAnalysisResult['structuredData'],
  trackerAnalysis: TrackerAnalysisResult
): number {
  const dataSection = structuredData?.data_collected;
  const hasAdvTrackers = trackerAnalysis.trackers.some(t => t.type === 'advertising');
  const details = dataSection?.details || [];

  // Signals of sensitive data collection
  const sensitiveTerms = ['health', 'biometric', 'financial', 'location', 'government', 'race', 'religion', 'sexual', 'political', 'children', 'minor'];
  const hasSensitiveTerms = details.some(d => sensitiveTerms.some(t => d.toLowerCase().includes(t)));

  const piiTerms = ['email', 'name', 'phone', 'address', 'ip', 'device', 'identifier', 'personal'];
  const hasBasicPII = details.some(d => piiTerms.some(t => d.toLowerCase().includes(t)));

  if (hasSensitiveTerms || hasAdvTrackers) return 8.5; // Protected/Sensitive
  if (hasBasicPII || details.length > 3) return 6.5;   // Basic PII range
  if (details.length > 0) return 3.5;                   // Minimal
  if (dataSection?.status === 'explicitly_denied') return 1.0;
  return 5.0; // Unknown / silent
}

function deriveTSScore(
  structuredData: LLMAnalysisResult['structuredData'],
  trackerAnalysis: TrackerAnalysisResult
): number {
  const section = structuredData?.third_party_sharing;
  const advTrackers = trackerAnalysis.trackers.filter(t => t.type === 'advertising');
  const allTrackers = trackerAnalysis.trackers;

  if (advTrackers.length > 0) return 8.5; // Direct Sale / Ad Networks
  if (allTrackers.length > 5) return 6.5; // Broad third-party sharing
  if (allTrackers.length > 0 && section?.status === 'disclosed') return 3.5; // Essential vendors, disclosed
  if (section?.status === 'explicitly_denied' && allTrackers.length === 0) return 0.5; // Zero sharing
  if (section?.status === 'silent' && allTrackers.length > 0) return 7.0; // Undisclosed sharing — high risk
  if (section?.status === 'silent') return 4.0;
  return 2.5;
}

function deriveCSScore(
  structuredData: LLMAnalysisResult['structuredData'],
  trackerAnalysis: TrackerAnalysisResult,
  cookieAnalysis: CookieAnalysisResult
): number {
  const details = structuredData?.data_collected?.details || [];
  const allTrackers = trackerAnalysis.trackers;
  const thirdPartyCookies = cookieAnalysis.cookies.filter(c => c.isThirdParty);

  // Cross-context or off-site enrichment signals
  const crossContextTerms = ['profile', 'infer', 'combine', 'enrich', 'cross-site', 'cross-context', 'third-party data'];
  const hasCrossContext = details.some(d => crossContextTerms.some(t => d.toLowerCase().includes(t)));

  if (hasCrossContext) return 8.8;
  if (allTrackers.length > 5 || thirdPartyCookies.length > 5) return 6.3;
  if (allTrackers.length > 0 || details.length > 3) return 3.8;
  return 1.0;
}

function deriveRPScore(
  structuredData: LLMAnalysisResult['structuredData'],
  cookieAnalysis: CookieAnalysisResult
): number {
  const section = structuredData?.retention;
  const details = section?.details || [];

  // Calculate max cookie retention from crawl data (in days)
  const maxCookieDays = cookieAnalysis.cookies.reduce((max, c) => {
    if (!c.expires) return max;
    const expiry = new Date(c.expires);
    const days = Math.max(0, (expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    return Math.max(max, days);
  }, 0);

  const indefiniteTerms = ['indefinitely', 'no expiry', 'permanent', 'unlimited', 'as long as'];
  const multiYearTerms = ['years', 'annually', '2 year', '3 year', '5 year'];

  const hasIndefinite = details.some(d => indefiniteTerms.some(t => d.toLowerCase().includes(t)));
  const hasMultiYear = details.some(d => multiYearTerms.some(t => d.toLowerCase().includes(t)));

  // Runtime override: detected cookie lifetime overrides declared policy claim
  if (maxCookieDays > 365) return 9.0;       // INDEFINITE
  if (maxCookieDays > 90) return 6.5;        // MULTI_YEAR
  if (hasIndefinite || section?.status === 'silent') return 8.0;
  if (hasMultiYear) return 6.5;
  if (section?.status === 'explicitly_denied') return 1.0; // Session-only, transient
  if (section?.status === 'disclosed') return 3.5;
  return 5.0;
}

function derivePLScore(
  structuredData: LLMAnalysisResult['structuredData']
): number {
  const section = structuredData?.purpose;
  const details = section?.details || [];

  const vagueTerms = ['improve', 'various purposes', 'business purposes', 'as needed', 'at our discretion'];
  const hasVague = details.some(d => vagueTerms.some(t => d.toLowerCase().includes(t)));

  if (section?.status === 'silent') return 9.0;         // Unrestricted
  if (hasVague || details.length > 5) return 6.5;       // Broad
  if (details.length > 0 && !hasVague) return 3.5;      // Specific
  if (section?.status === 'explicitly_denied') return 1.0;
  return 5.0;
}

function deriveCMScore(
  structuredData: LLMAnalysisResult['structuredData']
): number {
  // Inferred from user_rights and risks sections — no direct consent field in structuredData
  const rightsSection = structuredData?.user_rights;
  const risksSection = structuredData?.risks;
  const risksDetails = risksSection?.details || [];

  const forcedTerms = ['no opt-out', 'cannot opt out', 'consent required to use'];
  const implicitTerms = ['by using', 'continued use', 'browsing means you agree'];
  const hasForcedConsent = risksDetails.some(d => forcedTerms.some(t => d.toLowerCase().includes(t)));
  const hasImplicit = risksDetails.some(d => implicitTerms.some(t => d.toLowerCase().includes(t)));

  if (hasForcedConsent) return 8.5;                       // Forced
  if (hasImplicit) return 5.5;                            // Implicit
  if (rightsSection?.status === 'disclosed') return 2.5; // Explicit general
  if (rightsSection?.status === 'explicitly_denied') return 1.0;
  return 5.5; // Unknown = implicit assumed
}

function deriveURScore(
  structuredData: LLMAnalysisResult['structuredData']
): number {
  const section = structuredData?.user_rights;
  const details = section?.details || [];

  const fullRightsTerms = ['access', 'delete', 'erasure', 'portability', 'rectify', 'correct', 'opt-out', 'withdraw'];
  const limitedRightsTerms = ['contact us', 'may request', 'we may decline'];

  const fullRightsCount = details.filter(d => fullRightsTerms.some(t => d.toLowerCase().includes(t))).length;
  const isLimited = details.some(d => limitedRightsTerms.some(t => d.toLowerCase().includes(t)));

  if (section?.status === 'silent' || section?.status === 'explicitly_denied') return 9.0;
  if (fullRightsCount >= 3) return 1.0;  // Automated dashboard level
  if (fullRightsCount >= 1 && !isLimited) return 3.5;
  if (isLimited) return 6.5;
  return 6.0;
}

function deriveSMScore(
  structuredData: LLMAnalysisResult['structuredData'],
  securityAnalysis: SecurityAnalysisResult
): number {
  const section = structuredData?.security;
  const details = section?.details || [];
  const missingHeaderCount = securityAnalysis.findings.filter(f => f.severity === 'Medium' || f.severity === 'High').length;

  const comprehensiveTerms = ['encryption', 'tls', 'ssl', 'iso 27001', 'soc 2', 'penetration test', 'audit'];
  const genericTerms = ['industry standard', 'reasonable measures', 'appropriate safeguards'];

  const hasComprehensive = details.some(d => comprehensiveTerms.some(t => d.toLowerCase().includes(t)));
  const hasGeneric = details.some(d => genericTerms.some(t => d.toLowerCase().includes(t)));

  if (section?.status === 'silent' || missingHeaderCount > 4) return 9.0; // Silent
  if (!hasComprehensive && hasGeneric) return 6.5;                          // Generic
  if (hasComprehensive && missingHeaderCount <= 2) return 1.0;             // Comprehensive
  return 3.5;
}

function deriveRCScore(
  structuredData: LLMAnalysisResult['structuredData']
): number {
  const allSections = [
    structuredData?.data_collected,
    structuredData?.purpose,
    structuredData?.third_party_sharing,
    structuredData?.user_rights,
    structuredData?.retention,
    structuredData?.security,
  ];

  const disclosedCount = allSections.filter(s => s?.status === 'disclosed').length;
  const silentCount = allSections.filter(s => s?.status === 'silent').length;

  // More silent sections = less regulatory alignment
  if (silentCount >= 4) return 8.5;  // Non-compliant
  if (silentCount >= 2) return 5.5;  // Incomplete
  if (disclosedCount >= 5) return 0.5; // Global alignment
  return 2.5;
}

function deriveTRScore(
  structuredData: LLMAnalysisResult['structuredData'],
  llmResult: LLMAnalysisResult
): number {
  // Transparency is approximated by how much evidence the LLM could actually find
  const allSections = [
    structuredData?.data_collected,
    structuredData?.purpose,
    structuredData?.third_party_sharing,
    structuredData?.user_rights,
  ];

  const avgEvidenceQuotes = allSections.reduce((sum, s) => sum + (s?.evidence_quotes?.length || 0), 0) / allSections.length;
  const totalFindings = llmResult.findings.length;

  if (avgEvidenceQuotes === 0 && totalFindings === 0) return 9.0; // Obfuscated
  if (avgEvidenceQuotes < 1) return 6.5;                          // Dense legalese
  if (avgEvidenceQuotes >= 2) return 1.0;                         // Plain language
  return 3.5;
}

// ─── Main Risk Engine ─────────────────────────────────────────────────────────

export class RiskEngine {
  computeReport(
    llmResult: LLMAnalysisResult,
    cookieAnalysis: CookieAnalysisResult,
    trackerAnalysis: TrackerAnalysisResult,
    securityAnalysis: SecurityAnalysisResult,
    hasPrivacyPolicy: boolean
  ): RiskReportResult {
    const sd = llmResult.structuredData;

    // ── Step 1: Derive all 10 sub-scores from LLM extractions + crawl data ──
    const scores: PolicySubScores = {
      DS: deriveDSScore(sd, trackerAnalysis),
      TS: deriveTSScore(sd, trackerAnalysis),
      CS: deriveCSScore(sd, trackerAnalysis, cookieAnalysis),
      RP: deriveRPScore(sd, cookieAnalysis),
      PL: derivePLScore(sd),
      CM: deriveCMScore(sd),
      UR: deriveURScore(sd),
      SM: deriveSMScore(sd, securityAnalysis),
      RC: deriveRCScore(sd),
      TR: deriveTRScore(sd, llmResult),
    };

    // If no privacy policy was found at all — elevate all critical dimensions
    if (!hasPrivacyPolicy) {
      scores.TR = Math.max(scores.TR, 9.0);
      scores.RC = Math.max(scores.RC, 8.5);
      scores.UR = Math.max(scores.UR, 8.0);
    }

    // ── Step 2: Weighted sum R = 10 × μ × Σ(wᵢ × Vᵢ) ─────────────────────
    let weightedSum = 0.0;
    for (const key of Object.keys(VARIABLE_WEIGHTS) as Array<keyof PolicySubScores>) {
      weightedSum += VARIABLE_WEIGHTS[key] * scores[key];
    }

    // ── Step 3: Amplification multiplier μ (PDF Section 3.3) ─────────────────
    // 25% non-linear surge when high data sensitivity AND high third-party sharing co-occur
    const interactionMultiplierApplied = scores.DS >= 8.0 && scores.TS >= 7.0;
    const mu = interactionMultiplierApplied ? 1.25 : 1.00;

    // ── Step 4: Final score R = min(100, 10 × μ × weightedSum) ───────────────
    const rawScore = 10.0 * mu * weightedSum;
    const overallScore = Math.min(100.0, Math.round(rawScore * 10) / 10);

    // ── Step 5: Risk Level Classification Matrix (PDF Table 2) ───────────────
    let overallRisk: RiskLevel;
    if (overallScore >= 75.0) overallRisk = 'CRITICAL';
    else if (overallScore >= 50.0) overallRisk = 'HIGH';
    else if (overallScore >= 25.0) overallRisk = 'MEDIUM';
    else overallRisk = 'LOW';

    // ── Step 6: Build findings from LLM + crawl data ─────────────────────────
    const findings = [...llmResult.findings];

    // Add crawl-derived findings
    for (const tracker of trackerAnalysis.trackers) {
      if (!findings.some(f => f.title.includes(tracker.name))) {
        findings.push({
          category: 'Trackers',
          severity: tracker.type === 'advertising' ? 'High' : 'Medium',
          title: `${tracker.name} tracking detected`,
          evidence: tracker.evidence || tracker.risk || '',
          recommendation: `Ensure ${tracker.name} is disclosed in privacy and cookie policies`,
        });
      }
    }

    for (const f of securityAnalysis.findings) {
      if (!findings.some(e => e.title === f.title)) {
        findings.push({
          category: 'Security',
          severity: f.severity,
          title: f.title,
          evidence: f.evidence,
          recommendation: f.recommendation,
        });
      }
    }

    if (interactionMultiplierApplied) {
      findings.push({
        category: 'Scoring Note',
        severity: 'Info',
        title: 'Compounding risk multiplier applied (μ = 1.25)',
        evidence: `High data sensitivity (DS=${scores.DS}) combined with high third-party sharing (TS=${scores.TS}) triggered a 25% non-linear risk amplification per the PDF scoring framework.`,
        recommendation: 'Reduce data sensitivity exposure or limit third-party data sharing.',
      });
    }

    if (!hasPrivacyPolicy) {
      findings.unshift({
        category: 'Privacy Policy',
        severity: 'Critical',
        title: 'No privacy policy found',
        evidence: 'Discovery engine could not locate a privacy policy page',
        recommendation: 'Publish a comprehensive privacy policy accessible from the homepage footer',
      });
    }

    // ── Step 7: Sort findings by severity ─────────────────────────────────────
    const severityOrder: Record<string, number> = {
      Critical: 0, CRITICAL: 0,
      High: 1, HIGH: 1,
      Medium: 2, MEDIUM: 2,
      Low: 3, LOW: 3,
      Info: 4, INFO: 4,
    };
    findings.sort((a, b) => (severityOrder[a.severity] ?? 5) - (severityOrder[b.severity] ?? 5));

    // ── Step 8: Legacy score map for UI / DB compatibility ────────────────────
    // Maps the PDF sub-scores back to the existing DB schema field names
    // (inverted: PDF scores are risk 0–10; legacy scores are quality 0–100)
    const legacyScores: Record<string, number> = {
      privacyTransparency: Math.round((1 - scores.TR / 10) * 100),
      cookieCompliance:    Math.round((1 - scores.RP / 10) * 100),
      security:            Math.round((1 - scores.SM / 10) * 100),
      thirdPartyRisk:      Math.round((1 - scores.TS / 10) * 100),
      dataRetention:       Math.round((1 - scores.RP / 10) * 100),
      dataCollection:      Math.round((1 - scores.CS / 10) * 100),
      internationalTransfer: Math.round((1 - scores.RC / 10) * 100),
      userRights:          Math.round((1 - scores.UR / 10) * 100),
      childrenPrivacy:     80,
      aiDataUsage:         80,
    };

    return {
      overallRisk,
      overallScore,
      scores,
      legacyScores,
      findings: findings.slice(0, 50),
      summary: llmResult.summary,
      interactionMultiplierApplied,
    };
  }

  getCategoryRisk(score: number): { level: RiskLevel; label: string; color: string } {
    // Score here is a PDF sub-score (0–10, where 10 = highest risk)
    // Convert to risk level thresholds proportionally
    const riskScore = score * 10; // scale to 0–100
    let level: RiskLevel;
    if (riskScore >= 75) level = 'CRITICAL';
    else if (riskScore >= 50) level = 'HIGH';
    else if (riskScore >= 25) level = 'MEDIUM';
    else level = 'LOW';

    const labels: Record<RiskLevel, string> = {
      CRITICAL: 'Critical Risk',
      HIGH: 'High Risk',
      MEDIUM: 'Medium Risk',
      LOW: 'Low Risk',
    };
    const colors: Record<RiskLevel, string> = {
      CRITICAL: '#dc2626',
      HIGH: '#ea580c',
      MEDIUM: '#ca8a04',
      LOW: '#16a34a',
    };
    return { level, label: labels[level], color: colors[level] };
  }
}

export const riskEngine = new RiskEngine();
