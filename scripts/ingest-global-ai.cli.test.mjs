// CLI integration test in an isolated copy; never modifies checkout data.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync,mkdirSync,readdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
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

// Isolated checkout holding the pinned pre-correction records; removed after the test.
const targets=['data/events.json','data/views/global-canvas.json','data/global-ai-ingest-log.json'];
const sandbox=t=>{
 const dir=mkdtempSync(join(tmpdir(),'global-ai-cli-test-')),work=mkdtempSync(join(tmpdir(),'global-ai-intake-'));
 t.after(()=>[dir,work].forEach(d=>rmSync(d,{recursive:true,force:true})));
 for(const name of ['data','packs','scripts','schema'])cpSync(join(root,name),join(dir,name),{recursive:true});
 const fixture=JSON.parse(readFileSync(join(root,'scripts/fixtures/global-ai-reviewed-2026-12-13.json'),'utf8'));
 const read=i=>JSON.parse(readFileSync(join(dir,targets[i]),'utf8'));
 // Mixed trailing whitespace: a rollback that re-serialises JSON would not match these bytes.
 const write=(i,value)=>writeFileSync(join(dir,targets[i]),JSON.stringify(value,null,2)+'\r\n \n');
 write(0,read(0).map(e=>fixture.before.find(b=>b.id===e.id)??e));write(1,read(1));write(2,read(2));
 const files=()=>readdirSync(dir,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>join(f.parentPath??f.path,f.name)).sort();
 const tree=()=>new Map(files().map(f=>[f,readFileSync(f)]));
 const unchanged=before=>{const now=tree();assert.deepEqual([...now.keys()],[...before.keys()]);for(const [f,b] of now)assert.ok(b.equals(before.get(f)),f+' changed unexpectedly');assert.ok(!existsSync(join(dir,'.global-ai-ingest-lock')),'lock left behind')};
 const intake=(id='transformer')=>({ingestId:'cli-'+id,checkedAt:fixture.asOf,sourceReviewComplete:true,dedupReviewed:true,items:[{action:'correct',reason:'Isolated fixture',impactRationale:'Retain existing editorial score',event:structuredClone(fixture.corrections.find(e=>e.id===id)),expectedEventHash:hash(read(0).find(e=>e.id===id)),includeInGlobal:true}]});
 const run=(input,args=['--dry-run'],node=[])=>{const file=join(work,'intake.json');writeFileSync(file,JSON.stringify(input));return spawnSync(process.execPath,[...node,join(dir,'scripts/ingest-global-ai.mjs'),file,...args],{cwd:dir,encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024})};
 const rejects=(r,pattern)=>{assert.notEqual(r.status,0,'expected rejection\n'+r.stdout);assert.match(r.stderr,pattern)};
 return {dir,work,read,write,tree,unchanged,intake,run,rejects};
};

test('CLI rejects unknown flags and stray arguments without writing',t=>{
 const s=sandbox(t),before=s.tree();
 for(const args of [['--dryrun'],['--dry-run=true'],['-n'],['--dry-run','--force'],['dry-run'],['\u2014dry-run']]){s.rejects(s.run(s.intake(),args),/usage:/);s.unchanged(before)}
});

test('CLI rejects omitted fields and forecast relabelling on real records',t=>{
 const s=sandbox(t),before=s.tree();
 const omitted=s.intake('chatgpt');delete omitted.items[0].event.wikidataId;
 s.rejects(s.run(omitted,[]),/omits stored fields: wikidataId/);s.unchanged(before);
 const mar=s.read(0).find(e=>e.id==='mar');assert.equal(mar.knowledgeLayer,'forecast','Need a stored forecast fixture');
 const relabelled=s.intake();
 relabelled.items[0]={...relabelled.items[0],expectedEventHash:hash(mar),includeInGlobal:s.read(1).eventIds.includes('mar'),event:{...mar,knowledgeLayer:'world',globalVisibility:'contextual',precision:'year',sources:[...mar.sources,{type:'official',citation:'Fixture',url:'https://example.org/mars'}]}};
 s.rejects(s.run(relabelled,[]),/after checkedAt/);s.unchanged(before);
 // Backdating the same forecast must not get around the stored-layer guard.
 Object.assign(relabelled.items[0].event,{yearNum:2025,yearLabel:'2025'});
 s.rejects(s.run(relabelled,[]),/stored forecast/);s.unchanged(before);
});

test('CLI bounds checkedAt by today plus one timezone day; replay stays a no-op',t=>{
 const s=sandbox(t),before=s.tree(),utc=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
 const at=n=>{let day,r;do{day=utc(0);r=s.run({...s.intake(),checkedAt:utc(n)})}while(day!==utc(0));return r};
 const tomorrow=at(1);assert.equal(tomorrow.status,0,tomorrow.stderr);
 for(const n of [2,400]){s.rejects(at(n),/checkedAt is in the future/);s.unchanged(before)}
 const old={...s.intake(),checkedAt:utc(400)};
 s.write(2,[...s.read(2),{ingestId:old.ingestId,checkedAt:old.checkedAt,hash:hash(old),changes:[]}]);
 const logged=s.tree(),replay=s.run(old,[]);assert.equal(replay.status,0,replay.stderr);assert.match(replay.stdout,/Idempotent no-op/);s.unchanged(logged);
});

