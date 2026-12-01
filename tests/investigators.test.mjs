import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByInvestigator, csv, money } from '../lib/research.ts';

test('a stable UKRI ID groups name variants and institutions together',()=>{
  const a={id:'grant-1',investigatorId:'ABC',investigator:'A. Researcher',organisation:'Old institution'};
  const b={id:'grant-2',investigatorId:'abc',investigator:'Alex Researcher',organisation:'New institution'};
  const input=[a,b];
  const groups=groupByInvestigator(input);
  assert.equal(groups.length,1);
  assert.deepEqual(groups[0].awards,[a,b]);
  assert.deepEqual(input,[a,b]);
});
test('identical names with different IDs are not merged',()=>{
  const groups=groupByInvestigator([{id:'1',investigatorId:'person-1',investigator:'Alex Smith'},{id:'2',investigatorId:'person-2',investigator:'Alex Smith'}]);
  assert.equal(groups.length,2);
});
test('missing IDs, including old saved baskets, stay as separate records',()=>{
  const groups=groupByInvestigator([{id:'1',investigatorId:null,investigator:'Alex Smith'},{id:'2',investigator:'Alex Smith'},{id:'3',investigatorId:null,investigator:''}]);
  assert.equal(groups.length,3);
  assert.equal(groups[2].name,'负责人未公开');
  assert.equal(new Set(groups.map(g=>g.key)).size,3);
});
test('EU coordinators group by organisation ID and remain distinct from people',()=>{
  const groups=groupByInvestigator([
    {id:'uk-1',investigatorId:'999903840',investigator:'A person'},
    {id:'eu-1',fundingSource:'eu',coordinatorId:'999903840',organisation:'Manchester'},
    {id:'eu-2',fundingSource:'eu',coordinatorId:'999903840',organisation:'THE UNIVERSITY OF MANCHESTER'},
    {id:'eu-3',fundingSource:'eu',coordinatorId:null,organisation:'Manchester'},
  ]);
  assert.equal(groups.length,3);
  assert.equal(groups[0].kind,'person');
  assert.equal(groups[1].kind,'organisation');
  assert.equal(groups[1].awards.length,2);
  assert.equal(groups[2].awards.length,1);
});
test('money and CSV preserve currencies and escape spreadsheet formulas',()=>{
  assert.match(money(100,'EUR'),/€/);
  assert.match(money(100),/£/);
  const text=csv([{id:'eu-1',fundingSource:'eu',title:'=HYPERLINK("example")',amount:100,currency:'EUR'}]);
  assert.ok(text.includes('"EUR"'));
  assert.ok(text.includes("\"'=HYPERLINK"));
});
