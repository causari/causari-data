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

// Correction fixture: a legacy core event with optional, nested and harness-managed data.
const stored={...event,date:'2026-12-05',title_vi:'Mẫu',description_vi:'Chỉ để kiểm thử.',wikidataId:'Q1',entities:['Fixture'],metrics:{unit:'users',range:{low:1,high:2}},canonicalOrigin:'core',provenance:{publicationDate:'2026-12-05',globalAiIngestId:'earlier',impactRationale:'Earlier'}};
const correction=(mutate=()=>{},old=stored)=>{const p=structuredClone(payload);p.ingestId='fixture-correct';Object.assign(p.items[0],{action:'correct',expectedEventHash:hash(old),event:structuredClone(old)});mutate(p.items[0].event,p.items[0],p);return p};
const storedView={eventIds:[stored.id],presentation:{[stored.id]:{lod:2,lane:'modern-world',tag:'AI'}}};
const correct=(mutate,old=stored)=>plan(correction(mutate,old),[old],storedView,[]);

test('correction that omits or blanks stored data is rejected by name',()=>{
 for(const [mutate,names] of [
  [e=>{delete e.title_vi},['title_vi']],
  [e=>{delete e.title_vi;delete e.description_vi;delete e.wikidataId},['title_vi','description_vi','wikidataId']],
  [e=>{e.title_vi=null},['title_vi']],
  [e=>{e.description_vi=' '},['description_vi']],
  [e=>{e.entities=[]},['entities']],
  [e=>{delete e.metrics.unit},['metrics.unit']],
  [e=>{delete e.metrics.range.high},['metrics.range.high']],
  [e=>{delete e.metrics},['metrics.unit','metrics.range.low','metrics.range.high']],
  [e=>{e.metrics='users'},['metrics.unit']],
  [e=>{delete e.provenance.publicationDate},['provenance.publicationDate']],
  [e=>{delete e.provenance},['provenance.publicationDate']]
 ])assert.throws(()=>correct(mutate),error=>/correction omits stored fields/.test(error.message)&&names.every(n=>error.message.includes(n)),names.join());
});
test('complete correction may change every value and omit only harness-managed fields',()=>{
 const r=correct(e=>{e.title='Corrected';e.title_vi='Đã sửa';e.metrics.range.high=3;delete e.canonicalOrigin;delete e.provenance.globalAiIngestId;delete e.provenance.impactRationale});
 assert.equal(r.events[0].title_vi,'Đã sửa');assert.equal(r.events[0].metrics.range.high,3);
 assert.equal(r.events[0].canonicalOrigin,'core');assert.equal(r.events[0].provenance.globalAiIngestId,'fixture-correct');
});
test('declared removeFields are removed and audited',()=>{
 const r=correct((e,item)=>{delete e.title_vi;delete e.metrics.range.low;item.removeFields=['title_vi','metrics.range.low']});
 assert.ok(!Object.hasOwn(r.events[0],'title_vi'));assert.deepEqual(r.events[0].metrics,{unit:'users',range:{high:2}});
 assert.equal(r.events[0].description_vi,stored.description_vi);
 assert.deepEqual(r.log[0].changes[0].removedFields,['title_vi','metrics.range.low']);
 assert.deepEqual(r.log[0].changes[0].before,stored);
 const whole=correct((e,item)=>{delete e.metrics;item.removeFields=['metrics']});
 assert.ok(!Object.hasOwn(whole.events[0],'metrics'));
 assert.throws(()=>correct((e,item)=>{delete e.title_vi;delete e.description_vi;item.removeFields=['title_vi']}),/omits stored fields: description_vi/);
});
test('removeFields rejects protected, unknown, contradictory and malformed names',()=>{
 for(const name of ['id','title','description','yearNum','yearLabel','precision','domains','impactScore','tags','wikidataId','canonicalOrigin','sources','provenance','provenance.publicationDate','knowledgeLayer','globalVisibility'])
  assert.throws(()=>correct((e,item)=>{item.removeFields=[name]}),/protected field/,name);
 for(const name of ['titel_vi','whyItMatters','metrics.missing','entities.0','constructor','title_vi.length',''])
  assert.throws(()=>correct((e,item)=>{item.removeFields=[name]}),/not in stored event|must list/,name);
 assert.throws(()=>correct((e,item)=>{item.removeFields=['title_vi']}),/still present/);
 assert.throws(()=>correct((e,item)=>{e.title_vi=null;item.removeFields=['title_vi']}),/still present/);
 for(const bad of ['title_vi',{title_vi:true},[1],['title_vi','title_vi']])
  assert.throws(()=>correct((e,item)=>{delete e.title_vi;item.removeFields=bad}),/removeFields must list/);
 const create=structuredClone(payload);create.items[0].removeFields=['title_vi'];
 assert.throws(()=>plan(create,[],view,[]),/not in stored event/);
});
test('stored forecast cannot be corrected into any layer',()=>{
 const forecast={...stored,yearNum:2025,yearLabel:'2025',precision:'year',knowledgeLayer:'forecast'};delete forecast.date;
 for(const layer of ['world','evidence'])assert.throws(()=>correct(e=>{e.knowledgeLayer=layer},forecast),/stored forecast/);
 assert.throws(()=>correct(undefined,forecast),/forecast/);
});
const dated=(precision,yearNum,date,checkedAt='2026-12-06')=>{const p=structuredClone(payload);p.checkedAt=checkedAt;const e=p.items[0].event;Object.assign(e,{precision,yearNum,date});if(date===undefined)delete e.date;return p};
test('events after checkedAt are rejected at their own precision',()=>{
 for(const args of [['day',2026,'2026-12-07'],['day',2027,'2027-01-01'],['month',2027,'2027-01'],['month',2026,'2026-12','2026-11-30'],['month',2026,'2026-12-31'],['year',2027],['year',2080],['year',2027,'2027'],['year',2026,'2026-12-31']])
  assert.throws(()=>plan(dated(...args),[],view,[]),/after checkedAt/,args.join());
 assert.throws(()=>correct(e=>{e.precision='year';e.yearNum=2080;delete e.date},(({date,...rest})=>rest)(stored)),/after checkedAt/);
});
test('events on the checkedAt day, month or year are accepted',()=>{
 for(const args of [['day',2026,'2026-12-06'],['month',2026,'2026-12'],['month',2026,'2026-12-01'],['year',2026],['year',2026,'2026'],['year',-500]])
  assert.equal(plan(dated(...args),[],view,[]).events.length,1,args.join());
});
test('impossible, mismatched or missing dates are rejected at every precision',()=>{
 for(const args of [['month',2025,'2025-13'],['month',2025,'2025-00'],['month',2025,'2024-12'],['month',2025,'2025'],['month',2025,'2025-02-30'],['month',2025],['year',2025,'2024'],['year',2025,'2024-05'],['year',2025,'2025-13'],['year',2025,'soon'],['year',2025,null],['day',2025,'2025-12'],['day',2025,'2024-12-01']])
  assert.throws(()=>plan(dated(...args),[],view,[]),/invalid event date/,args.join());
});
test('replay of an intake accepted under older rules stays a no-op',()=>{
 const p=dated('year',2080,undefined,'2099-01-01');
 assert.equal(plan(p,[],view,[{ingestId:p.ingestId,hash:hash(p)}]),null);
});

