# Module 1 — Clause Extraction Evaluation Kit

Runs your real backend against a test set of sites, then scores the
clause-extraction output against manually annotated ground truth.
Must be run on **your own machine**, not in a sandboxed AI environment —
it needs real network access to your backend and (via your backend) to
Groq/Gemini.

## Setup

1. Copy this `eval/` folder into your backend project root (or anywhere
   that can `npx tsx` — it only needs `tsx` and Node's built-in `fetch`,
   both already in your project's `package.json`/Node 20+).
2. Start your backend as usual:
   ```bash
   cd backend
   npm run dev       # terminal 1
   npm run worker     # terminal 2
   ```
3. Edit `eval/testset.json` — replace the placeholder entries with the
   real sites you're evaluating (15–40 sites, stratified by category as
   discussed).

## Step 1 — Annotate ground truth (do this BEFORE running the system)

For each site in `testset.json`, create `ground-truth/<id>.json` per
`ground-truth/README.md`. Do this by reading the actual policy yourself
— don't look at the system's output first.

## Step 2 — Run the system against the test set

```bash
cd eval
npx tsx run-extraction.ts --base http://localhost:3001
```

This calls `/api/scan`, polls until done, pulls `/api/report/:id`, and
saves each site's real clause-extraction + consistency output to
`outputs/<id>.json`.

## Step 3 — Score it

```bash
npx tsx score-extraction.ts
```

Prints per-category Precision/Recall/F1, TP/FP/FN/TN counts, macro and
micro averages, plus a flagged list of "disclosed vs. explicitly_denied"
cases worth a manual polarity check.

## Step 4 — Inter-annotator agreement (do this on a ~20% subset)

Have a second person independently annotate the same subset and save as
`ground-truth/<id>.annotator2.json`, then:

```bash
npx tsx score-extraction.ts --kappa
```

Report this kappa value alongside your accuracy numbers — it tells the
reader how reliable your ground truth itself is.

## What this does NOT cover

This kit only scores **Track 1 (clause extraction)**. Track 2
(consistency/risk scoring vs. ground truth) needs the controlled seeded
test pages + real-site manual audit described earlier — that's a
separate kit since it needs you to actually inspect network traffic per
site, which isn't automatable the same way.
