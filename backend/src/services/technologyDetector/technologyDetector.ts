import type { TechnologyData } from '../../types/index.js';
import { TECHNOLOGY_SIGNATURES } from '../../types/index.js';
import type { NetworkRequest } from '../../types/index.js';

export class TechnologyDetector {
  detect(html: string, networkRequests: NetworkRequest[], headers: Record<string, string>): TechnologyData[] {
    const detected = new Map<string, TechnologyData>();
    const combined = html + '\n' + networkRequests.map((r) => r.url).join('\n');

    for (const sig of TECHNOLOGY_SIGNATURES) {
      if (sig.pattern.test(combined)) {
        detected.set(sig.name, {
          name: sig.name,
          category: sig.category,
          confidence: 0.85,
        });
      }
    }

    // Detect from response headers
    const server = headers['server'] || headers['x-powered-by'] || '';
    if (/nginx/i.test(server)) {
      detected.set('Nginx', { name: 'Nginx', category: 'server', confidence: 0.9 });
    }
    if (/apache/i.test(server)) {
      detected.set('Apache', { name: 'Apache', category: 'server', confidence: 0.9 });
    }
    if (/cloudflare/i.test(server) || headers['cf-ray']) {
      detected.set('Cloudflare', { name: 'Cloudflare', category: 'cloud', confidence: 0.95 });
    }
    if (/express/i.test(server)) {
      detected.set('Express.js', { name: 'Express.js', category: 'backend', confidence: 0.8 });
    }

    // Detect from meta tags
    const generatorMatch = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i);
    if (generatorMatch?.[1]) {
      detected.set(generatorMatch[1], {
        name: generatorMatch[1],
        category: 'cms',
        confidence: 0.95,
      });
    }

    return Array.from(detected.values());
  }
}

export const technologyDetector = new TechnologyDetector();
