/**
 * Scores clause-extraction accuracy: compares system outputs
 * (outputs/<id>.json, produced by run-extraction.ts) against manually
 * annotated ground truth (ground-truth/<id>.json).
 *
 * Usage:
 *   npx tsx score-extraction.ts                 -> precision/recall/F1 report
 *   npx tsx score-extraction.ts --kappa         -> inter-annotator agreement
 *                                                  report (needs <id>.annotator2.json
 *                                                  files for the overlap subset)
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const CATEGORIES = [
  'data_collected',
  'purpose',
  'third_party_sharing',
  'user_rights',
  'retention',
  'security',
  'risks',
] as const;

type Category = (typeof CATEGORIES)[number];

interface GroundTruth {
  id: string;
  categories: Record<Category, { present: boolean; notes?: string }>;
}

interface SystemOutput {
  id: string;
  structuredData: Record<Category, { status: string; details: string[]; evidence_quotes: string[] }> | null;
}

function systemSaysPresent(status: string | undefined): boolean {
  // "disclosed" or "explicitly_denied" both mean the system found and
  // reported on the topic — see ground-truth/README.md for why this
  // matches the true/false ground truth label.
  return status === 'disclosed' || status === 'explicitly_denied';
}

interface Counts {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

function prf1(c: Counts) {
  const precision = c.tp + c.fp === 0 ? 0 : c.tp / (c.tp + c.fp);
  const recall = c.tp + c.fn === 0 ? 0 : c.tp / (c.tp + c.fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1 };
}

async function loadJson<T>(p: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(p, 'utf-8'));
  } catch {
    return null;
  }
}

async function main() {
  const doKappa = process.argv.includes('--kappa');
  const gtDir = path.join(__dirname, 'ground-truth');
  const outDir = path.join(__dirname, 'outputs');

  const gtFiles = (await fs.readdir(gtDir)).filter(
    (f) => f.endsWith('.json') && !f.includes('annotator2')
  );

  if (doKappa) {
    await runKappa(gtDir, gtFiles);
    return;
  }

  const perCategory: Record<Category, Counts> = Object.fromEntries(
    CATEGORIES.map((c) => [c, { tp: 0, fp: 0, fn: 0, tn: 0 }])
  ) as Record<Category, Counts>;

  let sitesScored = 0;
  const contentMismatches: string[] = [];

  for (const file of gtFiles) {
    const id = file.replace(/\.json$/, '');
    const gt = await loadJson<GroundTruth>(path.join(gtDir, file));
    const sys = await loadJson<SystemOutput>(path.join(outDir, `${id}.json`));

    if (!gt) continue;
    if (!sys || !sys.structuredData) {
      console.warn(`⚠ no system output for "${id}" — run run-extraction.ts first. Skipping.`);
      continue;
    }

    sitesScored += 1;

    for (const cat of CATEGORIES) {
      const truePresent = gt.categories[cat]?.present ?? false;
      const sysSection = sys.structuredData[cat];
      const predPresent = systemSaysPresent(sysSection?.status);

      if (truePresent && predPresent) perCategory[cat].tp += 1;
      else if (!truePresent && predPresent) perCategory[cat].fp += 1;
      else if (truePresent && !predPresent) perCategory[cat].fn += 1;
      else perCategory[cat].tn += 1;

      // Flag disclosed-vs-denied mismatches for manual content review —
      // presence/absence can be "correct" while the polarity is wrong.
      if (truePresent && predPresent && sysSection?.status === 'explicitly_denied') {
        contentMismatches.push(
          `${id} / ${cat}: system says "explicitly_denied" — verify against your notes (ground truth just says "present", check polarity by hand)`
        );
      }
    }
  }

  if (sitesScored === 0) {
    console.log('No sites could be scored. Make sure outputs/<id>.json exist (run run-extraction.ts) and match ground-truth/<id>.json ids.');
    return;
  }

  console.log(`\nScored ${sitesScored} site(s)\n`);
  console.log(
    'Category'.padEnd(22),
    'TP'.padStart(4),
    'FP'.padStart(4),
    'FN'.padStart(4),
    'TN'.padStart(4),
    'Precision'.padStart(10),
    'Recall'.padStart(8),
    'F1'.padStart(8)
  );

  let microTp = 0, microFp = 0, microFn = 0;
  let macroP = 0, macroR = 0, macroF1 = 0;

  for (const cat of CATEGORIES) {
    const c = perCategory[cat];
    const { precision, recall, f1 } = prf1(c);
    microTp += c.tp; microFp += c.fp; microFn += c.fn;
    macroP += precision; macroR += recall; macroF1 += f1;

    console.log(
      cat.padEnd(22),
      String(c.tp).padStart(4),
      String(c.fp).padStart(4),
      String(c.fn).padStart(4),
      String(c.tn).padStart(4),
      precision.toFixed(3).padStart(10),
      recall.toFixed(3).padStart(8),
      f1.toFixed(3).padStart(8)
    );
  }

  const n = CATEGORIES.length;
  const micro = prf1({ tp: microTp, fp: microFp, fn: microFn, tn: 0 });

  console.log('\n--- Averages ---');
  console.log(`Macro  P/R/F1: ${(macroP / n).toFixed(3)} / ${(macroR / n).toFixed(3)} / ${(macroF1 / n).toFixed(3)}`);
  console.log(`Micro  P/R/F1: ${micro.precision.toFixed(3)} / ${micro.recall.toFixed(3)} / ${micro.f1.toFixed(3)}`);

  if (contentMismatches.length) {
    console.log('\n--- Flagged for manual polarity review ---');
    contentMismatches.forEach((m) => console.log(' - ' + m));
  }
}

async function runKappa(gtDir: string, gtFiles: string[]) {
  // Cohen's kappa across annotator1 vs annotator2 on the shared overlap
  // subset (files that have a matching <id>.annotator2.json).
  let agree = 0, total = 0;
  const confusion = { presentPresent: 0, presentAbsent: 0, absentPresent: 0, absentAbsent: 0 };

  for (const file of gtFiles) {
    const id = file.replace(/\.json$/, '');
    const a2Path = path.join(gtDir, `${id}.annotator2.json`);
    const a1 = await loadJson<GroundTruth>(path.join(gtDir, file));
    const a2 = await loadJson<GroundTruth>(a2Path);
    if (!a1 || !a2) continue;

    for (const cat of CATEGORIES) {
      const p1 = a1.categories[cat]?.present ?? false;
      const p2 = a2.categories[cat]?.present ?? false;
      total += 1;
      if (p1 === p2) agree += 1;
      if (p1 && p2) confusion.presentPresent += 1;
      else if (p1 && !p2) confusion.presentAbsent += 1;
      else if (!p1 && p2) confusion.absentPresent += 1;
      else confusion.absentAbsent += 1;
    }
  }

  if (total === 0) {
    console.log('No overlapping annotator2 files found. Add ground-truth/<id>.annotator2.json for a shared subset to compute kappa.');
    return;
  }

  const po = agree / total;
  const pPresent1 = (confusion.presentPresent + confusion.presentAbsent) / total;
  const pPresent2 = (confusion.presentPresent + confusion.absentPresent) / total;
  const pAbsent1 = 1 - pPresent1;
  const pAbsent2 = 1 - pPresent2;
  const pe = pPresent1 * pPresent2 + pAbsent1 * pAbsent2;
  const kappa = pe === 1 ? 1 : (po - pe) / (1 - pe);

  console.log(`Judgments compared: ${total}`);
  console.log(`Observed agreement (po): ${po.toFixed(3)}`);
  console.log(`Expected agreement (pe): ${pe.toFixed(3)}`);
  console.log(`Cohen's kappa: ${kappa.toFixed(3)}`);
  console.log(
    kappa < 0.4
      ? '  -> weak agreement: category definitions likely too ambiguous, revisit before trusting accuracy numbers'
      : kappa < 0.6
      ? '  -> moderate agreement: usable, but note as a limitation'
      : '  -> good agreement: ground truth is reliable'
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
