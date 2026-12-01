import { CATEGORIES, UKRI_COUNCILS, type Award, type Detail, type DirectoryResult, type Filters, type Outcome, type SearchResult, type UkriCouncil } from './research';
const API = 'https://gtr.ukri.org/api/v3';
type Item = Record<string, any>;
const cache = new Map<string, { time: number; data: Item }>();
export class RequestError extends Error { constructor(message: string, public status = 400) { super(message); } }
export function plain(value: unknown): string {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\r\n/g, '\n').trim() : '';
}
function publicUrl(path: unknown, fallback: string) {
  try { const u = new URL(String(path || fallback), 'https://gtr.ukri.org'); return u.origin === 'https://gtr.ukri.org' ? u.href : 'https://gtr.ukri.org' + fallback; }
  catch { return 'https://gtr.ukri.org' + fallback; }
}
async function get(path: string): Promise<Item> {
  const found = cache.get(path);
  if (found && Date.now() - found.time < 600_000) return found.data;
  let response: Response;
  try { response = await fetch(API + path, { headers: { Accept: 'application/json', 'User-Agent':'Research-Radar/1.0 (UKRI public research analysis)' }, signal: AbortSignal.timeout(25000) }); }
  catch { throw new RequestError('UKRI 数据暂时无法连接，请稍后重试。', 502); }
  if (!response.ok) {
    throw new RequestError(response.status === 429 ? 'UKRI 请求较多，请稍后重试。' : `UKRI 返回 ${response.status}，请稍后重试。`, 502);
  }
  const data = await response.json() as Item;
  if (cache.size >= 160) cache.delete(cache.keys().next().value!);
  cache.set(path, { time: Date.now(), data });
  return data;
}
function isCouncil(code: string): code is UkriCouncil {
  return UKRI_COUNCILS.some((council) => council === code);
}
export function normalize(a: Item, participantRole = '', source?: 'ukri' | 'epsrc'): Award {
  const funder = plain(a.fundingOrgName).toUpperCase();
  return { fundingSource: source ?? (funder === 'EPSRC' ? 'epsrc' : 'ukri'), funder, currency:'GBP', id: a.id, title: plain(a.projectTitle), reference: plain(a.financeAwardId || a.grantRefNumber), organisation: plain(a.leadOrgName),
    investigator: plain(a.leadPersonName?.preferredName || [a.leadPersonName?.firstName, a.leadPersonName?.surname].filter(Boolean).join(' ')),
    investigatorId: validId(a.leadPersonId) ? a.leadPersonId.toLowerCase() : null,
    investigatorUrl: validId(a.leadPersonId) ? publicUrl(a.leadPersonUiPath, '/find-research-and-innovation/person/' + a.leadPersonId) : null,
    participantRole: plain(participantRole),
    category: plain(a.grantCategory), status: plain(a.projectStatus), amount: typeof a.totalGrantValue === 'number' && Number.isFinite(a.totalGrantValue) ? a.totalGrantValue : null,
    start: a.startDate?.slice(0, 10) || '', end: a.endDate?.slice(0, 10) || '', url: publicUrl(a.uiPath, '/find-research-and-innovation/project/' + a.id) };
}
export function parseFilters(p: URLSearchParams, source: 'ukri' | 'epsrc' = 'epsrc'): Filters {
  const current = new Date().getUTCFullYear();
  const from = Number(p.get('from') || 2020), to = Number(p.get('to') || current), page = Number(p.get('page') || 1);
  const query = (p.get('q') || '').trim(), category = p.get('category') ?? (source === 'epsrc' ? 'Research Grant' : ''), status = p.get('status') || '', sort = p.get('sort') || 'newest';
  const person = p.get('person') || '', organisation = p.get('organisation') || '';
  const funder = source === 'epsrc' ? 'EPSRC' : (p.get('funder') || '').trim().toUpperCase();
  if (funder !== '' && !isCouncil(funder)) throw new RequestError('请选择有效的 UKRI 资助机构。');
  if (person && !validId(person)) throw new RequestError('研究者编号无效。');
  if (organisation && !validId(organisation)) throw new RequestError('大学或机构编号无效。');
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 2006 || to > current || from > to) throw new RequestError('请选择有效的起止年份（2006 至今年）。');
  if (!Number.isInteger(page) || page < 1 || page > 500 || query.length > 240) throw new RequestError('检索条件超出范围。');
  const validCategory = source === 'epsrc' ? !category || CATEGORIES.includes(category) : category.length <= 120 && !/[\u0000-\u001f\u007f]/.test(category);
  if (!validCategory || !['', 'Active', 'Closed'].includes(status) || !['newest', 'oldest', 'value', 'relevance'].includes(sort)) throw new RequestError('筛选条件无效。');
  return { source, funder, query, category, status, from, to, page, sort, person:person.toLowerCase(), organisation:organisation.toLowerCase() };
}
function params(f: Filters, baseline = false) {
  const p = new URLSearchParams({ size: '20', page: baseline ? '1' : String(f.page), sortfield: baseline ? 'startDate' : ({newest:'startDate',oldest:'startDate',value:'totalGrantValue',relevance:'score'}[f.sort] || 'startDate'), sortorder: f.sort === 'oldest' ? 'A' : 'D' });
  const funders = f.source !== 'ukri' ? ['EPSRC'] : f.funder ? [f.funder] : UKRI_COUNCILS;
  for (const funder of funders) p.append('funder', funder === 'INNOVATE UK' ? 'Innovate UK' : funder);
  if (!baseline && f.query) p.set('query', f.query);
  if (!baseline && f.person) p.set('person', f.person);
  if (!baseline && f.organisation) p.set('organisation', f.organisation);
  if (f.category) p.set('category', f.category);
  if (f.status) p.set('status', f.status);
  for (let year = f.from; year <= f.to; year++) p.append('year', String(year));
  return p;
}
function yearMap(data: Item) { return new Map<string, number>((data.facets?.find((x: Item) => x.facetName === 'year')?.values || []).map((x: Item) => [String(x.value), Number(x.count)])); }
export async function search(f: Filters): Promise<SearchResult> {
  const p = params(f), data = await get('/awards?' + p);
  if (!Array.isArray(data.awardList) || !data.paging) throw new RequestError('UKRI 数据结构发生变化，需要更新连接。', 502);
  const base = f.query || f.person || f.organisation ? await get('/awards?' + params(f, true)) : data;
  const personData = f.person ? await get('/persons/' + f.person) : null;
  const personItem = personData?.personListItem;
  const researcher = personItem ? { id:f.person, name:plain(personItem.personName?.preferredName || [personItem.personName?.firstName,personItem.personName?.surname].filter(Boolean).join(' ')), url:publicUrl(personItem.uiPath, '/find-research-and-innovation/person/' + f.person) } : null;
  const orgData = f.organisation ? await get('/organisations/' + f.organisation) : null;
  const orgItem = orgData?.organisationListItem;
  const organisation = orgItem ? { id:f.organisation!, name:plain(orgItem.name), url:publicUrl(orgItem.uiPath, '/find-research-and-innovation/organisation/' + f.organisation) } : null;
  const years = yearMap(data), totals = yearMap(base);
  if (years.size === 0 && data.paging.totalSize > 0) throw new RequestError('UKRI 暂未返回年度统计，请稍后重试。', 502);
  const series = Array.from({length: f.to - f.from + 1}, (_, i) => {
    const year = f.from + i, count = years.get(String(year)) || 0, baseline = totals.get(String(year)) || 0;
    return { year, count, baseline, share: baseline ? count / baseline * 100 : null, partial: year >= Number(String(data.common?.lastDataRefreshDate || new Date().toISOString()).slice(0,4)) };
  });
  const source = f.source === 'ukri' ? 'ukri' : 'epsrc';
  const categoryValues: Item[] = base.facets?.find((item: Item) => item.facetName === 'category')?.values ?? [];
  const categories = source === 'ukri' ? categoryValues.map((entry) => plain(entry.value)).filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'en')) : undefined;
  return { awards: data.awardList.map((x: Item) => ({...normalize(x.awardListItem, f.person && x.entityLink?.linkType !== 'Organisation' ? x.entityLink?.relName || x.entityLink?.rel : '', source), organisationRole: f.organisation && x.entityLink?.linkType === 'Organisation' ? plain(x.entityLink?.relName || x.entityLink?.rel) : ''})), total: data.paging.totalSize, page: data.paging.page, categories,
    pages: Math.min(data.paging.totalPages, 500), refresh: data.common?.lastDataRefreshDate || '', series, filters: f, researcher, organisation, source: API + '/awards?' + p, fetchedAt: new Date().toISOString() };
}
export async function lookupEntities(p: URLSearchParams): Promise<DirectoryResult> {
  const kind = p.get('kind'), query = (p.get('q') || '').trim(), page = Number(p.get('page') || 1);
  if (!['person', 'organisation'].includes(kind || '') || query.length < 2 || query.length > 120 || !Number.isInteger(page) || page < 1 || page > 500) throw new RequestError('请输入 2 至 120 个字符的人名或大学名称。');
  const people = kind === 'person', path = people ? '/persons' : '/organisations';
  const d = await get(path + '?' + new URLSearchParams({query, size:'20', page:String(page)}));
  const records = d[people ? 'personList' : 'organisationList'];
  if (!Array.isArray(records) || !d.paging) throw new RequestError('UKRI 数据结构发生变化，需要更新连接。', 502);
  const items = records.filter((v:Item) => validId(v.id)).map((v:Item) => ({
    id:v.id, name:plain(people ? v.personName?.preferredName || [v.personName?.firstName,v.personName?.surname].filter(Boolean).join(' ') : v.name),
    url:publicUrl(v.uiPath, '/find-research-and-innovation/' + (people ? 'person/' : 'organisation/') + v.id),
    region:plain(v.region === 'Unknown' ? '' : v.region), reference:plain(v.extId?.value),
  })).sort((a,b) => Number(Boolean(b.reference)) - Number(Boolean(a.reference)) || Number(Boolean(b.region)) - Number(Boolean(a.region)));
  return {items,total:d.paging.totalSize,page:d.paging.page,pages:Math.min(d.paging.totalPages,500)};
}
export function validId(id: unknown): id is string { return typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id); }
export async function roleForResearcher(id:string,person:string):Promise<string> {
  if (!validId(id) || !validId(person)) throw new RequestError('人员或项目编号无效。');
  const d = await get('/awards/' + id);
  const roles = (d.links || []).filter((l:Item)=>l.personListItem?.id?.toLowerCase()===person.toLowerCase()).map((l:Item)=>plain(l.entityLink?.relName || l.entityLink?.rel));
  return [...new Set(roles)].join(' / ') || '此项目未找到该研究者的公开参与关系';
}
export async function roleForOrganisation(id:string,organisation:string):Promise<string> {
  if (!validId(id) || !validId(organisation)) throw new RequestError('大学或机构编号无效。');
  const d = await get('/awards/' + id);
  const roles = (d.links || []).filter((l:Item)=>l.organisationListItem?.id?.toLowerCase()===organisation.toLowerCase()).map((l:Item)=>plain(l.entityLink?.relName || l.entityLink?.rel));
  return [...new Set(roles)].join(' / ') || '此项目未找到该机构的公开参与关系';
}
function outcome(o: Item): Outcome {
  const a = o.outcomeListItem || {};
  const extras = Object.fromEntries(Object.entries(o).filter(([k]) => k.endsWith('Detail')));
  return { title: plain(a.title), type: a.type || '', description: plain(a.description), url: publicUrl(a.uiPath, '/find-research-and-innovation/outcome/' + a.id), date: o.outcomeCommon?.outcomeDate?.slice(0,10) || '', detail: JSON.stringify(extras).slice(0, 3200) };
}
export async function detail(id: string): Promise<Detail> {
  if (!validId(id)) throw new RequestError('项目编号无效。');
  const d = await get('/awards/' + id);
  if (!d.awardListItem) throw new RequestError('未找到该 UKRI 项目。', 404);
  const award = normalize(d.awardListItem);
  if (!isCouncil(award.funder || '')) throw new RequestError('该项目不在本工具支持的 UKRI 资助机构范围内。');
  let outcomes: Outcome[] = [], outcomesError = false;
  if (d.awardAdditionalData?.hasOutcomes || d.awardAdditionalData?.hasPublications) {
    try { const raw = await get('/awards/' + id + '/outcomes'); outcomes = (raw.outcomeDetails || []).map(outcome); }
    catch { outcomesError = true; }
  }
  return { award, abstract: plain(d.projectAdditionalData?.abstractText), technical: plain(d.projectAdditionalData?.technicalSummary), impact: plain(d.projectAdditionalData?.potentialImpact),
    scheme: plain(d.awardAdditionalData?.scheme), call: plain(d.awardAdditionalData?.call), classifications: (d.classifications || []).map((c: Item) => plain(c.classificationText)),
    outcomes: outcomes.slice(0, 60), outcomeTotal: outcomes.length, outcomesError, refresh: d.common?.lastDataRefreshDate || '', transferred: (d.links || []).some((l: Item) => l.entityLink?.rel === 'TRANSFER') };
}
export function errorResponse(e: unknown) { return Response.json({error: e instanceof Error ? e.message : '暂时无法完成请求。'}, {status: e instanceof RequestError ? e.status : 500}); }
