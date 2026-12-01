'use client';
import { useEffect, useId, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, LoaderCircle, Search, X } from 'lucide-react';
import { useLanguage } from './language-provider';
import type { DirectoryEntry, DirectoryResult, Researcher } from '../lib/research';

export function EntitySearch({kind,selected,onSelect}:{kind:'person'|'organisation';selected:Researcher|null;onSelect:(entry:Researcher|null)=>void}) {
  const {t}=useLanguage(),id=useId(),people=kind==='person';
  const [input,setInput]=useState(''),[lookup,setLookup]=useState({q:'',page:1});
  const [data,setData]=useState<DirectoryResult|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    if(!lookup.q){setLoading(false);return;}
    const c=new AbortController();setData(null);setError('');setLoading(true);
    fetch('/api/entities?'+new URLSearchParams({kind,q:lookup.q,page:String(lookup.page)}),{signal:c.signal})
      .then(async r=>{const d=await r.json() as DirectoryResult & {error?:string};if(!r.ok)throw new Error(d.error||'请求未完成，请重试。');return d;})
      .then(d=>{if(!c.signal.aborted)setData(d);})
      .catch(e=>{if(!c.signal.aborted)setError(e.message);})
      .finally(()=>{if(!c.signal.aborted)setLoading(false);});
    return()=>c.abort();
  },[kind,lookup]);
  function choose(entry:DirectoryEntry|null){onSelect(entry);setInput(entry?.name||'');setLookup({q:'',page:1});setData(null);setError('');}
  return <div className="entity-search">
    <form onSubmit={e=>{e.preventDefault();const q=input.trim();if(q.length<2){setError('请输入 2 至 120 个字符的人名或大学名称。');return;}setLookup({q,page:1});}}>
      <label htmlFor={id}>{people?t('按人名查找'):t('按大学 / 机构查找')}</label>
      <div className="entity-input-row"><input id={id} value={input} maxLength={120} placeholder={people?t('例如 Nicholas Hine'):t('例如 University of Liverpool')} onChange={e=>{setInput(e.target.value);setLookup({q:'',page:1});setData(null);setError('');}}/><button className="button secondary" type="submit" aria-label={people?t('查找研究者'):t('查找大学或机构')}>{loading?<LoaderCircle size={15} className="spin"/>:<Search size={15}/>} {t('查找')}</button></div>
    </form>
    {selected&&<div className="entity-selected"><span>{t('已筛选：')}{selected.name}</span><button type="button" className="icon-button" aria-label={people?t('取消人员筛选'):t('取消大学筛选')} onClick={()=>choose(null)}><X size={14}/></button></div>}
    {error&&<p className="entity-error" role="alert">{t(error)}</p>}
    {loading&&<p className="entity-status" role="status">{t('正在查找官方记录…')}</p>}
    {data&&<div className="entity-results"><p className="entity-status" role="status">{t('找到 {count} 条官方记录，请选择一个。',{count:data.total.toLocaleString()})}</p>
      {data.items.length?<ul aria-label={people?t('研究者搜索结果'):t('大学搜索结果')}>{data.items.map(item=><li key={item.id}><button type="button" className="entity-choice" onClick={()=>choose(item)}><strong>{item.name}</strong><small>{[item.region,item.reference?'UKPRN / ID '+item.reference:'',t('记录 {id}',{id:item.id.slice(0,8)})].filter(Boolean).join(' · ')}</small></button><a href={item.url} target="_blank" rel="noreferrer" aria-label={t('查看官方记录：{name}',{name:item.name})}><ArrowUpRight size={15}/></a></li>)}</ul>:<p className="entity-status">{t('没有匹配记录，请尝试英文姓名或大学名称。')}</p>}
      {data.pages>1&&<div className="entity-pagination"><button type="button" className="icon-button" aria-label={t('上一页')} disabled={data.page<=1} onClick={()=>setLookup({...lookup,page:data.page-1})}><ChevronLeft size={15}/></button><span>{data.page} / {data.pages}</span><button type="button" className="icon-button" aria-label={t('下一页')} disabled={data.page>=data.pages} onClick={()=>setLookup({...lookup,page:data.page+1})}><ChevronRight size={15}/></button></div>}
      <p className="entity-status">{t('同名但编号不同的记录保持分开。选定后按当前 UKRI 资助机构筛选关联项目。')}</p>
    </div>}
  </div>;
}
