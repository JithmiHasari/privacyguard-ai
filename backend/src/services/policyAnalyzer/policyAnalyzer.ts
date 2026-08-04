/**
 * PolicyAnalyzer — Deterministic Policy Text Extractor
 *
 * Replaces the LLM for structured data extraction. Uses heading detection,
 * keyword scanning, and denial-pattern matching to classify each policy
 * section as disclosed / explicitly_denied / silent, and extract verbatim
 * evidence sentences from the policy text.
 *
 * Same input → identical output on every run.
 */

import type { StructuredData, PolicySection, Opp115StructuredData } from '../../types/index.js';
import type { ExtractedContent } from '../../types/index.js';

// ─── Sentence Splitter ────────────────────────────────────────────────────────
function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z"'])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

// ─── Normalize text for matching ──────────────────────────────────────────────
function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

// ─── Section heading patterns ─────────────────────────────────────────────────
const SECTION_HEADINGS: Record<string, RegExp[]> = {
  data_collected: [
    /information?\s+we\s+(collect|gather|receive|obtain)/i,
    /data\s+we\s+(collect|gather|receive)/i,
    /what\s+(information|data)\s+(do\s+we|we)\s+collect/i,
    /personal\s+(information|data)\s+(we\s+collect|collected)/i,
    /types?\s+of\s+(data|information)\s+(collected|we\s+collect)/i,
    /collection\s+of\s+(personal\s+)?(data|information)/i,
  ],
  purpose: [
    /how\s+we\s+use\s+(your\s+)?(information|data)/i,
    /use\s+of\s+(personal\s+)?(information|data)/i,
    /purpose[s]?\s+(of|for)\s+(collect|process|using)/i,
    /why\s+we\s+(collect|process|use)/i,
    /legal\s+(basis|bases)\s+for\s+processing/i,
  ],
  third_party_sharing: [
    /sharing\s+(your\s+)?(information|data)/i,
    /third[\s-]party\s+(sharing|disclosure|partners?)/i,
    /disclosure\s+of\s+(your\s+)?(information|data)/i,
    /who\s+we\s+share\s+(with|your)/i,
    /we\s+(may\s+)?(share|disclose|sell|transfer)\s+(your\s+)?(personal\s+)?(data|information)/i,
    /data\s+sharing/i,
    /sub[\s-]?processor/i,
  ],
  user_rights: [
    /your\s+(privacy\s+)?rights?/i,
    /data\s+subject\s+rights?/i,
    /rights?\s+(you\s+have|under|available)/i,
    /access\s+(and|or)\s+(correct|update|delete)/i,
    /opt[\s-]out/i,
    /right\s+to\s+(access|erasure|deletion|portability|object|rectif)/i,
    /ccpa\s+rights?|california\s+(consumer|privacy)\s+rights?/i,
    /gdpr\s+rights?/i,
  ],
  retention: [
    /data\s+retention/i,
    /how\s+long\s+(we\s+)?(keep|retain|store)/i,
    /retention\s+(period|policy|schedule)/i,
    /storage\s+(period|duration|limit)/i,
    /we\s+(retain|keep|store)\s+(your\s+)?(data|information|records?)\s+(for|until)/i,
  ],
  security: [
    /security\s+(measures?|practices?|standards?)/i,
    /how\s+we\s+(protect|secure|safeguard)/i,
    /data\s+(protection|security)/i,
    /safeguard(ing)?\s+(your\s+)?(data|information)/i,
    /encryption|tls|ssl|secure\s+socket/i,
    /technical\s+and\s+organizational\s+measures?/i,
  ],
  risks: [
    /risks?\s+(of|to)\s+(your\s+)?(privacy|data)/i,
    /important\s+(notice|information|disclosures?)/i,
    /broad\s+(consent|authorization)/i,
  ],
  user_choice_control: [/your\s+(privacy\s+)?choices?/i, /consent\s+(to|and|preferences?)/i, /opt[\s-]?(in|out)/i, /cookie\s+(preferences?|consent)/i],
  international_specific_audiences: [/international\s+(transfer|data)/i, /data\s+transfer/i, /gdpr|eea|european\s+(economic\s+area|residents?)/i, /california\s+(privacy|residents?)/i],
  other: [/contact\s+us/i, /privacy\s+(notice|policy)/i],
  policy_change: [/changes?\s+to\s+(this\s+)?(privacy\s+)?policy/i, /policy\s+changes?/i, /update[ds]?\s+(this\s+)?(privacy\s+)?policy/i],
  do_not_track: [/do\s+not\s+track/i, /dnt\s+(signal|header|preference)/i],
};

