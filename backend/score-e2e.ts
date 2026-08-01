/**
 * score-e2e.ts
 * Evaluates Stage 4: End-to-End System Metrics
 * Analyzes scan success rates, latency, and report completeness for the 10 evaluation sites.
 */

import { PrismaClient, ScanStatus } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

const EVAL_SITES = [
  'amazon.com',
  'daraz.lk',
  'ikman.lk',
  'keellssuper.com',
  'pinterest.com',
  'spaceylon.com',
  'talas.lk',
  'temu.com',
  'voguejewellers.com',
  'wishque.com'
];

async function main() {
  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log('  STAGE 4: END-TO-END SYSTEM METRICS');
  console.log('══════════════════════════════════════════════════════════════════\n');

  let totalScans = 0;
  let successfulScans = 0;
  let failedScans = 0;
  let totalLatencyMs = 0;
  let maxLatency = 0;
  let minLatency = Infinity;
  let completedLatencies = [];

  const outDir = path.join(__dirname, '..', '..', 'module1-eval-kit', 'eval', 'outputs');

  for (const domain of EVAL_SITES) {
    totalScans++;
    
    // Fetch the latest scan for this domain
    const website = await prisma.website.findFirst({
      where: { domain: { contains: domain } },
      include: {
        scans: {
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      }
    });

    if (website && website.scans.length > 0) {
      const scan = website.scans[0];
      
      if (scan.status === ScanStatus.COMPLETED) {
        successfulScans++;
        
        // Calculate latency
        if (scan.startedAt && scan.completedAt) {
          const latencyMs = scan.completedAt.getTime() - scan.startedAt.getTime();
          completedLatencies.push(latencyMs);
          totalLatencyMs += latencyMs;
          if (latencyMs > maxLatency) maxLatency = latencyMs;
          if (latencyMs < minLatency) minLatency = latencyMs;
        }
      } else {
        failedScans++;
        console.log(`  [FAIL] ${domain} - Status: ${scan.status} (Error: ${scan.error})`);
      }
    } else {
      failedScans++;
      console.log(`  [FAIL] ${domain} - No scan found in database.`);
    }
  }

  const avgLatencyMs = completedLatencies.length > 0 ? totalLatencyMs / completedLatencies.length : 0;
  
  // Calculate Report Completeness based on output JSONs
  let completeReports = 0;
  const catNames = ['data_collected', 'purpose', 'third_party_sharing', 'user_rights', 'retention', 'security', 'risks'];
  
  const files = fs.readdirSync(outDir).filter(f => f.endsWith('.json') && f !== 'site_01.json');
  
  for (const file of files) {
    const raw = fs.readFileSync(path.join(outDir, file), 'utf-8');
    try {
      const json = JSON.parse(raw);
      const struct = json.structuredData;
      let hasAllCategories = true;
      
      for (const cat of catNames) {
        if (!struct || !struct[cat] || !struct[cat].status) {
          hasAllCategories = false;
          break;
        }
      }
      
      if (hasAllCategories && json.scores && json.overview) {
        completeReports++;
      }
    } catch (e) {
      // JSON parse error
    }
  }

  console.log('\n  1. SCAN SUCCESS RATE');
  console.log(`     Total Sites        : ${totalScans}`);
  console.log(`     Successful Scans   : ${successfulScans}`);
  console.log(`     Failed Scans       : ${failedScans}`);
  console.log(`     Success Rate       : ${((successfulScans / totalScans) * 100).toFixed(1)}%`);

  console.log('\n  2. SCAN LATENCY (E2E Completion Time)');
  console.log(`     Average Latency    : ${(avgLatencyMs / 1000).toFixed(2)} seconds`);
  console.log(`     Fastest Scan       : ${(minLatency === Infinity ? 0 : minLatency / 1000).toFixed(2)} seconds`);
  console.log(`     Slowest Scan       : ${(maxLatency / 1000).toFixed(2)} seconds`);

  console.log('\n  3. REPORT COMPLETENESS');
  console.log(`     Total Reports Analyzed : ${files.length}`);
  console.log(`     Fully Complete Reports : ${completeReports}`);
  console.log(`     Completeness Rate      : ${((completeReports / files.length) * 100).toFixed(1)}%`);
  console.log('     (Criteria: All 7 LLM categories populated, risk scores generated, overview present)\n');

}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
