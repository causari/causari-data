#!/usr/bin/env node
// Manual (networked) script to refresh data/quality/wikidata-labels.json from
// the public Wikidata API. Not run in CI; CI validates offline against the
// committed registry in scripts/audit-canonical-quality.mjs.
//
// Usage:
//   node scripts/refresh-wikidata-labels.mjs

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wikidataEntryMatchesEvent } from './audit-canonical-quality.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EVENTS_PATH = join(ROOT, 'data', 'events.json');
const REGISTRY_PATH = join(ROOT, 'data', 'quality', 'wikidata-labels.json');

const USER_AGENT = 'causari-data-wikidata-refresh/1.0';
const DELAY_MS = 1200;
const QID_RE = /^Q[1-9]\d*$/;

const events = JSON.parse(readFileSync(EVENTS_PATH, 'utf8'));
const withWikidata = events.filter((e) => e.wikidataId !== undefined);
const existingRegistry = existsSync(REGISTRY_PATH)
  ? JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'))
  : { items: {} };
const existingItems = existingRegistry?.items && typeof existingRegistry.items === 'object'
  ? existingRegistry.items
  : {};

const errors = [];
const eventByQid = new Map();
for (const ev of withWikidata) {
  if (typeof ev.wikidataId !== 'string' || !QID_RE.test(ev.wikidataId)) {
    errors.push(`event ${ev.id} has invalid wikidataId: ${JSON.stringify(ev.wikidataId)}`);
    continue;
  }
  if (eventByQid.has(ev.wikidataId)) {
    errors.push(`duplicate wikidataId ${ev.wikidataId} shared by ${eventByQid.get(ev.wikidataId).id} and ${ev.id}`);
    continue;
  }
  eventByQid.set(ev.wikidataId, ev);
}

if (errors.length) {
  console.error('✗ Cannot refresh Wikidata labels:');
  for (const err of errors) console.error('  - ' + err);
  process.exit(1);
}

let lastReqAt = 0;
async function fetchBatch(qids, attempt = 0) {
  const now = Date.now();
  const wait = DELAY_MS - (now - lastReqAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastReqAt = Date.now();

  const url = 'https://www.wikidata.org/w/api.php?' + new URLSearchParams({
    action: 'wbgetentities',
    format: 'json',
    props: 'labels|descriptions|aliases',
    languages: 'en|mul',
    ids: qids.join('|'),
  });
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (res.status === 429 || res.status >= 500) {
    if (attempt >= 6) throw new Error(`HTTP ${res.status} after retries`);
    const retryAfter = Number(res.headers.get('retry-after') || 0);
    const backoff = Math.max(retryAfter * 1000, 3000 * Math.pow(2, attempt));
    console.warn(`  [HTTP ${res.status}] waiting ${backoff}ms before retry ${attempt + 1}...`);
    await new Promise((r) => setTimeout(r, backoff));
    return fetchBatch(qids, attempt + 1);
  }
  if (!res.ok) throw new Error(`Wikidata API HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(`Wikidata API error: ${JSON.stringify(data.error)}`);
  return data.entities || {};
}

const sortedQids = [...eventByQid.keys()].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
const fetched = {};
for (let i = 0; i < sortedQids.length; i += 50) {
  const chunk = sortedQids.slice(i, i + 50);
  const entities = await fetchBatch(chunk);
  Object.assign(fetched, entities);
}

const today = new Date().toISOString().slice(0, 10);
const items = {};
const missing = [];
const mismatched = [];

for (const qid of sortedQids) {
  const ev = eventByQid.get(qid);
  const ent = fetched[qid];
  if (!ent || 'missing' in ent) {
    missing.push(`${qid} (event ${ev.id})`);
    continue;
  }
  const label = ent.labels?.en?.value || ent.labels?.mul?.value || '';
  const description = ent.descriptions?.en?.value || ent.descriptions?.mul?.value || '';
  const aliases = [...new Set([
    ...(ent.aliases?.en || []).map((a) => a.value),
    ...(ent.aliases?.mul || []).map((a) => a.value),
  ].filter(Boolean))];

  if (!label) {
    missing.push(`${qid} (event ${ev.id}: missing en/mul label)`);
    continue;
  }

  const entry = {
    eventId: ev.id,
    label,
    description,
    aliases,
    verifiedAt: today,
  };

  const prev = existingItems[qid];
  if (prev && prev.eventId === ev.id && typeof prev.note === 'string' && prev.note.trim()) {
    entry.note = prev.note;
  }

  items[qid] = entry;

  if (!wikidataEntryMatchesEvent(ev, entry) && !String(entry.note || '').trim()) {
    mismatched.push({ event: ev, qid, entry });
  }
}

if (missing.length) {
  console.error('✗ Wikidata refresh failed — missing or unlabeled entities:');
  for (const m of missing) console.error('  - ' + m);
  process.exit(1);
}

const registry = {
  version: 1,
  generatedAt: today,
  items,
};
writeFileSync(REGISTRY_PATH, JSON.stringify(registry, null, 2) + '\n', 'utf8');

if (mismatched.length) {
  console.error(`✗ Refreshed ${REGISTRY_PATH}, but ${mismatched.length} wikidataId(s) share no significant term with their event title/id:`);
  for (const { event, qid, entry } of mismatched) {
    const desc = entry.description ? ` — ${entry.description}` : '';
    const aliasStr = entry.aliases.length ? ` [aliases: ${entry.aliases.slice(0, 4).join('; ')}]` : '';
    console.error(`  - ${event.id} (${event.title}) -> ${qid}: ${entry.label}${desc}${aliasStr}`);
  }
  console.error('  Fix wrong Q-ids in data/events.json, or add an explicit "note" explaining the verified link in data/quality/wikidata-labels.json.');
  process.exit(1);
}

console.log(`✓ Refreshed ${REGISTRY_PATH} (${sortedQids.length} verified Wikidata entities)`);
console.log('  Review git diff data/quality/wikidata-labels.json to confirm every label and description matches its event.');
