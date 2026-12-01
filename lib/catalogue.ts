import * as gtr from './gtr';
import {detailAria,parseAriaFilters,searchAria,validAriaId} from './aria';
import {detailEu,searchEu,validEuId} from './cordis';
import type {Filters} from './research';
import {EU_CATEGORIES} from './research';
export function parseFilters(p:URLSearchParams):Filters {
  const source=p.get('source')||'epsrc';
  if(source==='epsrc'||source==='ukri')return {...gtr.parseFilters(p, source),programme:'',institution:''};
  if(source==='aria')return parseAriaFilters(p);
  if(source!=='eu')throw new gtr.RequestError('请选择 UKRI、欧盟 CORDIS 或 ARIA 数据源。');
  const current=new Date().getUTCFullYear(),from=Number(p.get('from')||2020),to=Number(p.get('to')||current),page=Number(p.get('page')||1);
  const query=(p.get('q')||'').trim(),category=p.get('category')||'',status=p.get('status')||'',sort=p.get('sort')||'newest',programme=p.get('programme')||'',organisation=p.get('organisation')||'',institution=(p.get('institution')||'').trim();
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<2006||to>current||from>to)throw new gtr.RequestError('请选择有效的起止年份（2006 至今年）。');
  if(!Number.isInteger(page)||page<1||page>500||query.length>240)throw new gtr.RequestError('检索条件超出范围。');
  if(!['','HORIZON','H2020','FP7'].includes(programme)||!['',...EU_CATEGORIES].includes(category)||!['','SIGNED','CLOSED','TERMINATED'].includes(status)||!['newest','oldest','value','relevance'].includes(sort))throw new gtr.RequestError('欧盟筛选条件无效。');
  if(p.get('person'))throw new gtr.RequestError('欧盟项目暂不支持按 UKRI 人员编号筛选。');
  if(organisation&&!/^\d{9}$/.test(organisation))throw new gtr.RequestError('CORDIS 协调机构编号无效。');
  if(institution.length>120 || (institution && !/[\p{L}\p{N}]/u.test(institution)))throw new gtr.RequestError('请输入有效的大学或机构名称（最多 120 个字符）。');
  return {source:'eu',query,category,status,sort,programme,organisation,institution,from,to,page,person:''};
}
export const validProjectId=(id:unknown):id is string=>gtr.validId(id)||validEuId(id)||validAriaId(id);
export function detail(id: string) {
  if (id.startsWith('aria-')) {
    if (!validAriaId(id)) throw new gtr.RequestError('ARIA 项目编号无效。');
    return detailAria(id);
  }
  return validEuId(id) ? detailEu(id) : gtr.detail(id);
}
export function search(filters: Filters) {
  if (filters.source === 'aria') return searchAria(filters);
  if (filters.source === 'eu') return searchEu(filters);
  return gtr.search(filters);
}
