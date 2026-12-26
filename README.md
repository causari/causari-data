# causari-data

> Open causal knowledge graph for AI agents and humans.

**280+ canonical events**, **470+ causal links** with evidence and confidence scores, plus topic packs for faster-moving domains.

This dataset powers [@causari/mcp-server](https://github.com/causari/mcp-server), a Model Context Protocol server that gives Claude Code, Cursor, and any MCP-compatible agent structured causal knowledge.

## Data format

```
data/
├── events.json        # Canonical events — single source of truth
├── links.json         # Canonical causal relationships
├── insights.json      # Recurring causal patterns
└── views/
    └── global-canvas.json # Curated /app projection + LOD hints

packs/
├── worldcup-2026/                  # Live sports/event intelligence
├── vn-ecommerce-compliance-2026/   # Regulation → control → evidence timeline
├── openai-hf-agent-incident-2026/  # Event → claim → evidence → forecast incident pack
└── pubg-asia-stars-2026/            # Live dispute → claim → evidence → review/appeal case
    ├── README.md
    ├── manifest.json               # Optional pack metadata
    ├── views.json                  # Optional Canvas/audience projections
    ├── events.json
    ├── links.json
    └── insights.json
```

### Event schema

```json
{
  "id": "kubernetes",
  "title": "Kubernetes",
  "description": "Google open-sourced its container orchestration system...",
  "yearNum": 2014,
  "yearLabel": "2014",
  "precision": "year",
  "domains": ["technology", "systems"],
  "impactScore": 0.82,
  "tags": ["containers", "orchestration", "kubernetes", "cloud"],
  "wikidataId": "Q22661306"
}
```

### Causal link schema

```json
{
  "id": "docker--enabled-->kubernetes",
  "fromEvent": "docker",
  "toEvent": "kubernetes",
  "relationship": "enabled",
  "confidence": 0.82,
  "evidence": "Docker popularized a lightweight container runtime and a simple way to package applications, which created the need for an orchestrator across many machines. Kubernetes co-founder Brendan Burns wrote that Kubernetes would not exist without that shift.",
  "evidence_vi": "Docker phổ biến một môi trường chạy container gọn nhẹ và cách đóng gói ứng dụng đơn giản, từ đó nảy sinh nhu cầu điều phối container trên nhiều máy. Brendan Burns, đồng sáng lập Kubernetes, viết rằng không có bước chuyển đó thì đã không có Kubernetes.",
  "sources": [
    {
      "type": "official",
      "reliability": 0.95,
      "citation": "Brendan Burns, Kubernetes Blog, 20 July 2018, The History of Kubernetes & the Community Behind It: \"Were it not for Docker's shifting of the cloud developer's perspective, Kubernetes simply would not exist.\"",
      "url": "https://kubernetes.io/blog/2018/07/20/the-history-of-kubernetes-the-community-behind-it/"
    }
  ],
  "contributedBy": "system",
  "validated": true,
  "scope": "world"
}
```

### Insight schema

```json
{
  "id": "pattern--abstraction-layer-migration",
  "pattern": "Abstraction Layer Migration",
  "description": "Computing advances by adding abstraction layers that hide complexity...",
  "instances": ["fortran--enabled-->c_language", "..."],
  "predictiveValue": 0.82,
  "domains": ["technology"]
}
```

See [SCHEMA.md](SCHEMA.md) for full field definitions.

## Coverage

| Vertical | Events | Links | Patterns |
|----------|--------|-------|----------|
| Computing & Software Engineering | 50 | 81 | 3 |
| AI / Machine Learning | 15 | 15 | — |
| Civilizational history | 35 | 36 | 5 |
| **Total** | **100** | **132** | **8** |

## Event packs

Event packs are optional vertical datasets for focused, faster-moving causal timelines.

They let Causari model domains where the key question is not just "what happened?" but:

```text
what happened
→ why it mattered
→ who was affected
→ what changed next
```

Current packs:

| Pack | Purpose |
|------|---------|
| [`worldcup-2026`](packs/worldcup-2026/) | Proof of concept for live sports/event intelligence using World Cup 2026 results, causal implications, and watchpoints |
| [`vn-ecommerce-compliance-2026`](packs/vn-ecommerce-compliance-2026/) | Evidence-first timeline connecting Vietnamese legal changes to role-owned controls and proof of execution |
| [`openai-hf-agent-incident-2026`](packs/openai-hf-agent-incident-2026/) | Golden incident pack separating observed facts, causal inference, interpretation, evidence, and forecasts |
| [`pubg-asia-stars-2026`](packs/pubg-asia-stars-2026/) | Live evidence-first case separating timeline, attributed findings, sanctions, public evidence gaps, organizer responsibility, and review/appeal responses |

See [docs/CANONICAL-EVENTS.md](docs/CANONICAL-EVENTS.md) for the canonical-event/projection contract, [docs/PACKS.md](docs/PACKS.md) for pack structure, and [docs/PACK-VIEWS.md](docs/PACK-VIEWS.md) for projections.

## Relationship types

| Type | Meaning | Example |
|------|---------|---------|
| `caused` | A directly caused B | Linux → Git |
| `enabled` | A made B possible | TCP/IP → World Wide Web |
| `accelerated` | A sped up B | Printing press → Renaissance |
| `inspired` | A was conceptual seed for B | Unix → Linux |
| `delayed` | A slowed B | AI Winter → neural net research |
| `prevented` | A blocked B | (rare, used for counterfactuals) |

## Human explorer

GitHub Pages also publishes an evidence-first Event Explorer at `/explorer/`. It loads packs at runtime and exposes Timeline, Causal Map, Claims, Evidence, and Forecast views without requiring a separate frontend deployment.

## Usage

### With the MCP server (recommended)

```json
{
  "mcpServers": {
    "causari": { "command": "npx", "args": ["-y", "@causari/mcp-server"] }
  }
}
```

### Direct import

```typescript
import events from '@causari/data/events.json';
import links from '@causari/data/links.json';
import insights from '@causari/data/insights.json';
```

### Event pack import

For a **live, daily-updated** pack, fetch at runtime from a CDN so updates need no rebuild:

```typescript
const BASE = 'https://raw.githubusercontent.com/causari/causari-data/main/packs/worldcup-2026';
const events = await fetch(`${BASE}/events.json`).then((r) => r.json());
// ...links.json, insights.json the same way
```

For a static pack, a build-time import is fine:

```typescript
import worldCupEvents from '@causari/data/packs/worldcup-2026/events.json';
```

See [docs/PACKS.md](docs/PACKS.md) for consumption modes and [docs/LIVE-UPDATES.md](docs/LIVE-UPDATES.md) for the daily match-day workflow.

### Raw JSON

Download from [releases](https://github.com/causari/causari-data/releases) or clone the repo.

## Contributing

We welcome contributions! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

**Quick version:**
1. Open an issue with the `proposed-event` or `proposed-link` label
2. Include: title, year, description, domains, and at least one source
3. For causal links: include evidence explaining *why* the causal relationship exists
4. A maintainer reviews and merges approved events in batches

Quality over quantity. Every event needs a clear description. Every link needs cited evidence. Confidence scores must be honest.

## License

**CC-BY-SA 4.0** — you can use, share, and adapt this data for any purpose (including commercial), as long as you give attribution and share derivatives under the same license.

See [LICENSE](LICENSE) for the full text.

## Links

- [@causari/mcp-server](https://github.com/causari/mcp-server) — MCP server for AI agents
- [Powflow Canvas](https://causari-demo.pages.dev) — visual explorer for humans
- [causari.ai](https://causari.ai) — project home
