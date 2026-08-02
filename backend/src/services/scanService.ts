import { prisma } from '../database/client.js';
import { discoveryEngine } from './discovery/discoveryEngine.js';
import { BrowserCrawler } from './crawler/browserCrawler.js';
import { cookieAnalyzer } from './cookieAnalyzer/cookieAnalyzer.js';
import { trackerDetector } from './crawler/trackerDetector.js';
import { technologyDetector } from './technologyDetector/technologyDetector.js';
import { securityAnalyzer } from './crawler/securityAnalyzer.js';
import { llmAnalyzer } from './llm/llmAnalyzer.js';
import { policyAnalyzer } from './policyAnalyzer/policyAnalyzer.js';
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

      await this.updateProgress(scanId, ScanStatus.GENERATING_REPORT, 80, 'Analyzing policy structure...');

      // Phase 4: Deterministic policy analysis (no LLM for scoring)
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

      // Algorithmic structured data extraction — deterministic, reproducible
      const policyResult = policyAnalyzer.analyze(policyContents);

      // Phase 5: Algorithmic risk scoring
      await this.updateProgress(scanId, ScanStatus.GENERATING_REPORT, 88, 'Computing risk scores...');

      // Optional: LLM summary (cosmetic only — not used in scoring)
      const llmSummary = await llmAnalyzer.generateSummary(
        0, // placeholder, filled after scoring
        'calculating',
        domain,
        trackerAnalysis.trackers.filter(t => t.type === 'advertising').length,
        trackerAnalysis.trackers.filter(t => t.type === 'analytics').length,
        cookieAnalysis.cookies.filter(c => c.isThirdParty).length,
        policyResult.evidenceCounts.policyPagesAnalyzed,
        policyResult.hasPrivacyPolicy,
        0
      ).catch(() => null);

      // Phase 5: Zero-shot dynamic context evaluation & risk scoring
      const { evaluateDomainContextZeroShot } = await import('./llm/contextEvaluator.js');
      const dynamicContext = await evaluateDomainContextZeroShot(
        domain,
        policyContents,
        policyResult.evidenceCounts.sensitiveTermCount
      ).catch(() => null);

      const domainContext = dynamicContext ? {
        category: 'GENERAL_ECOMMERCE' as const,
        sensitivityMultiplier: dynamicContext.sensitivityMultiplier,
        reason: dynamicContext.harmReason
      } : undefined;

      const report = riskEngine.computeReport(
        policyResult,
        cookieAnalysis,
        trackerAnalysis,
        securityAnalysisResult,
        domain,
        llmSummary ?? undefined,
        domainContext
      );

      // RAG-based narrative (also cosmetic)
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

      const ragReport = await generateRiskScore(policyResult.structuredData).catch(() => ({
        overall_risk_score: null,
        risk_label: null,
        category_breakdown: [],
        top_evidence: [],
        narrative: null,
      }));

      // Combine Algorithmic Risk (50%) + RAG Semantic Assessment (50%) into final Summary Risk Score
      const algorithmicScore = report.overallScore;
      const ragScore = ragReport.overall_risk_score;
      if (ragScore !== null && ragScore !== undefined) {
        const combinedScore = Math.round(0.50 * algorithmicScore + 0.50 * ragScore);
        report.overallScore = combinedScore;
      }
      (report as any).algorithmicScore = algorithmicScore;

      const consistencyReport = await analyzeConsistency(policyResult.structuredData, behaviorData)
        .catch(() => ({ consistency_score: null, inconsistencies: [], summary: 'Consistency analysis unavailable.' }));

      const artifactExplanations = await llmAnalyzer.explainObservedArtifacts({
        domain,
        cookies: cookieAnalysis.cookies,
        trackers: trackerAnalysis.trackers,
        findings: report.findings,
        inconsistencies: consistencyReport.inconsistencies,
      }).catch(() => ({ cookies: {}, trackers: {}, findings: {}, consistency: {} }));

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
          scores: report.legacyScores as object,
          securityHeaders: securityHeaders as object[],
          sslInfo: securityAnalysisResult.ssl as object,
          llmAnalysis: {
            structuredData: policyResult.structuredData as unknown as object,
            evidenceBasis: report.evidenceBasis as unknown as object,
            pdfSubScores: report.scores as unknown as object,
            cookieExplanations: artifactExplanations.cookies as unknown as object,
            trackerExplanations: artifactExplanations.trackers as unknown as object,
            findingExplanations: artifactExplanations.findings as unknown as object,
            consistencyExplanations: artifactExplanations.consistency as unknown as object,
            interactionMultiplierApplied: report.interactionMultiplierApplied,
            analysisMode: llmSummary ? 'llm_summary' : 'rule_based_summary',
            ragAnalysis: {
              overall_risk_score: ragReport.overall_risk_score,
              risk_label: ragReport.risk_label,
              category_breakdown: ragReport.category_breakdown,
              top_evidence: ragReport.top_evidence,
            },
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
