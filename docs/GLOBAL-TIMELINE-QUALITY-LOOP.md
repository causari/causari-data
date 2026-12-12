# Global Timeline Renaissance — GT-01/02 quality loop

Status: proposed. GT-01 is a data audit, not a renderer acceptance test.

## Baseline (2026-12-12)
Source blobs: events e8d48b1491a9e1d9be71fdcea15accd8d7d14810,
global view 7b54a82165da2eba02d39da49c74d2d8f1ca0d46,
links 69a36aa707eb2446d66bae276b56e3e82631a945.
276 canonical events, 513 links, 100 projected nodes (including overlays).
Technology domain membership before filters:
pre-1900 3/13; 1900–1999 8/11; 2000–2019 33/34; 2020–2026 24/25.
71 projected nodes lack explicit layer; 7 lack sources; 93 lack a source URL;
81 have only demo-seed sources; one evidence node at LOD0; 17 forecast nodes.
Debt categories overlap. A URL does not establish source quality or truth.

## Commands
- node scripts/audit-global-timeline.mjs --self-test
- node scripts/audit-global-timeline.mjs
- node scripts/audit-global-timeline.mjs --base <git-ref>

PR CI compares IDs against the base, not only counts, to detect replacement debt.
New projected source/layer/LOD debt and removal of canonical IDs fail the gate.
Existing debt is visible but grandfathered; exceptions require a reviewed policy change.
Resolved debt means no longer flagged in the projection, possibly due to demotion,
not necessarily a factual repair. Review the removedProjection list separately.
World metrics use the legacy fallback world; this is not a claim that all legacy
nodes are fact-checked. All metrics describe data, not actual browser visibility.
Era counts are not a quota; do not manufacture events or relabel domains to improve them.

## Editorial direction (GT-02 proposal)
- LOD0: civilization-scale milestones/anchors. LOD1: durable transformations.
- LOD2: specific developments; use thematic packs for granular product releases.
- Evidence and forecast remain separate epistemic layers, independent of LOD.
  No new evidence at LOD0. Do not introduce LOD3 before renderer compatibility.
- Assess long-term relevance, scope, novelty, source quality, and recency bias.
- Do not rewrite impact scores to meet arbitrary numerical targets.
- Retain stable IDs and canonical sources; never invent causal links.
- Future coverage: prioritize material gaps across health, economy, climate,
  science, geopolitics and society, not a forced equal distribution.

## Iteration protocol
1. Measure against immutable base SHA and save JSON artifact.
2. Pick at most three evidenced issues; formulate a testable hypothesis.
3. Change the smallest relevant projection/data/renderer surface in a PR.
4. Run schema, causal, projection and timeline checks. Inspect delta, including
   negative controls and unintended loss of existing events.
5. After review/merge, record deployed version and verify actual IDs in the
   composed endpoint and browser at appropriate filter/zoom. Capture screenshots
   or GIF and console/test evidence. A repo commit does not establish live delivery.
6. Record regressions, compare against previous receipt and repeat. If the gate
   fails, fix or revert; never weaken the metric silently.

## Phase gates
GT-01: reproducible audit, baseline, self-tests and CI artifact.
GT-02: reviewed editorial rubric, projection delta, no canonical deletion.
GT-03: primary-source-backed gap batches, validation, no unsupported causation.
GT-04: replay-safe ingestion with source and dedup checks; separate PR #37.
GT-05: browser tests of default layer, opt-in overlays, semantic zoom, new-event
search/navigation, viewport and layout collision; measure cold load and frame
timing on a declared device, not inferred from dataset counts.
GT-06: release receipt (SHA, deployment version, rendered IDs, GIF, regression results).
Weekly workflow measures automatically after merge. It does not edit facts,
merge PRs, deploy or simulate a browser. A review agent must consume the artifacts
to propose next batches. No paid infrastructure is authorized here.
