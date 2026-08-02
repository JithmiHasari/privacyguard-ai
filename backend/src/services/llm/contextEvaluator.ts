/**
 * contextEvaluator.ts — Zero-Shot Dynamic Domain Sensitivity Evaluator.
 *
 * Dynamically evaluates ANY website category in the world (without hardcoded category lists)
 * and computes a continuous Sensitivity Multiplier (1.0x to 2.5x).
 *
 * For example:
 *   - General E-Commerce (Daraz, shoes): 1.0x (Standard)
 *   - Confidential Medical / HIV Testing / Mental Health: 2.2x - 2.5x (Critical Harm Risk)
 *   - Financial / Crypto / Loans: 1.5x - 1.8x (High Financial Harm Risk)
 *   - Minors / Children Education: 1.7x - 2.0x (COPPA / Minor Harm Risk)
 */

import Groq from 'groq-sdk';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { callGemini } from './llmAnalyzer.js';
import type { ExtractedContent } from '../../types/index.js';

export interface DynamicDomainContext {
  categoryName: string;
  sensitivityMultiplier: number; // 1.0 (lowest risk) to 2.5 (highest harm risk)
  harmReason: string;
  source: 'llm' | 'heuristic_fallback';
}

const ContextEvaluationSchema = z.object({
  categoryName: z.string().min(1),
  sensitivityMultiplier: z.number().min(1.0).max(2.5),
  harmReason: z.string().min(1),
});

let groqClient: Groq | null = null;
function getGroq(): Groq | null {
  if (!config.GROQ_API_KEY) return null;
  if (!groqClient) groqClient = new Groq({ apiKey: config.GROQ_API_KEY });
  return groqClient;
}

const SYSTEM_PROMPT = `You are a privacy risk and harm-assessment expert.
Analyze the provided website's domain, title, and text content to determine its PRIVACY SENSITIVITY MULTIPLIER (1.0 to 2.5).

HARM EVALUATION CRITERIA:
- 1.0 - 1.2: Standard commercial/retail e-commerce (e.g. Daraz, clothing, electronics), public blogs, general news. Leaking user visits carries low personal or social harm.
- 1.3 - 1.6: Financial services, banking, crypto, loans, legal services, job search, dating platforms. Leaking data carries financial or professional harm.
- 1.7 - 2.0: Children's services, K-12 education, addiction recovery, reproductive health, therapy. Leaking data carries severe family or legal risks.
- 2.1 - 2.5: Confidential medical testing (HIV/STI testing), severe illness diagnosis, whistleblower portals, sensitive political activism. Leaking identity or visits to third-party ad networks carries extreme personal, social, or physical safety harm.

Return ONLY valid JSON matching this schema:
{
  "categoryName": "short descriptive industry category (e.g. Confidential Medical Services, Retail E-Commerce)",
  "sensitivityMultiplier": number (between 1.0 and 2.5),
  "harmReason": "1-2 sentence explanation of why third-party tracking carries low/moderate/extreme harm for users of this service."
}`;

export async function evaluateDomainContextZeroShot(
  domain: string,
  pages: Array<{ url: string; content: ExtractedContent }>,
  sensitiveTermsCount: number = 0
): Promise<DynamicDomainContext> {
  const sampleText = pages.map((p) => [p.content.title, ...p.content.headings, ...p.content.paragraphs.slice(0, 5)].join('\n')).join('\n\n').slice(0, 2500);

  const prompt = `WEBSITE DOMAIN: ${domain}\nSAMPLE TEXT:\n${sampleText || 'No text extracted.'}`;

  // Try Groq LLM primary
  const groq = getGroq();
  if (groq) {
    try {
      const completion = await groq.chat.completions.create({
        model: config.GROQ_MODEL || 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
        temperature: 0.0,
        response_format: { type: 'json_object' },
      });

      const raw = completion.choices[0]?.message?.content;
      if (raw) {
        const parsed = ContextEvaluationSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          logger.info(`Zero-shot domain context evaluated [${domain}]: ${parsed.data.categoryName} (${parsed.data.sensitivityMultiplier}x multiplier)`);
          return {
            ...parsed.data,
            source: 'llm',
          };
        }
      }
    } catch (err) {
      logger.warn(`Groq zero-shot context evaluation failed for ${domain}: ${(err as Error).message}`);
    }
  }

  // Try Gemini LLM fallback
  if (config.GEMINI_API_KEY) {
    try {
      const raw = await callGemini(`${SYSTEM_PROMPT}\n\n${prompt}`);
      const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const parsed = ContextEvaluationSchema.safeParse(JSON.parse(cleaned));
      if (parsed.success) {
        logger.info(`Gemini zero-shot domain context evaluated [${domain}]: ${parsed.data.categoryName} (${parsed.data.sensitivityMultiplier}x multiplier)`);
        return {
          ...parsed.data,
          source: 'llm',
        };
      }
    } catch (err) {
      logger.warn(`Gemini zero-shot context evaluation failed for ${domain}: ${(err as Error).message}`);
    }
  }

  // Smart Heuristic Fallback
  return fallbackContextHeuristic(domain, sampleText, sensitiveTermsCount);
}

function fallbackContextHeuristic(
  domain: string,
  sampleText: string,
  sensitiveTermsCount: number
): DynamicDomainContext {
  const text = (domain + ' ' + sampleText).toLowerCase();

  const healthMatch = /hiv|aids|diagnosis|patient|medical|clinic|testing|therapy|prescription|pharmacy|mental health|reproductive|std|sti|treatment/i.test(text);
  if (healthMatch || sensitiveTermsCount >= 3) {
    return {
      categoryName: 'Confidential Medical & Health Services',
      sensitivityMultiplier: 2.10,
      harmReason: 'Confidential medical/health testing service — third-party tracking carries severe personal & social harm risk.',
      source: 'heuristic_fallback',
    };
  }

  const financeMatch = /banking|loan|credit card|social security|ssn|tax|crypto|investment|insurance/i.test(text);
  if (financeMatch) {
    return {
      categoryName: 'Financial & Transaction Services',
      sensitivityMultiplier: 1.55,
      harmReason: 'Financial & banking service — heightened transaction security and data protection required.',
      source: 'heuristic_fallback',
    };
  }

  const kidsMatch = /child|minor|coppa|k-12|school|student|under 13/i.test(text);
  if (kidsMatch) {
    return {
      categoryName: 'Children & Minor Services',
      sensitivityMultiplier: 1.70,
      harmReason: 'Minors & children service — strict COPPA and identity protection required.',
      source: 'heuristic_fallback',
    };
  }

  return {
    categoryName: 'General Commercial Website',
    sensitivityMultiplier: 1.0,
    harmReason: 'Standard commercial service context.',
    source: 'heuristic_fallback',
  };
}
