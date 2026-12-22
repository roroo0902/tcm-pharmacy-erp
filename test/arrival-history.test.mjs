import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {mountArrivals} from '../web/arrival-review.mjs';
import {clearCatalogReads} from '../web/recent-read.mjs';

const name='大黃濃縮錠',sheet='天明單方',code='A001';
const lot=(date,quantity)=>({date,quantity,id:'ERP-8f05e785'});
const order=(date,quantity,received,choices=[],flags={})=>({
 sheet,id:'ERP-de0bbe06',date,closed:true,
 lines:[{name,code,quantity,received,choices,confirmed:true}],...flags
});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// Exercise the same history click and fields as the catalog, with only the host
// and the read-only Apps Script response replaced.
async function open(t,groups){
 const bar={querySelector:()=>({querySelector:()=>({})})},dialog={setAttribute(){},addEventListener(){},querySelector:()=>({}),showModal(){this.open=true;},close(){},remove(){}};
 let click;
 const root={append(){},addEventListener:(type,fn)=>{if(type==='click')click=fn;},removeEventListener(){}};
 let view;
 t.after(()=>view?.stop());
 const globals={
  window:{addEventListener(){},removeEventListener(){}},
  document:{createElement:tag=>tag==='dialog'?dialog:bar},
  google:{script:{run:{withSuccessHandler:ok=>({withFailureHandler:()=>({erpHosted:op=>{
   assert.equal(op,'readArrivals');ok({groups,revision:'active'});
  }})})}}}
 };
 for(const [k,value] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,k);
  t.after(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k];});
  Object.defineProperty(globalThis,k,{value,configurable:true});
 }
 t.after(clearCatalogReads);
 view=mountArrivals(root,{after(){}},esc,{redraw(){}});
 await view.refresh();
 const [row]=view.apply([{name:sheet,code,drug:name}]);
 assert.ok(row.arrivalKey);
 click({target:{closest:()=>({dataset:{arrivalName:name,arrivalHistory:row.arrivalKey}})}});
 assert.ok(dialog.open);
 const html=dialog.innerHTML;
 const text=html.replace(/<style[\s\S]*?<\/style>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
 return {row,html,text};
}

test('history shows missing bottles, dates and the catalog rate without transaction or matching details',async t=>{
 const {row,text}=await open(t,[order('2026-11-19',5,2,[lot('2026-11-28',2)])]);
 assert.equal(row.shortage,'60%');
 assert.doesNotMatch(text,/de0bbe06|8f05e785|配對|結單|A001/);
 assert.match(text,/大黃濃縮錠 天明 ／ 單方 缺藥率 60%/);
 assert.match(text,/訂貨日期 訂貨量 到貨量 缺藥量 2026\/11\/19 5 瓶 2 瓶 3 瓶 到貨日期 2026\/11\/28/);
});

test('M totals have no invented delivery date and do not duplicate the posted receipt in history',async t=>{
 const current=order('2026-12-25',10,7,[lot('2026-12-26',5)]);
 Object.assign(current.lines[0],{columnReceived:7,postedReceived:5});
 const previous=order('2026-12-22',10,4);
 Object.assign(previous.lines[0],{columnReceived:4,postedReceived:0});
 const {row,text}=await open(t,[current,previous]);
 assert.equal(row.shortage,'30%');
 assert.match(text,/7 瓶 3 瓶 30%.*2026\/12\/26 · 5 瓶.*M 欄 7 瓶，網站入帳 5 瓶，取較大值/);
 assert.match(text,/4 瓶 6 瓶 60%.*到貨日期 未記錄.*M 欄 4 瓶，網站入帳 0 瓶/);
});

