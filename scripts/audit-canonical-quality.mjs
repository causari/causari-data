#!/usr/bin/env node
// Canonical quality gate.
//
// This is intentionally a "no-new-debt" gate rather than an instant rewrite of
// hundreds of legacy demo edges. Existing debt is explicit in
// data/quality/canonical-baseline.json and may only move downward.
//
// Hard rules:
// - new forecasts cannot masquerade as legacy demo scenarios;
// - legacy demo forecasts must be explicitly labeled as such;
// - new forecast work needs non-demo provenance + confidence/reasoning;
// - raw demo-seed causal debt, high-confidence demo debt, and retro-causality
//   may not increase;
// - the global projection may not expose any retro-causal edge;
// - known weak global edges must stay suppressed until replaced/reviewed.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WIKIDATA_STOPWORDS = new Set([
  'the', 'of', 'and', 'in', 'to', 'for', 'on', 'at', 'by', 'with', 'from', 'as', 'an', 'is', 'are', 'be', 'or', 'its', 'it', 'vs', 'via',
  'system', 'systems', 'model', 'models', 'language', 'languages', 'programming', 'software', 'tool', 'tools',
  'framework', 'frameworks', 'library', 'libraries', 'platform', 'platforms', 'service', 'services',
  'network', 'networks', 'data', 'database', 'databases', 'web', 'app', 'apps', 'application', 'applications',
  'code', 'open', 'source', 'project', 'standard', 'standards', 'protocol', 'protocols',
  'architecture', 'engine', 'server', 'cloud', 'api', 'apis', 'computing', 'computer',
  'first', 'new', 'v2', 'js', 'db', 'ai', 'ml', 'lib', 'pkg', 'ide', 'orm', 'os',
]);

function normalizeWikidataText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function significantTokens(value) {
  const norm = normalizeWikidataText(value);
  if (!norm) return new Set();
  return new Set(norm.split(' ').filter((tok) => tok.length >= 2 && !WIKIDATA_STOPWORDS.has(tok)));
}

/**
 * Offline sanity check that a Wikidata entity's label or aliases share at least
 * one non-generic term (or exact multi-word phrase, allowing 1-char names such
 * as "C" via aliases like "C programming language") with the event's title/id.
 */
export function wikidataEntryMatchesEvent(event, entry) {
  const eventPhrases = [normalizeWikidataText(event?.title), normalizeWikidataText(event?.id)].filter(Boolean);
  const eventTokens = new Set([...significantTokens(event?.title), ...significantTokens(event?.id)]);
  const wdTexts = [entry?.label || '', ...(Array.isArray(entry?.aliases) ? entry.aliases : [])].filter(Boolean);

  for (const text of wdTexts) {
    for (const tok of significantTokens(text)) {
      if (eventTokens.has(tok)) return true;
    }
    const normWd = normalizeWikidataText(text);
    const words = normWd.split(' ').filter(Boolean);
    if (words.length >= 2) {
      const padded = ' ' + normWd + ' ';
      if (eventPhrases.some((phrase) => (' ' + phrase + ' ').includes(padded))) {
        return true;
      }
    }
  }
  return false;
}

