'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, CircleHelp, Copy, ExternalLink, FlaskConical, Layers3, LoaderCircle, Radar, Search, TrendingUp, Users, X } from 'lucide-react';
import { LanguageSwitch, useLanguage } from '../components/language-provider';
import { EntitySearch } from '../components/entity-search';
import type { Translator } from '../lib/i18n';
import type { FundingSource } from '../lib/research';
import { Award, CATEGORIES, EU_CATEGORIES, UKRI_COUNCILS, Detail, groupByInvestigator, money, csv, Researcher, SearchResult, TOPICS, YearCount } from '../lib/research';
const ARIA_DIRECTORY = 'https://aria.org.uk/opportunity-spaces';
const ARIA_FUNDING = 'https://aria.org.uk/funding-opportunities';
const UKRI_COUNCILS_URL = 'https://www.ukri.org/councils/';
const RESEARCH_ENGLAND_FUNDING = 'https://www.ukri.org/what-we-do/what-we-have-funded/research-england/';
const BASKET_KEY = 'research-radar-europe-aria-basket-v1';
const ARIA_CATEGORIES = ['Programme project', 'Opportunity seed'];
const ARIA_STATUSES = ['Active', 'Completed', 'Closed', 'Boosted'];
const COUNCIL_NAMES: Record<string, string> = {
  AHRC: '艺术与人文研究理事会',
  BBSRC: '生物技术与生物科学研究理事会',
  EPSRC: '工程与物理科学研究理事会',
  ESRC: '经济与社会研究理事会',
  MRC: '医学研究理事会',
  NERC: '自然环境研究理事会',
  STFC: '科学与技术设施理事会',
};
const councilLabel = (code: string) => code === 'INNOVATE UK' ? 'Innovate UK' : code;
function fundingLabel(award: Award) {
  if (award.fundingSource === 'eu') return 'EU';
  if (award.fundingSource === 'aria') return 'ARIA';
  if (award.funder) return councilLabel(award.funder);
  return award.fundingSource === 'ukri' ? 'UKRI' : 'EPSRC';
}
const ariaCategoryLabel = (category: string, t: Translator) => ({
  'Programme project': t('计划项目'),
  'Opportunity seed': t('机会种子项目'),
}[category] || category);
const statusLabel = (s:string,t:Translator) => ({Active:t("在研"),Closed:t("已结束"),SIGNED:t("已签约"),CLOSED:t("已结束"),TERMINATED:t("已终止"),Completed:t("已完成"),Boosted:t("已追加资助")}[s] || s || t("状态未公开"));
type View = 'discover' | 'trends' | 'lab';
type CatalogueSource = Exclude<FundingSource, 'epsrc'>;
const YEAR = new Date().getUTCFullYear();
function saveFile(name:string,content:string,type='text/plain;charset=utf-8') {
  const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function request(path:string,init?:RequestInit):Promise<any> { const r=await fetch(path,init);const d=await r.json() as Record<string,any>;if(!r.ok)throw new Error(d.error||'请求未完成，请重试。');return d; }
function Chart({series,metric='count'}:{series:YearCount[];metric?:'count'|'share'}) {
  const {t}=useLanguage();
  if(!series.length)return <div className="empty-chart">{t("检索后显示年度分布")}</div>;
  const max=Math.max(1,...series.map(s=>metric==='count'?s.count:s.share||0));
  const x=(i:number)=>45+(i+.5)*740/series.length,y=(v:number)=>163-v/max*141;
  const points=series.map((s,i)=>`${x(i)},${y(metric==='count'?s.count:s.share||0)}`).join(' ');
  return <div className="chart-wrap"><svg viewBox="0 0 800 190" role="img" aria-label={metric==='count'?t("按开题年份的项目数量"):t("各年份占当前数据源同类项目的百分比")}><defs><linearGradient id="chartfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1d8474" stopOpacity=".18"/><stop offset="100%" stopColor="#1d8474" stopOpacity=".01"/></linearGradient></defs>
    {[0,.5,1].map(n=><g key={n}><line x1="45" x2="785" y1={y(n*max)} y2={y(n*max)} stroke="#e8ece9" strokeDasharray="4 5"/><text x="36" y={y(n*max)+4} textAnchor="end" className="chart-label">{metric==='share'?(n*max).toFixed(1)+'%':Math.round(n*max).toLocaleString()}</text></g>)}
    <polygon points={`${x(0)},163 ${points} ${x(series.length-1)},163`} fill="url(#chartfill)"/><polyline points={points} stroke="#1b7d6f" fill="none" strokeWidth="2.5" strokeLinejoin="round"/>
    {series.map((s,i)=><g key={s.year}><circle cx={x(i)} cy={y(metric==='count'?s.count:s.share||0)} r="4" fill={s.partial?'#fafaf7':'#1b7d6f'} stroke="#1b7d6f" strokeWidth="2"><title>{t('{year}：{count} 项，占比 {share}%{partial}',{year:s.year,count:s.count,share:s.share?.toFixed(2)??t('无数据'),partial:s.partial?t('（未完整年度）'):''})}</title></circle>{(series.length<=12||i%2===0||i===series.length-1)&&<text x={x(i)} y="184" textAnchor="middle" className="chart-label">{s.year}{s.partial?'*':''}</text>}</g>)}
  </svg></div>;
}
function ProjectRow({award:a,selected,onOpen,onSelect,onResearcher}:{award:Award;selected:Award[];onOpen:(id:string)=>void;onSelect:(a:Award)=>void;onResearcher:(a:Award)=>void}) {
  const {t}=useLanguage();
  const added = selected.some(x => x.id === a.id);
  const isAria = a.fundingSource === 'aria';
  const reference = isAria && a.reference === a.id ? '' : a.reference;
  return <article className="project-row">
    <div className="project-main">
      <div className="project-caption">
        <span>{[fundingLabel(a), reference].filter(Boolean).join(' · ')}{a.acronym ? ' / ' + a.acronym : ''}</span>
        <span className={'status-dot ' + (a.status === 'Active' ? 'green' : '')}>{statusLabel(a.status, t)}</span>
      </div>
      <button className="project-title" onClick={() => onOpen(a.id)}>{a.title} <ArrowUpRight size={14}/></button>
      <span className="project-category">
        {isAria ? [ariaCategoryLabel(a.category, t), a.programme].filter(Boolean).join(' · ') : a.category}
        {a.participantRole ? t(' · 当前研究者角色：') + a.participantRole : a.organisationRole ? t(' · 当前机构角色：') + a.organisationRole : ''}
      </span>
    </div>
    <div className="org-cell">
      {a.fundingSource === 'eu' && a.coordinatorId
        ? <button className="researcher-link org-link" onClick={() => onResearcher(a)}>{a.organisation} <ArrowUpRight size={11}/></button>
        : <strong>{a.organisation || t('机构未公开')}</strong>}
      {a.investigatorId && !isAria
        ? <button className="researcher-link" onClick={() => onResearcher(a)} aria-label={t('查看 {name} 的全部 UKRI 关联项目', {name: a.investigator})}>{a.investigator} <ArrowUpRight size={11}/></button>
        : <span>{a.fundingSource === 'eu' ? t('协调机构 · ') + (a.country || t('国家未公开')) + t(' · PI 未公开') : t(a.investigator) || t(isAria ? '研究者未公开' : '负责人未公开')}</span>}
    </div>
    <div className="amount-cell">
      <strong>{t(money(a.amount, a.currency))}</strong>
      {(!isAria || a.start || a.end) && <span>{a.start.slice(0, 7) || '?'} — {a.end.slice(0, 7) || '?'}</span>}
    </div>
    <button className={'add-button ' + (added ? 'added' : '')} aria-label={t('{action}分析篮：{title}', {action: added ? t('移出') : t('加入'), title: a.title})} onClick={() => onSelect(a)}>{added ? <Check size={18}/> : <span>+</span>}</button>
  </article>;
}
function ProjectDialog({id,onClose,onSelect,onResearcher,selected}:{id:string;onClose:()=>void;onSelect:(a:Award)=>void;onResearcher:(a:Award)=>void;selected:Award[]}) {
  const {t}=useLanguage();
  const ref=useRef<HTMLDialogElement>(null);const [data,setData]=useState<Detail|null>(null),[error,setError]=useState('');
  useEffect(()=>{ref.current?.showModal();const c=new AbortController();request('/api/project/'+id,{signal:c.signal}).then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message)});return()=>c.abort()},[id]);
  const isAria = data?.award.fundingSource === 'aria';
  return <dialog ref={ref} onClose={onClose} onClick={e=>{if(e.target===ref.current)onClose()}} className="project-dialog"><div className="dialog-head"><span className="eyebrow">{t("PROJECT EVIDENCE · 项目证据")}</span><button className="icon-button" aria-label={t("关闭项目详情")} onClick={onClose}><X size={20}/></button></div>
    {!data&&!error&&<div className="loading"><LoaderCircle className="spin"/>{t("正在读取摘要与公开成果…")}</div>}{error&&<div role="alert" className="error">{t(error)}</div>}
    {data && <>
      <div className="pills">
        {data.award.reference && (!isAria || data.award.reference !== data.award.id) && <span className="pill">{data.award.reference}</span>}
        <span className="pill">{data.award.fundingSource === 'eu' ? t('欧盟 CORDIS') : fundingLabel(data.award)}</span>
        {data.award.category && <span className="pill">{isAria ? ariaCategoryLabel(data.award.category, t) : data.award.category}</span>}
        {isAria && data.award.programme && <span className="pill">{data.award.programme}</span>}
      </div>
      <h2>{data.award.title}</h2>
      <p className="muted">{data.award.organisation || t('机构未公开')} · {data.award.fundingSource === 'eu' ? t('协调机构 · 个人 PI 未公开') : t(data.award.investigator) || t(isAria ? '研究者未公开' : '负责人未公开')}</p>
      <div className="detail-meta">
        <div><small>{t('资助金额')}</small><strong>{t(money(data.award.amount, data.award.currency))}</strong></div>
        {(!isAria || data.award.start || data.award.end) && <div><small>{t('项目周期')}</small><strong>{data.award.start} — {data.award.end}</strong></div>}
        {isAria && <div><small>{t('项目状态')}</small><strong>{statusLabel(data.award.status, t)}</strong></div>}
      </div>
      <div className="dialog-actions"><button className="button primary" onClick={()=>onSelect(data.award)}>{selected.some(a=>a.id===id)?<Check size={16}/>:<Layers3 size={16}/>} {selected.some(a=>a.id===id)?t("移出分析篮"):t("加入分析篮")}</button>{!isAria&&(data.award.investigatorId||data.award.coordinatorId)&&<button className="button secondary" onClick={()=>{onResearcher(data.award);onClose()}}><Users size={15}/>{data.award.fundingSource==='eu'?t("同一协调机构项目"):t("同一负责人项目")}</button>}<a className="button secondary" href={data.award.url} target="_blank" rel="noreferrer">{t(isAria ? 'ARIA 官方来源' : '官方项目页 ')}<ExternalLink size={15}/></a></div>
      {data.classifications.length>0&&<div className="pills">{data.classifications.map((c,i)=><span className="pill" key={i}>{c}</span>)}</div>}
      <section className="detail-section"><h3>{t("研究摘要 ")}{!isAria && <span className="tag neutral">{t("拟开展的研究")}</span>}</h3><p className="longtext">{data.abstract||t("官方记录尚未提供摘要。")}</p></section>{data.technical&&<details><summary>{t("技术摘要")}</summary><p className="longtext">{data.technical}</p></details>}
      {data.participants&&data.participants.length>0&&<section className="detail-section"><h3>{t("协调机构与合作方")}</h3>{data.participants.map((o,i)=><p className="small" key={o.id+String(i)}><strong>{o.name}</strong> · {o.country} · {o.role==='coordinator'?t("协调机构"):o.role==='participant'?t("参与机构"):o.role}</p>)}</section>}
      <section className="detail-section"><h3>{t("公开成果 ")}<span className="tag neutral">{t('{count} 条记录',{count:data.outcomeTotal})}</span></h3><p className="muted small">{t(isAria
        ? '可在 ARIA 官方页面核对项目资料与相关链接。'
        : '关联成果来自官方公开记录；标题与元数据不能代替论文全文。CORDIS 成果日期是记录更新日。未列出成果不代表项目没有产出。')}</p>
        {data.outcomesError?<p className="error">{t("成果获取失败，分析时会标记此项缺失。")}</p>:data.outcomes.length===0?<div className="subtle-box">{t("当前未读取到公开成果记录。")}</div>:data.outcomes.map((o,i)=><div className="outcome" key={i}><span className="outcome-type">{t(o.type)} · {o.date||t("日期未公开")}</span><a href={o.url} target="_blank" rel="noreferrer">{o.title||t("查看成果记录")} <ArrowUpRight size={13}/></a>{o.description&&<p>{o.description.slice(0,800)}</p>}</div>)}{data.outcomeTotal>data.outcomes.length&&<p className="muted small">{t('当前显示前 {count} 条，请到官方页查看其余记录。',{count:data.outcomes.length})}</p>}
      </section>
      {isAria ? <div className="source-note">{t('来源为 ARIA 官方项目目录。')}</div>
        : <div className="source-note">{data.award.fundingSource==='eu'?t("CORDIS 项目记录更新："):t("UKRI 数据更新：")}{data.refresh||t("未提供")} · {data.call||data.scheme}{data.transferred?t(" · 检测到项目转移关系，汇总经费时需去重。"):''}</div>}
    </>}
  </dialog>;
}
export default function Home() {
  const {locale,t}=useLanguage();
  const [view,setView]=useState<View>('discover'),[input,setInput]=useState(''),[query,setQuery]=useState('');
  const [person,setPerson]=useState<{id:string;name:string}|null>(null),[grouped,setGrouped]=useState(false);
  const [university,setUniversity]=useState<Researcher|null>(null),[institutionInput,setInstitutionInput]=useState(''),[institution,setInstitution]=useState('');
  const [source, setSource] = useState<CatalogueSource>('ukri'), [programme, setProgramme] = useState('');
  const [funder, setFunder] = useState('');
  const [ukriCategories, setUkriCategories] = useState(CATEGORIES);
  const [ariaProgrammes, setAriaProgrammes] = useState<string[]>([]);
  const isEu = source === 'eu', isAria = source === 'aria', isUkri = source === 'ukri';
  const sourceName = isEu ? t('欧盟 CORDIS') : isAria ? 'ARIA' : councilLabel(funder || 'UKRI');
  const entityName = isEu ? t('协调机构') : t('负责人');
  const [category,setCategory]=useState(''),[status,setStatus]=useState(''),[from,setFrom]=useState(2020),[to,setTo]=useState(YEAR),[sort,setSort]=useState('newest'),[page,setPage]=useState(1);
  const projectCategories = isEu ? EU_CATEGORIES
    : category && !ukriCategories.includes(category) ? [...ukriCategories, category] : ukriCategories;
  const [data,setData]=useState<SearchResult|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const [selected,setSelected]=useState<Award[]>([]),[ready,setReady]=useState(false),[project,setProject]=useState<string|null>(null),[help,setHelp]=useState(false);
  const [metric,setMetric]=useState<'count'|'share'>('count'),[question,setQuestion]=useState(''),[busy,setBusy]=useState(''),[notice,setNotice]=useState<{message:string;values?:Record<string,string|number>}|null>(null);
  const [brief,setBrief]=useState<{prompt:string;evidence:Record<string,unknown>}|null>(null);
  const params = useMemo(() => {
    const filters = {q: query, category, status, sort, page: String(page), source, programme};
    if (isAria) return new URLSearchParams(filters).toString();
    return new URLSearchParams({
      ...filters, from: String(from), to: String(to),
      ...(isUkri && funder ? { funder } : {}),
      person: isEu ? '' : person?.id || '',
      organisation: (isEu ? person?.id : university?.id) || '',
      institution: isEu ? institution : '',
    }).toString();
  }, [query, category, status, from, to, sort, page, person, source, programme, isAria, isEu, isUkri, funder, university, institution]);
  const groups=useMemo(()=>groupByInvestigator(data?.awards||[]),[data]);
  const selectedGroups = useMemo(() => groupByInvestigator(selected.filter(a => a.fundingSource !== 'aria')), [selected]);
  const selectedAria = selected.filter(a => a.fundingSource === 'aria');
  useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem(BASKET_KEY)||localStorage.getItem('research-radar-europe-basket-v1')||localStorage.getItem('epsrc-basket-v1')||'[]');if(Array.isArray(saved))setSelected(saved.filter(a=>a&&typeof a.id==='string'&&typeof a.title==='string').slice(0,8))}catch{}setReady(true)},[]);
  useEffect(()=>{if(ready)try{localStorage.setItem(BASKET_KEY,JSON.stringify(selected))}catch{}},[selected,ready]);
  useEffect(()=>{const c=new AbortController();setLoading(true);setError('');setData(null);setBrief(null);request('/api/search?'+params,{signal:c.signal}).then((result: SearchResult) => {
    if (c.signal.aborted) return;
    setData(result);
    if (result.filters.source === 'aria' && result.programmes) setAriaProgrammes(result.programmes);
    if (result.filters.source === 'ukri' && result.categories?.length) setUkriCategories(result.categories);
  }).catch(e=>{if(e.name!=='AbortError')setError(e.message)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[params,retry]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(null),6000);return()=>clearTimeout(t)},[notice]);
  function showNotice(message:string,values?:Record<string,string|number>){setNotice({message,values})}
  function toggle(a:Award){setBrief(null);if(selected.some(x=>x.id===a.id))setSelected(old=>old.filter(x=>x.id!==a.id));else if(selected.length>=8)showNotice("一次最多比较 8 个项目，请先移除一项。");else setSelected(old=>[...old,a])}
  function applyQuery(value:string){setInput(value);setQuery(value.trim());setPage(1)}
  function chooseSource(next: CatalogueSource) {
    if (source === next) return;
    setSource(next);
    setCategory('');
    setProgramme('');
    setStatus('');
    setPerson(null);
    setUniversity(null);
    setInstitution('');
    setInstitutionInput('');
    setPage(1);
    setSort(next === 'aria' ? 'relevance' : 'newest');
    if (next === 'aria') {
      setGrouped(false);
      if (view === 'trends') setView('discover');
    }
  }
  function showResearcher(award: Award) {
    if (award.fundingSource === 'aria') return;
    const isCoordinator = award.fundingSource === 'eu';
    const id = isCoordinator ? award.coordinatorId : award.investigatorId;
    if (!id) return;
    setSource(isCoordinator ? 'eu' : 'ukri');
    if (!isCoordinator) setFunder('');
    setProgramme('');
    setUniversity(null);
    setInstitution('');
    setInstitutionInput('');
    setPerson({ id, name: isCoordinator ? award.organisation : award.investigator });
    setInput('');
    setQuery('');
    setCategory('');
    setStatus('');
    setFrom(2006);
    setTo(YEAR);
    setSort('oldest');
    setPage(1);
    setGrouped(false);
    setView('discover');
  }
  function addGroup(awards:Award[]){const fresh=awards.filter(a=>!selected.some(x=>x.id===a.id));const room=8-selected.length;setSelected([...selected,...fresh.slice(0,room)]);setBrief(null);showNotice(fresh.length>room?"已加入 {0} 项，分析篮最多容纳 8 项。":"已加入 {0} 个关联项目。",{"0":fresh.length>room?Math.max(0,room):fresh.length})}
  function renderSelectedProject(award: Award) {
    const metadata = award.fundingSource === 'aria'
      ? [award.programme, award.organisation]
      : [fundingLabel(award), award.reference, award.organisation];
    return <div className="selected-project" key={award.id}>
      <span className="selection-number">{String(selected.findIndex(a => a.id === award.id) + 1).padStart(2, '0')}</span>
      <div>
        <button onClick={() => setProject(award.id)}>{award.title}</button>
        <span>{metadata.filter(Boolean).join(' · ')}</span>
      </div>
      <button className="icon-button" disabled={!!busy} aria-label={t('移除 ') + award.title} onClick={() => toggle(award)}><X size={16}/></button>
    </div>;
  }
  async function prepare(action:'copy'|'download') {
    if(!selected.length)return;setBusy(action);
    try{const body=JSON.stringify({ids:selected.map(a=>a.id),filters:params,question,locale});
      const b=await request('/api/brief',{method:'POST',headers:{'Content-Type':'application/json'},body});setBrief(b);
      if(action==='copy'){try{await navigator.clipboard.writeText(b.prompt);showNotice("分析提示词和项目证据已复制，可直接粘贴到 ChatGPT。")}catch{saveFile('research-radar-analysis-prompt.txt',b.prompt);showNotice("浏览器未允许复制，已改为下载分析提示词。")}}
      else{saveFile('research-radar-evidence.json',JSON.stringify(b.evidence,null,2),'application/json');showNotice("真实项目证据包已导出。")}
    }catch(e){showNotice(e instanceof Error?e.message:"请求失败，请重试。")}finally{setBusy('')}
  }
  const complete=(data?.series||[]).filter(s=>!s.partial),last=complete[complete.length-1],previous=complete[complete.length-2];
  const change=last&&previous&&previous.count>0?(last.count-previous.count)/previous.count*100:null;
  const pageAmount=data?.awards.reduce((n,a)=>n+(a.amount??0),0)??0,missingAmount=data?.awards.filter(a=>a.amount===null).length??0;
  return <div className="app-shell"><aside className="sidebar">
    <a className="brand" href="#" onClick={e=>{e.preventDefault();setView('discover')}}><div className="brand-icon"><Radar size={25}/></div><div>RESEARCH<span>RADAR / UK + EU</span></div></a><div className="sidebar-label">{t("研究工作台")}</div>
    <nav aria-label={t("主导航")}>{([['discover',Search,t("探索项目")],['trends',TrendingUp,t("研究走向")],['lab',FlaskConical,t("ChatGPT 分析")]] as const).filter(([key]) => !isAria || key !== 'trends').map(([key,Icon,label])=><button className={'nav-item '+(view===key?'active':'')} key={key} onClick={()=>setView(key)}><Icon size={18}/>{label}{key==='lab'&&selected.length>0&&<span className="nav-count">{selected.length}</span>}</button>)}</nav>
    <div className="sidebar-card"><span className="tiny-kicker">FROM EVIDENCE TO IDEAS</span><p>{t("让下一步研究，")}<br/>{t("有迹可循。")}</p><span>{t("查项目 → 看走向 → 找机会")}</span></div><div className="sidebar-bottom"><button className="help-button" onClick={()=>setHelp(true)}><CircleHelp size={17}/>{t("数据与分析方法")}</button><a href="https://gtr.ukri.org/" target="_blank" rel="noreferrer">{t("数据来源 · UKRI GTR ")}<ArrowUpRight size={14}/></a><a href="https://cordis.europa.eu/" target="_blank" rel="noreferrer">{t("数据来源 · 欧盟 CORDIS ")}<ArrowUpRight size={14}/></a><a href={ARIA_DIRECTORY} target="_blank" rel="noreferrer">{t("数据来源 · ARIA ")}<ArrowUpRight size={14}/></a><span className="prototype">{t("独立研究工具")}</span></div>
  </aside><main><header className="topbar"><div><span className="breadcrumb">{t("工作台")}</span><ChevronRight size={13}/><span>{view==='discover'?t("探索项目"):view==='trends'?t("研究走向"):t("ChatGPT 分析")}</span></div><div className="live-source"><i/> {sourceName} {t(" 公开数据 ")}<span className="top-divider">/</span><span>{loading ? t("正在连接") : isAria ? t("官方项目目录") : data?.refresh ? (isEu ? t("本页最近更新 ") : t("数据更新 ")) + data.refresh : t("更新时间未提供")}</span></div><LanguageSwitch/></header>
    <div className="main-content"><div className="page-heading"><div><div className="eyebrow">UK + EU FUNDING INTELLIGENCE</div><h1>{view==='discover'?t("从资助记录，找到下一步。"):view==='trends'?t("看见研究的时间脉络。"):t("把项目证据，变成研究问题。")}</h1><p>{view==='discover'?t("检索已获资助的研究，理解已有布局，发现值得继续追问的问题。"):view==='trends'?t("在相同项目类型下，比较主题的年度数量与相对占比。"):t("选择项目、对比方法与成果，再提出可检验的后续研究机会。")}</p></div><span className="edition">RESEARCH<br/><b>EXPLORER 02</b></span></div>
    <section className="source-switch" aria-label={t('资助数据源')}>
      <div><span className="eyebrow">FUNDING SOURCES</span><strong>{t('选择研究组合')}</strong></div>
      <div className="source-options">
        {([
          ['ukri', 'UK', t('英国 UKRI'), 'UKRI Gateway to Research'],
          ['eu', 'EU', t('欧盟项目'), 'CORDIS · Horizon Europe / H2020 / FP7'],
          ['aria', 'UK', t('英国 ARIA'), 'Advanced Research + Invention Agency'],
        ] as const).map(([key, region, label, subtitle]) =>
          <button key={key} aria-pressed={source === key} className={'source-option ' + (source === key ? 'active' : '')} onClick={() => chooseSource(key)}>
            <span>{region}</span><div><strong>{label}</strong><small>{subtitle}</small></div>{source === key && <Check size={17}/>}
          </button>)}
      </div>
      <p>{t('可从多个资助机构选取项目加入同一个分析篮。')}</p>
    </section>
    <section className="search-panel" aria-label={t('项目检索与筛选')}>
      <form className="search-form" onSubmit={e=>{e.preventDefault();applyQuery(input)}}>
        <Search size={22}/>
        <input aria-label={t('项目关键词')} value={input} maxLength={240} onChange={e=>setInput(e.target.value)} placeholder={t(isAria ? '输入英文关键词、研究者或机构名称' : '输入英文 topic、关键词或 grant 编号，例如 machine learning')}/>
        <button className="button primary" type="submit">{t('搜索项目 ')}<ArrowRight size={16}/></button>
      </form>
      {isUkri && <div className="catalogue-links">
        <a href={RESEARCH_ENGLAND_FUNDING} target="_blank" rel="noreferrer">{t('Research England 官方资助记录')} <ExternalLink size={14}/></a>
        <span>{t('Research England 的机构拨款和竞争性资助结果由 UKRI 单独发布。')}</span>
      </div>}
      {isAria && <div className="catalogue-links">
        <a href={ARIA_DIRECTORY} target="_blank" rel="noreferrer">{t('ARIA 官方项目目录')} <ExternalLink size={14}/></a>
        <a href={ARIA_FUNDING} target="_blank" rel="noreferrer">{t('ARIA 资助机会')} <ExternalLink size={14}/></a>
      </div>}
      {!isAria && <div className="identity-panel"><div className="identity-heading"><h3>{t('按研究者或大学查找')}</h3><p>{t('可与关键词、项目类型和年份筛选一起使用。')}</p></div>
        {isEu?<><form className="entity-search" onSubmit={e=>{e.preventDefault();setInstitution(institutionInput.trim());setPage(1)}}><label htmlFor="eu-institution">{t('按大学 / 机构查找')}</label><div className="entity-input-row"><input id="eu-institution" maxLength={120} value={institutionInput} onChange={e=>setInstitutionInput(e.target.value)} placeholder={t('例如 University of Liverpool')}/><button className="button secondary" type="submit"><Search size={15}/>{t('搜索机构项目')}</button></div></form>{institution&&<div className="entity-selected"><span>{t('已筛选：')}{institution}</span><button type="button" className="icon-button" aria-label={t('取消大学筛选')} onClick={()=>{setInstitution('');setInstitutionInput('');setPage(1)}}><X size={14}/></button></div>}<p className="identity-note">{t('欧盟按大学或机构名称搜索，包含协调和参与项目。CORDIS 未提供稳定的个人负责人目录，暂不支持按人名筛选。')}</p></>:<div className="entity-grid"><EntitySearch kind="person" selected={person?{...person,url:''}:null} onSelect={entry=>{setPerson(entry);setPage(1)}}/><EntitySearch kind="organisation" selected={university} onSelect={entry=>{setUniversity(entry);setPage(1)}}/></div>}
        {(person||university||institution)&&<button type="button" className="text-button identity-expand" onClick={()=>{setFrom(2006);setTo(YEAR);setCategory('');setStatus('');setPage(1)}}>{t('扩大到全部年份、类型和状态')}<ArrowRight size={14}/></button>}
      </div>}
      <div className="topic-row"><span>{t("按主题探索")}</span><div className="topics">{TOPICS.map(([label,term])=><button key={label} className={'topic '+(query===term?'chosen':'')} onClick={()=>applyQuery(term)}>{t(label)}</button>)}</div></div>
      {isAria ? <div className="filter-row">
        <label>{t('ARIA 计划')}
          <select value={programme} onChange={e=>{setProgramme(e.target.value);setPage(1)}}>
            <option value="">{t('全部计划')}</option>
            {ariaProgrammes.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label>{t('项目类型')}
          <select value={category} onChange={e=>{setCategory(e.target.value);setPage(1)}}>
            <option value="">{t('全部类型')}</option>
            {ARIA_CATEGORIES.map(name => <option key={name} value={name}>{ariaCategoryLabel(name, t)}</option>)}
          </select>
        </label>
        <label>{t('项目状态')}
          <select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}>
            <option value="">{t('全部状态')}</option>
            {ARIA_STATUSES.map(name => <option key={name} value={name}>{statusLabel(name, t)}</option>)}
          </select>
        </label>
      </div> :
      <div className="filter-row">
        {isUkri && <label className="council-filter">
          {t('UKRI 资助机构')}
          <select name="funder" value={funder} onChange={e=>{setFunder(e.target.value);setPage(1)}}>
            <option value="">{t('全部可检索资助机构')}</option>
            {UKRI_COUNCILS.map(code => <option key={code} value={code}>
              {councilLabel(code)}{COUNCIL_NAMES[code] ? ' · ' + t(COUNCIL_NAMES[code]) : ''}
            </option>)}
          </select>
        </label>}
        {isEu&&<label>{t("框架计划")}<select value={programme} onChange={e=>{setProgramme(e.target.value);setPage(1)}}><option value="">{t("全部框架计划")}</option><option value="HORIZON">Horizon Europe</option><option value="H2020">Horizon 2020</option><option value="FP7">FP7</option></select></label>}<label>{t("项目类型")}<select value={category} onChange={e=>{setCategory(e.target.value);setPage(1)}}><option value="">{t("全部类型")}</option>{projectCategories.map(c=><option key={c} value={c}>{t(c)}</option>)}</select></label><label>{t("项目状态")}<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">{t("全部状态")}</option>{isEu?<><option value="SIGNED">{t("已签约 SIGNED")}</option><option value="CLOSED">{t("已结束 CLOSED")}</option><option value="TERMINATED">{t("已终止 TERMINATED")}</option></>:<><option value="Active">{t("在研 Active")}</option><option value="Closed">{t("已结束 Closed")}</option></>}</select></label><label>{t("起始年份")}<select value={from} onChange={e=>{setFrom(+e.target.value);if(+e.target.value>to)setTo(+e.target.value);setPage(1)}}>{Array.from({length:YEAR-2005},(_,i)=>2006+i).map(y=><option key={y}>{y}</option>)}</select></label><span className="year-dash">—</span><label>{t("结束年份")}<select value={to} onChange={e=>{setTo(+e.target.value);if(+e.target.value<from)setFrom(+e.target.value);setPage(1)}}>{Array.from({length:YEAR-2005},(_,i)=>2006+i).map(y=><option key={y}>{y}</option>)}</select></label><span className="filter-hint">{t("年份按项目开题年 · 主题已映射英文关键词")}</span></div>}
    </section>
    {person&&<section className="researcher-banner"><div><span className="eyebrow">{isEu?t("COORDINATOR PORTFOLIO · 协调机构项目"):t("RESEARCHER PORTFOLIO · 研究者项目")}</span><h2><Users size={19}/>{data?.researcher?.name||person.name}</h2><p>{isEu?t("已切换到此机构协调的欧盟项目，可继续按主题、框架计划和年份筛选。这是机构组合，不代表同一位个人 PI。"):t("正在显示此人的 UKRI 关联项目。可按资助机构、主题、年份和类型筛选。每条记录下方显示公开的参与角色。")}</p></div><div className="researcher-banner-actions">{data?.researcher&&<a href={data.researcher.url} target="_blank" rel="noreferrer">{t("UKRI 人员页 ")}<ExternalLink size={13}/></a>}<button className="button secondary" onClick={()=>{setPerson(null);setPage(1)}}><X size={14}/>{t('取消{entity}筛选',{entity:entityName})}</button></div></section>}
    {error&&<div className="error" role="alert">{t(error)}<button className="text-button" onClick={()=>setRetry(x=>x+1)}>{t("重新连接")}</button></div>}
    <div className={isAria ? "stats-grid aria-stats" : "stats-grid"} aria-busy={loading}><div className="stat-card"><div className="stat-label">{t("匹配项目 ")}<Search size={16}/></div><strong>{loading?'—':data?.total.toLocaleString()??'—'}</strong><span>{query?t("关键词：")+query:t("全部主题")} · {isAria ? programme || (category ? ariaCategoryLabel(category, t) : t("全部项目类型")) : category || t("全部项目类型")}</span></div>{!isAria && <div className="stat-card"><div className="stat-label">{t("最近完整年度 ")}<TrendingUp size={16}/></div><strong>{loading?'—':last?.count.toLocaleString()??'—'}<em>{t("项")}</em>{!loading&&change!==null&&<span className={'delta '+(change<0?'down':'')}>{change>0?'+':''}{change.toFixed(1)}%</span>}</strong><span>{last?previous?t('{year} 年，对比 {previous} 年',{year:last.year,previous:previous.year}):t('{year} 年',{year:last.year}):t("所选范围没有完整年度")} {t(" · 按数量统计")}</span></div>}<button className="stat-card basket-stat" onClick={()=>setView('lab')}><div className="stat-label">{t("我的分析篮 ")}<Layers3 size={16}/></div><strong>{selected.length}<em>/ 8</em><ArrowUpRight size={24}/></strong><span>{t("挑选项目，比较研究问题、方法和成果")}</span></button></div>
    {view==='discover'&&<>{!isAria && <section className="chart-card compact-chart"><div className="section-head"><div><h2>{t("主题的年度足迹")}</h2><p>{t("当前检索条件下的完整项目计数")}</p></div><button className="text-button" onClick={()=>setView('trends')}>{t("查看研究走向 ")}<ArrowRight size={15}/></button></div>{loading?<div className="chart-loading"><div className="skeleton"/></div>:<Chart series={data?.series||[]}/>}<div className="chart-foot"><span><i className="legend-dot"/>{t("项目开题数量")}</span><span>{t("* 当前年不完整，含报告滞后")}</span></div></section>}
      <section className="results-section"><div className="section-head"><div><h2>{t("项目发现 ")}<span className="count-badge">{data?.total.toLocaleString()??'…'}</span></h2><p>{t("打开项目查看摘要与成果，点击右侧加入分析篮。")}</p></div><div className="result-actions"><label className="sr-only" htmlFor="sort">{t("排序")}</label><select id="sort" value={sort} onChange={e=>{setSort(e.target.value);setPage(1)}}>{!isAria && <><option value="newest">{t("最新开题")}</option><option value="oldest">{t("最早开题")}</option></>}<option value="value">{t("金额从高到低")}</option><option value="relevance">{t("相关性")}</option></select><button className="button secondary" disabled={!data?.awards.length} onClick={()=>saveFile(source+'-current-page.csv',csv(data!.awards),'text/csv;charset=utf-8')}><ArrowDownToLine size={15}/> {t(" 导出本页")}</button></div></div>
      {!isAria && <div className="group-toolbar"><div className="segmented" aria-label={t("项目展示方式")}><button aria-pressed={!grouped} className={!grouped?'active':''} onClick={()=>setGrouped(false)}>{t("按项目查看")}</button><button aria-pressed={grouped} className={grouped?'active':''} onClick={()=>setGrouped(true)}><Users size={13}/> {t('按{entity}分组',{entity:entityName})}</button></div><span>{isEu?t("按 CORDIS 协调机构编号归组 · 点击机构查看跨年份项目"):t("按 grant 项目负责人（PI）归组 · 点击姓名查看跨年份项目")}</span></div>}
      {grouped&&data&&<p className="group-scope">{t('当前页 {count} 个项目，分为 {groups} 组。可检索同一{entity}其他页面和年份的记录；缺少对应编号的记录单独保留。',{count:data.awards.length,groups:groups.length,entity:entityName})}</p>}
      <div className={'project-table '+(grouped?'grouped-table':'')}>
        {!grouped&&<div className="table-header"><span>{t(isAria ? "项目" : "项目 / GRANT")}</span><span>{t(isAria ? "机构 / 研究者" : "牵头机构 / 负责人")}</span><span>{t(isAria ? "资助金额" : "资助金额 / 周期")}</span><span>{t("分析")}</span></div>}
        {loading?<div className="loading"><LoaderCircle className="spin" size={22}/> {t(isAria ? '正在检索 ARIA 项目…' : '正在检索 {source} 项目与完整年度计数…',{source:sourceName})}</div>:data?.awards.length?(grouped?groups.map(g=><section className="investigator-group" key={g.key}><header className="investigator-group-head"><div><div className="investigator-name"><Users size={16}/>{t(g.name)}<span className="count-badge">{t('本页 {count} 项',{count:g.awards.length})}</span></div><p>{[...new Set(g.awards.map(a=>a.organisation))].join(' / ')}{!g.id?t(" · 对应编号缺失，单独保留"):''}</p></div><div className="group-actions">{g.id&&<button className="text-button" onClick={()=>showResearcher(g.awards[0])}>{g.kind==='organisation'?t("查看此机构协调的项目"):t("查看此人全部项目")} <ArrowRight size={14}/></button>}<button className="button secondary" disabled={!!busy||g.awards.every(a=>selected.some(x=>x.id===a.id))} onClick={()=>addGroup(g.awards)}>{t("本组加入分析")}</button></div></header>{g.awards.map(a=><ProjectRow key={a.id} award={a} selected={selected} onOpen={setProject} onSelect={toggle} onResearcher={showResearcher}/>)}</section>):data.awards.map(a=><ProjectRow key={a.id} award={a} selected={selected} onOpen={setProject} onSelect={toggle} onResearcher={showResearcher}/>)):<div className="empty-state"><Search size={30}/><h3>{error?t("暂未读取项目"):t("没有匹配项目")}</h3><p>{t(isAria ? "可以缩短关键词或清除计划、类型和状态筛选。" : "可以缩短关键词、扩大年份范围，或选择“全部类型”。")}</p></div>}
      </div>
      {data&&<><div className="pagination"><span>{t('本页 {count} 项 / 共 {total} 项',{count:data.awards.length,total:data.total.toLocaleString()})}{data.total>10000?t(" · API 最多浏览前 10,000 项，请收窄条件"):''}</span><div><button aria-label={t("上一页")} disabled={page<=1||loading} className="icon-button" onClick={()=>setPage(p=>p-1)}><ChevronLeft size={17}/></button><span>{data.page} / {Math.max(1,data.pages)}</span><button aria-label={t("下一页")} disabled={page>=data.pages||loading} className="icon-button" onClick={()=>setPage(p=>p+1)}><ChevronRight size={17}/></button></div></div>{(!isAria || data.awards.length > 0) && <p className="source-note">
        {isAria && missingAmount === data.awards.length ? t('本页项目均未公开金额。') : t('仅本页已公开金额合计 {amount}{missing}。', {
          amount: t(money(pageAmount, isEu ? 'EUR' : 'GBP')),
          missing: missingAmount ? t('；{0} 项金额未公开', {'0': missingAmount}) : '',
        })}
        {t(isAria ? 'ARIA 金额为公开项目资助额，单位为英镑。' : isEu ? '金额为 EU contribution（欧盟资助额），不是总成本或年度支出；SIGNED 仅表示签约，不等于当前在研。' : '金额为 API 的 funded value，不能当作年度支出；转移项目可能重复。')}
      </p>}</>}
      </section></>}
    {view==='trends'&&!isAria&&<section className="chart-card trend-view"><div className="section-head"><div><h2>{t("研究走向 / 年度对照")}</h2><p>{person?(data?.researcher?.name||person.name)+' · ':''}{query||t("所有主题")} · {category||t("全部类型")} · {status||t("全部状态")}</p></div><div className="segmented"><button className={metric==='count'?'active':''} onClick={()=>setMetric('count')}>{t("项目数")}</button><button className={metric==='share'?'active':''} onClick={()=>setMetric('share')}>{t('{source} 同类占比',{source:sourceName})}</button></div></div>{loading?<div className="loading"><LoaderCircle className="spin"/>{t("正在读取年度统计…")}</div>:<Chart series={data?.series||[]} metric={metric}/>}
      <div className="chart-foot"><span><i className="legend-dot"/>{metric==='count'?t("当前主题项目数"):t(isEu ? '主题项目数 ÷ {source} 同类型、同状态、同框架项目数' : '主题项目数 ÷ {source} 同类型、同状态项目数',{source:sourceName})}</span><span>{t("* 未完整年度")}</span></div><div className="method-callout"><TrendingUp size={21}/><div><strong>{t("把数量与占比放在一起看")}</strong><p>{t("项目数增加、占比也上升，才更支持“该主题在此组合中变得更活跃”。关键词覆盖、数据补录和报告延迟仍会影响判断；这些记录不能给出申请成功率。")}</p></div></div>
      <div className="annual-table"><table><thead><tr><th>{t("开题年份")}</th><th>{t("主题项目数")}</th><th>{t('{source} 同类项目数',{source:sourceName})}</th><th>{t("主题占比")}</th><th>{t("数据口径")}</th></tr></thead><tbody>{data?.series.map(s=><tr key={s.year}><td>{s.year}</td><td>{s.count.toLocaleString()}</td><td>{s.baseline.toLocaleString()}</td><td>{s.share===null?'—':s.share.toFixed(2)+'%'}</td><td><span className={'tag '+(s.partial?'amber':'neutral')}>{s.partial?t("未完整年度"):t("历史记录")}</span></td></tr>)}</tbody></table></div><button className="button secondary" disabled={!data} onClick={()=>saveFile(source+'-annual-trend.json',JSON.stringify({query:data!.filters,refresh:data!.refresh,series:data!.series,source:data!.source},null,2),'application/json')}><ArrowDownToLine size={15}/>{t("导出年度数据与口径")}</button><p className="source-note">{t('年度统计覆盖当前条件下完整匹配记录。分母为同年份、同类型、同状态{framework}的{source}项目，不限定当前负责人或协调机构。全主题且未限定负责人或机构时占比为 100%。资助决策时间、实际支出和拒绝申请不在该口径内。',{framework:isEu?t('、同框架计划'):'',source:sourceName})}</p>
    </section>}
    {view==='lab'&&<div className="lab-grid"><section className="lab-main chart-card"><div className="section-head"><div><h2><FlaskConical size={20}/>{t("研究机会分析")}</h2><p>{t("从人工选择的项目入手，保留每一步判断的证据。")}</p></div><span className="tag teal">ChatGPT</span></div>
      {selected.length===0?<div className="empty-state"><Layers3 size={36}/><h3>{t("先放入几个值得比较的项目")}</h3><p>{t("从同一 topic 选择近期项目，也可以加入早期项目作对照。")}</p><button className="button primary" onClick={()=>setView('discover')}>{t("去探索项目 ")}<ArrowRight size={16}/></button></div>:<><div className="selected-list">{selectedGroups.map(g=><section className="basket-investigator-group" key={g.key}><h3><Users size={14}/>{t(g.name)}<span>{g.awards.length} {t(" 项")}{g.kind==='organisation'?t(" · 协调机构"):''}{!g.id?t(" · 对应编号缺失，单独保留"):''}</span></h3>{g.awards.map(renderSelectedProject)}</section>)}
        {selectedAria.length > 0 && <section className="basket-investigator-group">
          <h3><Layers3 size={14}/>{t('ARIA 项目')}</h3>
          {selectedAria.map(renderSelectedProject)}
        </section>}
      </div><label className="question-label" htmlFor="question">{t("这次特别想弄清什么？")}<span>{t("可选")}</span></label><textarea id="question" maxLength={1600} rows={3} placeholder={t("例如：这些项目怎样验证研究方法？有什么还缺证据、适合做 pilot study 的问题？")} value={question} disabled={!!busy} onChange={e=>{setQuestion(e.target.value);setBrief(null)}}/>
      <div className="analysis-actions"><button className="button primary" disabled={!!busy||loading||!data} onClick={()=>prepare('copy')}>{busy==='copy'?<LoaderCircle size={16} className="spin"/>:<Copy size={16}/>}{t("复制到 ChatGPT 分析")}</button><a className="button secondary" href="https://chatgpt.com/" target="_blank" rel="noreferrer">{t("打开 ChatGPT")}<ExternalLink size={14}/></a><button className="text-button" disabled={!!busy||loading||!data} onClick={()=>prepare('download')}>{busy==='download'?<LoaderCircle size={15} className="spin"/>:<ArrowDownToLine size={15}/>}{t("导出证据包")}</button></div><p className="small muted">{t("复制内容包含当前语言的分析提示词、公开项目资料和可用的年度统计。粘贴到 ChatGPT 后即可分析或继续追问。")} {t(" 每次最多 8 个项目、每项纳入前 18 条成果；不读取论文全文。")}</p></>}
      {brief&&<details className="brief-preview"><summary>{t("查看已准备的分析提示词与来源")}</summary><pre>{brief.prompt}</pre></details>}
    </section><aside className="lab-aside"><div className="insight-card"><span className="eyebrow">ANALYSIS FRAMEWORK</span><h3>{t("下一步，怎么判断？")}</h3>{[['01',t("分别做了什么"),t("拟解决的问题、采用的方法、公开成果与缺失信息。")],['02',t("路线怎么变化"),t("用年度数量与占比观察走向，区分计划和已完成成果。")],['03',t("还值得做什么"),t("提出差异化问题、最小验证实验，并列出反例和风险。")]].map(([n,title,description])=><div className="framework-item" key={n}><span>{n}</span><div><strong>{title}</strong><p>{description}</p></div></div>)}</div><div className="evidence-card"><h3>{t("结论分三层")}</h3><p><span className="tag teal">{t("公开事实")}</span>{t("项目与成果记录支持的内容")}</p><p><span className="tag neutral">{t("AI 归纳")}</span>{t("对多项研究的概括与比较")}</p><p><span className="tag amber">{t("机会假设")}</span>{t("需要新证据验证的研究方向")}</p><a href={UKRI_COUNCILS_URL} target="_blank" rel="noreferrer">{t("查看 UKRI 各理事会 ")}<ArrowUpRight size={14}/></a><a href="https://ec.europa.eu/info/funding-tenders/opportunities/portal/" target="_blank" rel="noreferrer">{t("查看欧盟 Funding &amp; Tenders ")}<ArrowUpRight size={14}/></a><a href={ARIA_FUNDING} target="_blank" rel="noreferrer">{t("ARIA 资助机会")} <ArrowUpRight size={14}/></a></div></aside></div>}
    <footer className="page-footer">
      <div>
        <span>RESEARCH RADAR <span className="footer-dot">·</span> UKRI + EUROPE + ARIA</span>
        <p className="footer-copyright">
          © 2026 Xue Yong @ University of Liverpool<br/>
          <a href="mailto:xue.yong@Liverpool.ac.uk">xue.yong@Liverpool.ac.uk</a>
        </p>
      </div>
      <span>{t("先读证据，再提问题。")}<button onClick={()=>setHelp(true)}>{t("查看数据口径 ")}<ArrowUpRight size={12}/></button></span>
    </footer>
    </div></main>{selected.length>0&&view!=='lab'&&<div className="basket-bar"><span><Layers3 size={17}/><strong>{selected.length}</strong>{t('个项目待比较')}</span><button onClick={()=>setView('lab')}>{t("进入 ChatGPT 分析 ")}<ArrowRight size={16}/></button></div>}{notice&&<div className="toast" role="status"><span>{t(notice.message,notice.values)}</span><button aria-label={t("关闭提示")} onClick={()=>setNotice(null)}><X size={15}/></button></div>}{project&&<ProjectDialog key={project} id={project} onClose={()=>setProject(null)} onSelect={toggle} onResearcher={showResearcher} selected={selected}/>} {help&&<HelpDialog onClose={()=>setHelp(false)}/>}</div>;
}
function HelpDialog({onClose}:{onClose:()=>void}) {
  const {t}=useLanguage();
  const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{ref.current?.showModal()},[]);
  return <dialog className="project-dialog help-dialog" ref={ref} onClose={onClose} onClick={e=>{if(e.target===ref.current)onClose()}}><div className="dialog-head"><span className="eyebrow">DATA & METHODOLOGY</span><button className="icon-button" aria-label={t("关闭说明")} onClick={onClose}><X size={20}/></button></div><h2>{t("数据与分析方法")}</h2><p className="language-note">{t("语言偏好保存在当前浏览器。项目标题和摘要保留官方原文。")}</p><h3>{t("项目从哪里来？")}</h3><p>{t("英国侧通过 UKRI Gateway to Research 检索七个研究理事会和 Innovate UK 的公开项目。可按资助机构单独检索。Research England 的机构拨款和竞争性资助结果由 UKRI 单独发布。欧盟侧通过 CORDIS 检索，支持 Horizon Europe、Horizon 2020 和 FP7。UKRI 和 CORDIS 数据缓存约 10 分钟。顶部的 CORDIS 日期是当前页的最新记录更新时间。")}</p>
    <p>{t('ARIA 数据来自官方公开项目目录，可按关键词、计划、类型和状态检索。由于目录缺少统一的开题日期，ARIA 项目不参与年度趋势统计。')}</p><h3>{t("“按主题”如何检索？")}</h3><p>{t("主题按钮映射到英文检索词，再交给当前官方数据源搜索。目前是关键词检索，尚未建立语义向量索引。中文自由输入不会自动翻译；使用英文关键词和不同同义词交叉检查覆盖。")}</p><h3>{t("如何按人名或大学搜索？")}</h3><p>{t("英国侧输入英文人名或大学名称，点击查找后选择官方记录。两种筛选可以叠加，并保留关键词、项目类型和年份；可一键扩大到全部年份、类型和状态。同名不同编号不自动合并。欧盟按机构名称查询协调及参与项目，暂不提供人名目录。")}</p><h3>{t("同一作者如何归组？")}</h3><p>{t("当前页按 UKRI 项目负责人的人员编号归组。同名但编号不同的研究者分别显示，缺少编号的项目单独显示。点击姓名可查询该研究者从 2006 年至今的公开 UKRI 关联项目。每条记录标明已公开的参与角色。")}</p><h3>{t("欧盟项目怎样归组与统计？")}</h3><p>{t("CORDIS 通用公开记录没有稳定的个人 PI 编号，因此按协调机构编号归组，可查询该机构协调的跨年份项目。机构组合不等同于某个人的研究路线，不会按机构、联系人或论文作者猜测 PI。项目详情展示公开合作机构。SIGNED 是官方签约状态，可能含未来开题或已过计划结束日的项目，不能直接等同在研。")}</p><p>{t("欧盟年度统计逐年查询完整结果总数。分母保留框架计划、类型、状态和年份，移除关键词和机构筛选。欧盟金额为 ecMaxContribution，单位是 EUR。UKRI 和 ARIA 金额单位是 GBP。金额按币种显示和汇总。成果日期为记录更新日，详情保留已公开的论文发表年份等元数据。")}</p><h3>{t("统计代表什么？")}</h3><p>{t("UKRI 年度数量按项目开题年统计，覆盖所选资助机构和其他当前筛选条件。计算主题占比时，分母保留资助机构、开题年、项目类型和状态，移除关键词、研究者和机构筛选。当前年尚未结束，历史数据也可能补录。查看历史布局时可选择全部状态。")}</p><p>{t("金额取 totalGrantValue；未公开值保留为空。只汇总当前页金额，不用它推算全组合或年度支出；转移项目可能重复。API 最多浏览前 10,000 个结果，可按年份收窄条件。默认不含今年之后的开题年份。")}</p><h3>{t("在 ChatGPT 中如何分析？")}</h3><p>{t("复制内容包括服务器重新获取的官方摘要、每项最多 18 条关联成果及可用的年度计数。人工选择的最多 8 个项目只用于逐项目对比，不能代表整个领域。仅有标题和元数据时，不能判断论文具体结论。缺少公开成果、搜索命中少，都不能证明项目失败或研究空白。")}</p><p>{t("研究机会是待验证的假设。只有已获资助项目，没有未获批申请，无法估算获批概率。判断未来资助方向还需补充当前战略、开放 call 和领域论文。浏览器仅在本机保存所选项目。复制后到 ChatGPT 中粘贴分析，也可下载证据包留存。")}</p><div className="source-links"><a href={ARIA_DIRECTORY} target="_blank" rel="noreferrer">{t("ARIA 官方项目目录")}</a><a href={ARIA_FUNDING} target="_blank" rel="noreferrer">{t("ARIA 资助机会")}</a><a href="https://cordis.europa.eu/about/search" target="_blank" rel="noreferrer">{t("CORDIS 检索说明 ↗")}</a><a href="https://cordis.europa.eu/about/services" target="_blank" rel="noreferrer">{t("CORDIS 数据服务 ↗")}</a><a href="https://gtr.ukri.org/swagger" target="_blank" rel="noreferrer">{t("官方 API 文档 ↗")}</a><a href="https://gtr.ukri.org/find-research-and-innovation/understanding-the-data-on-gtr" target="_blank" rel="noreferrer">{t("官方数据说明 ↗")}</a><a href={UKRI_COUNCILS_URL} target="_blank" rel="noreferrer">{t("UKRI 理事会名单")}</a></div></dialog>;
}
