// query-m4.cjs - run from backend/ directory
// Queries live Supabase DB for Module 4 E2E metrics
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { Client } = require('pg');

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  const res = await client.query(`
    SELECT
      COUNT(*)                                               AS total_scans,
      SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN status = 'FAILED'    THEN 1 ELSE 0 END) AS failed,
      ROUND(
        100.0 * SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END)
              / NULLIF(COUNT(*), 0), 1
      )                                                      AS success_pct,
      ROUND(AVG(
        EXTRACT(EPOCH FROM ("completedAt" - "startedAt"))
      )::numeric, 1)                                         AS avg_latency_secs,
      MIN(ROUND(EXTRACT(EPOCH FROM ("completedAt" - "startedAt"))::numeric,1)) AS min_latency_secs,
      MAX(ROUND(EXTRACT(EPOCH FROM ("completedAt" - "startedAt"))::numeric,1)) AS max_latency_secs
    FROM "Scan"
    WHERE "startedAt" IS NOT NULL
      AND "completedAt" IS NOT NULL
  `);

  const row = res.rows[0];

  console.log('\n════════════════════════════════════════════════');
  console.log('  MODULE 4 — E2E PERFORMANCE  (from DB)');
  console.log('════════════════════════════════════════════════');
  console.log(`  Total scans with timing data : ${row.total_scans}`);
  console.log(`  Completed                    : ${row.completed}`);
  console.log(`  Failed                       : ${row.failed}`);
  console.log(`  Success rate                 : ${row.success_pct}%`);
  console.log(`  Avg latency (start→complete) : ${row.avg_latency_secs}s`);
  console.log(`  Min latency                  : ${row.min_latency_secs}s`);
  console.log(`  Max latency                  : ${row.max_latency_secs}s`);

  // Also break down by failure reason
  const fails = await client.query(`
    SELECT error, COUNT(*) AS cnt
    FROM "Scan"
    WHERE status = 'FAILED'
    GROUP BY error
    ORDER BY cnt DESC
    LIMIT 10
  `);
  if (fails.rows.length > 0) {
    console.log('\n  Failed scans breakdown:');
    fails.rows.forEach(r => console.log(`    [${r.cnt}x] ${r.error || '(no error message)'}`));
  }

  console.log('════════════════════════════════════════════════\n');
  await client.end();
}

main().catch(err => { console.error('DB error:', err.message); process.exit(1); });
