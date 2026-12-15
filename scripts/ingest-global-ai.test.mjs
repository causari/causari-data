import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plan,hash} from './ingest-global-ai.mjs';
const event={id:'test-only',title:'Fixture',description:'Synthetic test only.',yearNum:2026,yearLabel:'2026',precision:'day',date:'2026-12-06',domains:['technology'],tags:['test'],impactScore:.6,knowledgeLayer:'world',globalVisibility:'contextual',sources:[{type:'official',citation:'Fixture',url:'https://example.org/fixture'}]};
const payload={ingestId:'fixture-one',checkedAt:'2026-12-06',sourceReviewComplete:true,dedupReviewed:true,items:[{action:'create',reason:'Fixture',impactRationale:'Fixture',event,includeInGlobal:true,presentation:{lod:2,lane:'modern-world',tag:'AI'}}]};
const view={eventIds:[],presentation:{}};
test('create and replay',()=>{const r=plan(payload,[],view,[]);assert.equal(r.events.length,1);assert.deepEqual(r.view.eventIds,['test-only']);assert.equal(plan(payload,r.events,r.view,r.log),null);assert.throws(()=>plan({...payload,checkedAt:'2026-12-07'},r.events,r.view,r.log),/collision/);assert.deepEqual(view.eventIds,[])});
test('correction retains ID and audit',()=>{const r=plan(payload,[],view,[]);const p=structuredClone(payload);p.ingestId='fixture-two';p.items[0].action='correct';p.items[0].expectedEventHash=hash(r.events[0]);p.items[0].event.title='Corrected';const s=plan(p,r.events,r.view,r.log);assert.equal(s.events.length,1);assert.equal(s.events[0].title,'Corrected');assert.equal(s.log[1].changes[0].before.title,'Fixture');p.items[0].expectedEventHash='stale';assert.throws(()=>plan(p,r.events,r.view,r.log),/stale/)});
test('reject missing sources, duplicate and heartbeat',()=>{const p=structuredClone(payload);p.items[0].event.sources=[];assert.throws(()=>plan(p,[],view,[]),/sources/);assert.throws(()=>plan({...payload,items:[...payload.items,...payload.items]},[],view,[]),/duplicate/);assert.throws(()=>plan({...payload,items:[]},[],view,[]),/substantive/)});

test('reject unsafe promotion and unreviewed input',()=>{for(const mutate of [p=>p.sourceReviewComplete=false,p=>p.items[0].event.globalVisibility='pack-only',p=>p.items[0].event.knowledgeLayer='forecast',p=>p.items[0].event.date='2026-02-30']){const p=structuredClone(payload);mutate(p);assert.throws(()=>plan(p,[],view,[]));}});
test('reject overwrite, pack correction and source removal',()=>{const r=plan(payload,[],view,[]);const p=structuredClone(payload);p.ingestId='fixture-three';assert.throws(()=>plan(p,r.events,r.view,r.log),/mismatch/);p.items[0].action='correct';const old={...r.events[0],canonicalOrigin:'pack'};p.items[0].expectedEventHash=hash(old);assert.throws(()=>plan(p,[old],r.view,r.log),/pack-owned/);p.items[0].expectedEventHash=hash(r.events[0]);p.items[0].event.sources=[{type:'official',citation:'Other',url:'https://example.org/other'}];assert.throws(()=>plan(p,r.events,r.view,r.log),/preserve/);});

test('reject unsupported presentation and evidence at overview',()=>{
 for(const lod of [-1,3,4,1.5,undefined]){
  const p=structuredClone(payload);p.items[0].presentation.lod=lod;
  assert.throws(()=>plan(p,[],view,[]),/presentation/);
 }
 const p=structuredClone(payload);p.items[0].event.knowledgeLayer='evidence';p.items[0].presentation.lod=0;
 assert.throws(()=>plan(p,[],view,[]),/presentation/);
 p.items[0].presentation.lod=2;
 assert.equal(plan(p,[],view,[]).view.presentation['test-only'].lod,2);
});

test('legacy core correction retains exact URL-less provenance and existing LOD',()=>{
 const seed={type:'demo-seed',citation:'Legacy baseline',reliability:.95};
 const old={...event,sources:[seed]};
 delete old.knowledgeLayer;delete old.globalVisibility;
 const p=structuredClone(payload);p.items[0].action='correct';p.items[0].expectedEventHash=hash(old);
 p.items[0].event.sources.unshift(seed);delete p.items[0].presentation;
 const legacyView={eventIds:[old.id],presentation:{[old.id]:{lod:1}}};
 const result=plan(p,[old],legacyView,[]);
 assert.equal(result.events[0].canonicalOrigin,'core');
 assert.deepEqual(result.events[0].sources[0],seed);
 assert.deepEqual(result.view,legacyView);
 assert.deepEqual(result.log[0].changes[0].before,old);
 const missing=structuredClone(p);missing.items[0].event.sources.shift();
 assert.throws(()=>plan(missing,[old],legacyView,[]),/preserve prior sources/);
 const altered=structuredClone(p);altered.items[0].event.sources[0].citation='Altered';
 assert.throws(()=>plan(altered,[old],legacyView,[]),/sources required/);
 const noEvidence=structuredClone(p);noEvidence.items[0].event.sources=[seed];
 assert.throws(()=>plan(noEvidence,[old],legacyView,[]),/sources required/);
 const ambiguousView={...legacyView,promotedFromPacks:{'legacy-pack':[old.id]}};
 assert.throws(()=>plan(p,[old],ambiguousView,[]),/ambiguous legacy/);
 const explicit={...old,canonicalOrigin:'ai-career-radar-2026'};
 const pack=structuredClone(p);pack.items[0].expectedEventHash=hash(explicit);
 assert.throws(()=>plan(pack,[explicit],legacyView,[]),/pack-owned/);
 const create=structuredClone(payload);create.items[0].event.sources.unshift(seed);
 assert.throws(()=>plan(create,[],view,[]),/sources required/);
});
