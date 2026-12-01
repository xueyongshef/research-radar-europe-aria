import type { Award, Detail, Filters, Outcome, SearchResult } from './research';
import { plain, RequestError } from './gtr';
type Item = Record<string, any>;
const ENDPOINT = 'https://cordis.europa.eu/search/en';
const cache = new Map<string, {time:number; data:Item}>();
export const list = <T>(v:T | T[] | undefined | null):T[] => v == null ? [] : Array.isArray(v) ? v : [v];
const attr = (v:Item, name:string) => String(v?.attributes?.[name] ?? v?.['@attributes']?.[name] ?? '');
function categories(p: Item): Item[] {
  const values = p.relations?.categories;
  return Array.isArray(values) ? values : list<Item>(values?.category);
}
function associations(p: Item, type: string): Item[] {
  const values = p.relations?.associations;
  return Array.isArray(values) ? values.filter((item: Item) => item.contenttype === type) : list<Item>(values?.[type]);
}
function number(v:unknown) { if(v===undefined || v===null || v==='')return null;const n=Number(v);return Number.isFinite(n)&&n>=0?n:null; }
export function validEuId(id:unknown):id is string { return typeof id==='string' && /^eu-\d{5,9}$/.test(id); }
function hits(data: Item): Item[] {
  if (Array.isArray(data.content?.hits)) return data.content.hits.map((hit: Item) => hit.source).filter(Boolean);
  return list<Item>(data.hits?.hit).map(hit => hit.project).filter(Boolean);
}
function total(data: Item): number {
  const n = number(data.content?.header?.total ?? data.result?.header?.totalHits);
  if (n === null || !Number.isSafeInteger(n)) throw new RequestError('CORDIS 未返回有效项目计数，请稍后重试。', 502);
  return n;
}
function params(q:string, size=20, page=1, sort='startDate:decreasing') { return new URLSearchParams({q,format:'json',num:String(size),p:String(page),srt:sort}); }
async function get(p:URLSearchParams):Promise<Item> {
  const key=p.toString(),found=cache.get(key);if(found&&Date.now()-found.time<600_000)return found.data;
  let r:Response;try{r=await fetch(ENDPOINT+'?'+key,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(25000)})}catch{throw new RequestError('欧盟 CORDIS 暂时无法连接，请稍后重试。',502)}
  if(!r.ok)throw new RequestError('CORDIS 返回 '+r.status+'，请稍后重试。',502);
  let data:Item;try{data=await r.json() as Item}catch{throw new RequestError('CORDIS 暂未返回 JSON 数据，请稍后重试。',502)}
  total(data);
  if(cache.size>=400)cache.delete(cache.keys().next().value!);cache.set(key,{time:Date.now(),data});return data;
}
export function normalizeEu(p:Item):Award {
  const orgs=associations(p,'organization'),coordinator=orgs.find(o=>attr(o,'type')==='coordinator');
  const programmes=associations(p,'programme');
  const framework=programmes.find(v=>v.frameworkProgramme)?.frameworkProgramme || '';
  const scheme=categories(p).find(v=>attr(v,'classification')==='projectFundingSchemeCategory');
  return {id:'eu-'+p.id, fundingSource:'eu', currency:'EUR',title:plain(p.title),reference:String(p.id),acronym:plain(p.acronym),programme:plain(framework),
    organisation:plain(coordinator?.legalName),coordinatorId:coordinator?.id?String(coordinator.id):null,country:plain(coordinator?.address?.country),
    investigator:'个人负责人未公开',investigatorId:null,investigatorUrl:null,participantRole:'',category:plain(scheme?.code)||'EU project',
    status:plain(p.status),amount:number(p.ecMaxContribution),start:plain(p.startDate).slice(0,10),end:plain(p.endDate).slice(0,10),url:'https://cordis.europa.eu/project/id/'+encodeURIComponent(p.id)};
}
export function buildQuery(f:Filters, from=f.from, to=f.to, baseline=false) {
  const parts=["contenttype='project'",'language=en',`startDate>=${from}-01-01`,`startDate<=${to}-12-31`];
  // Quote words as literals so free text cannot alter the source/type/date filters.
  if(!baseline&&f.query){const words=f.query.replace(/[\u0000-\u001f]/g,' ').split(/\s+/).filter(Boolean).map(w=>"'"+w.replace(/['"\\]/g,'')+"'");if(words.length)parts.push(...words)}
  if(f.programme)parts.push(`relations/associations/programme/code='${f.programme}'`);
  if(f.category)parts.push(`/project/relations/categories/projectFundingSchemeCategory/code='${f.category}'`);
  if(f.status)parts.push(`/project/status='${f.status}'`);
  if(!baseline&&f.organisation)parts.push(`/project/relations/associations/coordinator/organization/id='${f.organisation}'`);
  if(!baseline&&f.institution){const name=f.institution.replace(/[\u0000-\u001f'"\\]/g,' ').trim();parts.push(`(organization/legalName='${name}' OR organization/shortName='${name}')`)}
  return parts.join(' AND ');
}
async function mapLimit<T,R>(items:T[],fn:(v:T)=>Promise<R>,limit=4):Promise<R[]> {
  const out:R[]=new Array(items.length);let next=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;out[i]=await fn(items[i])}}));return out;
}
export async function searchEu(f:Filters):Promise<SearchResult> {
  const sort=({newest:'startDate:decreasing',oldest:'startDate:increasing',value:'/project/ecMaxContribution:decreasing',relevance:'Relevance:decreasing'} as Record<string,string>)[f.sort];
  const p=params(buildQuery(f),20,f.page,sort),data=await get(p),projects=hits(data),count=total(data);
  if(count>0&&!projects.length&&f.page===1)throw new RequestError('CORDIS 项目结构已变化，需要更新连接。',502);
  const years=Array.from({length:f.to-f.from+1},(_,i)=>f.from+i);
  const tasks=years.flatMap(year=>[{year,baseline:false},...(f.query||f.organisation||f.institution?[{year,baseline:true}]:[])]);
  const counts=await mapLimit(tasks,async t=>({...t,count:total(await get(params(buildQuery(f,t.year,t.year,t.baseline),1)))}));
  const series=years.map(year=>{const n=counts.find(c=>c.year===year&&!c.baseline)!.count;const base=counts.find(c=>c.year===year&&c.baseline)?.count??n;return {year,count:n,baseline:base,share:base?n/base*100:null,partial:year>=new Date().getUTCFullYear()}});
  // Each year is queried across the full search corpus, independently of pagination.
  const updates=projects.map(v=>plain(v.contentUpdateDate)).filter(Boolean).sort();
  return {awards:projects.map(normalizeEu),total:count,page:f.page,pages:Math.min(500,Math.ceil(count/20)),filters:f,series,refresh:updates.at(-1)?.slice(0,10)||'',researcher:null,source:ENDPOINT+'?'+p,fetchedAt:new Date().toISOString()};
}
function outcome(p:Item, projectId:string):Outcome {
  const collection=categories(p).find(c=>attr(c,'classification')==='collection');
  const doi=plain(p.identifiers?.doi);const doiUrl=/^10\.\d{4,9}\/\S+$/.test(doi)?'https://doi.org/'+encodeURI(doi):'';
  return {title:plain(p.title),type:plain(collection?.title)||plain(collection?.code)||'成果记录',description:plain(p.teaser),
    url:doiUrl||'https://cordis.europa.eu/project/id/'+projectId+'/results',date:plain(p.contentUpdateDate).slice(0,10),detail:JSON.stringify({details:p.details||{},identifiers:p.identifiers||{},rcn:p.rcn||'',note:'日期为 CORDIS 记录更新日，未读取论文全文。'}).slice(0,3200)};
}
export async function detailEu(id:string):Promise<Detail> {
  if(!validEuId(id))throw new RequestError('欧盟项目编号无效。');const raw=id.slice(3);
  const d=await get(params(`contenttype='project' AND language=en AND /project/id='${raw}'`,1));
  const p=hits(d).find(v=>String(v.id)===raw);if(!p)throw new RequestError('CORDIS 未找到该项目。',404);
  const results=associations(p,'result'),programmes=associations(p,'programme');
  const participants=associations(p,'organization').map(o=>({id:String(o.id||''),name:plain(o.legalName),country:plain(o.address?.country),role:attr(o,'type')}));
  return {award:normalizeEu(p),abstract:plain(p.objective),technical:'',impact:'',scheme:programmes.filter(v=>attr(v,'type')==='relatedLegalBasis').map(v=>plain(v.title)).join(' / '),
    call:associations(p,'call').map(v=>plain(v.identifier)).filter((v,i,a)=>a.indexOf(v)===i).join(' / '),classifications:categories(p).filter(c=>attr(c,'classification')==='euroSciVoc').map(c=>plain(c.title)),
    outcomes:results.slice(0,60).map(v=>outcome(v,raw)),outcomeTotal:results.length,outcomesError:false,refresh:plain(p.contentUpdateDate).slice(0,10),transferred:false,participants};
}