test('failed second or third write restores all three files byte for byte',t=>{
 const s=sandbox(t),before=s.tree(),preload=join(s.work,'fail-write.mjs');
 // Fail one real fs call in the child, after recording how many targets already changed.
 for(const op of ['writeFileSync','renameSync'])for(const nth of [1,2]){
  writeFileSync(preload,`import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';
const real=fs.${op},targets=${JSON.stringify(targets.map(p=>join(s.dir,p)))},originals=targets.map(p=>fs.readFileSync(p));
fs.${op}=(path,...rest)=>{if(String(path).endsWith('next-${nth}')){console.error('INJECTED after '+targets.filter((p,i)=>!fs.readFileSync(p).equals(originals[i])).length+' replaced');throw Error('injected ${op}')}return real(path,...rest)};syncBuiltinESMExports();`);
  const r=s.run(s.intake(),[],['--import',pathToFileURL(preload).href]);
  s.rejects(r,new RegExp('injected '+op));assert.match(r.stderr,new RegExp('INJECTED after '+nth+' replaced'));s.unchanged(before);
 }
 const retry=s.run(s.intake(),[]);assert.equal(retry.status,0,retry.stderr);assert.match(retry.stdout,/Applied/);
});

test('validator failure leaves the whole checkout byte-identical',t=>{
 const s=sandbox(t),before=s.tree(),input=s.intake();
 // Moving Transformer after its own successors passes intake rules but creates retro-causal links.
 Object.assign(input.items[0].event,{yearNum:2026,date:'2026-01-01',yearLabel:'2026-01-01',dateLabel:'2026-01-01'});
 const r=s.run(input,[]);s.rejects(r,/canonical-quality error/);assert.doesNotMatch(r.stdout,/Applied/);s.unchanged(before);
});

test('CLI rejects a stripped source key and a renamed forecast copy on real records',t=>{
 const s=sandbox(t),before=s.tree(),events=s.read(0),view=s.read(1),promoted=Object.values(view.promotedFromPacks??{}).flat();
 const real=events.find(e=>e.canonicalOrigin==='core'&&e.knowledgeLayer==='world'&&!promoted.includes(e.id)&&e.sources?.some(x=>x.url?.startsWith('https://')&&x.reliability!==undefined));
 assert.ok(real,'Need a core record with a rated HTTPS source');
 const input=s.intake(),event=structuredClone(real);delete event.sources.find(x=>x.url&&x.reliability!==undefined).reliability;
 Object.assign(input.items[0],{event,expectedEventHash:hash(real),includeInGlobal:view.eventIds.includes(real.id)});
 s.rejects(s.run(input,[]),/preserve prior sources.*\.reliability/);s.unchanged(before);
 const copy=s.intake(),mar=events.find(e=>e.id==='mar');
 copy.items=[{action:'create',reason:'Isolated fixture',impactRationale:'Isolated fixture',includeInGlobal:false,event:{...mar,id:'mars-copy',yearNum:2026,yearLabel:'2026',precision:'year',knowledgeLayer:'world',globalVisibility:'contextual',sources:[{type:'official',citation:'Fixture',url:'https://example.org/mars'}]}}];
 s.rejects(s.run(copy,[]),/forecast fields/);s.unchanged(before);
});

test('failed rollback still restores the other files and reports both errors with the backup',t=>{
 for(const victim of [0,1]){
  const s=sandbox(t),files=targets.map(p=>join(s.dir,p)),before=files.map(p=>readFileSync(p)),lock=join(s.dir,'.global-ai-ingest-lock'),preload=join(s.work,'fail-restore.mjs');
  // Third rename fails after two files were replaced; then restoring one of them fails too.
  writeFileSync(preload,`import fs from 'node:fs';import {basename} from 'node:path';import {syncBuiltinESMExports} from 'node:module';
const rename=fs.renameSync,write=fs.writeFileSync;let failing=false;
fs.renameSync=(from,to)=>{if(String(from).endsWith('next-2')){failing=true;throw Error('injected apply')}return rename(from,to)};
fs.writeFileSync=(path,...rest)=>{if(failing&&basename(String(path))===${JSON.stringify(targets[victim].split('/').at(-1))})throw Error('injected restore');return write(path,...rest)};syncBuiltinESMExports();`);
  const r=s.run(s.intake(),[],['--import',pathToFileURL(preload).href]);
  s.rejects(r,/injected apply/);assert.match(r.stderr,/injected restore/);
  assert.ok(r.stderr.includes(targets[victim])&&r.stderr.includes('.global-ai-ingest-lock'),r.stderr);
  files.forEach((p,i)=>assert.equal(readFileSync(p).equals(before[i]),i!==victim,targets[i]));
  before.forEach((b,i)=>assert.ok(readFileSync(join(lock,String(i))).equals(b),'backup '+i));
  // The kept lock blocks another apply until someone recovers the checkout.
  writeFileSync(files[victim],before[victim]);s.rejects(s.run(s.intake(),[]),/EEXIST/);
 }
});
