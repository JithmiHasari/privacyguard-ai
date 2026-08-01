/**
 * unified-score.js
 * Reads ground-truth and system outputs ONCE into memory,
 * then produces BOTH the aggregate scoring table AND the per-site matrix
 * from the exact same snapshot — no possibility of timing drift between runs.
 *
 * Usage: node unified-score.js
 */

const fs   = require('fs');
const path = require('path');

const CATS = [
  'data_collected', 'purpose', 'third_party_sharing',
  'user_rights', 'retention', 'security', 'risks',
];

const GT_DIR  = path.join(__dirname, 'ground-truth');
const OUT_DIR = path.join(__dirname, 'outputs');

// ─── helpers ──────────────────────────────────────────────────────────────────

function loadJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf-8')); }
  catch { return null; }
}

function systemSaysPresent(status) {
  return status === 'disclosed' || status === 'explicitly_denied';
}

function prf1(tp, fp, fn) {
  const p  = (tp + fp === 0) ? 0 : tp / (tp + fp);
  const r  = (tp + fn === 0) ? 0 : tp / (tp + fn);
  const f1 = (p  + r  === 0) ? 0 : 2 * p * r / (p + r);
  return { p, r, f1 };
}

// ─── load ground-truth files ──────────────────────────────────────────────────

const gtFiles = fs.readdirSync(GT_DIR)
  .filter(f => f.endsWith('.json') && !f.includes('annotator2') && !f.includes('testset'));

console.log(`\nLoaded ${gtFiles.length} ground-truth file(s) from: ${GT_DIR}`);

// ─── build unified per-site snapshot ─────────────────────────────────────────

const rows = [];
const skipped = [];
const contentMismatches = [];

for (const file of gtFiles) {
  const id  = file.replace(/\.json$/, '');
  const gt  = loadJson(path.join(GT_DIR, file));
  const sys = loadJson(path.join(OUT_DIR, `${id}.json`));

  if (!gt) { skipped.push({ id, reason: 'no ground-truth file' }); continue; }
  if (!sys || !sys.structuredData) {
    skipped.push({ id, reason: 'no system output (run extraction first)' });
    continue;
  }

  const row = { id, cats: {} };

  for (const cat of CATS) {
    const truePresent = gt.categories?.[cat]?.present ?? false;
    const sysSection  = sys.structuredData[cat];
    const sysStatus   = sysSection?.status ?? 'MISSING';
    const predPresent = systemSaysPresent(sysStatus);

    let outcome;
    if (truePresent  && predPresent)  outcome = 'TP';
    else if (!truePresent && predPresent)  outcome = 'FP';
    else if (truePresent  && !predPresent) outcome = 'FN';
    else outcome = 'TN';

    row.cats[cat] = { outcome, sysStatus, truePresent, predPresent };

    if (truePresent && predPresent && sysStatus === 'explicitly_denied') {
      contentMismatches.push(`${id} / ${cat}: system="explicitly_denied" but GT=present — check polarity`);
    }
  }

  rows.push(row);
}

// ─── aggregate counts (from the same rows) ───────────────────────────────────

const counts = {};
for (const cat of CATS) counts[cat] = { tp: 0, fp: 0, fn: 0, tn: 0 };

for (const row of rows) {
  for (const cat of CATS) {
    const o = row.cats[cat].outcome;
    counts[cat][o.toLowerCase()] += 1;
  }
}

// ─── Section 1: Aggregate scoring table ──────────────────────────────────────

console.log('\n══════════════════════════════════════════════════════════════════');
console.log(`  AGGREGATE SCORING TABLE  (N = ${rows.length} site(s) scored)`);
console.log('══════════════════════════════════════════════════════════════════');
console.log(
  'Category'.padEnd(22),
  'TP'.padStart(4), 'FP'.padStart(4), 'FN'.padStart(4), 'TN'.padStart(4),
  'Prec'.padStart(7), 'Rec'.padStart(7), 'F1'.padStart(7),
);

let microTp = 0, microFp = 0, microFn = 0;
let macroP  = 0, macroR  = 0, macroF1 = 0;

