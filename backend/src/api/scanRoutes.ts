import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../database/client.js';
import { sanitizeUrl, UrlValidationError, validateUrl } from '../utils/urlValidator.js';
import { extractDomain, normalizeUrl } from '../utils/helpers.js';
import { enqueueScan } from '../services/queue/scanQueue.js';
import { ScanStatus } from '@prisma/client';
import { llmAnalyzer } from '../services/llm/llmAnalyzer.js';
import { policyAnalyzer } from '../services/policyAnalyzer/policyAnalyzer.js';
import { extractContent } from '../services/crawler/contentExtractor.js';

const createScanSchema = z.object({
  url: z.string().min(1, 'URL is required'),
});

const contactInquirySchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(320),
  category: z.string().trim().min(1).max(120),
  subject: z.string().trim().max(200).optional().default(''),
  message: z.string().trim().min(1).max(10000),
  gdprConsent: z.literal(true),
});

async function enrichReportArtifacts(scan: any, report: any): Promise<any> {
  const existing = (report.llmAnalysis || {}) as any;
  const hasCookieDescriptions = existing.cookieExplanations && Object.keys(existing.cookieExplanations).length > 0;
  const hasTrackerDescriptions = existing.trackerExplanations && Object.keys(existing.trackerExplanations).length > 0;
  const hasFindingDescriptions = existing.findingExplanations && Object.keys(existing.findingExplanations).length > 0;
  const hasConsistencyDescriptions = existing.consistencyExplanations && Object.keys(existing.consistencyExplanations).length > 0;

  if (hasCookieDescriptions && hasTrackerDescriptions && hasFindingDescriptions && hasConsistencyDescriptions) {
    return existing;
  }

  const artifactExplanations = await llmAnalyzer.explainObservedArtifacts({
    domain: scan.website.domain,
    cookies: scan.cookies,
    trackers: scan.trackers,
    findings: report.findings,
    inconsistencies: Array.isArray(report.inconsistencies) ? report.inconsistencies : [],
  }).catch(() => ({ cookies: {}, trackers: {}, findings: {}, consistency: {} }));

  const enriched = {
    ...existing,
    cookieExplanations: { ...(existing.cookieExplanations || {}), ...artifactExplanations.cookies },
    trackerExplanations: { ...(existing.trackerExplanations || {}), ...artifactExplanations.trackers },
    findingExplanations: { ...(existing.findingExplanations || {}), ...artifactExplanations.findings },
    consistencyExplanations: { ...(existing.consistencyExplanations || {}), ...artifactExplanations.consistency },
  };

  const hasNewDescriptions = Object.keys(enriched.cookieExplanations).length > 0
    || Object.keys(enriched.trackerExplanations).length > 0
    || Object.keys(enriched.findingExplanations).length > 0
    || Object.keys(enriched.consistencyExplanations).length > 0;
  if (hasNewDescriptions) {
    await prisma.riskReport.update({ where: { id: report.id }, data: { llmAnalysis: enriched } });
  }
  return enriched;
}

