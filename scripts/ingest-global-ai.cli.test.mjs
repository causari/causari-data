// CLI integration test in an isolated copy; never modifies checkout data.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {hash} from './ingest-global-ai.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
test('CLI dry-run, contention, apply, replay and rejected collision',()=>{
 const dir=mkdtempSync(join(tmpdir(),'global-ai-cli-test-'));
 const paths=['data/events.json','data/views/global-canvas.json','data/global-ai-ingest-log.json'];
 const snapshot=()=>paths.map(p=>readFileSync(join(dir,p)));
 const unchanged=before=>snapshot().forEach((b,i)=>assert.ok(b.equals(before[i]),paths[i]+' changed unexpectedly'));
 try{
  for(const name of ['data','packs','scripts','schema'])cpSync(join(root,name),join(dir,name),{recursive:true});
  const before=snapshot(),[events,view]=before.map(b=>JSON.parse(b));
  const promoted=new Set(Object.values(view.promotedFromPacks??{}).flat());
  const event=events.find(e=>e.canonicalOrigin==='core'&&e.knowledgeLayer==='world'&&e.precision==='day'&&e.sources?.every(s=>s.url?.startsWith('https://')&&s.citation&&s.type)&&e.sources.length&&view.eventIds.includes(e.id)&&!promoted.has(e.id)&&view.presentation[e.id]?.tag&&view.presentation[e.id]?.lane);
  assert.ok(event,'Need a sourced, projected core event as correction fixture');
  const input={ingestId:'ci-cli-fixture',checkedAt:event.date,sourceReviewComplete:true,dedupReviewed:true,items:[{action:'correct',reason:'Isolated CI fixture; no factual edit',impactRationale:'Retain existing editorial score',event,expectedEventHash:hash(event),includeInGlobal:true,presentation:view.presentation[event.id]}]};
  const file=join(dir,'intake.json');
  const save=()=>writeFileSync(file,JSON.stringify(input));
  const run=(...args)=>spawnSync(process.execPath,[join(dir,'scripts/ingest-global-ai.mjs'),file,...args],{cwd:dir,encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024});
  const success=r=>assert.equal(r.status,0,r.error?.message||r.stdout+'\n'+r.stderr);
  save();success(run('--dry-run'));unchanged(before);
  mkdirSync(join(dir,'.global-ai-ingest-lock'));
  const blocked=run();assert.notEqual(blocked.status,0);assert.match(blocked.stderr,/EEXIST/);unchanged(before);
  rmSync(join(dir,'.global-ai-ingest-lock'),{recursive:true});
  success(run());
  const applied=snapshot();
  const next=JSON.parse(applied[0]),nextView=JSON.parse(applied[1]),log=JSON.parse(applied[2]);
  assert.equal(next.length,events.length);assert.deepEqual(nextView.eventIds,view.eventIds);
  assert.equal(next.find(e=>e.id===event.id).provenance.globalAiIngestId,input.ingestId);
  assert.equal(log.at(-1).changes[0].afterHash,hash(next.find(e=>e.id===event.id)));
  const replay=run();success(replay);assert.match(replay.stdout,/Idempotent no-op/);unchanged(applied);
  input.items[0].reason='Different payload with same identity';save();
  const collision=run();assert.notEqual(collision.status,0);assert.match(collision.stderr,/ingestId collision/);unchanged(applied);
  // Real legacy record in an isolated checkout; no production data is modified.
  const current=next.find(e=>e.id==='chatgpt');
  assert.ok(current,'Need ChatGPT canonical record');
  // Reconstruct the legacy shape locally so CI remains valid after real correction.
  const legacy={...current,sources:current.sources.filter(s=>!s.url)};
  delete legacy.canonicalOrigin;
  if(!legacy.sources.length)legacy.sources=[{type:'demo-seed',citation:'Isolated legacy fixture'}];
  next[next.findIndex(e=>e.id==='chatgpt')]=legacy;
  writeFileSync(join(dir,paths[0]),JSON.stringify(next,null,2)+'\n');
  const legacyBefore=snapshot();
  const corrected={...legacy,knowledgeLayer:'world',globalVisibility:'major',sources:[...legacy.sources,{type:'official',citation:'OpenAI, Introducing ChatGPT, 30 November 2022',url:'https://openai.com/index/chatgpt/'}]};
  input.ingestId='ci-cli-legacy-fixture';input.checkedAt='2026-12-13';
  input.items=[{action:'correct',reason:'Isolated legacy correction fixture',impactRationale:'Retain existing editorial score',event:corrected,expectedEventHash:hash(legacy),includeInGlobal:true}];
  save();success(run('--dry-run'));unchanged(legacyBefore);success(run());
  const final=snapshot(),[finalEvents,finalView,finalLog]=final.map(b=>JSON.parse(b));
  assert.equal(finalEvents.length,events.length);
  assert.equal(finalEvents.find(e=>e.id==='chatgpt').canonicalOrigin,'core');
  assert.deepEqual(finalView.presentation.chatgpt,nextView.presentation.chatgpt);
  assert.deepEqual(finalLog.at(-1).changes[0].before,legacy);
  success(run());unchanged(final);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('reviewed real four-item batch: historical corrections plus two new announcements',()=>{
 const dir=mkdtempSync(join(tmpdir(),'global-ai-reviewed-batch-'));
 const paths=['data/events.json','data/views/global-canvas.json','data/global-ai-ingest-log.json','data/links.json'];
 const snapshot=()=>paths.map(p=>readFileSync(join(dir,p)));
 const unchanged=before=>snapshot().forEach((b,i)=>assert.ok(b.equals(before[i]),paths[i]+' changed unexpectedly'));
 try{
  for(const name of ['data','packs','scripts','schema'])cpSync(join(root,name),join(dir,name),{recursive:true});
  const fixture=JSON.parse(readFileSync(join(root,'scripts/fixtures/global-ai-reviewed-2026-12-13.json'),'utf8'));
  const original=snapshot(),[events,view,log]=original.map(b=>JSON.parse(b));
  // Replay a pinned pre-correction fixture even after the real data lands.
  const newIds=new Set(fixture.creations.map(e=>e.id));
  const startEvents=events.filter(e=>!newIds.has(e.id)).map(e=>fixture.before.find(b=>b.id===e.id)??e);
  const startView={...view,eventIds:view.eventIds.filter(id=>!newIds.has(id)),presentation:Object.fromEntries(Object.entries(view.presentation).filter(([id])=>!newIds.has(id)))};
  const intakeId='reviewed-batch-2026-12-13-ci';
  const startLog=log.filter(e=>e.ingestId!==intakeId);
  [startEvents,startView,startLog].forEach((v,i)=>writeFileSync(join(dir,paths[i]),JSON.stringify(v,null,2)+'\n'));
  const payload={ingestId:intakeId,checkedAt:fixture.asOf,sourceReviewComplete:true,dedupReviewed:true,items:[
   ...fixture.corrections.map(e=>({action:'correct',event:e,expectedEventHash:hash(fixture.before.find(b=>b.id===e.id)),includeInGlobal:true,reason:'Primary-source correction to date and description',impactRationale:'Retain existing editorial score'})),
   ...fixture.creations.map(e=>({action:'create',event:e,includeInGlobal:true,presentation:{lod:2,lane:'modern-world',tag:'AI'},reason:'Primary-source announcement or evidence update',impactRationale:e.provenance.impactRationale}))
  ]};
  const file=join(dir,'reviewed-intake.json');writeFileSync(file,JSON.stringify(payload));
  const run=(...args)=>{const r=spawnSync(process.execPath,[join(dir,'scripts/ingest-global-ai.mjs'),file,...args],{cwd:dir,encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024});assert.equal(r.status,0,r.error?.message||r.stdout+'\n'+r.stderr);return r.stdout};
  const baseline=snapshot();assert.match(run('--dry-run'),/Dry-run validated/);unchanged(baseline);
  run();const after=snapshot(),[next,nextView,nextLog]=after.map(b=>JSON.parse(b));
  assert.equal(next.length,startEvents.length+2);assert.equal(nextView.eventIds.length,startView.eventIds.length+2);
  assert.ok(after[3].equals(baseline[3]),'causal links changed');
  for(const e of fixture.corrections){const old=fixture.before.find(b=>b.id===e.id),updated=next.find(x=>x.id===e.id);assert.equal(updated.date,e.date);assert.equal(updated.impactScore,old.impactScore);assert.deepEqual(nextView.presentation[e.id],startView.presentation[e.id]);assert.deepEqual(nextLog.at(-1).changes.find(c=>c.id===e.id).before,old)}
  assert.equal(nextLog.at(-1).changes.length,4);assert.match(run(),/Idempotent no-op/);unchanged(after);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
