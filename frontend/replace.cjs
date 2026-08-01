const fs = require('fs');

const file = 'd:/Downloads/frontend/frontend/src/pages/ReportPage.tsx';
let content = fs.readFileSync(file, 'utf8');

// Replace card with glass-panel glass-body
content = content.replace(/className="card([^"]*)"/g, 'className="glass-panel glass-body$1"');

// Replace bg-white, bg-gray-50
content = content.replace(/bg-white/g, '');
content = content.replace(/bg-gray-50/g, 'glass-panel');
content = content.replace(/bg-brand-50/g, 'glass-panel');

// Replace text colors
content = content.replace(/text-gray-900/g, 'text-main');
content = content.replace(/text-gray-\d+/g, 'text-muted');

// Replace buttons
content = content.replace(/className="btn-primary/g, 'className="btn btn-primary');

// Replace text-brand-X with text-gradient or accent
content = content.replace(/text-brand-\d+/g, 'text-gradient');

fs.writeFileSync(file, content, 'utf8');
console.log('ReportPage replaced');
