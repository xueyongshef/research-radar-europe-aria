'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LANGUAGE_KEY, preferredLocale, translator, type Locale, type Translator } from '../lib/i18n';

type LanguageContextValue={locale:Locale;setLocale:(locale:Locale)=>void;t:Translator};
const LanguageContext=createContext<LanguageContextValue>({locale:'zh',setLocale:()=>{},t:translator('zh')});
export function LanguageProvider({children,initialLocale='zh'}:{children:ReactNode;initialLocale?:Locale}) {
  const [locale,setLocale]=useState<Locale>(initialLocale),[ready,setReady]=useState(false);
  useEffect(()=>{
    let saved:string|null=null;try{saved=localStorage.getItem(LANGUAGE_KEY)}catch{}
    setLocale(preferredLocale(window.location.search,saved));setReady(true);
  },[]);
  useEffect(()=>{
    if(!ready)return;
    document.documentElement.lang=locale==='en'?'en':'zh-CN';
    document.title=locale==='en'?'Research Radar · EPSRC + EU':'Research Radar · EPSRC + 欧盟研究资助雷达';
    try{localStorage.setItem(LANGUAGE_KEY,locale)}catch{}
    const url=new URL(window.location.href);url.searchParams.set('lang',locale);window.history.replaceState(window.history.state,'',url);
  },[locale,ready]);
  const value=useMemo(()=>({locale,setLocale,t:translator(locale)}),[locale]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
export const useLanguage=()=>useContext(LanguageContext);

export function LanguageSwitch() {
  const {locale,setLocale}=useLanguage();
  return <div className="language-switch" role="group" aria-label="Language / 界面语言">
    <button type="button" lang="zh-CN" aria-label="切换到中文" aria-pressed={locale==='zh'} className={locale==='zh'?'active':''} onClick={()=>setLocale('zh')}>中文</button>
    <button type="button" lang="en" aria-label="Switch to English" aria-pressed={locale==='en'} className={locale==='en'?'active':''} onClick={()=>setLocale('en')}>English</button>
  </div>;
}
