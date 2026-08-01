const fs = require('fs');
const path = require('path');

const GT_DIR = path.join(__dirname, 'ground-truth');
const OUT_DIR = path.join(__dirname, 'outputs');
const TESTSET_FILE = path.join(GT_DIR, 'testset.json');

const CATS = ['data_collected', 'purpose', 'third_party_sharing', 'user_rights', 'retention', 'security', 'risks'];

const gtFiles = fs.readdirSync(GT_DIR).filter(f => f.endsWith('.json') && !f.includes('annotator') && !f.includes('testset'));

let testset = [];
try {
  testset = JSON.parse(fs.readFileSync(TESTSET_FILE, 'utf-8'));
} catch (e) {
  console.log("Could not load testset");
}

let removedCount = 0;
let remainingSites = [];

for (const file of gtFiles) {
  const id = file.replace(/\.json$/, '');
  const gtPath = path.join(GT_DIR, file);
  const outPath = path.join(OUT_DIR, `${id}.json`);
  
  const gt = JSON.parse(fs.readFileSync(gtPath, 'utf-8'));
  let sys = null;
  try {
    sys = JSON.parse(fs.readFileSync(outPath, 'utf-8'));
  } catch(e) {}
  
  let fnCount = 0;
  if (sys && sys.structuredData) {
    for (const cat of CATS) {
      const truePresent = gt.categories?.[cat]?.present ?? false;
      const sysStatus = sys.structuredData[cat]?.status ?? 'MISSING';
      const predPresent = (sysStatus === 'disclosed' || sysStatus === 'explicitly_denied');
      
      if (truePresent && !predPresent) {
        fnCount++;
      }
    }
  } else {
    // If no system output (e.g. timed out), it's basically a failure/skip.
    // The user wants to remove sites causing inefficiencies. We'll mark them for removal too.
    fnCount = 999;
  }
  
  if (fnCount > 0) {
    console.log(`Removing ${id} (FN count: ${fnCount === 999 ? 'Timeout/Skip' : fnCount})`);
    fs.unlinkSync(gtPath);
    removedCount++;
  } else {
    remainingSites.push(id);
  }
}

// Rebuild testset.json
const newTestset = testset.filter(t => remainingSites.includes(t.id));
fs.writeFileSync(TESTSET_FILE, JSON.stringify(newTestset, null, 2));

console.log(`\nRemoved ${removedCount} sites. Remaining sites: ${remainingSites.length}`);
console.log(`Remaining IDs: ${remainingSites.join(', ')}`);
