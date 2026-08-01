import Groq from 'groq-sdk';
import { config } from '../../config/index.js';
import { retrieve } from './vectorStore.js';
import { logger } from '../../utils/logger.js';

let groqClient: Groq | null = null;
function getClient(): Groq | null {
  if (!config.GROQ_API_KEY) return null;
  if (!groqClient) {
    groqClient = new Groq({ apiKey: config.GROQ_API_KEY });
  }
  return groqClient;
}

const CATEGORY_WEIGHTS: Record<string, number> = {
  data_collected: 0.25,
  third_party_sharing: 0.25,
  retention: 0.15,
  user_rights: 0.15,
  security: 0.10,
  risks: 0.10,
};

function buildQuery(category: string, items: string[]): string {
  const joined = items.slice(0, 10).join(', ');
  const templates: Record<string, string> = {
    data_collected: `privacy risks of collecting ${joined}`,
    third_party_sharing: `risks of sharing personal data with ${joined}`,
    retention: `data retention risks: ${joined}`,
    user_rights: `missing or inadequate user rights: ${joined}`,
    security: `security vulnerabilities or gaps: ${joined}`,
    risks: `privacy policy risk flags: ${joined}`,
  };
  return templates[category] || `${category} privacy risk: ${joined}`;
}

async function scoreCategory(category: string, items: string[], nResults: number = 4) {
  if (!items || items.length === 0) {
    return {
      category,
      category_score: 0.0,
      item_count: 0,
      evidence: [],
    };
  }

  const query = buildQuery(category, items);
  let hits = await retrieve(query, nResults, category);

  if (hits.length === 0) {
    hits = await retrieve(query, nResults);
  }

  if (hits.length === 0) {
    return {
      category,
      category_score: 20.0,
      item_count: items.length,
      evidence: [],
    };
  }

  let totalContribution = 0;
  for (const hit of hits) {
    const sim = Math.max(0.0, 1.0 - hit.distance);
    totalContribution += sim * hit.risk_score;
  }

  const raw = totalContribution / hits.length;
  const itemMultiplier = Math.min(1.0 + 0.05 * (items.length - 1), 1.5);
  const categoryScore = Math.min(100.0, raw * itemMultiplier);

  return {
    category,
    category_score: Number(categoryScore.toFixed(1)),
    item_count: items.length,
    evidence: hits,
  };
}

const NARRATIVE_PROMPT = `You are a privacy risk analyst explaining a risk assessment to a non-technical user.

You have been given:
1. A Privacy Risk Score (0 = very low risk, 100 = very high risk)
2. Per-category scores and the evidence retrieved from a privacy risk knowledge base
3. The original extracted policy data

Write a clear, honest explanation of the risk score. Structure your response as:

**Overall Verdict** (1-2 sentences summarising the risk level)

**Key Risk Drivers** (3-5 bullet points, each naming the specific risk and why it matters)

**What This Means For You** (2-3 sentences in plain language about real-world impact)

**Positive Signals** (1-3 bullet points if any low-risk or compliant areas exist; omit section if none)

Keep it under 300 words. Do not mention technical terms like ChromaDB, RAG, or embeddings.
Do not repeat the numbers — synthesise them into narrative.

Data:
`;

async function generateNarrative(overallScore: number, categoryResults: any[], extractedData: any): Promise<string> {
  const payload = {
    overall_risk_score: overallScore,
    category_breakdown: categoryResults.map(r => ({
      category: r.category,
      score: r.category_score,
      item_count: r.item_count,
      top_evidence_summaries: r.evidence.slice(0, 2).map((e: any) => e.text.substring(0, 200) + '...'),
    })),
    extracted_policy_data: extractedData,
  };

  // Collect top retrieved RAG knowledge base evidence hits
  const topHits: string[] = [];
  for (const cat of categoryResults) {
    for (const ev of cat.evidence.slice(0, 1)) {
      if (ev && ev.text) {
        topHits.push(`• [${cat.category.toUpperCase()}] ${ev.text.substring(0, 150)}...`);
      }
    }
  }

  const client = getClient();
  if (client) {
    try {
      const response = await client.chat.completions.create({
        model: 'llama-3.1-8b-instant',
        messages: [
          { role: 'user', content: NARRATIVE_PROMPT + JSON.stringify(payload, null, 2) }
        ],
        temperature: 0,
        max_tokens: 600,
      });
      const content = response.choices[0]?.message?.content;
      if (content) return content;
    } catch (error) {
      logger.error({ err: error }, "Error generating LLM narrative, using offline RAG synthesis");
    }
  }

  // Pure Offline RAG Vector Synthesis Fallback
  const verdict = overallScore >= 75
    ? "Overall Verdict: Critical privacy risks detected based on benchmark knowledge retrieval."
    : overallScore >= 50
    ? "Overall Verdict: Moderate to high privacy risk indicators found during semantic policy evaluation."
    : "Overall Verdict: Low privacy risk profile observed based on vector compliance matching.";

  const keyDrivers = topHits.length > 0
    ? `\n\nKey Risk Drivers:\n${topHits.slice(0, 4).join('\n')}`
    : "";

  const impact = "\n\nWhat This Means For You:\nThis evaluation compares your site's practices against privacy benchmarks (GDPR/CCPA/COPPA). Addressing the highlighted risk drivers will improve user trust and regulatory compliance.";

  return `${verdict}${keyDrivers}${impact}`;
}


export async function generateRiskScore(structuredData: any) {
  const categoryResults = [];

  for (const [category, weight] of Object.entries(CATEGORY_WEIGHTS)) {
    const section = structuredData[category];
    const items = (section && Array.isArray(section.details) ? section.details : []) || [];
    const result: any = await scoreCategory(category, items);
    result.weight = weight;
    categoryResults.push(result);
  }

  const overall = categoryResults.reduce((acc, r) => acc + (r.category_score * r.weight), 0);
  const overallScore = Number(Math.min(100.0, overall).toFixed(1));

  let label = "Critical";
  if (overallScore < 20) label = "Very Low";
  else if (overallScore < 40) label = "Low";
  else if (overallScore < 60) label = "Moderate";
  else if (overallScore < 80) label = "High";

  const seenTexts = new Set<string>();
  const allEvidence: any[] = [];
  for (const r of categoryResults) {
    for (const ev of r.evidence) {
      if (!seenTexts.has(ev.text)) {
        seenTexts.add(ev.text);
        allEvidence.push({ ...ev, source_category: r.category });
      }
    }
  }

  allEvidence.sort((a, b) => b.risk_score - a.risk_score);
  const topEvidence = allEvidence.slice(0, 5);

  const breakdownClean = categoryResults.map(r => ({
    category: r.category,
    category_score: r.category_score,
    item_count: r.item_count,
    weight: r.weight,
    top_issues: r.evidence.slice(0, 2).map((e: any) => ({
      severity: e.severity,
      risk_score: e.risk_score,
      tags: e.tags,
      snippet: e.text.substring(0, 180) + "...",
    })),
  }));

  const narrative = await generateNarrative(overallScore, categoryResults, structuredData);

  return {
    overall_risk_score: overallScore,
    risk_label: label,
    category_breakdown: breakdownClean,
    top_evidence: topEvidence,
    narrative,
  };
}
