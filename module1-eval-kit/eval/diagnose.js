/**
 * Diagnostic: cross-references outputs/*.json against ground-truth/*.json
 * Flags:
 *  1. Which specific sites drive each FN per category
 *  2. Which sites have status="silent" (pipeline failure vs extraction miss)
 *  3. Categories where TN=0 (no negative examples → uninformative metric)
 */

const fs = require('fs');
const path = require('path');

const CATS = ['data_collected','purpose','third_party_sharing','user_rights','retention','security','risks'];
const gtDir  = path.join(__dirname, 'ground-truth');
const outDir = path.join(__dirname, 'outputs');

const gtFiles = fs.readdirSync(gtDir)
  .filter(f => f.endsWith('.json') && !f.includes('annotator2') && !f.includes('testset'));

const rows = [];

for (const file of gtFiles) {
  const id = file.replace(/\.json$/, '');
  let gt, sys;
  try { gt = JSON.parse(fs.readFileSync(path.join(gtDir, file), 'utf-8')); } catch { continue; }
  try { sys = JSON.parse(fs.readFileSync(path.join(outDir, `${id}.json`), 'utf-8')); } catch { sys = null; }

  const row = { id, categories: {} };

  for (const cat of CATS) {
    const truePresent = gt.categories?.[cat]?.present ?? false;
    const sysSection = sys?.structuredData?.[cat];
    const sysStatus  = sysSection?.status ?? 'MISSING';
    const predPresent = sysStatus === 'disclosed' || sysStatus === 'explicitly_denied';

    let outcome;
    if (truePresent  && predPresent)  outcome = 'TP';
    else if (!truePresent && predPresent)  outcome = 'FP';
    else if (truePresent  && !predPresent) outcome = 'FN';
    else outcome = 'TN';

    row.categories[cat] = { outcome, sysStatus, truePresent };
  }
  rows.push(row);
}

// ─── Report 1: FNs per category ───────────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('   FALSE NEGATIVES per category');
console.log('══════════════════════════════════════════');

const fnSites = {};
for (const cat of CATS) {
  const failing = rows.filter(r => r.categories[cat].outcome === 'FN');
  fnSites[cat] = failing.map(r => r.id);
  console.log(`\n  ${cat} (${failing.length} FN):`);
  if (failing.length === 0) { console.log('    (none)'); continue; }
  for (const r of failing) {
    console.log(`    ✗ ${r.id}  [system said: "${r.categories[cat].sysStatus}"]`);
  }
}

// ─── Report 2: Pipeline-failure suspects (status=silent/MISSING on ≥3 cats) ──
console.log('\n══════════════════════════════════════════');
console.log('   PIPELINE-FAILURE SUSPECTS');
console.log('   (sites where system output is "silent" or MISSING on ≥3 categories)');
console.log('══════════════════════════════════════════');
for (const r of rows) {
  const silentCats = CATS.filter(cat => {
    const s = r.categories[cat].sysStatus;
    return s === 'silent' || s === 'MISSING';
  });
  if (silentCats.length >= 3) {
    console.log(`\n  ⚠  ${r.id}  (${silentCats.length} silent/missing categories):`);
    for (const cat of silentCats) {
      const { sysStatus, truePresent } = r.categories[cat];
      const impact = truePresent ? 'FN ← ground truth says present' : 'TN (OK)';
      console.log(`       - ${cat}: ${sysStatus}  →  ${impact}`);
    }
  }
}

// ─── Report 3: Uninformative metrics (TN=0 means no negative examples) ────────
console.log('\n══════════════════════════════════════════');
console.log('   UNINFORMATIVE CATEGORIES (TN = 0)');
console.log('   (all ground-truth labels are "present" → metric cannot show discrimination)');
console.log('══════════════════════════════════════════');
for (const cat of CATS) {
  const tn = rows.filter(r => r.categories[cat].outcome === 'TN').length;
  const fn = rows.filter(r => r.categories[cat].outcome === 'FN').length;
  const tp = rows.filter(r => r.categories[cat].outcome === 'TP').length;
  const fp = rows.filter(r => r.categories[cat].outcome === 'FP').length;
  if (tn === 0) {
    console.log(`  ⚠  ${cat}: TP=${tp} FP=${fp} FN=${fn} TN=0 — all ground-truth labels are "present"`);
  }
}

// ─── Report 4: Shared FN sites across data_collected / purpose / 3p_sharing ──
console.log('\n══════════════════════════════════════════');
console.log('   OVERLAP CHECK: same sites failing data_collected, purpose, third_party_sharing');
console.log('══════════════════════════════════════════');
const overlap = fnSites['data_collected'].filter(id =>
  fnSites['purpose'].includes(id) && fnSites['third_party_sharing'].includes(id)
);
if (overlap.length > 0) {
  console.log(`\n  ⚠  ${overlap.length} site(s) fail ALL THREE categories — likely a pipeline issue, not an LLM issue:`);
  overlap.forEach(id => console.log(`     → ${id}`));
} else {
  console.log('\n  (No complete 3-way overlap — failures are spread across different sites)');
}

// ─── Report 5: Full per-site matrix ───────────────────────────────────────────
console.log('\n══════════════════════════════════════════');
console.log('   PER-SITE CATEGORY MATRIX  (T=TP  F=FP  N=FN  _=TN  ?=MISSING)');
console.log('══════════════════════════════════════════');
const abbr = { TP:'T', FP:'F', FN:'N', TN:'_' };
const header = ['site'.padEnd(30), ...CATS.map(c => c.slice(0,6).padStart(8))].join('  ');
console.log('\n  ' + header);
for (const r of rows) {
  const cols = CATS.map(cat => {
    const { outcome, sysStatus } = r.categories[cat];
    const sym = sysStatus === 'MISSING' ? '?' : abbr[outcome];
    return sym.padStart(8);
  });
  console.log('  ' + r.id.padEnd(30) + '  ' + cols.join('  '));
}

console.log('\nDone.\n');
