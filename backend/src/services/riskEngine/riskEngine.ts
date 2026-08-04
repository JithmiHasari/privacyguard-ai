import type { EvidenceBasis } from '../../types/index.js';
import type { CookieAnalysisResult } from '../cookieAnalyzer/cookieAnalyzer.js';
import type { SecurityAnalysisResult } from '../crawler/securityAnalyzer.js';
import type { TrackerAnalysisResult } from '../crawler/trackerDetector.js';
import type { PolicyAnalysisResult } from '../policyAnalyzer/policyAnalyzer.js';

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
  legacyScores: Record<string, number | null>;
  evidenceBasis: EvidenceBasis;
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

// ─── Weights (sum = 1.0) ──────────────────────────────────────────────────────
const VARIABLE_WEIGHTS: Record<keyof PolicySubScores, number> = {
  DS: 0.18,
  TS: 0.16,
  CS: 0.14,
  PL: 0.10,
  CM: 0.10,
  RP: 0.08,
  UR: 0.08,
  SM: 0.06,
  RC: 0.06,
  TR: 0.04,
};

// ─── Clamp helper ────────────────────────────────────────────────────────────
function clamp(val: number, min = 0.5, max = 9.5): number {
  return Math.max(min, Math.min(max, val));
}

// ─── Domain Context Sensitivity Classification ─────────────────────────────

export interface DomainContext {
  category: 'CONFIDENTIAL_HEALTH' | 'FINANCIAL' | 'CHILDREN' | 'GENERAL_ECOMMERCE' | 'INFORMATIONAL';
  sensitivityMultiplier: number;
  reason: string;
}

export function detectDomainContext(
  domain: string,
  sensitiveTermsCount: number,
  htmlText: string = ''
): DomainContext {
  const text = (domain + ' ' + htmlText).toLowerCase();

  // Confidential Medical / HIV / Mental Health / Reproductive Health Detection
  const healthMatch = /hiv|aids|diagnosis|patient|medical|clinic|testing|therapy|prescription|pharmacy|mental health|reproductive|std|sti|treatment/i.test(text);
  if (healthMatch || sensitiveTermsCount >= 3) {
    return {
      category: 'CONFIDENTIAL_HEALTH',
      sensitivityMultiplier: 1.85,
      reason: 'Confidential health & medical service context — third-party tracking carries extreme personal & social harm risks.'
    };
  }

  // Financial / Crypto / Banking Detection
  const financeMatch = /banking|loan|credit card|social security|ssn|tax|crypto|investment|insurance/i.test(text);
  if (financeMatch) {
    return {
      category: 'FINANCIAL',
      sensitivityMultiplier: 1.50,
      reason: 'Financial & transaction data context — heightened data security required.'
    };
  }

  // Children / Education Detection
  const kidsMatch = /child|minor|coppa|k-12|school|student|under 13/i.test(text);
  if (kidsMatch) {
    return {
      category: 'CHILDREN',
      sensitivityMultiplier: 1.65,
      reason: 'Minors & children data context — COPPA compliance required.'
    };
  }

  // Default E-commerce / General site
  return {
    category: 'GENERAL_ECOMMERCE',
    sensitivityMultiplier: 1.0,
    reason: 'Standard commercial website context.'
  };
}

// ─── Smooth Linear Scoring Functions ─────────────────────────────────────────
// All scores are on a 0–10 risk scale (10 = highest risk)
// Formulas: deterministic, continuous — same inputs → same output every run.

/**
 * DS — Data Sensitivity
 * Higher score = more sensitive data collected
 */
function deriveDSScore(
  ec: EvidenceBasis,
  trackerAnalysis: TrackerAnalysisResult,
  domainContext?: DomainContext
): number {
  const mult = domainContext?.sensitivityMultiplier ?? 1.0;
  const base = 1.0;
  const sensitiveBonus = ec.sensitiveDataTermsFound * 1.8 * mult;
  const piiBonus = ec.piiTermsFound * 0.5 * mult;
  const advTrackerBonus = ec.advertisingTrackers * 1.2 * mult;
  const silentPenalty = !ec.hasPrivacyPolicy ? 3.0 : 0.0;

  return clamp(base + sensitiveBonus + piiBonus + advTrackerBonus + silentPenalty);
}

