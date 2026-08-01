import type { TrackerData, NetworkRequest } from '../../types/index.js';
import { TRACKER_SIGNATURES } from '../../types/index.js';

export interface TrackerAnalysisResult {
  trackers: TrackerData[];
  externalDomains: string[];
  summary: {
    total: number;
    byType: Record<string, number>;
    advertisingCount: number;
    analyticsCount: number;
  };
}

export class TrackerDetector {
  detect(networkRequests: NetworkRequest[], html: string, siteDomain: string): TrackerAnalysisResult {
    const detected = new Map<string, TrackerData>();
    const externalDomains = new Set<string>();
    const cleanDomain = siteDomain.replace(/^www\./, '');

    for (const req of networkRequests) {
      if (req.domain.includes(cleanDomain)) continue;
      externalDomains.add(req.domain);

      for (const [signature, info] of Object.entries(TRACKER_SIGNATURES)) {
        if (req.url.includes(signature) || req.domain.includes(signature.split('/')[0])) {
          const key = info.name;
          if (!detected.has(key)) {
            detected.set(key, {
              name: info.name,
              domain: req.domain,
              type: info.type,
              risk: info.risk,
              evidence: req.url,
            });
          }
        }
      }
    }

    // Also scan HTML for tracker scripts
    for (const [signature, info] of Object.entries(TRACKER_SIGNATURES)) {
      if (html.includes(signature)) {
        const key = info.name;
        if (!detected.has(key)) {
          detected.set(key, {
            name: info.name,
            domain: signature.split('/')[0],
            type: info.type,
            risk: info.risk,
            evidence: `Script reference found: ${signature}`,
          });
        }
      }
    }

    const trackers = Array.from(detected.values());
    const byType: Record<string, number> = {};

    for (const tracker of trackers) {
      byType[tracker.type] = (byType[tracker.type] || 0) + 1;
    }

    return {
      trackers,
      externalDomains: Array.from(externalDomains).slice(0, 100),
      summary: {
        total: trackers.length,
        byType,
        advertisingCount: byType['advertising'] || 0,
        analyticsCount: byType['analytics'] || 0,
      },
    };
  }
}

export const trackerDetector = new TrackerDetector();
