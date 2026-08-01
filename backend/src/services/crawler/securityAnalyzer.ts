import type { SecurityHeaderData, SslInfo, CookieData } from '../../types/index.js';

export interface SecurityAnalysisResult {
  headers: SecurityHeaderData[];
  ssl: SslInfo;
  score: number;
  findings: Array<{
    severity: string;
    title: string;
    evidence: string;
    recommendation: string;
  }>;
}

const HEADER_WEIGHTS: Record<string, number> = {
  'content-security-policy': 20,
  'strict-transport-security': 20,
  'x-frame-options': 15,
  'x-content-type-options': 10,
  'referrer-policy': 10,
  'permissions-policy': 10,
  'cross-origin-opener-policy': 8,
  'cross-origin-resource-policy': 7,
};

export class SecurityAnalyzer {
  analyze(
    headers: SecurityHeaderData[],
    cookies: CookieData[],
    url: string
  ): SecurityAnalysisResult {
    const findings: SecurityAnalysisResult['findings'] = [];
    let score = 0;
    const maxScore = Object.values(HEADER_WEIGHTS).reduce((a, b) => a + b, 0);

    for (const header of headers) {
      const weight = HEADER_WEIGHTS[header.name] || 5;

      if (header.present && header.value) {
        score += weight;

        // Check for weak configurations
        if (header.name === 'strict-transport-security') {
          const maxAgeMatch = header.value.match(/max-age=(\d+)/);
          if (maxAgeMatch && parseInt(maxAgeMatch[1]) < 31536000) {
            findings.push({
              severity: 'MEDIUM',
              title: 'Weak HSTS configuration',
              evidence: `HSTS max-age is ${maxAgeMatch[1]} seconds (recommended: 31536000)`,
              recommendation: 'Increase HSTS max-age to at least 1 year',
            });
            score -= 5;
          }
        }

        if (header.name === 'x-frame-options' && header.value.toUpperCase() === 'ALLOW-FROM') {
          findings.push({
            severity: 'LOW',
            title: 'Deprecated X-Frame-Options value',
            evidence: 'ALLOW-FROM is deprecated',
            recommendation: 'Use Content-Security-Policy frame-ancestors instead',
          });
        }
      } else if (header.recommendation) {
        findings.push({
          severity: weight >= 15 ? 'HIGH' : 'MEDIUM',
          title: `Missing ${header.name} header`,
          evidence: `The ${header.name} security header is not set`,
          recommendation: header.recommendation,
        });
      }
    }

    // Cookie security checks
    const insecureCookies = cookies.filter((c) => !c.secure && url.startsWith('https'));
    if (insecureCookies.length > 0) {
      findings.push({
        severity: 'MEDIUM',
        title: 'Cookies missing Secure flag on HTTPS site',
        evidence: `${insecureCookies.length} cookies without Secure flag`,
        recommendation: 'Set Secure flag on all cookies for HTTPS sites',
      });
      score -= 10;
    }

    const noSameSite = cookies.filter((c) => !c.sameSite || c.sameSite === 'None');
    if (noSameSite.length > 2) {
      findings.push({
        severity: 'MEDIUM',
        title: 'Cookies with permissive SameSite policy',
        evidence: `${noSameSite.length} cookies with SameSite=None or unset`,
        recommendation: 'Use SameSite=Strict or Lax where possible',
      });
      score -= 5;
    }

    const normalizedScore = Math.max(0, Math.min(100, Math.round((score / maxScore) * 100)));

    const ssl: SslInfo = {
      valid: url.startsWith('https'),
      issuer: url.startsWith('https') ? 'Verified (HTTPS)' : undefined,
    };

    if (!url.startsWith('https')) {
      findings.push({
        severity: 'CRITICAL',
        title: 'Site not served over HTTPS',
        evidence: 'Website uses HTTP instead of HTTPS',
        recommendation: 'Enable HTTPS with a valid SSL/TLS certificate',
      });
    }

    return {
      headers,
      ssl,
      score: normalizedScore,
      findings,
    };
  }
}

export const securityAnalyzer = new SecurityAnalyzer();
