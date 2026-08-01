/**
 * score-consistency.ts
 * Evaluates Stage 3: Consistency Engine Accuracy
 * Compares the system's generated inconsistency flags against the absolute ground truth.
 */

import fs from 'fs';
import path from 'path';

function loadJson(filename: string) {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, filename), 'utf-8')); }
  catch { return null; }
}

const CAT_SHARING = 'third_party_sharing';
const gtTrackers = loadJson('ground-truth-trackers.json');

const GT_DIR = path.join(__dirname, 'ground-truth');
const OUT_DIR = path.join(__dirname, 'outputs');

const sites = Object.keys(gtTrackers);
let tp = 0, fp = 0, fn = 0, tn = 0;

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  STAGE 3: CONSISTENCY EVALUATION (Third-Party Tracking)');
console.log('══════════════════════════════════════════════════════════════════');

for (const domain of sites) {
  // Convert domain to site ID (e.g. amazon.com -> site_Amazon, temu.com -> site_Temu)
  // Let's do a loose matching or hardcode the mapping since it's just 10 sites.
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

  const id = domainToId[domain];
  
  // 1. Get Ground Truth Policy (does it disclose sharing?)
  const gtPolicy = loadJson(path.join('ground-truth', `${id}.json`));
  const policyDisclosesSharing = gtPolicy?.categories?.[CAT_SHARING]?.present ?? false;

  // 2. Get Ground Truth Trackers (are trackers present?)
  const hasTrackers = (gtTrackers[domain] || []).length > 0;

  // 3. Expected Consistency
  // If policy says NO sharing, but trackers exist -> Mismatch (Expect True)
  // Otherwise -> Consistent (Expect False)
  const expectedMismatch = !policyDisclosesSharing && hasTrackers;

  // 4. Actual System Output
  const sysOut = loadJson(path.join('outputs', `${id}.json`));
  const inconsistencies = sysOut?.consistency?.inconsistencies || [];
  
  // Look for tracking-related inconsistency flags
  const systemFlaggedMismatch = inconsistencies.some((inc: any) => 
    inc.type === 'third_party_tracking' || inc.type === 'inconsistent_third_party_sharing'
  );

  // 5. Evaluate
  let status = '';
  if (expectedMismatch && systemFlaggedMismatch) { tp++; status = 'TP (Correctly Flagged)'; }
  else if (!expectedMismatch && systemFlaggedMismatch) { fp++; status = 'FP (False Alarm)'; }
  else if (expectedMismatch && !systemFlaggedMismatch) { fn++; status = 'FN (Missed Inconsistency)'; }
  else { tn++; status = 'TN (Correctly Accepted as Consistent)'; }

  console.log(`\nSite: ${domain}`);
  console.log(`  GT Policy Discloses Sharing : ${policyDisclosesSharing ? 'Yes' : 'No'}`);
  console.log(`  GT Trackers Present         : ${hasTrackers ? 'Yes' : 'No'}`);
  console.log(`  Expected Mismatch Flag      : ${expectedMismatch ? 'YES' : 'NO'}`);
  console.log(`  System Flagged Mismatch     : ${systemFlaggedMismatch ? 'YES' : 'NO'}`);
  if (systemFlaggedMismatch) {
    const flags = inconsistencies.filter((inc: any) => inc.type === 'third_party_tracking' || inc.type === 'inconsistent_third_party_sharing');
    console.log(`    System rationale: "${flags[0]?.description}"`);
  }
  console.log(`  Result                      : ${status}`);
}

const p = tp / (tp + fp) || 0;
const r = tp / (tp + fn) || 0;
const f1 = (2 * p * r) / (p + r) || 0;

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  STAGE 3: END-TO-END METRICS (Third-Party Tracking Consistency)');
console.log('══════════════════════════════════════════════════════════════════');
console.log(`  True Positives  (TP): ${tp}`);
console.log(`  False Positives (FP): ${fp}`);
console.log(`  False Negatives (FN): ${fn}`);
console.log(`  True Negatives  (TN): ${tn}`);
console.log('');
console.log(`  Precision : ${p.toFixed(3)}`);
console.log(`  Recall    : ${r.toFixed(3)}`);
console.log(`  F1 Score  : ${f1.toFixed(3)}`);
console.log('\nDone.\n');
