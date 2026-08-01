import { type Browser, type BrowserContext } from 'playwright';
import { chromium } from 'playwright-extra';
// @ts-ignore
import stealth from 'puppeteer-extra-plugin-stealth';

chromium.use(stealth());
import type {
  CookieData,
  NetworkRequest,
  SecurityHeaderData,
  SslInfo,
} from '../../types/index.js';
import { COOKIE_CLASSIFICATIONS } from '../../types/index.js';
import { extractContent } from './contentExtractor.js';
import type { ExtractedContent, DiscoveredPage } from '../../types/index.js';
import { logger } from '../../utils/logger.js';
import { SECURITY_HEADERS } from '../../types/index.js';

export interface PageScanResult {
  url: string;
  html: string;
  content: ExtractedContent;
  cookies: CookieData[];
  networkRequests: NetworkRequest[];
  securityHeaders: SecurityHeaderData[];
  sslInfo?: SslInfo;
  title?: string;
  localStorageKeys?: string[];
  sessionStorageKeys?: string[];
}

let browserInstance: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserInstance || !browserInstance.isConnected()) {
    browserInstance = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
  }
  return browserInstance;
}

export async function closeBrowser(): Promise<void> {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
  }
}

function classifyCookie(name: string, domain: string, siteDomain: string): Partial<CookieData> {

  for (const [pattern, info] of Object.entries(COOKIE_CLASSIFICATIONS)) {
    if (name.startsWith(pattern) || name === pattern) {
      return { category: info.category, provider: info.provider };
    }
  }

  const isThirdParty = !domain.includes(siteDomain.replace(/^www\./, ''));

  if (name.includes('session') || name.includes('auth') || name.includes('token')) {
    return { category: 'authentication', isThirdParty };
  }

  if (name.startsWith('_') && name.length > 2) {
    return { category: 'analytics', isThirdParty };
  }

  return { category: 'unknown', isThirdParty };
}

function analyzeSecurityHeaders(headers: Record<string, string>): SecurityHeaderData[] {
  const headerMap = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );

  const recommendations: Record<string, string> = {
    'content-security-policy': 'Implement a Content-Security-Policy to prevent XSS attacks',
    'strict-transport-security': 'Enable HSTS to enforce HTTPS connections',
    'x-frame-options': 'Set X-Frame-Options to prevent clickjacking',
    'x-content-type-options': 'Set X-Content-Type-Options: nosniff',
    'referrer-policy': 'Configure Referrer-Policy to control referrer information',
    'permissions-policy': 'Set Permissions-Policy to restrict browser features',
  };

  return SECURITY_HEADERS.map((name) => ({
    name,
    value: headerMap[name] || null,
    present: name in headerMap,
    recommendation: name in headerMap ? undefined : recommendations[name],
  }));
}

export class BrowserCrawler {
  private context: BrowserContext | null = null;
  private networkRequests: NetworkRequest[] = [];
  private responseHeaders: Record<string, string> = {};

  async init(): Promise<void> {
    const browser = await getBrowser();
    this.context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 720 },
      ignoreHTTPSErrors: false,
    });
  }

  async scanPage(url: string, siteDomain: string): Promise<PageScanResult> {
    if (!this.context) await this.init();

    const page = await this.context!.newPage();
    this.networkRequests = [];
    this.responseHeaders = {};

    page.on('request', (req) => {
      try {
        const reqUrl = new URL(req.url());
        this.networkRequests.push({
          url: req.url(),
          domain: reqUrl.hostname,
          resourceType: req.resourceType(),
        });
      } catch {
        // ignore invalid URLs
      }
    });

    page.on('response', (response) => {
      if (response.url() === url || response.url().startsWith(url.split('?')[0])) {
        this.responseHeaders = response.headers();
      }
    });

    let html = '';
    let title = '';

    try {
      // Do not wait for analytics requests to become idle; they can keep a
      // page open for 30 seconds without improving extracted privacy content.
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });

      // Wait briefly for cookie banners to settle
      await page.waitForTimeout(500);

      html = await page.content();
      title = await page.title();
    } catch (err) {
      logger.warn({ url, err }, 'Page load partial failure, continuing with available content');
      try {
        html = await page.content();
        title = await page.title();
      } catch {
        html = '';
      }
    }

    let localStorageKeys: string[] = [];
    let sessionStorageKeys: string[] = [];
    try {
      const storage = await page.evaluate(() => {
        return {
          local: Object.keys(localStorage),
          session: Object.keys(sessionStorage),
        };
      });
      localStorageKeys = storage.local;
      sessionStorageKeys = storage.session;
    } catch (err) {
      logger.warn({ url, err }, 'Failed to extract storage keys from page');
    }

    const rawCookies = await this.context!.cookies();
    const cookies: CookieData[] = rawCookies.map((c) => {
      const classification = classifyCookie(c.name, c.domain, siteDomain);
      return {
        name: c.name,
        domain: c.domain,
        path: c.path,
        expires: c.expires ? new Date(c.expires * 1000).toISOString() : 'session',
        secure: c.secure,
        httpOnly: c.httpOnly,
        sameSite: c.sameSite,
        isThirdParty: classification.isThirdParty ?? !c.domain.includes(siteDomain),
        category: classification.category || 'unknown',
        provider: classification.provider,
      };
    });

    const content = html ? extractContent(html, url) : {
      title: '',
      headings: [],
      paragraphs: [],
      lists: [],
      tables: [],
      textContent: '',
      wordCount: 0,
    };

    if (title && !content.title) content.title = title;

    const securityHeaders = analyzeSecurityHeaders(this.responseHeaders);

    await page.close();

    return {
      url,
      html,
      content,
      cookies,
      networkRequests: [...this.networkRequests],
      securityHeaders,
      title,
      localStorageKeys,
      sessionStorageKeys,
    };
  }

  async scanPages(
    pages: DiscoveredPage[],
    siteDomain: string,
    onProgress?: (current: number, total: number) => void
  ): Promise<PageScanResult[]> {
    const results: PageScanResult[] = [];
    const uniquePages = [...new Map(pages.map((p) => [p.url, p])).values()];

    for (let i = 0; i < uniquePages.length; i++) {
      onProgress?.(i + 1, uniquePages.length);
      try {
        const result = await this.scanPage(uniquePages[i].url, siteDomain);
        results.push(result);
      } catch (err) {
        logger.error({ url: uniquePages[i].url, err }, 'Failed to scan page');
      }
    }

    return results;
  }

  async close(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
    }
  }
}

export const browserCrawler = new BrowserCrawler();