for (const cat of CATS) {
  const { tp, fp, fn, tn } = counts[cat];
  const { p, r, f1 } = prf1(tp, fp, fn);
  microTp += tp; microFp += fp; microFn += fn;
  macroP  += p;  macroR  += r;  macroF1 += f1;

  const tnFlag = tn === 0 ? ' ⚠ TN=0' : '';
  console.log(
    cat.padEnd(22),
    String(tp).padStart(4), String(fp).padStart(4),
    String(fn).padStart(4), String(tn).padStart(4),
    p.toFixed(3).padStart(7), r.toFixed(3).padStart(7), f1.toFixed(3).padStart(7),
    tnFlag,
  );
}

const n     = CATS.length;
const micro = prf1(microTp, microFp, microFn);
console.log('\n  Macro  P/R/F1:', (macroP/n).toFixed(3), '/', (macroR/n).toFixed(3), '/', (macroF1/n).toFixed(3));
console.log('  Micro  P/R/F1:', micro.p.toFixed(3), '/', micro.r.toFixed(3), '/', micro.f1.toFixed(3));

// ─── Section 2: Per-site matrix ───────────────────────────────────────────────

const abbr = { TP: 'T', FP: 'F', FN: 'N', TN: '_' };
const hdr  = CATS.map(c => c.replace('_', ' ').slice(0, 7).padStart(8)).join(' ');

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  PER-SITE MATRIX   T=TP  F=FP  N=FN  _=TN  ?=MISSING  ⚠=uninformative');
console.log('══════════════════════════════════════════════════════════════════');
console.log('  ' + 'site'.padEnd(28) + '  ' + hdr);

for (const row of rows) {
  const cols = CATS.map(cat => {
    const { outcome, sysStatus } = row.cats[cat];
    const sym = sysStatus === 'MISSING' ? '?' : abbr[outcome];
    return sym.padStart(8);
  }).join(' ');
  console.log('  ' + row.id.padEnd(28) + '  ' + cols);
}

// ─── Section 3: FNs per category (which sites) ───────────────────────────────

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  FALSE NEGATIVES per category (system said "silent" for each)');
console.log('══════════════════════════════════════════════════════════════════');

for (const cat of CATS) {
  const fns = rows.filter(r => r.cats[cat].outcome === 'FN');
  if (fns.length === 0) { console.log(`\n  ${cat}: (none)`); continue; }
  console.log(`\n  ${cat} (${fns.length} FN):`);
  for (const r of fns) {
    console.log(`    ✗ ${r.id}  [sysStatus="${r.cats[cat].sysStatus}"]`);
  }
}

// ─── Section 4: Pipeline-failure suspects ─────────────────────────────────────

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  PIPELINE SUSPECTS  (silent/MISSING on ≥3 categories)');
console.log('══════════════════════════════════════════════════════════════════');

for (const row of rows) {
  const silentCats = CATS.filter(cat => {
    const s = row.cats[cat].sysStatus;
    return s === 'silent' || s === 'MISSING';
  });
  if (silentCats.length < 3) continue;
  console.log(`\n  ⚠ ${row.id} (${silentCats.length} silent/missing):`);
  for (const cat of silentCats) {
    const { sysStatus, truePresent } = row.cats[cat];
    console.log(`      - ${cat}: "${sysStatus}" → ${truePresent ? 'FN ← GT=present' : 'TN (OK)'}`);
  }
}

// ─── Section 5: TN=0 warning ─────────────────────────────────────────────────

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  UNINFORMATIVE CATEGORIES  (TN=0 → no negative examples)');
console.log('══════════════════════════════════════════════════════════════════');
let allGood = true;
for (const cat of CATS) {
  if (counts[cat].tn === 0) {
    allGood = false;
    const { tp, fp, fn } = counts[cat];
    console.log(`  ⚠ ${cat}: TP=${tp} FP=${fp} FN=${fn} TN=0`);
  }
}
if (allGood) console.log('  (none — all categories have at least one negative example)');

// ─── Section 6: Skipped ───────────────────────────────────────────────────────

if (skipped.length) {
  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log('  SKIPPED (no matching output or GT)');
  console.log('══════════════════════════════════════════════════════════════════');
  for (const s of skipped) console.log(`  - ${s.id}: ${s.reason}`);
}

// ─── Section 7: Polarity flags ────────────────────────────────────────────────

if (contentMismatches.length) {
  console.log('\n  Polarity flags:');
  contentMismatches.forEach(m => console.log('  - ' + m));
}

console.log('\nDone — all numbers derived from a single in-memory read.\n');
