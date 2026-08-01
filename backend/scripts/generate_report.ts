import fs from 'fs';
import path from 'path';

const GT_DIR = 'D:/Downloads/module1-eval-kit/eval/ground-truth';
const OUT_DIR = 'D:/Downloads/module1-eval-kit/eval/outputs';

const CATS = [
  'data_collected', 'purpose', 'third_party_sharing',
  'user_rights', 'retention', 'security', 'risks',
];

function loadJson(file: string) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
}

function systemSaysPresent(status: string) {
  return status === 'disclosed' || status === 'explicitly_denied';
}

interface Metrics {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

function getPrecision(m: Metrics) {
  return m.tp + m.fp === 0 ? 0 : m.tp / (m.tp + m.fp);
}

function getRecall(m: Metrics) {
  return m.tp + m.fn === 0 ? 0 : m.tp / (m.tp + m.fn);
}

function getF1(m: Metrics) {
  const p = getPrecision(m);
  const r = getRecall(m);
  return p + r === 0 ? 0 : (2 * p * r) / (p + r);
}

async function main() {
  const outFiles = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.json'));
  
  const siteResults: any[] = [];
  
  for (const file of outFiles) {
    const sys = loadJson(path.join(OUT_DIR, file));
    const gt = loadJson(path.join(GT_DIR, file));
    
    if (!sys || !gt) continue;
    
    let silentCount = 0;
    const sd = sys.structuredData || {};
    
    for (const cat of CATS) {
      const status = sd[cat]?.status || 'silent';
      if (status === 'silent') {
        silentCount++;
      }
    }
    
    const isFailure = silentCount >= 6;
    siteResults.push({
      id: sys.id,
      sys,
      gt,
      silentCount,
      isFailure
    });
  }
  
  // Compute metrics for Succeeded vs Failed
  const computeMetrics = (sites: any[]) => {
    const catMetrics: Record<string, Metrics> = {};
    for (const cat of CATS) {
      catMetrics[cat] = { tp: 0, fp: 0, fn: 0, tn: 0 };
    }
    
    let microTp = 0, microFp = 0, microFn = 0, microTn = 0;
    
    for (const site of sites) {
      const sd = site.sys.structuredData || {};
      const gtCats = site.gt.categories || {};
      
      for (const cat of CATS) {
        const truePresent = gtCats[cat]?.present ?? false;
        const status = sd[cat]?.status || 'silent';
        const predPresent = systemSaysPresent(status);
        
        if (truePresent && predPresent) {
          catMetrics[cat].tp++;
          microTp++;
        } else if (!truePresent && predPresent) {
          catMetrics[cat].fp++;
          microFp++;
        } else if (truePresent && !predPresent) {
          catMetrics[cat].fn++;
          microFn++;
        } else {
          catMetrics[cat].tn++;
          microTn++;
        }
      }
    }
    
    // Macro averages
    let sumP = 0, sumR = 0, sumF1 = 0;
    const catRows = CATS.map(cat => {
      const m = catMetrics[cat];
      const p = getPrecision(m);
      const r = getRecall(m);
      const f1 = getF1(m);
      sumP += p;
      sumR += r;
      sumF1 += f1;
      return {
        cat,
        ...m,
        p,
        r,
        f1
      };
    });
    
    const macroP = sumP / CATS.length;
    const macroR = sumR / CATS.length;
    const macroF1 = sumF1 / CATS.length;
    
    const microMetrics = { tp: microTp, fp: microFp, fn: microFn, tn: microTn };
    const microP = getPrecision(microMetrics);
    const microR = getRecall(microMetrics);
    const microF1 = getF1(microMetrics);
    
    return {
      catRows,
      macro: { p: macroP, r: macroR, f1: macroF1 },
      micro: { p: microP, r: microR, f1: microF1, ...microMetrics }
    };
  };
  
  const succeededSites = siteResults.filter(s => !s.isFailure);
  const failedSites = siteResults.filter(s => s.isFailure);
  
  const allResults = computeMetrics(siteResults);
  const succeededResults = computeMetrics(succeededSites);
  const failedResults = computeMetrics(failedSites);
  
  // Build site × category matrix table
  // Symbol mapping: T = true positive, F = false positive, N = false negative, _ = true negative
  let matrixTable = `| Site | ` + CATS.join(' | ') + ` | Silent Count | Crawl Status |\n`;
  matrixTable += `| :--- | ` + CATS.map(() => `:---:`).join(' | ') + ` | :---: | :---: |\n`;
  
  for (const site of siteResults) {
    const rowCells = CATS.map(cat => {
      const truePresent = site.gt.categories?.[cat]?.present ?? false;
      const status = site.sys.structuredData?.[cat]?.status || 'silent';
      const predPresent = systemSaysPresent(status);
      
      if (truePresent && predPresent) return 'T';
      if (!truePresent && predPresent) return 'F';
      if (truePresent && !predPresent) return 'N';
      return '_';
    });
    
    matrixTable += `| ${site.id} | ` + rowCells.join(' | ') + ` | ${site.silentCount} | ${site.isFailure ? 'FAILED' : 'SUCCESS'} |\n`;
  }
  
  // Read current enforceEvidenceContract code
  const analyzerCode = fs.readFileSync('D:/Downloads/frontend/backend/src/services/llm/llmAnalyzer.ts', 'utf-8');
  const contractStartIdx = analyzerCode.indexOf('export function enforceEvidenceContract');
  const contractCode = contractStartIdx !== -1 ? analyzerCode.substring(contractStartIdx) : 'Not Found';
  
  // Generate markdown output
  let md = `# Stratified Evaluation & Verification Report\n\n`;
  md += `## 1. Per-Site Evaluation Matrix\n\n`;
  md += `Key: **T** = True Positive (Clause present & extracted), **F** = False Positive (Clause absent but flagged), **N** = False Negative (Clause present but missed/demoted), **_** = True Negative (Clause absent & correctly silent).\n\n`;
  md += matrixTable + `\n\n`;
  
  md += `## 2. Infrastructure vs. Extraction Stratification\n\n`;
  md += `Using a threshold of **≥6 silent categories** to isolate objective crawl/scraping failures:\n\n`;
  md += `- **Policy Page Retrieval Rate**: ${succeededSites.length} / ${siteResults.length} sites successfully crawled (${((succeededSites.length / siteResults.length) * 100).toFixed(1)}%)\n`;
  md += `- **Crawl Failures Isolated**: ${failedSites.length} sites (${failedSites.map(s => s.id).join(', ')})\n\n`;
  
  md += `### Group A: Succeeded Crawls Only (Extraction Quality Baseline)\n`;
  md += `This baseline excludes sites where Playwright was blocked (Temu) or failed to discover policy links (Space Ceylon, Talas), measuring actual LLM capability:\n\n`;
  
  md += `| Category | TP | FP | FN | TN | Precision | Recall | F1 |\n`;
  md += `| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;
  for (const row of succeededResults.catRows) {
    md += `| ${row.cat} | ${row.tp} | ${row.fp} | ${row.fn} | ${row.tn} | ${row.p.toFixed(3)} | ${row.r.toFixed(3)} | ${row.f1.toFixed(3)} |\n`;
  }
  md += `| **Macro Average** | | | | | **${succeededResults.macro.p.toFixed(3)}** | **${succeededResults.macro.r.toFixed(3)}** | **${succeededResults.macro.f1.toFixed(3)}** |\n`;
  md += `| **Micro Total / Average** | **${succeededResults.micro.tp}** | **${succeededResults.micro.fp}** | **${succeededResults.micro.fn}** | **${succeededResults.micro.tn}** | **${succeededResults.micro.p.toFixed(3)}** | **${succeededResults.micro.r.toFixed(3)}** | **${succeededResults.micro.f1.toFixed(3)}** |\n\n`;
  
  md += `### Group B: Failed Crawls Only (Infrastructure Noise)\n`;
  md += `Metrics for sites where no policy content was retrieved:\n\n`;
  md += `| Category | TP | FP | FN | TN | Precision | Recall | F1 |\n`;
  md += `| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;
  for (const row of failedResults.catRows) {
    md += `| ${row.cat} | ${row.tp} | ${row.fp} | ${row.fn} | ${row.tn} | ${row.p.toFixed(3)} | ${row.r.toFixed(3)} | ${row.f1.toFixed(3)} |\n`;
  }
  md += `| **Macro Average** | | | | | **${failedResults.macro.p.toFixed(3)}** | **${failedResults.macro.r.toFixed(3)}** | **${failedResults.macro.f1.toFixed(3)}** |\n`;
  md += `| **Micro Total / Average** | **${failedResults.micro.tp}** | **${failedResults.micro.fp}** | **${failedResults.micro.fn}** | **${failedResults.micro.tn}** | **${failedResults.micro.p.toFixed(3)}** | **${failedResults.micro.r.toFixed(3)}** | **${failedResults.micro.f1.toFixed(3)}** |\n\n`;
  
  md += `### Blended Aggregate (All 12 Sites)\n\n`;
  md += `| Category | TP | FP | FN | TN | Precision | Recall | F1 |\n`;
  md += `| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;
  for (const row of allResults.catRows) {
    md += `| ${row.cat} | ${row.tp} | ${row.fp} | ${row.fn} | ${row.tn} | ${row.p.toFixed(3)} | ${row.r.toFixed(3)} | ${row.f1.toFixed(3)} |\n`;
  }
  md += `| **Macro Average** | | | | | **${allResults.macro.p.toFixed(3)}** | **${allResults.macro.r.toFixed(3)}** | **${allResults.macro.f1.toFixed(3)}** |\n`;
  md += `| **Micro Total / Average** | **${allResults.micro.tp}** | **${allResults.micro.fp}** | **${allResults.micro.fn}** | **${allResults.micro.tn}** | **${allResults.micro.p.toFixed(3)}** | **${allResults.micro.r.toFixed(3)}** | **${allResults.micro.f1.toFixed(3)}** |\n\n`;
  
  md += `## 3. Code Verification\n\n`;
  md += `Below is the actual ` + "`enforceEvidenceContract`" + ` source code implemented in [llmAnalyzer.ts](file:///D:/Downloads/frontend/backend/src/services/llm/llmAnalyzer.ts):\n\n`;
  md += `\`\`\`typescript\n${contractCode}\n\`\`\`\n\n`;
  
  md += `## 4. Raw Output JSON files\n\n`;
  md += `Below are the raw contents of ` + "`outputs/*.json`" + ` used for this calculation:\n\n`;
  
  for (const site of siteResults) {
    md += `### ${site.id} Output JSON\n`;
    md += `<details>\n<summary>Click to expand ${site.id}.json</summary>\n\n\`\`\`json\n`;
    md += JSON.stringify(site.sys, null, 2);
    md += `\n\`\`\`\n</details>\n\n`;
  }
  
  fs.writeFileSync('C:/Users/Jithmi/.gemini/antigravity/brain/311f7c30-7217-45e0-bfbe-0f581b64ddc5/stratified_evaluation.md', md);
  console.log('Report generated successfully.');
}

main().catch(console.error);