function main() {
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

const events = read('data/events.json');
const links = read('data/links.json');
const view = read('data/views/global-canvas.json');
const baseline = read('data/quality/canonical-baseline.json');
const rejectedLinks = read('data/quality/rejected-links.json');
const wikidataLabels = read('data/quality/wikidata-labels.json');

const errors = [];
const warnings = [];
const TARGET_FACETS = new Set(['event', 'adoption', 'capability', 'ecosystem', 'evolution']);
const eventById = new Map(events.map((event) => [event.id, event]));
const selected = new Set(view.eventIds || []);
const suppressed = new Set((view.suppressedCausalLinks || []).map((item) => item.id));
const legacyForecastIds = new Set(baseline.legacyForecastIds || []);

const demoSeed = (item) => (item.sources || []).some((source) => source?.type === 'demo-seed');
const isBackwardInTime = (link) => {
  const from = eventById.get(link.fromEvent);
  const to = eventById.get(link.toEvent);
  if (!from || !to) return false;
  if (!Number.isFinite(from.yearNum) || !Number.isFinite(to.yearNum)) return false;
  return from.yearNum > to.yearNum;
};
const targetFacet = (link) => link.targetFacet || 'event';

const forecastEvents = events.filter((event) => event.knowledgeLayer === 'forecast');
for (const event of forecastEvents) {
  const quality = event.forecastQuality;
  if (!quality) {
    errors.push('forecast missing forecastQuality: ' + event.id);
    continue;
  }

  if (legacyForecastIds.has(event.id)) {
    if (quality.status !== 'legacy-demo') {
      errors.push('legacy forecast must remain status=legacy-demo until researched: ' + event.id);
    }
    if (quality.calibrated !== false) {
      errors.push('legacy demo forecast must not claim calibrated=true: ' + event.id);
    }
    if (!demoSeed(event)) {
      warnings.push('legacy forecast no longer uses demo-seed provenance; consider graduating it from baseline: ' + event.id);
    }
    continue;
  }

  if (quality.status === 'legacy-demo') {
    errors.push('new forecast cannot self-classify as legacy-demo: ' + event.id);
  }
  if (demoSeed(event)) {
    errors.push('new forecast cannot use demo-seed as provenance: ' + event.id);
  }
  if (typeof event.forecastConfidence !== 'number' || event.forecastConfidence < 0 || event.forecastConfidence > 1) {
    errors.push('new forecast requires forecastConfidence 0-1: ' + event.id);
  }
  if (!String(event.forecastReasoning || '').trim()) {
    errors.push('new forecast requires forecastReasoning: ' + event.id);
  }
  if (!(event.sources || []).length) {
    errors.push('new forecast requires at least one source: ' + event.id);
  }
}

for (const link of links) {
  const facet = targetFacet(link);
  if (!TARGET_FACETS.has(facet)) errors.push('invalid targetFacet on canonical link ' + link.id + ': ' + facet);
  if (link.relationship === 'caused' && facet !== 'event') {
    errors.push('relationship=caused cannot target lifecycle facet: ' + link.id);
  }
  if (isBackwardInTime(link) && facet === 'event') {
    // Point-event causation cannot arrive from the future.
  } else if (isBackwardInTime(link) && facet !== 'event' && !String(link.evidence || '').trim()) {
    errors.push('backward lifecycle link requires concrete evidence: ' + link.id);
  }
}

const demoLinks = links.filter(demoSeed);
const highConfidenceDemoLinks = demoLinks.filter((link) => Number(link.confidence || 0) >= 0.8);
const backwardLinks = links.filter(isBackwardInTime);
const retroEventLinks = backwardLinks.filter((link) => targetFacet(link) === 'event');
const lifecycleBacklinks = backwardLinks.filter((link) => targetFacet(link) !== 'event');
const highConfidenceDemoLifecycleLinks = lifecycleBacklinks.filter(
  (link) => demoSeed(link) && Number(link.confidence || 0) >= 0.8,
);

const ceilings = baseline.debtCeilings || {};
const debtChecks = [
  ['demoSeedCanonicalLinks', demoLinks.length],
  ['highConfidenceDemoSeedLinks', highConfidenceDemoLinks.length],
  ['retroEventLinks', retroEventLinks.length],
  ['highConfidenceDemoLifecycleLinks', highConfidenceDemoLifecycleLinks.length],
];
for (const [key, value] of debtChecks) {
  const ceiling = Number(ceilings[key]);
  if (!Number.isFinite(ceiling)) errors.push('baseline missing debt ceiling: ' + key);
  else if (value > ceiling) errors.push(key + ' increased: ' + value + ' > baseline ' + ceiling);
}

const globalRetroEvents = retroEventLinks.filter(
  (link) => selected.has(link.fromEvent) && selected.has(link.toEvent) && !suppressed.has(link.id),
);
if (globalRetroEvents.length) {
  for (const link of globalRetroEvents) errors.push('global projection exposes retro point-event edge: ' + link.id);
}

for (const id of baseline.requiredSuppressedGlobalLinkIds || []) {
  if (!suppressed.has(id)) errors.push('known weak global link is no longer suppressed: ' + id);
}

for (const item of view.suppressedCausalLinks || []) {
  if (!links.some((link) => link.id === item.id)) errors.push('suppressed global link does not exist: ' + item.id);
  if (!String(item.reason || '').trim()) errors.push('suppressed global link missing reason: ' + item.id);
}

const rejectedIds = new Set();
for (const item of rejectedLinks || []) {
  if (!item?.id) errors.push('rejected link missing id');
  else if (rejectedIds.has(item.id)) errors.push('duplicate rejected link id: ' + item.id);
  else rejectedIds.add(item.id);
  if (item?.id && links.some((link) => link.id === item.id)) {
    errors.push('rejected link still active in canonical links: ' + item.id);
  }
  if (!String(item?.reason || '').trim()) errors.push('rejected link missing reason: ' + (item?.id || '<missing>'));
  if (!String(item?.rejectionType || '').trim()) errors.push('rejected link missing rejectionType: ' + (item?.id || '<missing>'));
}

const QID_RE = /^Q[1-9]\d*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const wikidataItems = wikidataLabels?.items && typeof wikidataLabels.items === 'object' ? wikidataLabels.items : null;
if (!wikidataItems) {
  errors.push('data/quality/wikidata-labels.json missing items map');
}
const wikidataEvents = events.filter((event) => event.wikidataId !== undefined);
const seenWikidataIds = new Map();
for (const event of wikidataEvents) {
  const qid = event.wikidataId;
  if (typeof qid !== 'string' || !QID_RE.test(qid)) {
    errors.push('event ' + event.id + ' has invalid wikidataId: ' + JSON.stringify(qid));
    continue;
  }
  if (seenWikidataIds.has(qid)) {
    errors.push('duplicate wikidataId ' + qid + ' used by events ' + seenWikidataIds.get(qid) + ' and ' + event.id);
    continue;
  }
  seenWikidataIds.set(qid, event.id);
  if (!wikidataItems) continue;
  const entry = wikidataItems[qid];
  if (!entry) {
    errors.push(
      'event ' + event.id + ' uses unverified wikidataId ' + qid
      + ' (missing from data/quality/wikidata-labels.json; run node scripts/refresh-wikidata-labels.mjs and verify the label/description)'
    );
    continue;
  }
  if (entry.eventId !== event.id) {
    errors.push(
      'wikidataId ' + qid + ' on event ' + event.id
      + ' is registered for different event ' + JSON.stringify(entry.eventId) + ' in data/quality/wikidata-labels.json'
    );
  }
  if (!String(entry.label || '').trim()) {
    errors.push('wikidata-labels.json entry ' + qid + ' (' + event.id + ') missing label');
  }
  if (!DATE_RE.test(String(entry.verifiedAt || ''))) {
    errors.push('wikidata-labels.json entry ' + qid + ' (' + event.id + ') missing YYYY-MM-DD verifiedAt');
  }
  if (!Array.isArray(entry.aliases) || entry.aliases.some((alias) => typeof alias !== 'string')) {
    errors.push('wikidata-labels.json entry ' + qid + ' (' + event.id + ') missing aliases array');
  } else if (!wikidataEntryMatchesEvent(event, entry) && !String(entry.note || '').trim()) {
    const aliasPreview = entry.aliases.slice(0, 4).join(', ');
    errors.push(
      'wikidataId ' + qid + ' on event ' + event.id + ' (' + JSON.stringify(event.title) + ')'
      + ' has no term in common with Wikidata label ' + JSON.stringify(entry.label)
      + (aliasPreview ? ' or aliases [' + aliasPreview + ']' : '')
      + ' — verify the Q-id or add an explicit "note" in data/quality/wikidata-labels.json'
    );
  }
}
if (wikidataItems) {
  for (const [qid, entry] of Object.entries(wikidataItems)) {
    if (!seenWikidataIds.has(qid)) {
      errors.push('stale wikidata-labels.json entry ' + qid + ' (event ' + (entry?.eventId || '<missing>') + ' no longer uses this wikidataId)');
    }
  }
}

console.log('=== canonical-quality ===');
console.log('  events=' + events.length + ' forecasts=' + forecastEvents.length);
console.log('  wikidata links=' + wikidataEvents.length + ' (registry entries=' + (wikidataItems ? Object.keys(wikidataItems).length : 0) + ')');
console.log('  links=' + links.length);
console.log('  demo-seed links=' + demoLinks.length + ' / baseline ' + ceilings.demoSeedCanonicalLinks);
console.log('  high-confidence demo-seed links=' + highConfidenceDemoLinks.length + ' / baseline ' + ceilings.highConfidenceDemoSeedLinks);
console.log('  backward-in-time links=' + backwardLinks.length + ' (lifecycle=' + lifecycleBacklinks.length + ', point-event=' + retroEventLinks.length + ')');
console.log('  retro point-event links=' + retroEventLinks.length + ' / baseline ' + ceilings.retroEventLinks);
console.log('  high-confidence demo lifecycle links=' + highConfidenceDemoLifecycleLinks.length + ' / baseline ' + ceilings.highConfidenceDemoLifecycleLinks);
console.log('  suppressed global links=' + suppressed.size);
console.log('  unsuppressed global retro point-event links=' + globalRetroEvents.length);
console.log('  archived rejected links=' + rejectedLinks.length);

if (warnings.length) {
  console.log('\nWARN:');
  for (const warning of warnings) console.log('  ! ' + warning);
}

if (errors.length) {
  console.error('\nFAIL: ' + errors.length + ' canonical-quality error(s)');
  for (const error of errors) console.error('  x ' + error);
  process.exit(1);
}

console.log('\n✓ Canonical quality gate passed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
