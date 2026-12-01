import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const root=path.resolve(import.meta.dirname,'..'),output=path.join(root,'.sites-runtime/language-tests.mjs');
mkdirSync(path.dirname(output),{recursive:true});
const page=readFileSync(path.join(root,'app/page.tsx'),'utf8');
buildSync({stdin:{contents:page+"\nexport {HelpDialog,ProjectRow,Chart,ProjectDialog};\nexport {LanguageProvider} from '../components/language-provider';\nexport {translate,preferredLocale} from '../lib/i18n';\n",resolveDir:path.join(root,'app'),sourcefile:'language-test-entry.tsx',loader:'tsx'},jsx:'automatic',bundle:true,platform:'node',format:'esm',packages:'external',outfile:output,logLevel:'silent'});
const {default:Home,HelpDialog,ProjectRow,Chart,ProjectDialog,LanguageProvider,translate,preferredLocale}=await import(pathToFileURL(output).href);
const render=(component,locale)=>renderToStaticMarkup(React.createElement(LanguageProvider,{initialLocale:locale},component));
const visible=html=>html.replace(/<[^>]*>/g,' ').replace(/中文/g,'').replace(/\s+/g,' ');
test('English home translates navigation, topic buttons and accessible filters without changing source values',()=>{
  const html=render(React.createElement(Home),'en'),text=visible(html);
  for(const label of ['Discover projects','Research trends','UKRI projects','EU projects','UK ARIA','Artificial intelligence','Search projects','Project type','Search by person name','Search by university / organisation'])assert.ok(html.includes(label),label);
  assert.doesNotMatch(text,/[\u3400-\u9fff]/);
  assert.ok(html.includes('value="Research Grant"'));assert.ok(html.includes('value="Active"'));
  assert.match(html,/aria-label="Switch to English" aria-pressed="true"/);
});
test('Chinese remains available, and help text is fully available in English',()=>{
  const html=render(React.createElement(Home),'zh');assert.ok(html.includes('探索项目'));assert.ok(html.includes('欧盟项目'));assert.ok(html.includes('英国 ARIA'));
  assert.match(html,/aria-label="切换到中文" aria-pressed="true"/);
  const help=render(React.createElement(HelpDialog,{onClose:()=>{}}),'en');assert.ok(help.includes('Where do the projects come from?'));assert.doesNotMatch(visible(help),/[\u3400-\u9fff]/);
});
test('UKRI starts with all searchable councils and links to Research England separately', () => {
  const english = render(React.createElement(Home), 'en');
  const filter = english.match(/<select name="funder">([\s\S]*?)<\/select>/)?.[1];
  assert.ok(filter, 'Expected a UKRI funder picker');
  assert.match(filter, /value="" selected="">All searchable UKRI councils/);
  for (const code of ['AHRC', 'BBSRC', 'EPSRC', 'ESRC', 'MRC', 'NERC', 'STFC', 'INNOVATE UK']) {
    assert.ok(filter.includes('value="' + code + '"'), code);
  }
  assert.doesNotMatch(filter, /Research England/);
  assert.match(english, /Official Research England funding records/);
  assert.ok(english.includes('https://www.ukri.org/what-we-do/what-we-have-funded/research-england/'));
  const chinese = render(React.createElement(Home), 'zh');
  assert.match(chinese, /UKRI 资助机构/);
  assert.match(chinese, /医学研究理事会/);
});
test('UK project labels distinguish councils and keep labels for saved EPSRC awards', () => {
  const award = {
    id: 'example-project', title: 'Official project title', reference: 'REF-1',
    organisation: 'Official University', investigator: 'Official Researcher', investigatorId: 'person-1',
    category: 'Research Grant', status: 'Active', start: '2025-01-01', end: '2026-01-01',
    amount: 50000, currency: 'GBP',
  };
  const row = (additional) => render(React.createElement(ProjectRow, {
    award: { ...award, ...additional }, selected: [], onOpen: () => {}, onSelect: () => {}, onResearcher: () => {},
  }), 'en');
  assert.match(row({ fundingSource: 'ukri', funder: 'MRC' }), /MRC · REF-1/);
  assert.match(row({ fundingSource: 'ukri', funder: 'INNOVATE UK' }), /Innovate UK · REF-1/);
  assert.match(row({ fundingSource: 'epsrc' }), /EPSRC · REF-1/);
  assert.match(row({ fundingSource: 'epsrc' }), /View all UKRI projects associated with Official Researcher/);
});
test('project labels, empty amounts and chart tooltips translate while official content remains unchanged',()=>{
  const award={id:'eu-798926',fundingSource:'eu',title:'Official project title',reference:'798926',organisation:'Official University',coordinatorId:'999903840',investigator:'个人负责人未公开',category:'RIA',currency:'EUR',amount:null,status:'SIGNED',start:'2020-01-01',end:'2022-01-01'};
  const row=render(React.createElement(ProjectRow,{award,selected:[],onOpen:()=>{},onSelect:()=>{},onResearcher:()=>{}}),'en');
  assert.ok(row.includes('Official project title'));assert.ok(row.includes('Official University'));assert.ok(row.includes('Amount unavailable'));assert.ok(row.includes('Signed'));assert.doesNotMatch(visible(row),/[\u3400-\u9fff]/);
  const chart=render(React.createElement(Chart,{series:[{year:2020,count:2,baseline:10,share:20,partial:false}]}),'en');assert.ok(chart.includes('2020: 2 projects, 20.00% share'));
  const dialog=render(React.createElement(ProjectDialog,{id:award.id,selected:[],onClose:()=>{},onSelect:()=>{},onResearcher:()=>{}}),'en');assert.ok(dialog.includes('Loading the abstract and public outputs'));
});
test('ARIA rows retain the official programme and researcher and omit missing dates', () => {
  const award = {
    id: 'aria-example', fundingSource: 'aria', title: 'Official project title', reference: '',
    programme: 'Official ARIA programme', category: 'Opportunity seed', status: 'Boosted',
    organisation: 'Official University', investigator: 'Official Researcher', investigatorId: null,
    start: '', end: '', amount: 50000, currency: 'GBP',
  };
  const row = React.createElement(ProjectRow, {award, selected: [], onOpen: () => {}, onSelect: () => {}, onResearcher: () => {}});
  const english = render(row, 'en');
  assert.match(english, /ARIA/);
  assert.match(english, /Opportunity seed · Official ARIA programme/);
  assert.match(english, /Official Researcher/);
  assert.match(english, /Boosted/);
  assert.match(english, /£50,000/);
  assert.doesNotMatch(english, /EPSRC|\? — \?|[\u3400-\u9fff]/);
  assert.match(render(row, 'zh'), /机会种子项目 · Official ARIA programme/);
});
test('saved preferences, language links and dynamic error messages remain usable',()=>{
  assert.equal(preferredLocale('','en'),'en');assert.equal(preferredLocale('?lang=zh','en'),'zh');assert.equal(preferredLocale('?lang=invalid','en'),'en');assert.equal(preferredLocale('',null),'zh');
  assert.equal(translate('en','UKRI 返回 502，请稍后重试。'),'UKRI returned 502. Please try again later.');
  assert.equal(translate('en','当前页 {count} 个项目，分为 {groups} 组。可检索同一{entity}其他页面和年份的记录；缺少对应编号的记录单独保留。',{count:20,groups:5,entity:'coordinator'}).includes('20 projects in 5 groups'),true);
});
