#!/usr/bin/env node
// GT-01: deterministic projection audit; no mutations, no synthetic impact score.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=join(dirname(fileURLToPath(import.meta.url)), '..');
const read=(path,ref)=>JSON.parse(ref?execFileSync('git',['show',ref+':'+path],{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024}):readFileSync(join(root,path),'utf8'));
const tally=(rows,key)=>Object.fromEntries(Object.entries(rows.reduce((m,e)=>{const k=key(e);m[k]=(m[k]||0)+1;return m;},Object.create(null))).sort(([a],[b])=>a.localeCompare(b)));
const eras=[['pre-1900',y=>y<1900],['1900-1999',y=>y>=1900&&y<2000],['2000-2019',y=>y>=2000&&y<2020],['2020+',y=>y>=2020]];
const url=s=>typeof s?.url==='string'&&/^https?:\/\/[^\s]+$/i.test(s.url);
const sources=e=>Array.isArray(e.sources)?e.sources:[];
export function audit(events,links,view){
  const byId=new Map(events.map(e=>[e.id,e]));
  const rows=view.eventIds.map(id=>{
    if(!byId.has(id))throw Error('Missing projected event '+id);
    return {...byId.get(id),lod:view.presentation?.[id]?.lod};
  });
  const world=rows.filter(e=>(e.knowledgeLayer??'world')==='world');
  const metrics=a=>({total:a.length,technology:a.filter(e=>e.domains?.includes('technology')).length,
    primaryDomains:tally(a,e=>e.domains?.[0]??'missing'),lod:tally(a,e=>e.lod??'missing'),
    layers:tally(a,e=>e.knowledgeLayer??'legacy')});
  const debt={
    missingLayer:rows.filter(e=>!e.knowledgeLayer),
    missingSource:rows.filter(e=>!sources(e).length),
    noSourceUrl:rows.filter(e=>!sources(e).some(url)),
    demoOnly:rows.filter(e=>sources(e).length&&sources(e).every(s=>s.type==='demo-seed')),
    evidenceAtOverview:rows.filter(e=>e.knowledgeLayer==='evidence'&&e.lod===0),
    invalidLod:rows.filter(e=>!Number.isInteger(e.lod)||e.lod<0||e.lod>2)
  };
  return {version:1,canonical:{events:events.length,links:links.length},
    projection:metrics(rows),world:metrics(world),
    worldEras:Object.fromEntries(eras.map(([k,f])=>[k,metrics(world.filter(e=>f(e.yearNum)))])),
    evidence:metrics(rows.filter(e=>e.knowledgeLayer==='evidence')),
    forecast:metrics(rows.filter(e=>e.knowledgeLayer==='forecast')),
    debt:Object.fromEntries(Object.entries(debt).map(([k,a])=>[k,a.map(e=>e.id).sort()])),
    projectedIds:rows.map(e=>e.id).sort(),
    canonicalIds:events.map(e=>e.id).sort()};
}
export function compare(before,after){
  const newDebt={},resolvedDebt={};
  for(const [k,ids] of Object.entries(after.debt)){
    const old=new Set(before.debt[k]??[]);
    const next=new Set(ids);
    newDebt[k]=ids.filter(id=>!old.has(id));
    resolvedDebt[k]=[...old].filter(id=>!next.has(id));
  }
  return {newDebt,resolvedDebt,addedProjection:after.projectedIds.filter(id=>!before.projectedIds.includes(id)),
    removedProjection:before.projectedIds.filter(id=>!after.projectedIds.includes(id)),
    removedCanonical:before.canonicalIds.filter(id=>!after.canonicalIds.includes(id))};
}
function selfTest(){
  const a={id:'a',yearNum:2000,domains:['technology'],sources:[{type:'demo-seed'}]};
  const b={id:'b',yearNum:2026,domains:['economy'],knowledgeLayer:'evidence',sources:[{url:'https://example.org'}]};
  const c={id:'c',yearNum:2030,domains:['science'],knowledgeLayer:'forecast',sources:[]};
  const view={eventIds:['a','b','c'],presentation:{a:{lod:1},b:{lod:0},c:{lod:0}}};
  const before=audit([a,b,c],[],view);
  assert.equal(before.worldEras['2000-2019'].technology,1);
  assert.equal(before.world.total,1);
  assert.equal(before.forecast.total,1);
  assert.deepEqual(before.debt.evidenceAtOverview,['b']);
  assert.deepEqual(before.debt.demoOnly,['a']);
  const after=audit([{...a,knowledgeLayer:'world',sources:[{url:'https://example.org'}]},b,c],[],{...view,presentation:{...view.presentation,b:{lod:2}}});
  assert.deepEqual(compare(before,after).resolvedDebt.evidenceAtOverview,['b']);
  assert.deepEqual(compare(before,after).resolvedDebt.demoOnly,['a']);
  assert.deepEqual(compare(after,before).newDebt.demoOnly,['a']);
  // A previously supported LOD must not silently graduate to an unsupported level.
  for(const lod of [3,4,-1,1.5,undefined]){
    const changed=audit([a,b,c],[],{...view,presentation:{...view.presentation,a:{lod}}});
    assert.deepEqual(compare(before,changed).newDebt.invalidLod,['a']);
  }
  for(const lod of [0,1,2]){
    const changed=audit([a,b,c],[],{...view,presentation:{...view.presentation,a:{lod}}});
    assert.deepEqual(changed.debt.invalidLod,[]);
  }
  assert.throws(()=>audit([],[],view),/Missing projected/);
  console.log('GT-01 self-test passed');
}
const load=ref=>audit(read('data/events.json',ref),read('data/links.json',ref),read('data/views/global-canvas.json',ref));
if(process.argv.includes('--self-test'))selfTest();
else {
  const i=process.argv.indexOf('--base');
  const report=load();
  const comparison=i>=0?compare(load(process.argv[i+1]),report):null;
  console.log(JSON.stringify({report,comparison},null,2));
  if(comparison&&(Object.values(comparison.newDebt).some(a=>a.length)||comparison.removedCanonical.length))process.exitCode=1;
}