export async function scanRoutes(fastify: FastifyInstance): Promise<void> {

  fastify.post('/api/contact', async (request, reply) => {
    const parsed = contactInquirySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid contact inquiry', details: parsed.error.flatten() });
    }

    try {
      const inquiry = await prisma.contactInquiry.create({ data: parsed.data });
      return reply.status(201).send({
        ticketId: inquiry.id,
        status: inquiry.status,
        message: 'Inquiry stored successfully. Our team will review it.',
      });
    } catch (error) {
      fastify.log.error(error);
      return reply.status(503).send({ error: 'Unable to store contact inquiry right now.' });
    }
  });

  fastify.post(
    '/api/scan',
    {
      schema: {
        tags: ['Scan'],
        summary: 'Start a new website privacy scan',
        body: {
          type: 'object',
          required: ['url'],
          properties: {
            url: { type: 'string', description: 'Website URL to scan' },
          },
        },
        response: {
          201: {
            type: 'object',
            properties: {
              scanId: { type: 'string' },
              status: { type: 'string' },
              url: { type: 'string' },
              message: { type: 'string' },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = createScanSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400 as any).send({ error: 'Invalid request', details: parsed.error.flatten() });
      }

      let normalizedUrl: string;
      try {
        const validated = validateUrl(parsed.data.url);
        if (!validated.hostname.includes('.')) {
          validated.hostname = `${validated.hostname}.com`;
        }
        normalizedUrl = sanitizeUrl(validated.href);
      } catch (err) {
        if (err instanceof UrlValidationError) {
          return reply.status(400 as any).send({ error: err.message });
        }
        return reply.status(400 as any).send({ error: 'Invalid URL' });
      }

      const domain = extractDomain(normalizedUrl);

      let scan;
      try {
        const website = await prisma.website.upsert({
          where: { url: normalizedUrl },
          create: { url: normalizedUrl, domain },
          update: { domain },
        });

        scan = await prisma.scan.create({
          data: {
            websiteId: website.id,
            status: ScanStatus.PENDING,
            progress: 0,
            progressMsg: 'Scan queued',
          },
        });

        try {
          await enqueueScan({ scanId: scan.id, url: normalizedUrl, websiteId: website.id });
        } catch (queueError) {
          const message = queueError instanceof Error ? queueError.message : 'Queue unavailable';
          await prisma.scan.update({
            where: { id: scan.id },
            data: {
              status: ScanStatus.FAILED,
              error: message.slice(0, 2000),
              progressMsg: 'Scan could not be queued. Please try again.',
              completedAt: new Date(),
            },
          });
          return reply.status(503 as any).send({ error: 'Scan queue unavailable. Please try again shortly.' });
        }
      } catch (error) {
        fastify.log.error(error);
        return reply.status(503 as any).send({ error: 'Scan storage unavailable. Please try again shortly.' });
      }

      return reply.status(201).send({
        scanId: scan.id,
        status: scan.status,
        url: normalizedUrl,
        message: 'Scan started successfully',
      });
    }
  );

  fastify.get(
    '/api/scan/:id',
    {
      schema: {
        tags: ['Scan'],
        summary: 'Get scan status and progress',
        params: {
          type: 'object',
          properties: { id: { type: 'string' } },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const scan = await prisma.scan.findUnique({
        where: { id },
        include: {
          website: true,
          pages: { select: { id: true, url: true, title: true, pageType: true, priority: true } },
          cookies: true,
          trackers: true,
          technologies: true,
          riskReport: { include: { findings: true } },
        },
      });

      if (!scan) {
        return reply.status(404).send({ error: 'Scan not found' });
      }

      const ragAnalysis = (scan.riskReport?.llmAnalysis as {
        ragAnalysis?: {
          overall_risk_score?: number | null;
          risk_label?: string | null;
          category_breakdown?: unknown[];
          top_evidence?: unknown[];
        };
      } | null)?.ragAnalysis || null;

      return reply.send({
        id: scan.id,
        status: scan.status,
        progress: scan.progress,
        progressMsg: scan.progressMsg,
        error: scan.error,
        startedAt: scan.startedAt,
        completedAt: scan.completedAt,
        createdAt: scan.createdAt,
        website: {
          id: scan.website.id,
          url: scan.website.url,
          domain: scan.website.domain,
          title: scan.website.title,
        },
        stats: {
          pages: scan.pages.length,
          cookies: scan.cookies.length,
          trackers: scan.trackers.length,
          technologies: scan.technologies.length,
          findings: scan.riskReport?.findings.length || 0,
        },
        pages: scan.pages,
        cookies: scan.cookies,
        trackers: scan.trackers,
        technologies: scan.technologies,
        report: scan.riskReport
          ? {
              overallRisk: scan.riskReport.overallRisk,
              overallScore: scan.riskReport.overallScore,
              scores: scan.riskReport.scores,
              summary: scan.riskReport.summary,
              ragNarrative: scan.riskReport.ragNarrative,
              ragAnalysis,
              consistencyScore: scan.riskReport.consistencyScore,
              inconsistencies: scan.riskReport.inconsistencies,
              securityHeaders: scan.riskReport.securityHeaders,
              sslInfo: scan.riskReport.sslInfo,
              findings: scan.riskReport.findings,
            }
          : null,
      });
    }
  );

  fastify.get(
    '/api/report/:id',
    {
      schema: {
        tags: ['Report'],
        summary: 'Get full privacy risk assessment report',
        params: {
          type: 'object',
          properties: { id: { type: 'string' } },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const scan = await prisma.scan.findUnique({
        where: { id },
        include: {
          website: true,
          pages: true,
          cookies: true,
          trackers: true,
          technologies: true,
          riskReport: { include: { findings: { orderBy: { severity: 'asc' } } } },
        },
      });

      if (!scan) {
        return reply.status(404).send({ error: 'Scan not found' });
      }

      if (scan.status !== ScanStatus.COMPLETED || !scan.riskReport) {
        return reply.status(202).send({
          status: scan.status,
          progress: scan.progress,
          progressMsg: scan.progressMsg,
          message: 'Report not yet available',
        });
      }

      const report = scan.riskReport;
      const aiAssessment = await enrichReportArtifacts(scan, report);
      const ragAnalysis = (report.llmAnalysis as {
        ragAnalysis?: {
          overall_risk_score?: number | null;
          risk_label?: string | null;
          category_breakdown?: unknown[];
          top_evidence?: unknown[];
        };
      } | null)?.ragAnalysis || null;

      return reply.send({
        scanId: scan.id,
        generatedAt: report.createdAt,
        website: {
          url: scan.website.url,
          domain: scan.website.domain,
          title: scan.website.title,
        },
        overview: {
          overallRisk: report.overallRisk,
          overallScore: report.overallScore,
          algorithmicScore: (report as any).algorithmicScore ?? report.overallScore,
          summary: report.summary,
          scanDate: scan.completedAt,
        },
        scores: report.scores,
        ragAnalysis,
        sections: {
          privacyPolicy: {
            pages: scan.pages.filter((p) => p.pageType?.includes('privacy')),
            analysis: (report.llmAnalysis as { privacyAnalysis?: string })?.privacyAnalysis,
          },
          cookies: {
            total: scan.cookies.length,
            items: scan.cookies,
            byCategory: scan.cookies.reduce(
              (acc, c) => {
                acc[c.category] = (acc[c.category] || 0) + 1;
                return acc;
              },
              {} as Record<string, number>
            ),
          },
          trackers: {
            total: scan.trackers.length,
            items: scan.trackers,
          },
          thirdPartyServices: {
            technologies: scan.technologies,
            externalDomains: [...new Set(scan.trackers.map((t) => t.domain))],
          },
          security: {
            headers: report.securityHeaders,
            ssl: report.sslInfo,
            score: (report.scores as { security?: number })?.security,
          },
          compliance: {
            findings: report.findings.filter((f) =>
              ['Privacy Policy', 'Cookies', 'GDPR', 'CCPA'].some((c) => f.category.includes(c))
            ),
          },
          aiAssessment,
            recommendations: report.findings
            .filter((f) => f.recommendation)
            .map((f) => ({
              severity: f.severity,
              title: f.title,
              recommendation: f.recommendation,
              category: f.category,
            })),
          ragNarrative: report.ragNarrative,
          consistency: {
            score: report.consistencyScore,
            inconsistencies: report.inconsistencies
          }
        },
        findings: report.findings,
        pages: scan.pages.map((p) => ({
          url: p.url,
          title: p.title,
          pageType: p.pageType,
          priority: p.priority,
        })),
      });
    }
  );

  fastify.post(
    '/api/report/:id/chat',
    {
      schema: {
        tags: ['Report'],
        summary: 'Chat with AI about the privacy report',
        params: {
          type: 'object',
          properties: { id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['message'],
          properties: {
            message: { type: 'string' },
            history: {
              type: 'array',
              items: {
                type: 'object',
                required: ['role', 'content'],
                properties: {
                  role: { type: 'string', enum: ['user', 'model'] },
                  content: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const chatSchema = z.object({
        message: z.string().min(1),
        history: z.array(
          z.object({
            role: z.enum(['user', 'model']),
            content: z.string(),
          })
        ).default([]),
      });

      const parsed = chatSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400 as any).send({ error: 'Invalid request', details: parsed.error.flatten() });
      }

      const { message, history } = parsed.data;

      const scan = await prisma.scan.findUnique({
        where: { id },
        include: {
          website: true,
          pages: true,
          cookies: true,
          trackers: true,
          technologies: true,
          riskReport: true,
        },
      });

      if (!scan) {
        return reply.status(404 as any).send({ error: 'Report/Scan not found' });
      }

      // Context input for llmAnalyzer.chat
      const analysisInput = {
        policyContents: scan.pages
          .filter((p) => p.pageType?.includes('privacy'))
          .map((p) => ({
            type: p.pageType || 'privacy_policy',
            url: p.url,
            content: (p.content || { text: '' }) as any,
          })),
        cookies: scan.cookies.map((c) => ({
          name: c.name,
          category: c.category,
          isThirdParty: c.isThirdParty,
          secure: c.secure,
          httpOnly: c.httpOnly,
          domain: c.domain || undefined,
          path: c.path || undefined,
          expires: c.expires || undefined,
          provider: c.provider || undefined,
        })),
        trackers: scan.trackers.map((t) => ({
          name: t.name,
          domain: t.domain,
          type: t.type,
          risk: t.risk || undefined,
          evidence: t.evidence || undefined,
        })),
        technologies: scan.technologies.map((tech) => ({
          name: tech.name,
          category: tech.category,
          confidence: tech.confidence,
          version: tech.version || undefined,
        })),
        securityHeaders: (scan.riskReport?.securityHeaders || []) as any,
        domain: scan.website.domain,
      };

      const result = await llmAnalyzer.chat(analysisInput, message, history);

      if (result.triggerRescan) {
        // Trigger a fresh rescan
        const newScan = await prisma.scan.create({
          data: {
            websiteId: scan.websiteId,
            status: ScanStatus.PENDING,
            progress: 0,
            progressMsg: 'Rescan initiated via chat',
          },
        });

        await enqueueScan({
          scanId: newScan.id,
          url: scan.website.url,
          websiteId: scan.websiteId,
        });

        return reply.send({
          message: result.message,
          triggerRescan: true,
          newScanId: newScan.id,
        });
      }

      return reply.send({
        message: result.message,
        triggerRescan: false,
      });
    }
  );

  fastify.post('/api/analyze-policy-text', async (request, reply) => {
    const { text, url } = (request.body as any) || {};
    if (!text || typeof text !== 'string') {
      return reply.status(400).send({ error: 'Text string is required' });
    }

    const testUrl = url || 'https://policy-benchmark.local';
    // This endpoint accepts already-extracted text. Do not send it through the
    // HTML extractor: policy text can contain '<' from copied scripts, styles,
    // or legal examples, which would make JSDOM treat plain text as malformed
    // HTML and occasionally return an empty document.
    const content = {
      title: '',
      headings: [],
      paragraphs: [text],
      lists: [],
      tables: [],
      textContent: text,
      wordCount: text.split(/\s+/).filter(Boolean).length,
    };
    const policyResult = policyAnalyzer.analyze([
      { type: 'privacy_policy', url: testUrl, content }
    ]);

    return reply.send({
      structuredData: policyResult.structuredData,
      opp115StructuredData: policyResult.opp115StructuredData,
      evidenceCounts: policyResult.evidenceCounts,
      wordCount: policyResult.policyWordCount
    });
  });


  fastify.get('/api/scans', async (_request, reply) => {

    const scans = await prisma.scan.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        website: { select: { url: true, domain: true, title: true } },
        riskReport: { select: { overallRisk: true, overallScore: true } },
      },
    });

    return reply.send({ scans });
  });
}