/**
 * TS — Third-Party Sharing
 * Higher score = more third-party data sharing
 */
function deriveTSScore(
  ec: EvidenceBasis,
  trackerAnalysis: TrackerAnalysisResult,
  silentSharing: boolean,
  domainContext?: DomainContext
): number {
  const mult = domainContext?.sensitivityMultiplier ?? 1.0;
  const base = 0.5;
  const advBonus = ec.advertisingTrackers * 1.8 * mult;
  const allTrackerBonus = (ec.advertisingTrackers + ec.analyticsTrackers) * 0.3 * mult;
  // Undisclosed sharing (trackers present but no third-party policy section) = high penalty
  const undisclosedPenalty =
    (ec.advertisingTrackers > 0 || ec.analyticsTrackers > 0) && silentSharing ? 2.5 * mult : 0.0;
  const thirdPartyCookieBonus = ec.thirdPartyCookies * 0.25 * mult;

  return clamp(base + advBonus + allTrackerBonus + undisclosedPenalty + thirdPartyCookieBonus);
}

/**
 * CS — Collection Scope
 * Higher score = broader collection
 */
function deriveCSScore(
  ec: EvidenceBasis
): number {
  const base = 0.5;
  const thirdPartyCookieBonus = ec.thirdPartyCookies * 0.6;
  const trackerBonus = (ec.advertisingTrackers + ec.analyticsTrackers) * 0.35;
  const piiBonus = ec.piiTermsFound * 0.35;
  const sensitiveBonus = ec.sensitiveDataTermsFound * 0.5;

  return clamp(base + thirdPartyCookieBonus + trackerBonus + piiBonus + sensitiveBonus);
}

/**
 * RP — Retention Period
 * Higher score = longer / more unclear retention
 */
function deriveRPScore(
  ec: EvidenceBasis,
  cookieAnalysis: CookieAnalysisResult
): number {
  const maxDays = ec.maxCookieLifetimeDays;

  // Cookie lifetime overrides declared policy
  let base: number;
  if (maxDays > 365 * 2) base = 8.5;     // 2+ years
  else if (maxDays > 365) base = 7.0;     // 1–2 years
  else if (maxDays > 90) base = 5.5;      // 3–12 months
  else if (maxDays > 30) base = 3.5;      // 1–3 months
  else if (maxDays > 0) base = 2.0;       // <1 month
  else base = 4.0;                         // Unknown / session

  // Text-based refinement
  const hasIndefinite = ec.retentionPeriodsFound.some(
    (r) => /indefinite|permanent|as long as|no expiry/.test(r.toLowerCase())
  );
  const hasExplicitPeriod = ec.retentionPeriodsFound.length > 0;

  if (hasIndefinite) base = Math.max(base, 8.0);
  else if (!hasExplicitPeriod && ec.hasPrivacyPolicy) base = Math.max(base, 5.0);

  return clamp(base);
}

/**
 * PL — Purpose Limitation
 * Higher score = vaguer / broader stated purposes
 */
function derivePLScore(ec: EvidenceBasis, silentPurpose: boolean): number {
  if (silentPurpose) return clamp(8.5);

  const base = 1.5;
  const vagueBonus = ec.vaguePurposeTermsFound * 1.2;
  return clamp(base + vagueBonus);
}

/**
 * CM — Consent Mechanism
 * Higher score = less meaningful consent
 */
function deriveCMScore(ec: EvidenceBasis, silentRights: boolean): number {
  if (silentRights && !ec.hasPrivacyPolicy) return clamp(8.0);

  const base = 2.0;
  // Advertising trackers indicate data processing that typically requires consent
  const advPenalty = ec.advertisingTrackers * 1.5;
  // Cookie policy presence lowers risk (consent mechanism exists)
  const cookiePolicyBonus = ec.hasCookiePolicy ? -1.5 : 0.0;

  return clamp(base + advPenalty + cookiePolicyBonus);
}

