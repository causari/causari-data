import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync,renameSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const hash=x=>createHash('sha256').update(JSON.stringify(stable(x))).digest('hex');
const assert=(v,m)=>{if(!v)throw Error(m)};
const str=x=>typeof x==='string'&&x.trim().length>0;
const httpsSource=s=>{try{return str(s?.citation)&&str(s?.type)&&typeof s.url==='string'&&new URL(s.url).protocol==='https:'&&!!new URL(s.url).hostname}catch{return false}};
const exactSource=(a,b)=>hash(a)===hash(b);
const ownsCore=(old,view)=>old.canonicalOrigin==='core'||(!Object.hasOwn(old,'canonicalOrigin')&&!Object.values(view.promotedFromPacks??{}).some(ids=>ids.includes(old.id)));
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export function plan(input,events,view,log){
 assert(input&&typeof input.ingestId==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.ingestId)&&date(input.checkedAt),'invalid intake identity');
 assert(input.sourceReviewComplete===true&&input.dedupReviewed===true,'review required');
 assert(Array.isArray(input.items)&&input.items.length>=1&&input.items.length<=5,'1–5 substantive items required');
 const digest=hash(input),prior=log.find(x=>x.ingestId===input.ingestId);
 if(prior){assert(prior.hash===digest,'ingestId collision');return null}
 events=structuredClone(events);view=structuredClone(view);log=structuredClone(log);
 const seen=new Set(),changes=[];
 for(const item of input.items){
  const e=item.event;assert(e&&typeof e.id==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.id)&&!seen.has(e.id),'invalid or duplicate event id');seen.add(e.id);
  assert(['create','correct'].includes(item.action)&&str(item.reason)&&str(item.impactRationale),'action and rationale required');
  assert(str(e.title)&&str(e.description)&&str(e.yearLabel)&&Number.isFinite(e.yearNum)&&['day','month','year'].includes(e.precision),'invalid event fields');
  assert(e.precision!=='day'||(date(e.date)&&e.yearNum===Number(e.date.slice(0,4))),'invalid event date');
  assert(Array.isArray(e.domains)&&e.domains.length&&e.domains.every(x=>['technology','humanities','systems','science','economy','geopolitics','philosophy','environment','culture','health'].includes(x))&&Array.isArray(e.tags)&&e.tags.every(str),'invalid domains/tags');
  assert(Number.isFinite(e.impactScore)&&e.impactScore>=0&&e.impactScore<=1,'invalid editorial score');
  assert(['world','evidence','forecast'].includes(e.knowledgeLayer)&&['contextual','major','pack-only'].includes(e.globalVisibility),'explicit classification required');
  assert(e.knowledgeLayer!=='forecast','forecast intake not supported in v0.1');
  const i=events.findIndex(x=>x.id===e.id),old=events[i];
  assert(item.action==='create'?i<0:i>=0,'create/correct mismatch');
  if(old){assert(ownsCore(old,view),'pack-owned or ambiguous legacy correction requires pack workflow');assert(item.expectedEventHash===hash(old),'stale correction');}
  const priorSources=old?.sources??[];
  assert(Array.isArray(e.sources)&&e.sources.some(httpsSource)&&e.sources.every(s=>httpsSource(s)||priorSources.some(p=>exactSource(p,s))),'sources required: new sources must have HTTPS URLs');
  if(old){assert(priorSources.every(s=>e.sources.some(t=>httpsSource(s)?s.url===t.url:exactSource(s,t))),'preserve prior sources');}
  if(priorSources.some(s=>!httpsSource(s))){assert(e.sources.some(s=>httpsSource(s)&&!priorSources.some(p=>p.url===s.url)),'legacy correction requires new HTTPS evidence');}
  assert(typeof item.includeInGlobal==='boolean','explicit promotion required');
  assert(!item.includeInGlobal||e.globalVisibility!=='pack-only','cannot promote pack-only');
  assert(!old||!view.eventIds.includes(e.id)||item.includeInGlobal,'demotion requires separate review');
  const next={...e,canonicalOrigin:old?.canonicalOrigin||'core',provenance:{...old?.provenance,...e.provenance,globalAiIngestId:input.ingestId,impactRationale:item.impactRationale}};
  if(i<0)events.push(next);else events[i]=next;
  if(item.includeInGlobal){
   const alreadyProjected=!!old&&view.eventIds.includes(e.id);
   const presentation=item.presentation??(alreadyProjected?view.presentation[e.id]:undefined);
   assert(presentation&&Number.isInteger(presentation.lod)&&presentation.lod>=0&&presentation.lod<=2&&(e.knowledgeLayer!=='evidence'||presentation.lod>0)&&(item.presentation==null&&alreadyProjected||str(presentation.tag)&&str(presentation.lane)),'presentation required');
   if(!alreadyProjected)view.eventIds.push(e.id);
   if(item.presentation!=null)view.presentation[e.id]={...view.presentation[e.id],...item.presentation};
  }
  changes.push({id:e.id,action:item.action,reason:item.reason,before:old||null,afterHash:hash(next)});
 }
 log.push({ingestId:input.ingestId,checkedAt:input.checkedAt,hash:digest,changes});
 return {events,view,log};
}
export {hash};
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const args=process.argv.slice(2),file=args.find(x=>!x.startsWith('--'));assert(file,'intake file required');
 const paths=['data/events.json','data/views/global-canvas.json','data/global-ai-ingest-log.json'];
 const originals=paths.map(p=>readFileSync(join(root,p)));
 const result=plan(JSON.parse(readFileSync(file,'utf8')),...originals.map(b=>JSON.parse(b)));
 if(!result){console.log('Idempotent no-op');process.exit(0)}
 const values=[result.events,result.view,result.log],tmp=mkdtempSync(join(tmpdir(),'global-ai-'));
 try{for(const dir of ['data','packs','scripts','schema'])cpSync(join(root,dir),join(tmp,dir),{recursive:true});
 paths.forEach((p,i)=>writeFileSync(join(tmp,p),JSON.stringify(values[i],null,2)+'\n'));
 for(const script of ['validate-pack.mjs','validate-global-projection.mjs','audit-canonical-quality.mjs','causal-quality.mjs'])execFileSync(process.execPath,[join(tmp,'scripts',script)],{cwd:tmp,stdio:'inherit'});
 if(!args.includes('--dry-run')){
  const lock=join(root,'.global-ai-ingest-lock');
  mkdirSync(lock);
  let started=false;
  try{
   paths.forEach((p,i)=>assert(readFileSync(join(root,p)).equals(originals[i]),'checkout changed during validation'));
   paths.forEach((p,i)=>writeFileSync(join(lock,String(i)),originals[i]));
   started=true;
   paths.forEach((p,i)=>{const staged=join(lock,'next-'+i);writeFileSync(staged,JSON.stringify(values[i],null,2)+'\n');renameSync(staged,join(root,p));});
   started=false;
  }catch(error){
   if(started){paths.forEach((p,i)=>writeFileSync(join(root,p),originals[i]));started=false;}
   throw error;
  }finally{if(!started)rmSync(lock,{recursive:true,force:true});}
 }
 console.log(args.includes('--dry-run')?'Dry-run validated':'Applied; commit all three files together');
 }finally{rmSync(tmp,{recursive:true,force:true})}
}
