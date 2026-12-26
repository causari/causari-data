# Schema Reference

Version: 1.0

## CKGEvent

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Stable kebab-case identifier (e.g. `kubernetes`, `printing`) |
| `title` | string | yes | Short display name |
| `title_vi` | string | no | Vietnamese version of `title`. Leave it out when the name stays the same in Vietnamese; the causari.ai map then shows `title`. |
| `description` | string | yes | What happened and why it matters (2-4 sentences) |
| `description_vi` | string | no | Vietnamese version of `description`, stating the same facts. When you edit one, edit the other. The causari.ai map shows it to people using Vietnamese. |
| `yearNum` | number | yes | Numeric year. Negative = BCE. |
| `yearLabel` | string | yes | Human-readable year (e.g. `"1440"`, `"70k BCE"`, `"2017"`) |
| `precision` | enum | yes | One of: `millennium`, `century`, `decade`, `year`, `month`, `day` |
| `domains` | Domain[] | yes | Knowledge domains (see Domain enum below) |
| `impactScore` | number | yes | 0-1, curator-estimated significance |
| `tags` | string[] | yes | Free-form search tags |
| `wikidataId` | string | no | Wikidata Q-id for entity linking (e.g. `Q22661306`). When adding or changing a `wikidataId`, run `node scripts/refresh-wikidata-labels.mjs` and verify the fetched label, aliases, and description in `data/quality/wikidata-labels.json` (adding an explicit `note` only if a verified entity shares no non-generic term with the event title/id) before running `node scripts/audit-canonical-quality.mjs`. |
| `forecastConfidence` | number | no | 0-1, only for future/speculative events |
| `forecastReasoning` | string | no | Explanation for forecast confidence |
| `forecastQuality` | object | no | Forecast provenance/calibration state; legacy demo scenarios must be explicitly marked rather than presented as research-backed predictions |
| `globalVisibility` | enum | no | `pack-only`, `contextual`, or `major`; promotion hint, not an automatic render rule |
| `knowledgeLayer` | enum | no | `world`, `evidence`, or `forecast`; epistemic layer used by global projections/filters |
| `canonicalOrigin` | string | no | Pack or ingestion pipeline that first promoted the canonical event |
| `provenance` | object | no | Optional source-pack/source-id provenance for domain evidence |

## CausalLink

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Format: `{fromEvent}--{relationship}-->{toEvent}` |
| `fromEvent` | string | yes | Source event id |
| `toEvent` | string | yes | Target event id |
| `relationship` | CausalRelationship | yes | See relationship types below |
| `confidence` | number | yes | 0-1, curator-estimated strength of causal claim |
| `evidence` | string | yes | 1-2 sentences explaining WHY this link exists |
| `evidence_vi` | string | no | Vietnamese version of `evidence`, stating the same facts. When you edit one, edit the other. The causari.ai map shows it to people using Vietnamese. |
| `targetFacet` | enum | no | Defaults to `event`. Use `adoption`, `capability`, `ecosystem`, or `evolution` when a later event affects the continuing lifecycle of an earlier entity rather than its original creation milestone. |

## Insight

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Format: `pattern--{kebab-name}` |
| `pattern` | string | yes | Short pattern name |
| `description` | string | yes | Longer description with historical examples |
| `instances` | string[] | yes | CausalLink ids that demonstrate this pattern |
| `predictiveValue` | number | yes | 0-1, how useful for forward prediction |
| `domains` | Domain[] | yes | Where this pattern applies |

## Domain enum

`technology` | `humanities` | `systems` | `science` | `economy` | `geopolitics` | `philosophy` | `environment` | `culture` | `health`

## CausalRelationship enum

| Value | Meaning |
|-------|---------|
| `caused` | A directly caused B (strong, confidence ≥ 0.85 typical) |
| `enabled` | A was a precondition for B (moderate, 0.6-0.85 typical) |
| `accelerated` | A sped up B's emergence; with a lifecycle `targetFacet`, A sped up that facet after B already existed |
| `inspired` | A was the conceptual seed for B |
| `delayed` | A slowed B's development |
| `prevented` | A blocked or reduced B |

## Confidence guidelines

| Score | Meaning |
|-------|---------|
| 0.9-1.0 | Near-certain, well-documented direct causation |
| 0.7-0.89 | Strong evidence, widely accepted by historians |
| 0.5-0.69 | Plausible, debated, or indirect link |
| 0.3-0.49 | Speculative but defensible |
| < 0.3 | Highly speculative |

## Impact score guidelines

| Score | Meaning |
|-------|---------|
| 0.9+ | Civilization-defining (Internet, Printing Press, Transistor) |
| 0.8-0.89 | Major watershed (Linux, TCP/IP, Von Neumann Architecture) |
| 0.7-0.79 | Significant (Docker, React, Python) |
| 0.6-0.69 | Notable (COBOL, WebSockets, OAuth) |
| < 0.6 | Niche or supporting event |


## Projection contract

Canonical events live in `data/events.json`. Renderers should consume projections rather than treating every canonical event as visible by default.

`data/views/global-canvas.json` defines the default global Canvas selection and presentation hints.

### Pack event references

A pack may reuse canonical events through an `event-refs.json` file containing canonical event IDs. During migration, `events.json` may remain as a deprecated compatibility mirror, but new consumers should resolve references first.

See [docs/CANONICAL-EVENTS.md](docs/CANONICAL-EVENTS.md).


### Temporal semantics

A canonical event is a point on the timeline by default. Therefore a causal link with no `targetFacet` (or `targetFacet: "event"`) must not run backward in time.

Some canonical nodes also stand for durable entities/platforms after their initial milestone. A later event may affect that continuing lifecycle, but the link must declare the affected facet explicitly:

- `adoption` — usage, market uptake, or demand;
- `capability` — functionality, interoperability, operations, or integration;
- `ecosystem` — surrounding developer/community/tooling ecosystem;
- `evolution` — product, standard, architecture, or roadmap changes.

Example:

```json
{
  "fromEvent": "kotlin",
  "toEvent": "android",
  "relationship": "enabled",
  "targetFacet": "ecosystem"
}
```

This means Kotlin enabled part of the Android developer ecosystem after Android already existed. It does **not** mean Kotlin caused the 2008 Android event.

Rules:

1. Missing `targetFacet` means `event`.
2. A source later than its target is invalid when targeting `event`.
3. A later source may target a lifecycle facet only with explicit facet metadata.
4. `caused` is reserved for the event itself and cannot target a lifecycle facet.
5. Lifecycle facets are not a loophole for analogy/context. The evidence must name a concrete adoption, capability, ecosystem, or evolution mechanism.