test('two allocated shipments remain separate, chronological and counted once on their own order',async t=>{
 const groups=[order('2026-11-19',5,4,[lot('2026-11-28',2),lot('2026-11-22',2)]),order('2026-10-20',3,3,[lot('2026-10-23',3)])];
 const {text,row}=await open(t,groups);
 assert.equal(row.shortage,'20%');
 assert.match(text,/最新缺藥率 20%/);
 assert.match(text,/2026\/11\/19 5 瓶 4 瓶 1 瓶 20%.*2026\/11\/22.*2 瓶.*2026\/11\/28.*2 瓶.*2026\/10\/20 3 瓶 3 瓶 0 瓶 0%.*2026\/10\/23/);
});

test('latest unconfirmed order does not display potential receipts or reuse an earlier rate',async t=>{
 const group=order('2026-12-01',8,0,[lot('2026-12-02',7)],{closed:false});
 group.lines[0].confirmed=false;
 const {row,text}=await open(t,[group,order('2026-11-16',3,2)]);
 assert.equal(row.shortage,'');
 assert.doesNotMatch(text,/2026.12.02|100%|7 瓶/);
 assert.match(text,/待到貨.*2026\/12\/01 8 瓶 — — 待到貨.*2026\/11\/16 3 瓶 2 瓶 1 瓶 33.3%/);
});

test('confirmed zero and extra deliveries are different from absent data',async t=>{
 const zero=order('2026-11-27',5,0),extra=order('2026-11-26',2,5);
 extra.lines[0].sheetConfirmed=true;extra.lines[0].sheetRow=32;
 const {text}=await open(t,[zero,extra]);
 assert.match(text,/2026\/11\/27 5 瓶 0 瓶 5 瓶 100%/);
 assert.match(text,/2026\/11\/26 2 瓶 5 瓶 0 瓶 0%.*到貨日期 未記錄/);
 assert.doesNotMatch(text,/E32|舊單實收|配對/);
});

test('last ten valid same-product orders keep server priority and exclude unrelated items',async t=>{
 const groups=Array.from({length:12},(_,i)=>order('2026-11-'+(29-i),i+1,i));
 const other=order('2026-11-29',80,20);
 other.lines[0].name='另一藥品';
 groups.splice(1,0,other);
 const {text}=await open(t,groups);
 assert.equal(text.match(/2026\/11\//g)?.length,10);
 assert.match(text,/2026\/11\/29.*2026\/11\/20/);
 assert.doesNotMatch(text,/80 瓶|2026\/11\/19|2026\/11\/18/);
});

test('automatic order history shows only the lots allocated after cancellations and reversals',async t=>{
 const gas=vm.createContext({});
 vm.runInContext(readFileSync('gas/cloud/Shortage.gs','utf8'),gas);
 const tx=(action,id,day,quantity,reverses)=>{
  const date='2027-01-'+day;
  return {time:date+'T16:00:00Z',draft:{action,id,date,reverses,lines:[{sheet,code,name,quantity}]}};
 };
 const orders=[tx('訂貨','first','01',10),tx('訂貨','next','05',4),
  tx('訂貨','latest','10',5),tx('訂貨','void','15',88),tx('取消訂貨','cancel','16',88,'void')];
 const receipts=[tx('進貨','a','02',10),tx('進貨','b','07',3),tx('進貨','c','11',2),
  tx('進貨','d','12',2),tx('進貨','e','13',1),tx('沖銷','undo','14',1,'e')];
 const groups=gas.arrivalGroups_(orders,receipts,[]);
 const {text,row}=await open(t,groups);
 assert.equal(row.shortage,'20%');
 assert.match(text,/最近 3 筆/);
 assert.match(text,/2027\/01\/10 5 瓶 4 瓶 1 瓶 20%.*2027\/01\/11 · 2 瓶 2027\/01\/12 · 2 瓶/);
 assert.match(text,/2027\/01\/05 4 瓶 3 瓶 1 瓶 25%.*2027\/01\/07.*2027\/01\/01 10 瓶 10 瓶 0 瓶 0%/);
 assert.doesNotMatch(text,/88 瓶|2027\/01\/13|2027\/01\/15/);
});
