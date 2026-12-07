# Global AI intake v0.1

PR-only, zero dependencies. Research agents submit a JSON file under inbox/global-ai/pending/ and run node scripts/ingest-global-ai.mjs <file> --dry-run, then without --dry-run in a clean disposable checkout. Commit payload, canonical events, projection and audit log together. Never run concurrent writers or push directly to main. No heartbeat events or causal links.

Payload: ingestId (kebab), checkedAt (ISO day), sourceReviewComplete and dedupReviewed (true), items (1–5). Each item: action (create/correct), reason, impactRationale, event (complete CKGEvent with HTTPS sources), includeInGlobal (boolean), presentation (lod, lane, tag when promoted). Corrections require expectedEventHash (SHA256 of recursively key-sorted JSON of existing event), preserve previous sources and ID; pack-owned corrections are out of scope. Forecasts and demotions require separate review. Audit stores previous event and resulting hash. Same intake ID and hash is a no-op; changed payload is rejected.

Source verification and semantic dedup are human/agent review gates, not guaranteed by syntax validation. Run all existing validators. Publication requires PR checks and normal approval rules. Production verification is separate; do not report live until observed. No automatic deployment or scheduler migration in v0.1.

## Recovery boundary

Apply uses a checkout-local `.global-ai-ingest-lock` directory and compares original bytes after validation. Ordinary write errors attempt rollback. A killed process may leave a partial checkout and lock; do not delete the lock blindly or commit partial output. In a disposable checkout, preserve the intake and discard/recreate the checkout from the verified base commit, then replay. Backups 0, 1, 2 correspond to canonical events, global projection and audit log. This is not a distributed lock or crash-atomic multi-file transaction; other writers must cooperate. CI must exercise apply/replay and failure recovery before production adoption.
