import test from 'node:test';
import assert from 'node:assert/strict';
const base=process.env.RADAR_TEST_BASE_URL || 'http://127.0.0.1:3108';
async function get(path,init){const r=await fetch(base+path,init);const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data;}
function annual(d){assert.equal(d.series.reduce((n,s)=>n+s.count,0),d.total);for(const s of d.series){assert.ok(s.count<=s.baseline);assert.ok(s.share===null||s.share>=0&&s.share<=100);}}
let eu,uk;
test('live EU keyword search counts every year and paginates without duplicate projects',async()=>{
  eu=await get('/api/search?source=eu&q=catalysis&from=2020&to=2026');annual(eu);assert.ok(eu.total>20);assert.equal(eu.awards.length,20);
  assert.ok(eu.awards.every(a=>a.fundingSource==='eu'&&a.currency==='EUR'&&a.start>='2020-01-01'&&a.start<='2026-12-31'));
  const p2=await get('/api/search?source=eu&q=catalysis&from=2020&to=2026&page=2');
  assert.equal(p2.total,eu.total);assert.ok(p2.awards.every(a=>!eu.awards.some(b=>b.id===a.id)));
});
test('live EU programme, category and amount sorting retain their semantics',async()=>{
  const d=await get('/api/search?source=eu&q=catalysis&from=2020&to=2020&programme=H2020&category=RIA&sort=value');annual(d);assert.ok(d.total>0);
  assert.ok(d.awards.every(a=>a.category==='RIA'&&a.programme==='H2020'));
  for(let i=1;i<d.awards.length;i++)assert.ok(d.awards[i-1].amount>=d.awards[i].amount);
});
test('live EU coordinator portfolio uses the organisation ID with an unrestricted baseline',async()=>{
  const d=await get('/api/search?source=eu&organisation=999903840&from=2018&to=2020&sort=oldest');annual(d);assert.ok(d.total>0);
  assert.ok(d.awards.every(a=>a.coordinatorId==='999903840'&&a.investigatorId===null));assert.ok(d.series.some(s=>s.baseline>s.count));
});
test('live EU evidence includes an objective and official linked publications',async()=>{
  const d=await get('/api/project/eu-798926');assert.equal(d.award.id,'eu-798926');assert.ok(d.abstract.length>100);assert.ok(d.outcomeTotal>0);
  assert.ok(d.outcomes.some(o=>o.url.startsWith('https://doi.org/')));assert.ok(d.participants.some(p=>p.role==='coordinator'));
});
test('the EPSRC catalogue retains its original filters and counts',async()=>{
  uk=await get('/api/search?source=epsrc&q=catalysis&from=2022&to=2026&category=Research%20Grant');annual(uk);assert.ok(uk.total>0);
  assert.ok(uk.awards.every(a=>a.fundingSource==='epsrc'&&a.currency==='GBP'&&a.category==='Research Grant'));
});
test('mixed source analysis exports retain evidence, currency and grouping type',async()=>{
  const b=await get('/api/brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:['eu-798926',uk.awards[0].id],filters:'source=eu&q=catalysis&from=2020&to=2026',question:'比较两者的研究方法'})});
  assert.deepEqual(new Set(b.evidence.projects.map(p=>p.award.currency)),new Set(['EUR','GBP']));
  assert.deepEqual(new Set(b.evidence.investigatorGroups.map(g=>g.kind)),new Set(['organisation','person']));
  assert.equal(b.evidence.portfolio.fundingSource,'eu');assert.ok(b.prompt.includes('不得直接相加'));assert.ok(b.evidence.projects.every(p=>p.abstract.length>0&&p.award.url.startsWith('https://')));
});
test('invalid filters fail explicitly and the clean site exposes no model-generation endpoint',async()=>{
  for(const path of ['/api/search?source=other','/api/search?source=eu&from=1800','/api/search?source=eu&organisation=bad','/api/project/eu-invalid']){const r=await fetch(base+path);assert.equal(r.status,400,path)}
  const removed=await fetch(base+'/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(removed.status,404);
  const status=await fetch(base+'/api/status');assert.equal(status.status,404);
});
test('English analysis exports select English instructions and retain official project text',async()=>{
  const b=await get('/api/brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:['eu-798926'],filters:'source=eu&q=catalysis&from=2020&to=2020',locale:'en'})});
  assert.equal(b.evidence.locale,'en');assert.match(b.prompt,/Write the entire report in English/);
  assert.match(b.prompt,/Evidence JSON:/);assert.doesNotMatch(b.evidence.portfolio.note,/[\u3400-\u9fff]/);
  assert.equal(b.evidence.projects[0].award.currency,'EUR');assert.equal(b.evidence.projects[0].award.investigator,'Individual PI unavailable');
  assert.ok(b.evidence.projects[0].abstract.length>100);
});
test('live person and university directories retain real IDs and rank registered university records',async()=>{
  const people=await get('/api/entities?kind=person&q=Nicholas%20Hine');
  assert.ok(people.items.some(p=>p.id==='31287ddd-1ef3-4053-8003-22de83157ff7'&&p.name==='Nicholas Hine'));
  const universities=await get('/api/entities?kind=organisation&q=University%20of%20Liverpool');
  assert.ok(universities.items.some(p=>p.id==='2cf5ecce-51a0-4a9c-b5c9-8f47dd1ee8c6'));
  assert.ok(universities.items[0].reference);assert.ok(universities.total>=universities.items.length);
});
test('live EPSRC university and researcher filters intersect and exports retain the selected institution',async()=>{
  const filters='source=epsrc&organisation=2cf5ecce-51a0-4a9c-b5c9-8f47dd1ee8c6&person=5072cd3c-4656-42fe-b261-78f15172882b&from=2024&to=2024&category=';
  const d=await get('/api/search?'+filters);annual(d);assert.ok(d.total>0);
  assert.equal(d.organisation.id,'2cf5ecce-51a0-4a9c-b5c9-8f47dd1ee8c6');assert.equal(d.researcher.name,'Matthew Rosseinsky');
  assert.ok(d.series[0].baseline>d.total);assert.ok(d.awards.some(a=>a.organisation==='University of Liverpool'));
  const b=await get('/api/brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:[d.awards[0].id],filters})});
  assert.equal(b.evidence.portfolio.organisation.id,d.organisation.id);assert.ok(b.evidence.projects[0].award.organisationRole);
  assert.ok(b.evidence.projects[0].award.participantRole);assert.doesNotMatch(b.evidence.projects[0].award.organisationRole,/未找到/);assert.doesNotMatch(b.evidence.projects[0].award.participantRole,/未找到/);
  assert.equal(b.evidence.portfolio.coordinatorId,undefined);
});
test('live EU university name search includes participating universities and retains an unrestricted baseline',async()=>{
  const d=await get('/api/search?source=eu&institution=University%20of%20Liverpool&from=2020&to=2020');annual(d);assert.ok(d.total>0);
  assert.ok(d.series[0].baseline>d.total);
  const a=d.awards.find(p=>!/LIVERPOOL/i.test(p.organisation));assert.ok(a,'A participating university should be found even when it is not the coordinator');
  const detail=await get('/api/project/'+a.id);assert.ok(detail.participants.some(p=>/UNIVERSITY OF LIVERPOOL/i.test(p.name)));
});

test('live ARIA search pages public projects and applies programme, type and value filters', async () => {
  const all = await get('/api/search?source=aria');
  assert.ok(all.total > 20);
  assert.equal(all.awards.length, 20);
  assert.deepEqual(all.series, []);
  assert.equal(all.statisticsBasis, 'unavailable');
  assert.ok(all.awards.every((award) => award.fundingSource === 'aria' && award.currency === 'GBP'));

  const next = await get('/api/search?source=aria&page=2');
  assert.equal(next.total, all.total);
  assert.ok(next.awards.every((award) => all.awards.every((first) => first.id !== award.id)));

  const programme = 'Exploring Climate Cooling';
  assert.ok(all.programmes.includes(programme));
  const params = new URLSearchParams({ source: 'aria', programme, category: 'Programme project', sort: 'value' });
  const page = await get('/api/search?' + params);
  assert.ok(page.total > 0);
  assert.ok(page.awards.every((award) => award.programme === programme && award.category === 'Programme project'));
  assert.ok(page.awards.every((award, index, list) => index === 0 || (list[index - 1].amount ?? -1) >= (award.amount ?? -1)));
});

test('live ARIA detail and mixed-source brief retain official sources and omit unsupported statistics', async () => {
  const params = new URLSearchParams({ source: 'aria', q: 'Monitoring Aerosol Climate Engineering' });
  const result = await get('/api/search?' + params);
  const award = result.awards.find((item) => /monitoring aerosol climate engineering/i.test(item.title));
  assert.ok(award);
  const project = await get('/api/project/' + award.id);
  assert.equal(project.award.id, award.id);
  assert.equal(project.award.amount, 4300000);
  assert.equal(new URL(project.award.url).hostname, 'aria.org.uk');
  assert.ok(project.abstract.length > 50);

  const brief = await get('/api/brief', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: [award.id, 'eu-798926'], filters: String(params), locale: 'en' }),
  });
  assert.deepEqual(brief.evidence.projects.map(({ award }) => award.currency), ['GBP', 'EUR']);
  assert.equal(brief.evidence.portfolio.fundingSource, 'aria');
  assert.equal(brief.evidence.portfolio.statisticsBasis, 'unavailable');
  assert.deepEqual(brief.evidence.portfolio.annualCounts, []);
  assert.equal(brief.evidence.query.from, undefined);
});

test('live UKRI search includes exactly the eight GTR councils and supports each council individually', async () => {
  const councils = ['AHRC', 'BBSRC', 'EPSRC', 'ESRC', 'MRC', 'NERC', 'STFC', 'INNOVATE UK'];
  const search = '/api/search?source=ukri&from=2025&to=2025';
  const aggregate = await get(search);
  annual(aggregate);
  assert.ok(aggregate.awards.every((award) => award.fundingSource === 'ukri' && councils.includes(award.funder)));
  let total = 0;
  for (const funder of councils) {
    const selected = await get(search + '&' + new URLSearchParams({ funder }));
    assert.ok(selected.total > 0, `${funder} has public projects`);
    assert.ok(selected.awards.every((award) => award.funder === funder && award.currency === 'GBP'));
    annual(selected);
    total += selected.total;
  }
  assert.equal(aggregate.total, total);
});

test('live Innovate UK category filters, project details and brief exports preserve the funder', async () => {
  const params = new URLSearchParams({ source: 'ukri', funder: 'INNOVATE UK', category: 'Collaborative R&D', from: '2025', to: '2025' });
  const result = await get('/api/search?' + params);
  assert.ok(result.total > 0);
  assert.ok(result.categories.includes('Collaborative R&D'));
  assert.ok(result.awards.every((award) => award.funder === 'INNOVATE UK' && award.category === 'Collaborative R&D'));
  const award = result.awards[0];
  const detail = await get('/api/project/' + award.id);
  assert.equal(detail.award.funder, 'INNOVATE UK');
  assert.equal(detail.award.id, award.id);
  const brief = await get('/api/brief', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: [award.id], filters: String(params), locale: 'en' }),
  });
  assert.equal(brief.evidence.portfolio.funder, 'INNOVATE UK');
  assert.equal(brief.evidence.projects[0].award.funder, 'INNOVATE UK');
  assert.equal((await fetch(base + '/api/search?source=ukri&funder=HEG')).status, 400);
});
