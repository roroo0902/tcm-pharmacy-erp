import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arrivalQueue,arrivalForm,arrivalDraft,inventoryQueue,filterQueue} from '../web/pending-review.mjs';
import {checkDialog} from '../web/overview-checks.mjs';

const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const item=(code,overrides={})=>({name:'丹參',code,quantity:2,received:0,edit:{target:'E'},choices:[],...overrides});
const g=(id,lines,other={})=>({key:'key-'+id,sheet:'範例單方',date:'2026-11-26',id,lines,legacy:true,byItem:true,...other});
const groups=[
 g('new',[item('A1',{edit:{target:'M'}})],{byItem:false,legacy:false,autoOrder:true}),
 g('top',[item('A1'),item('A2'),item('A3',{confirmed:true,received:1,edit:{target:'E',value:1}}),
  item('A4',{edit:null,confirmed:true,decisionId:'old'}),item('A5',{review:true,edit:null})]),
 g('old',[item('A2',{edit:{target:'history'}})]),
 g('other',[item('A2',{name:'山藥'})],{sheet:'其他單方'})
];
const rows=()=>arrivalQueue(groups);

test('pending queue is per latest supplier and code, with waiting, held and confirmed items separate',()=>{
 const all=rows();
 assert.equal(all.length,6);
 assert.deepEqual(filterQueue(all,{mode:'pending'}).map(x=>x.line.code).sort(),['A2','A2','A5']);
 assert.deepEqual(filterQueue(all,{mode:'waiting'}).map(x=>x.g.id),['new']);
 assert.deepEqual(filterQueue(all,{mode:'done'}).map(x=>x.line.code).sort(),['A3','A4']);
 assert.deepEqual(filterQueue(all,{mode:'pending',supplier:'範例單方',q:' a2 '}).map(x=>x.g.id),['top']);
 assert.equal(filterQueue(all,{mode:'pending',q:'山藥'}).length,1);
 assert.equal(filterQueue(all,{mode:'pending',q:'2026-11'}).length,3);
 assert.equal(filterQueue(all,{mode:'pending',q:'不存在'}).length,0);
});

test('direct arrival drafts distinguish unknown, zero, partial, full, correction and reset',()=>{
 const find=c=>rows().find(x=>x.line.code===c);
 const fresh=find('A2'),saved=find('A3');
 assert.equal(arrivalDraft(fresh,'').rate,null);
 assert.equal(arrivalDraft(fresh,'').item,undefined);
 assert.equal(arrivalDraft(fresh,'0').rate,1);
 assert.deepEqual(arrivalDraft(fresh,'1').item,{key:'key-top',code:'A2',target:'E',value:1});
 assert.equal(arrivalDraft(fresh,'1').rate,.5);
 assert.equal(arrivalDraft(fresh,'2').short,0);
 assert.equal(arrivalDraft(saved,'1').item,undefined);
 assert.equal(arrivalDraft(saved,'').item.value,'clear');
 assert.equal(arrivalDraft(saved,'').rate,null);
 assert.equal(arrivalDraft({...fresh,line:{...fresh.line,edit:{target:'M',fallback:2}}},'1').effective,2);
 for(const value of ['-1','1.1','1e2','  ','1234567890123456'])assert.ok(arrivalDraft(fresh,value).error);
 for(const c of ['A4','A5'])assert.equal(arrivalDraft(find(c),'1').item,undefined);
});
test('pending and completed manual quantities can be changed in the app without sheet redirects',()=>{
 const find=c=>rows().find(x=>x.line.code===c);
 for(const c of ['A2','A3']){
  const html=arrivalForm(find(c),esc);
  assert.match(html,/data-pq-qty/);assert.match(html,/儲存到貨量/);
  assert.doesNotMatch(html,/href=|前往原表|更正 E/);
 }
 assert.match(arrivalForm(find('A3'),esc),/value="1"/);
 const posted={...find('A2'),line:item('A2',{postedReceived:5,edit:{target:'M',fallback:5}})};
 assert.match(arrivalForm(posted,esc),/入帳 5 瓶/);
 assert.doesNotMatch(arrivalForm(find('A4'),esc),/data-pq-qty/);
 assert.match(arrivalForm(find('A4'),esc),/配對/);
 assert.doesNotMatch(arrivalForm({...find('A2'),line:item('A2',{name:'<img src=x>'})},esc),/<img src=x>/);
 assert.doesNotMatch(readFileSync('web/legacy-arrivals.mjs','utf8'),/更正 E|sheetLink\(|試算表填妥/);
});
test('inventory queue lists a multi-issue item once and opens in-place correction without links',()=>{
 const base={gid:51,row:3,name:'範例單方',brand:'範例',category:'單方',drug:'荷葉',code:'',stockRaw:'',bottles:null};
 const source=[{...base,id:'1',warning:'缺編號'},{...base,row:4,id:'2',warning:'負庫存',stockRaw:'-1',bottles:-1,code:'A11'},
  {...base,row:5,id:'3',code:'A12',stockRaw:'2',bottles:2,warning:''}];
 const all=inventoryQueue(source);
 assert.equal(all.length,2);
 for(const issue of ['code','missing'])assert.deepEqual(filterQueue(all,{issue}).map(x=>x.row.id),['1']);
 assert.equal(filterQueue(all,{q:'a11',issue:'negative'}).length,1);
 const html=checkDialog(source[0],source,esc,{inline:true}).details;
 assert.equal(html.match(/data-correct=/g).length,2);
 assert.doesNotMatch(html,/href=|前往原表/);
 assert.match(html,/未拆封瓶數/);
});
