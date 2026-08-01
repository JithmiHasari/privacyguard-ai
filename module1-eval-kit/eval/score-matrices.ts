import fs from 'fs';
import path from 'path';

// Helper to load JSON
function loadJson(filename: string) {
  try { return JSON.parse(fs.readFileSync(filename, 'utf-8')); }
  catch { return null; }
}

function systemSaysPresent(status: string) {
  return status === 'disclosed' || status === 'explicitly_denied';
}

const CATS = [
  'data_collected', 'purpose', 'third_party_sharing',
  'user_rights', 'retention', 'security', 'risks',
];

const GT_DIR = path.join(__dirname, 'ground-truth');
const OUT_DIR = path.join(__dirname, 'outputs');

// The 7 successfully crawled modern sites
const SUCCESSFUL_SITES = [
  'site_Amazon',
  'site_Daraz',
  'site_ikman_lk',
  'site_Keells',
  'site_pinterest_com',
  'site_Temu',
  'site_voguejewellers_com'
];

let m1_tp = 0, m1_fp = 0, m1_fn = 0, m1_tn = 0;

for (const id of SUCCESSFUL_SITES) {
  const gt = loadJson(path.join(GT_DIR, `${id}.json`));
  const sys = loadJson(path.join(OUT_DIR, `${id}.json`));

  if (!gt || !sys || !sys.structuredData) continue;

  for (const cat of CATS) {
    const truePresent = gt.categories?.[cat]?.present ?? false;
    const sysStatus = sys.structuredData[cat]?.status ?? 'MISSING';
    const predPresent = systemSaysPresent(sysStatus);

    if (truePresent && predPresent) m1_tp++;
    else if (!truePresent && predPresent) m1_fp++;
    else if (truePresent && !predPresent) m1_fn++;
    else m1_tn++;
  }
}

console.log('\n=================================================');
console.log(' MODULE 1: CLAUSE EXTRACTION CONFUSION MATRIX');
console.log(' (Aggregated across 7 successful sites & 7 categories)');
console.log('=================================================\n');
console.log('                 | Predicted Positive | Predicted Negative |');
console.log('-----------------|--------------------|--------------------|');
console.log(` Actual Positive | TP: ${m1_tp.toString().padEnd(14)} | FN: ${m1_fn.toString().padEnd(14)} |`);
console.log(` Actual Negative | FP: ${m1_fp.toString().padEnd(14)} | TN: ${m1_tn.toString().padEnd(14)} |`);
console.log('\n');

// ---------------------------------------------------------
// Module 3: Consistency
// ---------------------------------------------------------
const gtTrackers = loadJson('ground-truth-trackers.json') || {};
const domainToId: Record<string, string> = {
  'amazon.com': 'site_Amazon',
  'daraz.lk': 'site_Daraz',
  'ikman.lk': 'site_ikman_lk',
  'keellssuper.com': 'site_Keells',
  'pinterest.com': 'site_pinterest_com',
  'spaceylon.com': 'site_spaceylon_com',
  'talas.lk': 'site_talas_lk',
  'temu.com': 'site_Temu',
  'voguejewellers.com': 'site_voguejewellers_com',
  'wishque.com': 'site_wishque_com'
};

let m3_tp = 0, m3_fp = 0, m3_fn = 0, m3_tn = 0;

for (const domain of Object.keys(domainToId)) {
  const id = domainToId[domain];
  const gtPolicy = loadJson(path.join(GT_DIR, `${id}.json`));
  if (!gtPolicy) continue;

  const policyDisclosesSharing = gtPolicy?.categories?.['third_party_sharing']?.present ?? false;
  const hasTrackers = (gtTrackers[domain] || []).length > 0;
  const expectedMismatch = !policyDisclosesSharing && hasTrackers;

  const sysOut = loadJson(path.join(OUT_DIR, `${id}.json`));
  const inconsistencies = sysOut?.consistency?.inconsistencies || [];
  
  const systemFlaggedMismatch = inconsistencies.some((inc: any) => 
    inc.type === 'third_party_tracking' || inc.type === 'inconsistent_third_party_sharing'
  );

  if (expectedMismatch && systemFlaggedMismatch) m3_tp++;
  else if (!expectedMismatch && systemFlaggedMismatch) m3_fp++;
  else if (expectedMismatch && !systemFlaggedMismatch) m3_fn++;
  else m3_tn++;
}

console.log('=================================================');
console.log(' MODULE 3: CONSISTENCY ENGINE CONFUSION MATRIX');
console.log(' (Evaluated across all 10 ground-truth sites)');
console.log('=================================================\n');
console.log('                 | System Flagged   | System Accepted  |');
console.log('-----------------|------------------|------------------|');
console.log(` Actual Mismatch | TP: ${m3_tp.toString().padEnd(12)} | FN: ${m3_fn.toString().padEnd(12)} |`);
console.log(` Actual Match    | FP: ${m3_fp.toString().padEnd(12)} | TN: ${m3_tn.toString().padEnd(12)} |`);
console.log('\n');
