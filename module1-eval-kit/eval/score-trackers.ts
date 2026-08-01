/**
 * score-trackers.ts
 * Evaluates the tracker detection accuracy of the system (Stage 2)
 */

import fs from 'fs';
import path from 'path';

function getRootDomain(hostname: string): string {
  const parts = hostname.split('.');
  if (parts.length <= 2) return hostname;
  
  const tlds = ['com', 'org', 'net', 'edu', 'gov', 'co', 'lk'];
  const last = parts[parts.length - 1];
  const secondLast = parts[parts.length - 2];
  
  if (tlds.includes(last) && tlds.includes(secondLast) && parts.length > 2) {
    return parts.slice(-3).join('.'); // e.g. google.co.uk
  }
  return parts.slice(-2).join('.'); // e.g. doubleclick.net
}

function loadJson(filename: string) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, filename), 'utf-8'));
}

const sysTrackers = loadJson('trackers_from_db.json');
const gtTrackers = loadJson('ground-truth-trackers.json');

let totalTP = 0;
let totalFP = 0;
let totalFN = 0;

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  STAGE 2: TRACKER DETECTION EVALUATION');
console.log('══════════════════════════════════════════════════════════════════');

for (const site of Object.keys(gtTrackers)) {
  const gtList: string[] = gtTrackers[site] || [];
  
  const sysRaw = sysTrackers[site] || [];
  // Extract and deduplicate root domains from system detected trackers
  const sysSet = new Set<string>();
  sysRaw.forEach((t: any) => {
    sysSet.add(getRootDomain(t.domain));
  });
  const sysList = Array.from(sysSet);

  let tp = 0;
  let fp = 0;
  let fn = 0;

  const matches = [];
  const falsePositives = [];
  const falseNegatives = [];

  for (const domain of sysList) {
    if (gtList.some(gt => domain.includes(gt) || gt.includes(domain))) {
      tp++;
      matches.push(domain);
    } else {
      fp++;
      falsePositives.push(domain);
    }
  }

  for (const gt of gtList) {
    if (!sysList.some(domain => domain.includes(gt) || gt.includes(domain))) {
      fn++;
      falseNegatives.push(gt);
    }
  }

  totalTP += tp;
  totalFP += fp;
  totalFN += fn;

  console.log(`\nSite: ${site}`);
  console.log(`  Expected : ${gtList.join(', ') || '(none)'}`);
  console.log(`  Detected : ${sysList.join(', ') || '(none)'}`);
  if (falseNegatives.length) console.log(`  Missed (FN): ${falseNegatives.join(', ')}`);
  if (falsePositives.length) console.log(`  Extra (FP) : ${falsePositives.join(', ')}`);
}

const p = totalTP / (totalTP + totalFP) || 0;
const r = totalTP / (totalTP + totalFN) || 0;
const f1 = (2 * p * r) / (p + r) || 0;

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('  TRACKER DETECTION METRICS (Micro-averaged across domains)');
console.log('══════════════════════════════════════════════════════════════════');
console.log(`  True Positives  (TP): ${totalTP}`);
console.log(`  False Positives (FP): ${totalFP}`);
console.log(`  False Negatives (FN): ${totalFN}`);
console.log('');
console.log(`  Precision : ${p.toFixed(3)}`);
console.log(`  Recall    : ${r.toFixed(3)}`);
console.log(`  F1 Score  : ${f1.toFixed(3)}`);
console.log('\nNote: Ground truth was manually estimated since automated DBs (WhoTracks.me) lack data for regional Sri Lankan domains.\n');
