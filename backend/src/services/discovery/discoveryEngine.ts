import * as cheerio from 'cheerio';
import {
  type DiscoveredPage,
  PRIORITY_PAGE_PATTERNS,
  IGNORE_PAGE_PATTERNS,
  COMMON_SITEMAP_PATHS,
} from '../../types/index.js';
import { normalizeUrl, resolveUrl, extractDomain, isSameDomain } from '../../utils/helpers.js';
import { logger } from '../../utils/logger.js';

const FETCH_TIMEOUT = 10000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function fetchText(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xml,text/plain,*/*' },
      redirect: 'follow',
    });

    clearTimeout(timeout);

    if (!response.ok) return null;
    return await response.text();
  } catch (err) {
    logger.debug({ url, err }, 'Fetch failed');
    return null;
  }
}

export function classifyPage(url: string, linkText?: string): { pageType: string; priority: number } | null {
  const combined = `${url} ${linkText || ''}`;

  for (const ignore of IGNORE_PAGE_PATTERNS) {
    if (ignore.test(url)) return null;
  }

  // `/cookies` and `/legal/cookies` are common cookie-policy endpoints, but
  // matching "cookies" anywhere also catches product URLs such as
  // `/products/chocolate-cookies`.
  try {
    const pathname = new URL(url).pathname;
    if (/(?:^|\/)cookies?\/?$/i.test(pathname)) {
      return { pageType: 'cookie_policy', priority: 95 };
    }
  } catch {
    // URL validation happens before discovery; leave malformed values to the
    // normal pattern matching path.
  }

  for (const { pattern, type, priority } of PRIORITY_PAGE_PATTERNS) {
    if (pattern.test(combined)) {
      return { pageType: type, priority };
    }
  }

  return null;
}

function parseSitemapXml(xml: string, baseDomain: string): string[] {
  const urls: string[] = [];
  const locMatches = xml.matchAll(/<loc>\s*(.*?)\s*<\/loc>/gi);

  for (const match of locMatches) {
    const url = match[1]?.trim();
    if (url && isSameDomain(url, baseDomain)) {
      urls.push(normalizeUrl(url));
    }
  }

  return urls;
}

async function discoverFromRobotsTxt(baseUrl: string, domain: string): Promise<string[]> {
  const robotsUrl = new URL('/robots.txt', baseUrl).href;
  const text = await fetchText(robotsUrl);
  if (!text) return [];

  const sitemapUrls: string[] = [];
  const lines = text.split('\n');

  for (const line of lines) {
    const match = line.match(/^sitemap:\s*(.+)/i);
    if (match?.[1]) {
      sitemapUrls.push(match[1].trim());
    }
  }

  const pageUrls: string[] = [];
  for (const sitemapUrl of sitemapUrls) {
    const xml = await fetchText(sitemapUrl);
    if (xml) {
      pageUrls.push(...parseSitemapXml(xml, domain));
    }
  }

  return pageUrls;
}

async function discoverFromCommonSitemaps(baseUrl: string, domain: string): Promise<string[]> {
  const allUrls: string[] = [];

  for (const path of COMMON_SITEMAP_PATHS) {
    const sitemapUrl = new URL(path, baseUrl).href;
    const xml = await fetchText(sitemapUrl);
    if (!xml) continue;

    if (xml.includes('<sitemapindex')) {
      const subSitemaps = parseSitemapXml(xml, domain);
      for (const sub of subSitemaps.slice(0, 5)) {
        const subXml = await fetchText(sub);
        if (subXml) allUrls.push(...parseSitemapXml(subXml, domain));
      }
    } else {
      allUrls.push(...parseSitemapXml(xml, domain));
    }

    if (allUrls.length > 0) break;
  }

  return allUrls;
}

function discoverFromHomepage(html: string, baseUrl: string, domain: string): DiscoveredPage[] {
  const $ = cheerio.load(html);
  const pages: DiscoveredPage[] = [];
  const seen = new Set<string>();

  const linkSelectors = [
    'footer a',
    'nav a',
    '[class*="footer"] a',
    '[class*="legal"] a',
    '[class*="privacy"] a',
    '[id*="footer"] a',
    'a[href*="privacy"]',
    'a[href*="cookie"]',
    'a[href*="terms"]',
    'a[href*="legal"]',
    'a[href*="gdpr"]',
    'a[href*="security"]',
    'a[href*="trust"]',
  ];

  for (const selector of linkSelectors) {
    $(selector).each((_, el) => {
      const href = $(el).attr('href');
      const text = $(el).text().trim();
      if (!href) return;

      const resolved = resolveUrl(baseUrl, href);
      if (!resolved || !isSameDomain(resolved, domain)) return;

      const normalized = normalizeUrl(resolved);
      if (seen.has(normalized)) return;
      seen.add(normalized);

      const classification = classifyPage(normalized, text);
      if (classification) {
        pages.push({
          url: normalized,
          title: text || undefined,
          pageType: classification.pageType,
          priority: classification.priority,
          source: 'homepage',
        });
      }
    });
  }

  return pages;
}

async function fallbackCrawl(
  baseUrl: string,
  domain: string,
  seedPages: DiscoveredPage[],
  maxDepth: number,
  maxPages: number
): Promise<DiscoveredPage[]> {
  const discovered: DiscoveredPage[] = [...seedPages];
  const visited = new Set(discovered.map((p) => p.url));
  const queue: Array<{ url: string; depth: number }> = seedPages.map((p) => ({
    url: p.url,
    depth: 0,
  }));

  // Also add homepage
  queue.unshift({ url: baseUrl, depth: 0 });
  visited.add(normalizeUrl(baseUrl));

  while (queue.length > 0 && discovered.length < maxPages) {
    const item = queue.shift();
    if (!item || item.depth > maxDepth) continue;

    const html = await fetchText(item.url);
    if (!html) continue;

    const $ = cheerio.load(html);

    // Only follow footer and legal links at deeper levels
    const selectors =
      item.depth === 0
        ? ['footer a', 'nav a', 'a[href*="privacy"]', 'a[href*="cookie"]', 'a[href*="terms"]', 'a[href*="legal"]']
        : ['footer a', 'a[href*="privacy"]', 'a[href*="cookie"]', 'a[href*="terms"]'];

    for (const selector of selectors) {
      $(selector).each((_, el) => {
        const href = $(el).attr('href');
        const text = $(el).text().trim();
        if (!href) return;

        const resolved = resolveUrl(item.url, href);
        if (!resolved || !isSameDomain(resolved, domain)) return;

        const normalized = normalizeUrl(resolved);
        if (visited.has(normalized)) return;
        visited.add(normalized);

        const classification = classifyPage(normalized, text);
        if (classification) {
          discovered.push({
            url: normalized,
            title: text || undefined,
            pageType: classification.pageType,
            priority: classification.priority,
            source: 'crawler',
          });

          if (item.depth < maxDepth) {
            queue.push({ url: normalized, depth: item.depth + 1 });
          }
        }
      });
    }
  }

  return discovered;
}

function filterRelevantPages(urls: string[], domain: string): DiscoveredPage[] {
  const pages: DiscoveredPage[] = [];
  const seen = new Set<string>();

  for (const url of urls) {
    if (!isSameDomain(url, domain)) continue;
    const normalized = normalizeUrl(url);
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    const classification = classifyPage(normalized);
    if (classification) {
      pages.push({
        url: normalized,
        pageType: classification.pageType,
        priority: classification.priority,
        source: 'sitemap',
      });
    }
  }

  return pages;
}

export class DiscoveryEngine {
  async discover(
    url: string,
    maxDepth = 2,
    maxPages = 50,
    onProgress?: (msg: string) => void
  ): Promise<DiscoveredPage[]> {
    const baseUrl = normalizeUrl(url);
    const domain = extractDomain(baseUrl);
    const allPages = new Map<string, DiscoveredPage>();

    const addPages = (pages: DiscoveredPage[]) => {
      for (const page of pages) {
        const existing = allPages.get(page.url);
        if (!existing || page.priority > existing.priority) {
          allPages.set(page.url, page);
        }
      }
    };

    // Layer 1: robots.txt
    onProgress?.('Checking robots.txt for sitemaps...');
    const robotsUrls = await discoverFromRobotsTxt(baseUrl, domain);
    addPages(filterRelevantPages(robotsUrls, domain));

    // Layer 2: Common sitemap locations
    onProgress?.('Scanning common sitemap locations...');
    const sitemapUrls = await discoverFromCommonSitemaps(baseUrl, domain);
    addPages(filterRelevantPages(sitemapUrls, domain));

    // Layer 3: Homepage link parsing
    onProgress?.('Analyzing homepage for privacy links...');
    const homepageHtml = await fetchText(baseUrl);
    if (homepageHtml) {
      addPages(discoverFromHomepage(homepageHtml, baseUrl, domain));
    }

    // Layer 4: Fallback crawler
    if (allPages.size < 3) {
      onProgress?.('Running targeted fallback crawler...');
      const seedPages = Array.from(allPages.values());
      const crawled = await fallbackCrawl(baseUrl, domain, seedPages, maxDepth, maxPages);
      addPages(crawled);
    }

    // Always include homepage for cookie/tracker analysis
    if (!allPages.has(baseUrl)) {
      allPages.set(baseUrl, {
        url: baseUrl,
        pageType: 'homepage',
        priority: 10,
        source: 'seed',
      });
    }

    const sorted = Array.from(allPages.values()).sort((a, b) => b.priority - a.priority);

    logger.info(
      { domain, discovered: sorted.length, types: [...new Set(sorted.map((p) => p.pageType))] },
      'Discovery complete'
    );

    return sorted.slice(0, maxPages);
  }
}

export const discoveryEngine = new DiscoveryEngine();