/**
 * UR — User Rights
 * Higher score = fewer user rights
 */
function deriveURScore(ec: EvidenceBasis, silentRights: boolean): number {
  if (silentRights) return clamp(9.0);

  // Each right term found lowers risk by 1.2 (max 8 rights → near 0)
  const base = 9.5;
  const rightsReduction = ec.userRightsFound * 1.2;
  return clamp(base - rightsReduction);
}

/**
 * SM — Security Measures
 * Higher score = weaker / undisclosed security
 */
function deriveSMScore(ec: EvidenceBasis, silentSecurity: boolean): number {
  if (silentSecurity && ec.missingSecurityHeaders.length > 4) return clamp(9.0);

  const base = 1.5;
  const missingHeaderPenalty = ec.missingSecurityHeaders.length * 0.8;
  const strongTermReduction = ec.securityStrongTermsFound * 1.2;
  const silentPenalty = silentSecurity ? 3.0 : 0.0;

  return clamp(base + missingHeaderPenalty + silentPenalty - strongTermReduction);
}

/**
 * RC — Regulatory Compliance
 * Higher score = less regulatory alignment
 */
function deriveRCScore(ec: EvidenceBasis, silentSections: string[]): number {
  const base = 1.0;
  const silentPenalty = silentSections.length * 1.4;
  // Policy word count is a rough proxy for coverage
  const wordCountReduction = ec.policyWordCount > 2000 ? 1.5 : ec.policyWordCount > 500 ? 0.5 : 0.0;

  return clamp(base + silentPenalty - wordCountReduction);
}

/**
 * TR — Transparency
 * Higher score = less transparent
 */
function deriveTRScore(ec: EvidenceBasis, silentSections: string[]): number {
  if (!ec.hasPrivacyPolicy) return clamp(9.5);

  // Evidence quote counts (from structuredData evidence_quotes)
  const base = 9.0;
  const wordCountReduction = Math.min(4.0, (ec.policyWordCount / 500));
  const pageBonus = Math.min(2.0, ec.policyPagesAnalyzed.length * 0.5);
  const silentPenalty = silentSections.length * 0.5;

  return clamp(base - wordCountReduction - pageBonus + silentPenalty);
}

// ─── Findings builders ────────────────────────────────────────────────────────

