import { prisma } from '../database/client.js';
import { discoveryEngine } from './discovery/discoveryEngine.js';
import { BrowserCrawler } from './crawler/browserCrawler.js';
import { cookieAnalyzer } from './cookieAnalyzer/cookieAnalyzer.js';
import { trackerDetector } from './crawler/trackerDetector.js';
import { technologyDetector } from './technologyDetector/technologyDetector.js';
import { securityAnalyzer } from './crawler/securityAnalyzer.js';
import { llmAnalyzer } from './llm/llmAnalyzer.js';
import { riskEngine } from './riskEngine/riskEngine.js';
import { extractDomain, hashContent, normalizeUrl } from '../utils/helpers.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import type { ExtractedContent } from '../types/index.js';
import {
  CookieCategory,
  FindingSeverity,
  RiskLevel,
  ScanStatus,
} from '@prisma/client';

export class ScanService {
  private async updateProgress(
    scanId: string,
    status: ScanStatus,
    progress: number,
    message: string
  ): Promise<void> {
    await prisma.scan.update({
      where: { id: scanId },
      data: { status, progress, progressMsg: message },
    });
  }

  async executeScan(scanId: string, url: string, websiteId: string): Promise<void> {
    const domain = extractDomain(url);
    const crawler = new BrowserCrawler();

    try {
      await prisma.scan.update({
        where: { id: scanId },
        data: { status: ScanStatus.DISCOVERING, startedAt: new Date(), progress: 5 },
      });

      // Phase 1: Discovery
      const discoveredPages = await discoveryEngine.discover(
        url,
        config.MAX_CRAWL_DEPTH,
        config.MAX_CRAWL_PAGES,
        (msg) => this.updateProgress(scanId, ScanStatus.DISCOVERING, 15, msg)
      );

      await this.updateProgress(
        scanId,
        ScanStatus.CRAWLING,
        25,
        `Found ${discoveredPages.length} relevant pages, starting browser scan...`
      );

      // Phase 2: Browser crawling
      await crawler.init();
      const pageResults = await crawler.scanPages(discoveredPages, domain, (current, total) => {
        const progress = 25 + Math.round((current / total) * 35);
        this.updateProgress(scanId, ScanStatus.CRAWLING, progress, `Scanning page ${current}/${total}...`);
      });

      // Save pages to database
      for (const result of pageResults) {
        const pageInfo = discoveredPages.find((p) => p.url === result.url);
        await prisma.page.upsert({
          where: { scanId_url: { scanId, url: result.url } },
          create: {
            scanId,
            url: result.url,
            title: result.content.title || result.title,
            pageType: pageInfo?.pageType || 'unknown',
            priority: pageInfo?.priority || 0,
            contentHash: hashContent(result.content.textContent),
            content: result.content as object,
          },
          update: {
            title: result.content.title || result.title,
            contentHash: hashContent(result.content.textContent),
            content: result.content as object,
          },
        });
      }

      await this.updateProgress(scanId, ScanStatus.ANALYZING, 65, 'Analyzing cookies, trackers, and security...');

      // Phase 3: Aggregate data from all pages
      const allCookies = pageResults.flatMap((r) => r.cookies);
      const allNetworkRequests = pageResults.flatMap((r) => r.networkRequests);
      const allHtml = pageResults.map((r) => r.html).join('\n');
      const homepageResult = pageResults.find((r) => r.url === normalizeUrl(url)) || pageResults[0];
      const securityHeaders = homepageResult?.securityHeaders || [];

      const cookieAnalysis = cookieAnalyzer.analyze(allCookies, domain);
      const trackerAnalysis = trackerDetector.detect(allNetworkRequests, allHtml, domain);
      const technologies = technologyDetector.detect(
        allHtml,
        allNetworkRequests,
        Object.fromEntries(securityHeaders.map((h) => [h.name, h.value || '']))
      );
      const securityAnalysisResult = securityAnalyzer.analyze(
        securityHeaders,
        cookieAnalysis.cookies,
        url
      );

      // Save cookies
      await prisma.cookie.deleteMany({ where: { scanId } });
      if (cookieAnalysis.cookies.length > 0) {
        await prisma.cookie.createMany({
          data: cookieAnalysis.cookies.map((c) => ({
            scanId,
            name: c.name,
            domain: c.domain,
            path: c.path,
            expires: c.expires,
            secure: c.secure,
            httpOnly: c.httpOnly,
            sameSite: c.sameSite,
            isThirdParty: c.isThirdParty,
            category: (c.category.toUpperCase() as CookieCategory) || CookieCategory.UNKNOWN,
            provider: c.provider,
          })),
        });
      }

      // Save trackers
      await prisma.tracker.deleteMany({ where: { scanId } });
      if (trackerAnalysis.trackers.length > 0) {
        await prisma.tracker.createMany({
          data: trackerAnalysis.trackers.map((t) => ({
            scanId,
            name: t.name,
            domain: t.domain,
            type: t.type,
            risk: t.risk,
            evidence: t.evidence,
          })),
        });
      }

      // Save technologies
      await prisma.technology.deleteMany({ where: { scanId } });
      if (technologies.length > 0) {
        await prisma.technology.createMany({
          data: technologies.map((t) => ({
            scanId,
            name: t.name,
            category: t.category,
            version: t.version,
            confidence: t.confidence,
          })),
        });
      }

      await this.updateProgress(scanId, ScanStatus.GENERATING_REPORT, 80, 'Generating AI risk assessment...');

      // Phase 4: LLM Analysis
      const policyContents = pageResults
        .filter((r) => {
          const pageInfo = discoveredPages.find((p) => p.url === r.url);
          return pageInfo && pageInfo.priority >= 50;
        })
        .map((r) => ({
          type: discoveredPages.find((p) => p.url === r.url)?.pageType || 'unknown',
          url: r.url,
          content: r.content,
        }));

      const hasPrivacyPolicy = policyContents.some((p) => p.type.includes('privacy'));

      const llmResult = await llmAnalyzer.analyze({
        policyContents,
        cookies: cookieAnalysis.cookies,
        trackers: trackerAnalysis.trackers,
        technologies,
        securityHeaders,
        domain,
      });

      // Give unknown cookie names a focused Gemini lookup so the Cookies
      // report contains name-specific descriptions instead of generic text.
      const geminiCookieExplanations = await llmAnalyzer.explainCookies(cookieAnalysis.cookies, domain);
      llmResult.cookieExplanations = {
        ...llmResult.cookieExplanations,
        ...geminiCookieExplanations,
      };

      const report = riskEngine.computeReport(
        llmResult,
        cookieAnalysis,
        trackerAnalysis,
        securityAnalysisResult,
        hasPrivacyPolicy
      );

      // --- NEW RAG AND CONSISTENCY ---
      const { generateRiskScore } = await import('./rag/riskScorer.js');
      const { analyzeConsistency } = await import('./consistency/consistencyAnalyzer.js');

      const allStorageKeys = [...new Set(pageResults.flatMap((r) => [
        ...(r.localStorageKeys || []),
        ...(r.sessionStorageKeys || [])
      ]))];

      const behaviorData = {
        cookie_count: cookieAnalysis.cookies.length,
        cookies: cookieAnalysis.cookies,
        tracker_count: trackerAnalysis.trackers.length,
        third_party_domain_count: trackerAnalysis.trackers.filter(t => t.type !== 'first-party').length,
        third_party_domains: [...new Set(trackerAnalysis.trackers.map(t => t.domain))],
        storage_keys: allStorageKeys 
      };
      
      const defaultSection = { status: 'silent' as const, details: [], evidence_quotes: [] };
      const structuredDataForRAG = (llmResult as any).structuredData || {
        data_collected: defaultSection,
        purpose: defaultSection,
        third_party_sharing: defaultSection,
        user_rights: defaultSection,
        retention: defaultSection,
        security: defaultSection,
        risks: defaultSection
      };

      const ragReport = await generateRiskScore(structuredDataForRAG);
      const consistencyReport = await analyzeConsistency(structuredDataForRAG, behaviorData);

      // Save risk report
      const severityMap: Record<string, FindingSeverity> = {
        Critical: FindingSeverity.CRITICAL,
        CRITICAL: FindingSeverity.CRITICAL,
        High: FindingSeverity.HIGH,
        HIGH: FindingSeverity.HIGH,
        Medium: FindingSeverity.MEDIUM,
        MEDIUM: FindingSeverity.MEDIUM,
        Low: FindingSeverity.LOW,
        LOW: FindingSeverity.LOW,
        Info: FindingSeverity.INFO,
        INFO: FindingSeverity.INFO,
      };

      const riskLevelMap: Record<string, RiskLevel> = {
        CRITICAL: RiskLevel.CRITICAL,
        HIGH: RiskLevel.HIGH,
        MEDIUM: RiskLevel.MEDIUM,
        LOW: RiskLevel.LOW,
      };

      await prisma.riskReport.create({
        data: {
          scanId,
          overallRisk: riskLevelMap[report.overallRisk] || RiskLevel.MEDIUM,
          overallScore: report.overallScore,
          // Use legacy-mapped scores (0–100 quality scale) for DB/UI compatibility
          scores: report.legacyScores as object,
          securityHeaders: securityHeaders as object[],
          sslInfo: securityAnalysisResult.ssl as object,
          // Embed PDF sub-scores alongside LLM analysis for full transparency
          llmAnalysis: {
            ...(llmResult as object),
            pdfSubScores: report.scores as unknown as object,
            interactionMultiplierApplied: report.interactionMultiplierApplied,
          },
          summary: report.summary,
          ragNarrative: ragReport.narrative,
          consistencyScore: consistencyReport.consistency_score,
          inconsistencies: consistencyReport.inconsistencies as object[],
          findings: {
            create: report.findings.map((f) => ({
              category: f.category,
              severity: severityMap[f.severity] || FindingSeverity.MEDIUM,
              title: f.title,
              description: f.description,
              evidence: f.evidence,
              recommendation: f.recommendation,
              pageUrl: f.pageUrl,
            })),
          },
        },
      });

      // Update website metadata
      const homepageContent = homepageResult?.content;
      await prisma.website.update({
        where: { id: websiteId },
        data: {
          title: homepageContent?.title || domain,
          contentHash: homepageContent ? hashContent(homepageContent.textContent) : undefined,
        },
      });

      await prisma.scan.update({
        where: { id: scanId },
        data: {
          status: ScanStatus.COMPLETED,
          progress: 100,
          progressMsg: 'Scan completed successfully',
          completedAt: new Date(),
        },
      });

      logger.info({ scanId, domain, score: report.overallScore }, 'Scan completed');
    } catch (err) {
      logger.error({ scanId, err }, 'Scan failed');
      // The worker owns terminal failure state. This scan may still have a
      // BullMQ retry available; marking FAILED here would make the UI stop
      // polling while the retry is still running.
      throw err;
    } finally {
      await crawler.close();
    }
  }
}

export const scanService = new ScanService();
