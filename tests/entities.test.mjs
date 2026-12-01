import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildSync} from 'esbuild';

const root=path.resolve(import.meta.dirname,'..'),output=path.join(root,'.sites-runtime/entities-tests.mjs');
mkdirSync(path.dirname(output),{recursive:true});
buildSync({stdin:{contents:"export {lookupEntities,search as searchUk} from './lib/gtr'; export {parseFilters} from './lib/catalogue'; export {buildQuery} from './lib/cordis'; export {GET} from './app/api/entities/route';",resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:output,logLevel:'silent'});
const {lookupEntities,searchUk,parseFilters,buildQuery,GET}=await import(pathToFileURL(output).href);
const person='31287ddd-1ef3-4053-8003-22de83157ff7',organisation='2cf5ecce-51a0-4a9c-b5c9-8f47dd1ee8c6';

test('name lookup retains separate person identities and sends the name only to the person directory',async t=>{
  t.mock.method(globalThis,'fetch',async input=>{
    const u=new URL(input);assert.equal(u.pathname,'/api/v3/persons');assert.equal(u.searchParams.get('query'),'Nicholas Hine unit');
    return Response.json({personList:[{id:person,personName:{preferredName:'Nicholas Hine'}},{id:'cf2d9ac6-5afd-4493-9d3b-910c459e78c2',personName:{firstName:'Nicolas',surname:'Hine'}}],paging:{totalSize:2,page:1,totalPages:1}});
  });
  const d=await lookupEntities(new URLSearchParams({kind:'person',q:'Nicholas Hine unit'}));
  assert.equal(d.total,2);assert.equal(d.items.length,2);assert.notEqual(d.items[0].id,d.items[1].id);assert.equal(d.items[0].name,'Nicholas Hine');
  assert.match(d.items[0].url,/^https:\/\/gtr.ukri.org\/find-research-and-innovation\/person\//);
});

test('university lookup prioritises a registered record without merging aliases, and retains directory pagination',async t=>{
  t.mock.method(globalThis,'fetch',async input=>{
    const u=new URL(input);assert.equal(u.pathname,'/api/v3/organisations');assert.equal(u.searchParams.get('page'),'2');
    return Response.json({organisationList:[{id:'016b0eb9-4489-405e-ac6f-10cdeb16362a',name:'University of Liverpool',region:'Unknown'},{id:organisation,name:'University of Liverpool',region:'North West',extId:{type:'ukprn',value:'10006842'}}],paging:{totalSize:73,page:2,totalPages:4}});
  });
  const d=await lookupEntities(new URLSearchParams({kind:'organisation',q:'Liverpool unit',page:'2'}));
  assert.equal(d.items[0].id,organisation);assert.equal(d.items.length,2);assert.equal(d.items[0].reference,'10006842');
  assert.equal(d.items[1].region,'');assert.equal(d.page,2);assert.equal(d.pages,4);assert.equal(d.total,73);
});

test('UK person and university filters intersect, while annual denominators retain only type, status and years',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async input=>{
    const u=new URL(input);calls.push(u);
    if(u.pathname.endsWith('/persons/'+person))return Response.json({personListItem:{id:person,personName:{preferredName:'Nicholas Hine'}}});
    if(u.pathname.endsWith('/organisations/'+organisation))return Response.json({organisationListItem:{id:organisation,name:'University of Liverpool'}});
    assert.equal(u.pathname,'/api/v3/awards');
    const filtered=u.searchParams.has('person'),count=filtered?1:5;
    return Response.json({awardList:filtered?[{awardListItem:{id:'01a68936-a1ca-49e6-9d93-cb2d6f74bccb',projectTitle:'Example project',grantCategory:'Research Grant',leadOrgName:'University of Liverpool'},entityLink:{linkType:'Organisation',relName:'Lead RO'}}]:[],paging:{page:1,totalPages:1,totalSize:count},facets:[{facetName:'year',values:[{value:'2024',count}]}],common:{lastDataRefreshDate:'2026-11-02'}});
  });
  const f=parseFilters(new URLSearchParams({source:'epsrc',person,organisation,q:'catalyst unit',from:'2024',to:'2024',category:'Research Grant',status:'Active'}));
  assert.equal(f.organisation,organisation);
  const d=await searchUk(f),awardCalls=calls.filter(u=>u.pathname.endsWith('/awards'));
  assert.equal(awardCalls.length,2);assert.equal(awardCalls[0].searchParams.get('organisation'),organisation);assert.equal(awardCalls[0].searchParams.get('person'),person);
  for(const key of ['query','person','organisation'])assert.equal(awardCalls[1].searchParams.has(key),false,key);
  for(const u of awardCalls){assert.equal(u.searchParams.get('category'),'Research Grant');assert.equal(u.searchParams.get('status'),'Active');assert.deepEqual(u.searchParams.getAll('year'),['2024']);}
  assert.equal(d.series[0].count,1);assert.equal(d.series[0].baseline,5);assert.equal(d.series[0].share,20);
  assert.equal(d.organisation.name,'University of Liverpool');assert.equal(d.researcher.name,'Nicholas Hine');
  assert.equal(d.awards[0].participantRole,'');assert.equal(d.awards[0].organisationRole,'Lead RO');
});

test('EU university search is scoped to organisation names and removed from the denominator',()=>{
  const f=parseFilters(new URLSearchParams({source:'eu',institution:'University of Liverpool',programme:'H2020',from:'2020',to:'2020',category:'RIA'}));
  const q=buildQuery(f),baseline=buildQuery(f,2020,2020,true);
  assert.ok(q.includes("(organization/legalName='University of Liverpool' OR organization/shortName='University of Liverpool')"));
  assert.ok(!q.includes('/coordinator/'));assert.ok(!baseline.includes('organization/'));
  for(const s of ["contenttype='project'",'startDate>=2020-01-01',"programme/code='H2020'","projectFundingSchemeCategory/code='RIA'"]){assert.ok(q.includes(s));assert.ok(baseline.includes(s));}
  const injected=buildQuery({...f,institution:"Liverpool') OR language='fr"});
  assert.ok(injected.includes("organization/legalName='Liverpool ) OR language= fr'"));
  assert.equal((injected.match(/language=en/g)||[]).length,1);
});

test('invalid directory requests and cross-source institution IDs fail before upstream requests',async t=>{
  t.mock.method(globalThis,'fetch',()=>{throw new Error('Unexpected upstream request');});
  for(const query of ['kind=project&q=Liverpool','kind=person&q=x','kind=organisation&q=Liverpool&page=0']){
    const r=await GET(new Request('http://localhost/api/entities?'+query));assert.equal(r.status,400);
  }
  assert.throws(()=>parseFilters(new URLSearchParams({source:'epsrc',organisation:'999903840'})));
  assert.throws(()=>parseFilters(new URLSearchParams({source:'eu',organisation})));
  assert.throws(()=>parseFilters(new URLSearchParams({source:'eu',institution:'x'.repeat(121)})));
  assert.throws(()=>parseFilters(new URLSearchParams({source:'eu',institution:"'\"\\"})));
});