// ─── Keywords per section (at least one must appear for "disclosed") ───────────
const SECTION_KEYWORDS: Record<string, string[]> = {
  data_collected: [
    'name', 'email', 'address', 'phone', 'ip address', 'device', 'location',
    'financial', 'payment', 'health', 'biometric', 'identifier', 'cookies',
    'browsing', 'usage data', 'log data', 'personal information', 'age',
    'gender', 'government', 'race', 'religion', 'children', 'geolocation',
  ],
  purpose: [
    'improve', 'analytics', 'marketing', 'personali', 'advertising',
    'communicate', 'service', 'legal obligation', 'comply', 'security',
    'fraud', 'research', 'profiling', 'targeted', 'transact',
  ],
  third_party_sharing: [
    'third party', 'third-party', 'partner', 'vendor', 'service provider',
    'advertis', 'affiliate', 'share', 'disclose', 'transfer', 'sell',
    'processor', 'sub-processor', 'contractor', 'agency',
  ],
  user_rights: [
    'access', 'correct', 'update', 'delete', 'erasure', 'portability',
    'object', 'restrict', 'withdraw', 'opt-out', 'opt out', 'right to',
    'contact us', 'submit a request', 'dsar', 'data request',
  ],
  retention: [
    'year', 'month', 'day', 'week', 'retain', 'keep', 'store', 'delete',
    'destroy', 'purge', 'archive', 'indefinite', 'permanent', 'as long as',
    'until', 'expir', 'period',
  ],
  security: [
    'encrypt', 'ssl', 'tls', 'https', 'firewall', 'access control',
    'iso 27001', 'soc 2', 'penetration', 'vulnerability', 'secure',
    'protect', 'safeguard', 'audit', 'password', 'authentication',
  ],
  risks: [
    'risk', 'limitation', 'not responsible', 'cannot guarantee',
    'at your own risk', 'third parties', 'breach notification',
  ],
  user_choice_control: ['consent', 'opt-in', 'opt out', 'opt-out', 'choice', 'preferences', 'withdraw consent'],
  international_specific_audiences: ['gdpr', 'eea', 'european', 'international transfer', 'cross-border', 'california', 'ccpa'],
  other: ['contact', 'privacy policy', 'privacy notice'],
  policy_change: ['change', 'update', 'modify', 'notice'],
  do_not_track: ['do not track', 'dnt'],
};

// ─── Explicit denial patterns ──────────────────────────────────────────────────
const DENIAL_PATTERNS: Record<string, RegExp[]> = {
  data_collected: [
    /we do not collect (any )?personal (data|information)/i,
    /we never collect/i,
  ],
  third_party_sharing: [
    /we do not (sell|share|disclose|transfer) (your )?(personal )?(data|information) (to|with) third/i,
    /we never sell (your )?(personal )?(data|information)/i,
    /we do not sell (your )?(personal )?(data|information)/i,
  ],
  retention: [
    /we do not retain (any )?(personal )?(data|information)/i,
    /data is (immediately )?deleted (after|upon)/i,
  ],
  user_rights: [
    /you have no right/i,
  ],
  security: [
    /we do not (use|implement|apply) (any )?security/i,
  ],
  purpose: [],
  risks: [],
};

// ─── Sensitive/PII term lists (for evidence extraction) ──────────────────────
const SENSITIVE_TERMS = [
  'health', 'biometric', 'financial', 'location', 'government id',
  'race', 'religion', 'sexual orientation', 'political', 'children',
  'minor', 'genetic', 'criminal',
];

