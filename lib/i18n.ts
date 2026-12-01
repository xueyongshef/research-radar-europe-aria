import { ENGLISH } from './translations';

export type Locale = 'zh' | 'en';
export type Translator = (message:string, values?:Record<string,string|number>) => string;
export const LANGUAGE_KEY = 'research-radar-language-v1';
export const isLocale = (value:unknown):value is Locale => value==='zh'||value==='en';
export function preferredLocale(search:string, saved:string|null):Locale {
  const requested=new URLSearchParams(search).get('lang');
  return isLocale(requested)?requested:isLocale(saved)?saved:'zh';
}
export function translate(locale:Locale, message:string, values:Record<string,string|number>={}):string {
  let text=message;
  if(locale==='en') {
    const key=message.trim(), translated=ENGLISH[key];
    if(translated!==undefined)text=message.slice(0,message.indexOf(key))+translated+message.slice(message.indexOf(key)+key.length);
    else {
      const status=message.match(/^(UKRI|CORDIS) 返回 (\d+)，请稍后重试。$/);
      if(status)text=`${status[1]} returned ${status[2]}. Please try again later.`;
    }
  }
  return text.replace(/\{([a-zA-Z0-9_]+)\}/g,(token,key)=>Object.hasOwn(values,key)?String(values[key]):token);
}
export const translator=(locale:Locale):Translator=>(message,values)=>translate(locale,message,values);
