const fs = require('fs');
const SITES = ['site_spaceylon_com','site_talas_lk','site_Daraz','site_Amazon','site_Keells','site_wishque_com','site_ikman_lk'];
console.log('\nGround-truth `risks` annotations:\n');
SITES.forEach(id => {
  try {
    const gt = JSON.parse(fs.readFileSync(`ground-truth/${id}.json`, 'utf-8'));
    const r = gt.categories.risks;
    console.log(`  ${id.padEnd(28)} risks.present = ${String(r.present).padEnd(5)}  notes: "${r.notes || ''}"`);
  } catch(e) {
    console.log(`  ${id.padEnd(28)} ERROR: ${e.message}`);
  }
});
