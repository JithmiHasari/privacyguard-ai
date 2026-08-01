const fs = require('fs');
const path = require('path');
const OUTPUT_DIR = path.join(__dirname, 'outputs');
const THRESHOLD = 6; // number of silent categories to consider a crawl failure

function loadJson(file) {
  return JSON.parse(fs.readFileSync(path.join(OUTPUT_DIR, file), 'utf-8'));
}

function isSilent(cat) {
  return cat.status === 'silent';
}

const results = [];
fs.readdirSync(OUTPUT_DIR).forEach(file => {
  if (!file.endsWith('.json')) return;
  const data = loadJson(file);
  const sd = data.structuredData;
  const categories = ['data_collected','purpose','third_party_sharing','user_rights','retention','security','risks'];
  let silentCount = 0;
  categories.forEach(cat => {
    if (sd[cat] && isSilent(sd[cat])) silentCount++;
  });
  const isFailure = silentCount >= THRESHOLD;
  results.push({site: data.id, silentCount, isFailure});
});

console.log('Discovery-rate analysis');
results.forEach(r => {
  console.log(`${r.site.padEnd(25)} silent=${r.silentCount}  failure=${r.isFailure}`);
});
