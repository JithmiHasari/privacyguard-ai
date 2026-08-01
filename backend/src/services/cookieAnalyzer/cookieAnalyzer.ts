import type { CookieData } from '../../types/index.js';
import { COOKIE_CLASSIFICATIONS } from '../../types/index.js';

export interface CookieAnalysisResult {
  cookies: CookieData[];
  summary: {
    total: number;
    firstParty: number;
    thirdParty: number;
    byCategory: Record<string, number>;
    insecure: number;
    undisclosed: number;
  };
  findings: Array<{
    severity: string;
    title: string;
    evidence: string;
  }>;
}

function classifyCookie(name: string, domain: string, siteDomain: string): Partial<CookieData> {
  for (const [pattern, info] of Object.entries(COOKIE_CLASSIFICATIONS)) {
    if (name.startsWith(pattern) || name === pattern) {
      return { category: info.category, provider: info.provider };
    }
  }

  const cleanDomain = siteDomain.replace(/^www\./, '');
  const isThirdParty = domain ? !domain.includes(cleanDomain) : false;

  if (/session|auth|token|login/i.test(name)) {
    return { category: 'authentication', isThirdParty };
  }

  if (/consent|gdpr|cookie/i.test(name)) {
    return { category: 'essential', isThirdParty };
  }

  if (name.startsWith('_') && name.length > 2) {
    return { category: 'analytics', isThirdParty };
  }

  return { category: 'unknown', isThirdParty };
}

export class CookieAnalyzer {
  analyze(rawCookies: CookieData[], siteDomain: string): CookieAnalysisResult {
    const seen = new Set<string>();
    const cookies: CookieData[] = [];

    for (const raw of rawCookies) {
      const key = `${raw.name}:${raw.domain}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const classification = classifyCookie(raw.name, raw.domain || siteDomain, siteDomain);
      cookies.push({
        ...raw,
        category: classification.category || raw.category,
        provider: classification.provider || raw.provider,
        isThirdParty: classification.isThirdParty ?? raw.isThirdParty,
      });
    }

    const byCategory: Record<string, number> = {};
    let firstParty = 0;
    let thirdParty = 0;
    let insecure = 0;

    for (const cookie of cookies) {
      byCategory[cookie.category] = (byCategory[cookie.category] || 0) + 1;
      if (cookie.isThirdParty) thirdParty++;
      else firstParty++;
      if (!cookie.secure && cookie.category !== 'essential') insecure++;
    }

    const findings: CookieAnalysisResult['findings'] = [];

    if (thirdParty > 5) {
      findings.push({
        severity: 'HIGH',
        title: 'Excessive third-party cookies',
        evidence: `${thirdParty} third-party cookies detected`,
      });
    }

    const analyticsCount = byCategory['analytics'] || 0;
    if (analyticsCount > 3) {
      findings.push({
        severity: 'MEDIUM',
        title: 'Multiple analytics cookies',
        evidence: `${analyticsCount} analytics cookies found`,
      });
    }

    const advertisingCount = byCategory['advertising'] || 0;
    if (advertisingCount > 0) {
      findings.push({
        severity: 'HIGH',
        title: 'Advertising tracking cookies present',
        evidence: `${advertisingCount} advertising cookies detected`,
      });
    }

    if (insecure > 0) {
      findings.push({
        severity: 'MEDIUM',
        title: 'Insecure cookies without Secure flag',
        evidence: `${insecure} cookies missing Secure flag`,
      });
    }

    const authWithoutHttpOnly = cookies.filter(
      (c) => c.category === 'authentication' && !c.httpOnly
    );
    if (authWithoutHttpOnly.length > 0) {
      findings.push({
        severity: 'HIGH',
        title: 'Authentication cookies missing HttpOnly flag',
        evidence: `${authWithoutHttpOnly.length} auth cookies accessible via JavaScript`,
      });
    }

    return {
      cookies,
      summary: {
        total: cookies.length,
        firstParty,
        thirdParty,
        byCategory,
        insecure,
        undisclosed: 0,
      },
      findings,
    };
  }
}

export const cookieAnalyzer = new CookieAnalyzer();