const PII_TERMS = [
  'name', 'email', 'phone', 'address', 'ip address', 'device identifier',
  'personal information', 'date of birth', 'gender', 'photograph',
];

const RETENTION_DURATION_PATTERN =
  /(?:retain|keep|store|held|stored|maintained)\s+(?:for\s+)?(?:up\s+to\s+)?(\d+\s+(?:years?|months?|days?|weeks?))/i;

const USER_RIGHTS_TERMS = [
  'right to access', 'right to deletion', 'right to erasure',
  'right to rectification', 'right to portability', 'right to object',
  'right to restrict', 'right to withdraw', 'opt-out', 'opt out',
  'delete your account', 'data subject request',
];

const SECURITY_STRONG_TERMS = [
  'encryption', 'tls', 'ssl', 'iso 27001', 'soc 2', 'soc2',
  'penetration test', 'audit', 'access control',
];

const VAGUE_PURPOSE_TERMS = [
  'various purposes', 'business purposes', 'as needed',
  'at our discretion', 'other purposes', 'legitimate interests',
  'improve our services', 'from time to time',
];

// A sensitive term is evidence of collection only when it appears in a
// collection statement. A policy can mention health, children, or financial
// data in many other contexts (examples, legal obligations, or safeguards).
const COLLECTION_CONTEXT_PATTERN = /\b(?:collect(?:ed|ing)?|gather(?:ed|ing)?|receiv(?:e|ed|ing)|obtain(?:ed|ing)?|provid(?:e|ed|ing)\s+(?:to|by)\s+us)\b/i;
const NEGATED_COLLECTION_PATTERN = /\b(?:do\s+not|don't|never|not)\s+(?:collect(?:ed|ing)?|gather(?:ed|ing)?|receiv(?:e|ed|ing)|obtain(?:ed|ing)?|provid(?:e|ed|ing)\s+(?:to|by)\s+us)\b/i;

function countTermsInCollectionContext(text: string, terms: string[]): number {
  const collectionSentences = splitSentences(text).filter((sentence) =>
    COLLECTION_CONTEXT_PATTERN.test(sentence) && !NEGATED_COLLECTION_PATTERN.test(sentence)
  );

  return terms.filter((term) =>
    collectionSentences.some((sentence) => norm(sentence).includes(term))
  ).length;
}

// ─── Core extractor ──────────────────────────────────────────────────────────

function findSentencesNear(
  text: string,
  headingPatterns: RegExp[],
  keywords: string[],
  windowChars = 3000
): string[] {
  const normalized = norm(text);
  const found: string[] = [];

  for (const pattern of headingPatterns) {
    const match = pattern.exec(text);
    if (match) {
      const start = Math.max(0, match.index);
      const end = Math.min(text.length, start + windowChars);
      const window = text.slice(start, end);
      const sentences = splitSentences(window);

      for (const sentence of sentences) {
        const ns = norm(sentence);
        if (keywords.some((kw) => ns.includes(kw))) {
          found.push(sentence.trim());
          if (found.length >= 5) break;
        }
      }
      if (found.length > 0) break;
    }
  }

  // Fallback: full text search if no heading found
  if (found.length === 0) {
    const sentences = splitSentences(text);
    for (const sentence of sentences) {
      const ns = norm(sentence);
      if (keywords.some((kw) => ns.includes(kw))) {
        found.push(sentence.trim());
        if (found.length >= 3) break;
      }
    }
  }

  return found;
}

function classifySection(
  key: string,
  text: string
): PolicySection {
  const headings = SECTION_HEADINGS[key] || [];
  const keywords = SECTION_KEYWORDS[key] || [];
  const denialPatterns = DENIAL_PATTERNS[key] || [];
  const normalized = norm(text);

  // Check explicit denial first
  for (const pattern of denialPatterns) {
    if (pattern.test(text)) {
      const match = pattern.exec(text);
      const quote = match ? extractSurroundingSentence(text, match.index) : '';
      return {
        status: 'explicitly_denied',
        details: [],
        evidence_quotes: quote ? [quote] : [],
      };
    }
  }

  // Check heading + keyword presence
  const headingFound = headings.some((h) => h.test(text));
  const keywordMatches = keywords.filter((kw) => normalized.includes(kw));

  if ((headingFound || keywordMatches.length >= 1) && keywordMatches.length > 0) {

    const evidenceSentences = findSentencesNear(text, headings, keywords);
    const details = extractDetails(key, text, keywordMatches);

    return {
      status: 'disclosed',
      details: details.slice(0, 10),
      evidence_quotes: evidenceSentences.slice(0, 4),
    };
  }

  return { status: 'silent', details: [], evidence_quotes: [] };
}

function extractSurroundingSentence(text: string, matchIndex: number): string {
  const start = Math.max(0, matchIndex - 50);
  const end = Math.min(text.length, matchIndex + 300);
  const snippet = text.slice(start, end);
  const sentences = splitSentences(snippet);
  return sentences[0]?.trim() || snippet.slice(0, 200).trim();
}

function extractDetails(key: string, text: string, matchedKeywords: string[]): string[] {
  const details: string[] = [];

  switch (key) {
    case 'data_collected': {
      for (const term of [...SENSITIVE_TERMS, ...PII_TERMS]) {
        if (norm(text).includes(term)) details.push(term);
      }
      // Deduplicate matched keywords into details
      for (const kw of matchedKeywords) {
        if (!details.includes(kw)) details.push(kw);
      }
      break;
    }
    case 'user_rights': {
      for (const term of USER_RIGHTS_TERMS) {
        if (norm(text).includes(term)) details.push(term);
      }
      break;
    }
    case 'retention': {
      const sentences = splitSentences(text);
      for (const sentence of sentences) {
        const durationMatch = RETENTION_DURATION_PATTERN.exec(sentence);
        if (durationMatch) {
          details.push(durationMatch[1]);
        }
      }
      if (norm(text).includes('indefinitely') || norm(text).includes('as long as')) {
        details.push('indefinitely');
      }
      if (details.length === 0) {
        // Fallback: include matched keywords
        details.push(...matchedKeywords.slice(0, 5));
      }
      break;
    }
    case 'security': {
      for (const term of SECURITY_STRONG_TERMS) {
        if (norm(text).includes(term)) details.push(term);
      }
      if (details.length === 0) details.push(...matchedKeywords.slice(0, 5));
      break;
    }
    case 'purpose': {
      for (const term of VAGUE_PURPOSE_TERMS) {
        if (norm(text).includes(term)) details.push(term);
      }
      details.push(...matchedKeywords.filter((kw) => !details.includes(kw)).slice(0, 5));
      break;
    }
    case 'third_party_sharing': {
      // Extract named parties if mentioned near sharing keywords
      const sentences = splitSentences(text);
      for (const sentence of sentences) {
        const ns = norm(sentence);
        if (
          ns.includes('share') ||
          ns.includes('disclose') ||
          ns.includes('transfer') ||
          ns.includes('sell')
        ) {
          details.push(sentence.slice(0, 120).trim());
          if (details.length >= 5) break;
        }
      }
      if (details.length === 0) details.push(...matchedKeywords.slice(0, 5));
      break;
    }
    default:
      details.push(...matchedKeywords.slice(0, 5));
  }

  return [...new Set(details)];
}

// ─── PolicyAnalyzer Main Class ────────────────────────────────────────────────

export interface PolicyAnalysisResult {
  structuredData: StructuredData;
  opp115StructuredData: Opp115StructuredData;
  hasPrivacyPolicy: boolean;
  hasCookiePolicy: boolean;
  hasTermsOfService: boolean;
  policyWordCount: number;
  /** Raw counts used by RiskEngine for smooth scoring */
  evidenceCounts: {
    sensitiveTermCount: number;
    piiTermCount: number;
    userRightsCount: number;
    securityStrongTermCount: number;
    vaguePurposeTermCount: number;
    retentionPeriodsFound: string[];
    policyPagesAnalyzed: string[];
  };
}

export class PolicyAnalyzer {
  analyze(
    policyContents: Array<{ type: string; url: string; content: ExtractedContent }>
  ): PolicyAnalysisResult {
    // Combine all policy text, prioritizing by page type
    const privacyPages = policyContents.filter(
      (p) => p.type.includes('privacy') || p.type.includes('data')
    );
    const otherPages = policyContents.filter(
      (p) => !p.type.includes('privacy') && !p.type.includes('data')
    );
    const ordered = [...privacyPages, ...otherPages];

    const fullText = ordered
      .map((p) => [p.content.title, ...p.content.headings, ...p.content.paragraphs].join('\n'))
      .join('\n\n');

    const hasPrivacyPolicy = policyContents.some(
      (p) => p.type.includes('privacy') || p.type.includes('data_processing')
    );
    const hasCookiePolicy = policyContents.some((p) => p.type.includes('cookie'));
    const hasTermsOfService = policyContents.some((p) => p.type.includes('terms'));

    const policyWordCount = fullText.split(/\s+/).filter(Boolean).length;

    // ── Classify each section deterministically ───────────────────────────────
    const structuredData: StructuredData = {
      data_collected: classifySection('data_collected', fullText),
      purpose: classifySection('purpose', fullText),
      third_party_sharing: classifySection('third_party_sharing', fullText),
      user_rights: classifySection('user_rights', fullText),
      retention: classifySection('retention', fullText),
      security: classifySection('security', fullText),
      risks: classifySection('risks', fullText),
    };
    const opp115StructuredData: Opp115StructuredData = {
      first_party_collection_use: classifySection('data_collected', fullText),
      third_party_sharing_collection: classifySection('third_party_sharing', fullText),
      user_choice_control: classifySection('user_choice_control', fullText),
      user_access_edit_deletion: classifySection('user_rights', fullText),
      data_retention: classifySection('retention', fullText),
      data_security: classifySection('security', fullText),
      international_specific_audiences: classifySection('international_specific_audiences', fullText),
      other: classifySection('other', fullText),
      policy_change: classifySection('policy_change', fullText),
      do_not_track: classifySection('do_not_track', fullText),
    };

    // ── Evidence counts for smooth scoring ────────────────────────────────────
    const normalizedFull = norm(fullText);

    const sensitiveTermCount = countTermsInCollectionContext(fullText, SENSITIVE_TERMS);

    const piiTermCount = PII_TERMS.filter((t) => normalizedFull.includes(t)).length;

    // Keep the quantitative score aligned with the same structured extraction
    // presented as evidence. A disclosed rights section gets credit even when
    // it expresses a right using wording outside the fixed phrase list.
    const extractedUserRights = opp115StructuredData.user_access_edit_deletion;
    const userRightsCount = extractedUserRights.status === 'disclosed'
      ? Math.max(1, extractedUserRights.details.length)
      : 0;

    const securityStrongTermCount = SECURITY_STRONG_TERMS.filter((t) =>
      normalizedFull.includes(t)
    ).length;

    const vaguePurposeTermCount = VAGUE_PURPOSE_TERMS.filter((t) =>
      normalizedFull.includes(t)
    ).length;

    const retentionPeriodsFound: string[] = [];
    const allSentences = splitSentences(fullText);
    for (const sentence of allSentences) {
      const match = RETENTION_DURATION_PATTERN.exec(sentence);
      if (match) retentionPeriodsFound.push(match[1]);
    }

    return {
      structuredData,
      opp115StructuredData,
      hasPrivacyPolicy,
      hasCookiePolicy,
      hasTermsOfService,
      policyWordCount,
      evidenceCounts: {
        sensitiveTermCount,
        piiTermCount,
        userRightsCount,
        securityStrongTermCount,
        vaguePurposeTermCount,
        retentionPeriodsFound: [...new Set(retentionPeriodsFound)],
        policyPagesAnalyzed: ordered.map((p) => p.url),
      },
    };
  }
}

export const policyAnalyzer = new PolicyAnalyzer();
