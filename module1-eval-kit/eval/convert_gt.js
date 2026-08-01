const fs = require('fs');
const path = require('path');

const modernDir = path.join(__dirname, 'ground-truth', 'modern');
const outDir = path.join(__dirname, 'ground-truth');
const CATS = ['data_collected','purpose','third_party_sharing','user_rights','retention','security','risks'];

const files = fs.readdirSync(modernDir).filter(f => f.endsWith('.json'));

for (const file of files) {
  const src = JSON.parse(fs.readFileSync(path.join(modernDir, file), 'utf-8'));
  const id = src.site_id;
  const categories = {};
  for (const cat of CATS) {
    const status = src[cat] && src[cat].status;
    categories[cat] = {
      present: status === 'disclosed',
      notes: (src[cat] && src[cat].details) || ''
    };
  }
  const out = { id, annotator: 'master_ground_truth', categories };
  const outPath = path.join(outDir, `${id}.json`);
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log('Written:', outPath);
}
console.log('Done.');