test('stored HTTPS sources must be resent verbatim; differing keys are named',()=>{
 const old={...stored,sources:[{...event.sources[0],reliability:.98}]},url=event.sources[0].url;
 for(const [mutate,key] of [[s=>{delete s.reliability},'reliability'],[s=>{s.reliability=null},'reliability'],[s=>{s.reliability=.5},'reliability'],[s=>{s.citation='Rewritten'},'citation'],[s=>{s.type='blog'},'type'],[s=>{s.note='Added'},'note']])
  assert.throws(()=>correct(e=>mutate(e.sources[0]),old),error=>error.message.includes('preserve prior sources')&&error.message.includes('sources['+url+'].'+key),key);
 assert.throws(()=>correct(e=>{e.sources=[{type:'official',citation:'Other',url:'https://example.org/other'}]},old),error=>error.message.includes('preserve prior sources')&&error.message.includes('sources['+url+']'));
});
test('a corrected citation is added beside the stored source',()=>{
 const old={...stored,sources:[{...event.sources[0],reliability:.98}]};
 const r=correct(e=>{e.sources.push({...e.sources[0],citation:'Corrected'})},old);
 assert.deepEqual(r.events[0].sources,[old.sources[0],{...old.sources[0],citation:'Corrected'}]);
});
test('self-declared forecast or scheduled events are rejected on create and correct',()=>{
 const intake=(action,mutate)=>action==='create'?(()=>{const p=structuredClone(payload);mutate(p.items[0].event);return plan(p,[],view,[])})():correct(mutate);
 for(const action of ['create','correct'])for(const layer of ['world','evidence']){
  for(const status of ['scheduled','forecast','planned',null])assert.throws(()=>intake(action,e=>{e.knowledgeLayer=layer;e.status=status}),/status must be completed or live/,[action,layer,status].join());
  for(const [key,value] of [['forecastConfidence',.4],['forecastConfidence',null],['forecastReasoning','Trend'],['forecastQuality',{status:'tracked'}]])
   assert.throws(()=>intake(action,e=>{e.knowledgeLayer=layer;e[key]=value}),error=>error.message.includes('forecast fields')&&error.message.includes(key),[action,layer,key].join());
 }
});
test('completed and live events are still accepted',()=>{
 for(const status of ['completed','live'])assert.equal(correct(e=>{e.status=status}).events[0].status,status);
});
test('correction must keep the stored value type',()=>{
 for(const [mutate,path] of [
  [e=>{e.title_vi={}},'title_vi'],[e=>{e.wikidataId={}},'wikidataId'],[e=>{e.wikidataId=1},'wikidataId'],[e=>{e.description_vi=['x']},'description_vi'],[e=>{e.title_vi=false},'title_vi'],
  [e=>{e.entities='Fixture'},'entities'],[e=>{e.entities={}},'entities'],[e=>{e.entities=[{}]},'entities'],[e=>{e.metrics.unit={}},'metrics.unit'],[e=>{e.metrics.range.low='1'},'metrics.range.low']
 ])assert.throws(()=>correct(mutate),error=>/changes the type of stored fields/.test(error.message)&&error.message.includes(path),path);
 for(const entities of [[''],[null],[' ',null]])assert.throws(()=>correct(e=>{e.entities=entities}),/omits stored fields: entities/);
 const old=structuredClone(stored);delete old.provenance.publicationDate;
 assert.throws(()=>correct(e=>{e.provenance='text'},old),/changes the type of stored fields: provenance/);
 assert.deepEqual(correct(e=>{e.entities=['Fixture','Second']}).events[0].entities,['Fixture','Second']);
});
