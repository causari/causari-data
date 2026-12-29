#!/usr/bin/env node
// Validate that every key used in canonical data files is documented in SCHEMA.md,
// and that data/stats.json counts stay in sync while the file exists.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function parseSchemaTables(markdown) {
  const sections = new Map();
  let current = null;
  let inSubsection = false;
  for (const rawLine of markdown.split(/\r?\n/)) {
    const heading = rawLine.match(/^##\s+(.+)$/);
    if (heading) {
      current = heading[1].trim();
      inSubsection = false;
      if (!sections.has(current)) sections.set(current, new Set());
      continue;
    }
    if (/^###\s+/.test(rawLine)) {
      inSubsection = true;
      continue;
    }
    if (!current || inSubsection) continue;
    const row = rawLine.match(/^\|\s*`([^`]+)`\s*\|/);
    if (row) sections.get(current).add(row[1].trim());
  }
  return sections;
}

function collectKeys(items) {
  const keys = new Set();
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    for (const key of Object.keys(item)) keys.add(key);
  }
  return [...keys].sort();
}

export function validateSchemaDocs(root) {
  const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
  const schemaText = readFileSync(join(root, 'SCHEMA.md'), 'utf8');
  const events = readJson('data/events.json');
  const links = readJson('data/links.json');
  const insights = readJson('data/insights.json');

  const tables = parseSchemaTables(schemaText);
  const errors = [];

  const checkSection = (sectionName, dataLabel, keys) => {
    const documented = tables.get(sectionName);
    if (!documented || documented.size === 0) {
      errors.push(`SCHEMA.md missing table section "## ${sectionName}"`);
      return;
    }
    for (const key of keys) {
      if (!documented.has(key)) {
        errors.push(`SCHEMA.md section "## ${sectionName}" is missing field "${key}" used in ${dataLabel}`);
      }
    }
  };

  const eventKeys = collectKeys(events);
  const linkKeys = collectKeys(links);
  const insightKeys = collectKeys(insights);
  const sourceKeys = collectKeys([
    ...events.flatMap((event) => (Array.isArray(event.sources) ? event.sources : [])),
    ...links.flatMap((link) => (Array.isArray(link.sources) ? link.sources : [])),
  ]);

  checkSection('CKGEvent', 'data/events.json', eventKeys);
  checkSection('CausalLink', 'data/links.json', linkKeys);
  checkSection('Insight', 'data/insights.json', insightKeys);
  checkSection('Source', 'sources[] in data/events.json and data/links.json', sourceKeys);

  const statsPath = join(root, 'data', 'stats.json');
  let statsChecked = false;
  if (existsSync(statsPath)) {
    statsChecked = true;
    const stats = readJson('data/stats.json');
    const expected = [
      ['events', events.length],
      ['causalLinks', links.length],
      ['insights', insights.length],
    ];
    for (const [field, actual] of expected) {
      if (stats[field] !== actual) {
        errors.push(`data/stats.json "${field}" is ${JSON.stringify(stats[field])}, expected ${actual}`);
      }
    }
  }

  return {
    errors,
    summary: {
      eventKeys: eventKeys.length,
      linkKeys: linkKeys.length,
      insightKeys: insightKeys.length,
      sourceKeys: sourceKeys.length,
      events: events.length,
      links: links.length,
      insights: insights.length,
      statsChecked,
    },
  };
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { errors, summary } = validateSchemaDocs(root);

  console.log('=== schema-docs ===');
  console.log(
    `  documented keys checked: events=${summary.eventKeys}, links=${summary.linkKeys}, insights=${summary.insightKeys}, sources=${summary.sourceKeys}`,
  );
  if (summary.statsChecked) {
    console.log(
      `  data/stats.json counts: events=${summary.events}, causalLinks=${summary.links}, insights=${summary.insights}`,
    );
  }

  if (errors.length) {
    console.error(`\nFAIL: ${errors.length} schema/stats error(s)`);
    for (const error of errors) console.error(`  x ${error}`);
    process.exit(1);
  }

  console.log('\n✓ Schema docs and stats.json check passed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
