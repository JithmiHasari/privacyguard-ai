/**
 * Runs the evaluation test set against a LIVE, LOCALLY-RUNNING instance of
 * your backend (the one you already start with `npm run dev` + `npm run
 * worker`). This talks to real Groq/Gemini APIs via YOUR machine's network
 * — it must run outside any sandboxed environment that blocks those hosts.
 *
 * Usage:
 *   npx tsx run-extraction.ts [--base http://localhost:3001] [--testset testset.json]
 *
 * For each site it:
 *   1. POST /api/scan            -> starts a scan
 *   2. polls GET /api/scan/:id   -> until COMPLETED or FAILED
 *   3. GET /api/report/:id       -> pulls the real clause extraction +
 *                                   consistency output
 *   4. writes outputs/<id>.json  -> ready for score-extraction.ts
 */

import fs from 'node:fs/promises';
import path from 'node:path';

interface TestCase {
  id: string;
  url: string;
}

function parseArgs() {
  const args = process.argv.slice(2);
  const get = (flag: string, fallback: string) => {
    const i = args.indexOf(flag);
    return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
  };
  return {
    base: get('--base', 'http://localhost:3001'),
    testsetPath: get('--testset', path.join(__dirname, 'testset.json')),
    outDir: get('--out', path.join(__dirname, 'outputs')),
    pollMs: 2000,
    timeoutMs: 5 * 60 * 1000, // 5 min per site, generous for crawl+LLM
  };
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runOne(base: string, tc: TestCase, pollMs: number, timeoutMs: number) {
  console.log(`\n[${tc.id}] starting scan for ${tc.url}`);

  const createRes = await fetch(`${base}/api/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: tc.url }),
  });
  if (!createRes.ok) {
    const text = await createRes.text().catch(() => '');
    throw new Error(`create scan failed (${createRes.status}): ${text}`);
  }
  const { scanId } = (await createRes.json()) as { scanId: string };
  console.log(`[${tc.id}] scanId=${scanId}, polling...`);

  const start = Date.now();
  let status = 'PENDING';
  while (status !== 'COMPLETED' && status !== 'FAILED') {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`timed out waiting for scan ${scanId}`);
    }
    await sleep(pollMs);
    const statusRes = await fetch(`${base}/api/scan/${scanId}`);
    if (!statusRes.ok) continue;
    const body = (await statusRes.json()) as { status: string; progress?: number; progressMsg?: string };
    status = body.status;
    process.stdout.write(`\r[${tc.id}] status=${status} progress=${body.progress ?? '?'}%   `);
  }
  console.log('');

  if (status === 'FAILED') {
    throw new Error(`scan ${scanId} failed`);
  }

  const reportRes = await fetch(`${base}/api/report/${scanId}`);
  if (!reportRes.ok) {
    throw new Error(`fetching report failed (${reportRes.status})`);
  }
  const report = await reportRes.json();

  return {
    id: tc.id,
    url: tc.url,
    scanId,
    fetchedAt: new Date().toISOString(),
    // The parts relevant to Track 1 (clause extraction) and Track 2 (consistency):
    structuredData: report?.sections?.aiAssessment?.structuredData ?? null,
    scores: report?.scores ?? null,
    consistency: report?.sections?.consistency ?? null,
    overview: report?.overview ?? null,
  };
}

async function main() {
  const { base, testsetPath, outDir, pollMs, timeoutMs } = parseArgs();

  await fs.mkdir(outDir, { recursive: true });
  const testset: TestCase[] = JSON.parse(await fs.readFile(testsetPath, 'utf-8'));

  console.log(`Running ${testset.length} site(s) against ${base}`);

  const results: Array<{ id: string; ok: boolean; error?: string }> = [];

  for (const tc of testset) {
    try {
      const output = await runOne(base, tc, pollMs, timeoutMs);
      const outPath = path.join(outDir, `${tc.id}.json`);
      await fs.writeFile(outPath, JSON.stringify(output, null, 2));
      console.log(`[${tc.id}] saved -> ${outPath}`);
      results.push({ id: tc.id, ok: true });
    } catch (err) {
      console.error(`[${tc.id}] FAILED: ${(err as Error).message}`);
      results.push({ id: tc.id, ok: false, error: (err as Error).message });
    }
  }

  console.log('\n=== Summary ===');
  for (const r of results) {
    console.log(`${r.ok ? '✓' : '✗'} ${r.id}${r.error ? ` — ${r.error}` : ''}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
