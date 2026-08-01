# Ground Truth Annotation Guide

For every site in `testset.json`, create a matching file
`ground-truth/<id>.json` with this shape (mirrors your backend's own
`StructuredData` type in `backend/src/types/index.ts`, so scoring is a
direct like-for-like comparison):

```json
{
  "id": "site_01",
  "annotator": "your_name",
  "categories": {
    "data_collected":     { "present": true,  "notes": "collects email, name, IP address" },
    "purpose":            { "present": true,  "notes": "stated: service delivery, marketing" },
    "third_party_sharing":{ "present": true,  "notes": "shares with analytics + ad partners" },
    "user_rights":        { "present": false, "notes": "no access/deletion rights mentioned" },
    "retention":          { "present": true,  "notes": "24 months stated explicitly" },
    "security":           { "present": false, "notes": "no security measures mentioned" },
    "risks":              { "present": true,  "notes": "policy vague on cross-border transfer" }
  }
}
```

## Annotation protocol

1. Read the site's actual privacy policy yourself (not the system's
   summary — you're building independent ground truth).
2. For each of the 7 categories, mark `present: true` if the policy
   makes a clear statement in that category (either disclosing or
   explicitly denying the practice) — `present: false` only if the
   policy is silent on it entirely.
   - This intentionally treats "disclosed" and "explicitly_denied" as
     the same ground-truth label (`present: true`), since both mean the
     system correctly found and reported on the topic. Getting
     disclosed vs. denied backwards is a *content-correctness* error,
     which the scoring script reports separately — don't fold it into
     presence/absence.
3. Have a second person independently annotate at least ~20% of sites
   (pick them ahead of time, not cherry-picked). Compute Cohen's kappa
   on that overlap before trusting the rest of the single-annotator
   labels — the scoring script's `--kappa` mode does this for you if
   you save the second annotator's file as `<id>.annotator2.json`.
4. Don't look at the system's actual output before finishing your
   annotation — annotate blind, then run the scorer. Otherwise you'll
   unconsciously anchor to what the model said.
