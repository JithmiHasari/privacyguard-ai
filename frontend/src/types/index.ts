export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type ScanStatus = 'PENDING' | 'DISCOVERING' | 'CRAWLING' | 'ANALYZING' | 'GENERATING_REPORT' | 'COMPLETED' | 'FAILED';

export interface RiskScores {
  privacyTransparency: number;
  cookieCompliance: number;
  security: number;
  thirdPartyRisk: number;
  dataRetention: number;
  dataCollection: number;
  internationalTransfer: number;
  userRights: number;
  childrenPrivacy: number | null;
  aiDataUsage: number | null;
}

export interface Finding {
  id: string;
  category: string;
  severity: string;
  title: string;
  description?: string;
  evidence?: string;
  recommendation?: string;
  pageUrl?: string;
}

export interface Cookie {
  id: string;
  name: string;
  domain?: string;
  category: string;
  isThirdParty: boolean;
  secure: boolean;
  httpOnly: boolean;
  provider?: string;
}

export interface Tracker {
  id: string;
  name: string;
  domain: string;
  type: string;
  risk?: string;
}

export interface Technology {
  id: string;
  name: string;
  category: string;
  confidence: number;
}

export interface ScanResponse {
  id: string;
  status: ScanStatus;
  progress: number;
  progressMsg?: string;
  error?: string;
  startedAt?: string;
  completedAt?: string;
  website: {
    url: string;
    domain: string;
    title?: string;
  };
  stats: {
    pages: number;
    cookies: number;
    trackers: number;
    technologies: number;
    findings: number;
  };
  cookies: Cookie[];
  trackers: Tracker[];
  technologies: Technology[];
  report?: {
    overallRisk: RiskLevel;
    overallScore: number;
    scores: RiskScores;
    summary?: string;
    findings: Finding[];
  };
}

export interface ReportResponse {
  scanId: string;
  generatedAt: string;
  website: { url: string; domain: string; title?: string };
  overview: {
    overallRisk: RiskLevel;
    overallScore: number;
    algorithmicScore?: number;
    summary?: string;
    scanDate?: string;
  };
  scores: RiskScores;
  sections: {
    cookies: { total: number; items: Cookie[]; byCategory: Record<string, number> };
    trackers: { total: number; items: Tracker[] };
    thirdPartyServices: { technologies: Technology[]; externalDomains: string[] };
    security: { headers: unknown[]; ssl: unknown; score?: number };
    recommendations: Array<{ severity: string; title: string; recommendation?: string; category: string }>;
    aiAssessment?: {
      cookieExplanations?: Record<string, { description: string; confidence: number }>;
      trackerExplanations?: Record<string, { description: string; confidence: number }>;
      findingExplanations?: Record<string, string>;
      consistencyExplanations?: Record<string, string>;
    };
    consistency?: {
      score?: number | null;
      inconsistencies?: Array<{
        type: string;
        severity: 'HIGH' | 'MEDIUM' | 'LOW';
        description: string;
      }>;
    };
  };
  findings: Finding[];
  pages: Array<{ url: string; title?: string; pageType?: string; priority: number }>;
}

export interface CreateScanResponse {
  scanId: string;
  status: string;
  url: string;
  message: string;
}