function buildAlgorithmicFindings(
  ec: EvidenceBasis,
  securityAnalysis: SecurityAnalysisResult,
  trackerAnalysis: TrackerAnalysisResult,
  policyResult: PolicyAnalysisResult
): RiskReportResult['findings'] {
  const findings: RiskReportResult['findings'] = [];

  // Missing privacy policy — most critical
  if (!ec.hasPrivacyPolicy) {
    findings.push({
      category: 'Privacy Policy',
      severity: 'Critical',
      title: 'No privacy policy found',
      evidence: 'Discovery engine could not locate a privacy policy page.',
      recommendation: 'Publish a comprehensive privacy policy accessible from the homepage footer.',
    });
  }

  // Missing cookie policy but cookies exist
  if (!ec.hasCookiePolicy && ec.firstPartyCookies + ec.thirdPartyCookies > 3) {
    findings.push({
      category: 'Cookie Policy',
      severity: 'High',
      title: 'No cookie policy despite cookie usage',
      evidence: `${ec.firstPartyCookies + ec.thirdPartyCookies} cookies detected without a dedicated cookie policy.`,
      recommendation: 'Publish a cookie policy listing all cookies, their purpose and lifetime.',
    });
  }

  // Advertising trackers
  for (const tracker of trackerAnalysis.trackers.filter((t) => t.type === 'advertising')) {
    findings.push({
      category: 'Trackers',
      severity: 'High',
      title: `${tracker.name} advertising tracker detected`,
      evidence: tracker.evidence || tracker.risk || `${tracker.name} network request observed.`,
      recommendation: `Ensure ${tracker.name} is disclosed in your privacy and cookie policies and obtain valid user consent before loading.`,
    });
  }

  // Analytics trackers (only if > 2)
  const analyticsTrackers = trackerAnalysis.trackers.filter((t) => t.type === 'analytics');
  if (analyticsTrackers.length > 2) {
    findings.push({
      category: 'Trackers',
      severity: 'Medium',
      title: `${analyticsTrackers.length} analytics trackers detected`,
      evidence: analyticsTrackers.map((t) => t.name).join(', '),
      recommendation: 'Disclose all analytics tools in the privacy/cookie policy and offer opt-out.',
    });
  } else {
    for (const tracker of analyticsTrackers) {
      findings.push({
        category: 'Trackers',
        severity: 'Low',
        title: `${tracker.name} analytics detected`,
        evidence: tracker.evidence || tracker.risk || '',
        recommendation: `Disclose ${tracker.name} in your cookie policy.`,
      });
    }
  }

  // Silent sections
  for (const section of policyResult.structuredData
    ? Object.entries(policyResult.structuredData)
        .filter(([, v]) => v.status === 'silent')
        .map(([k]) => k)
    : []) {
    const sectionLabels: Record<string, string> = {
      data_collected: 'Data Collection',
      third_party_sharing: 'Third-Party Sharing',
      retention: 'Data Retention',
      user_rights: 'User Rights',
      security: 'Security Measures',
      purpose: 'Data Purpose',
    };
    if (!sectionLabels[section]) continue;
    findings.push({
      category: 'Policy Coverage',
      severity: section === 'user_rights' || section === 'third_party_sharing' ? 'High' : 'Medium',
      title: `${sectionLabels[section]} not addressed in policy`,
      evidence: `The policy does not mention or describe ${sectionLabels[section].toLowerCase()}.`,
      recommendation: `Add a dedicated ${sectionLabels[section]} section to the privacy policy.`,
    });
  }

  // Missing security headers
  for (const finding of securityAnalysis.findings) {
    if (!findings.some((f) => f.title === finding.title)) {
      findings.push({
        category: 'Security',
        severity: finding.severity,
        title: finding.title,
        evidence: finding.evidence,
        recommendation: finding.recommendation,
      });
    }
  }

  // Long cookie lifetime
  if (ec.maxCookieLifetimeDays > 365) {
    findings.push({
      category: 'Cookies',
      severity: 'Medium',
      title: 'Cookies with excessive lifetime detected',
      evidence: `Longest-lived cookie expires in ${Math.round(ec.maxCookieLifetimeDays)} days.`,
      recommendation: 'Limit cookie lifetimes to the minimum necessary and disclose retention periods.',
    });
  }

  // Third-party cookies without disclosure
  if (ec.thirdPartyCookies > 0 && !ec.hasCookiePolicy) {
    findings.push({
      category: 'Cookies',
      severity: 'High',
      title: `${ec.thirdPartyCookies} undisclosed third-party cookies`,
      evidence: `${ec.thirdPartyCookies} third-party cookies set without a cookie policy in place.`,
      recommendation: 'Obtain cookie consent and disclose all third-party cookies.',
    });
  }

  // Sensitive data terms without clear disclosure
  if (ec.sensitiveDataTermsFound > 0) {
    findings.push({
      category: 'Data Sensitivity',
      severity: 'High',
      title: 'Sensitive personal data referenced in policy',
      evidence: `Policy mentions ${ec.sensitiveDataTermsFound} category/categories of sensitive data.`,
      recommendation: 'Ensure legal basis for processing sensitive data and provide explicit notice to users.',
    });
  }

  // Sort: Critical → High → Medium → Low → Info
  const severityOrder: Record<string, number> = {
    Critical: 0, CRITICAL: 0,
    High: 1, HIGH: 1,
    Medium: 2, MEDIUM: 2,
    Low: 3, LOW: 3,
    Info: 4, INFO: 4,
  };
  findings.sort((a, b) => (severityOrder[a.severity] ?? 5) - (severityOrder[b.severity] ?? 5));

  return findings.slice(0, 50);
}

// ─── Rule-based summary (no LLM) ─────────────────────────────────────────────
function buildAlgorithmicSummary(
  domain: string,
  overallScore: number,
  overallRisk: RiskLevel,
  ec: EvidenceBasis,
  findingCount: number
): string {
  const riskLabel = { CRITICAL: 'critical', HIGH: 'high', MEDIUM: 'moderate', LOW: 'low' }[overallRisk];
  const policyStatus = ec.hasPrivacyPolicy
    ? `A privacy policy was found (${ec.policyWordCount} words).`
    : 'No privacy policy was detected.';
  const trackerStatement =
    ec.advertisingTrackers > 0
      ? `${ec.advertisingTrackers} advertising tracker(s) and ${ec.analyticsTrackers} analytics tracker(s) were detected.`
      : ec.analyticsTrackers > 0
        ? `${ec.analyticsTrackers} analytics tracker(s) were detected; no advertising trackers found.`
        : 'No third-party trackers were detected.';

  return `${domain} received a ${riskLabel} privacy risk score of ${overallScore}/100. ${policyStatus} ${trackerStatement} ${findingCount} issue(s) identified across cookies, security headers, and policy coverage.`;
}

// ─── Main Risk Engine ──────────────────────────────────────────────────────────

export class RiskEngine {
  computeReport(
    policyResult: PolicyAnalysisResult,
    cookieAnalysis: CookieAnalysisResult,
    trackerAnalysis: TrackerAnalysisResult,
    securityAnalysis: SecurityAnalysisResult,
    domain: string,
    llmSummary?: string,
    customDomainContext?: DomainContext
  ): RiskReportResult {

    // ── Build EvidenceBasis from all crawl + policy data ──────────────────────
    const maxCookieLifetimeDays = cookieAnalysis.cookies.reduce((max, c) => {
      if (!c.expires) return max;
      const expiry = new Date(c.expires);
      if (isNaN(expiry.getTime())) return max;
      const days = Math.max(0, (expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      return Math.max(max, days);
    }, 0);

    const missingSecurityHeaders = securityAnalysis.findings
      .filter((f) => f.title.startsWith('Missing'))
      .map((f) => f.title.replace('Missing ', '').replace(' header', ''));

    const silentSections = Object.entries(policyResult.opp115StructuredData)
      .filter(([, v]) => v.status === 'silent')
      .map(([k]) => k);

    const evidenceBasis: EvidenceBasis = {
      advertisingTrackers: trackerAnalysis.trackers.filter((t) => t.type === 'advertising').length,
      analyticsTrackers: trackerAnalysis.trackers.filter((t) => t.type === 'analytics').length,
      thirdPartyCookies: cookieAnalysis.cookies.filter((c) => c.isThirdParty).length,
      firstPartyCookies: cookieAnalysis.cookies.filter((c) => !c.isThirdParty).length,
      maxCookieLifetimeDays,
      missingSecurityHeaders,
      sensitiveDataTermsFound: policyResult.evidenceCounts.sensitiveTermCount,
      piiTermsFound: policyResult.evidenceCounts.piiTermCount,
      userRightsFound: policyResult.evidenceCounts.userRightsCount,
      securityStrongTermsFound: policyResult.evidenceCounts.securityStrongTermCount,
      vaguePurposeTermsFound: policyResult.evidenceCounts.vaguePurposeTermCount,
      silentSections,
      policyPagesAnalyzed: policyResult.evidenceCounts.policyPagesAnalyzed,
      retentionPeriodsFound: policyResult.evidenceCounts.retentionPeriodsFound,
      hasPrivacyPolicy: policyResult.hasPrivacyPolicy,
      hasCookiePolicy: policyResult.hasCookiePolicy,
      policyWordCount: policyResult.policyWordCount,
    };

    const sd = policyResult.structuredData;
    const opp = policyResult.opp115StructuredData;
    const domainContext = customDomainContext || detectDomainContext(domain, evidenceBasis.sensitiveDataTermsFound);

    // ── Derive all 10 sub-scores (smooth linear formulas) ─────────────────────
    const scores: PolicySubScores = {
      DS: deriveDSScore(evidenceBasis, trackerAnalysis, domainContext),
      TS: deriveTSScore(evidenceBasis, trackerAnalysis, opp.third_party_sharing_collection.status === 'silent', domainContext),
      CS: deriveCSScore(evidenceBasis),
      RP: deriveRPScore(evidenceBasis, cookieAnalysis),
      PL: derivePLScore(evidenceBasis, sd.purpose.status === 'silent'),
      CM: deriveCMScore(evidenceBasis, opp.user_choice_control.status === 'silent'),
      UR: deriveURScore(evidenceBasis, opp.user_access_edit_deletion.status === 'silent'),
      SM: deriveSMScore(evidenceBasis, opp.data_security.status === 'silent'),
      RC: deriveRCScore(evidenceBasis, silentSections),
      TR: deriveTRScore(evidenceBasis, silentSections),
    };

    // ── Weighted sum ──────────────────────────────────────────────────────────
    let weightedSum = 0.0;
    for (const key of Object.keys(VARIABLE_WEIGHTS) as Array<keyof PolicySubScores>) {
      weightedSum += VARIABLE_WEIGHTS[key] * scores[key];
    }

    // ── Interaction multiplier μ (only when both DS≥8 AND TS≥7) ──────────────
    const interactionMultiplierApplied = scores.DS >= 8.0 && scores.TS >= 7.0;
    const mu = interactionMultiplierApplied ? 1.25 : 1.0;

    // ── Final score R = min(100, 10 × μ × weightedSum) ───────────────────────
    const rawScore = 10.0 * mu * weightedSum;
    const overallScore = Math.min(100.0, Math.round(rawScore * 10) / 10);

    // ── Risk level classification ─────────────────────────────────────────────
    let overallRisk: RiskLevel;
    if (overallScore >= 75.0) overallRisk = 'CRITICAL';
    else if (overallScore >= 50.0) overallRisk = 'HIGH';
    else if (overallScore >= 25.0) overallRisk = 'MEDIUM';
    else overallRisk = 'LOW';

    // ── Build findings from algorithmic analysis ──────────────────────────────
    const findings = buildAlgorithmicFindings(
      evidenceBasis,
      securityAnalysis,
      trackerAnalysis,
      policyResult
    );

    if (interactionMultiplierApplied) {
      findings.push({
        category: 'Scoring Note',
        severity: 'Info',
        title: 'Compounding risk multiplier applied (μ = 1.25)',
        evidence: `High data sensitivity (DS=${scores.DS.toFixed(1)}) combined with high third-party sharing (TS=${scores.TS.toFixed(1)}) triggered a 25% non-linear risk amplification.`,
        recommendation: 'Reduce sensitive data collection or limit third-party data sharing.',
      });
    }

    // ── Summary (use LLM summary if provided, else rule-based) ───────────────
    const summary =
      llmSummary ||
      buildAlgorithmicSummary(domain, overallScore, overallRisk, evidenceBasis, findings.length);

    // ── Legacy score map for DB/UI compatibility (inverted: risk→quality) ─────
    const legacyScores: Record<string, number | null> = {
      privacyTransparency: Math.round((1 - scores.TR / 10) * 100),
      cookieCompliance:    Math.round((1 - scores.RP / 10) * 100),
      security:            Math.round((1 - scores.SM / 10) * 100),
      thirdPartyRisk:      Math.round((1 - scores.TS / 10) * 100),
      dataRetention:       Math.round((1 - scores.RP / 10) * 100),
      dataCollection:      Math.round((1 - scores.CS / 10) * 100),
      internationalTransfer: Math.round((1 - scores.RC / 10) * 100),
      userRights:          Math.round((1 - scores.UR / 10) * 100),
      // These dimensions are not currently supported by the evidence engine.
      // Null prevents an unassessed category from looking like a measured score.
      childrenPrivacy:     null,
      aiDataUsage:         null,
    };

    return {
      overallRisk,
      overallScore,
      scores,
      legacyScores,
      evidenceBasis,
      findings,
      summary,
      interactionMultiplierApplied,
    };
  }

  getCategoryRisk(score: number): { level: RiskLevel; label: string; color: string } {
    const riskScore = score * 10;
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
