import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {arrivalFields,arrivalIndex} from '../web/arrival-fields.mjs';
import {mountArrivals} from '../web/arrival-review.mjs';
import {supplierCache,receiptGridCache,overviewCache,clearCatalogReads} from '../web/recent-read.mjs';

const read=file=>readFileSync(file,'utf8').replaceAll('\r\n','\n');
const sheet='測試單方',code='TEST01',name='測試品';

test('Pages resolves the order, receipt, history and shortage modules to the released files',()=>{
 const {imports}=JSON.parse(read('index.html').match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
 const entry='./web/arrival-review.mjs';
 for(const key of [entry,'./web/pending-review.mjs','./web/pending-styles.mjs','./web/arrival-fields.mjs','./web/legacy-arrivals.mjs','./src/arrival-summary.mjs','./web/shortage.mjs?v=shortageCards3']){
  const [file,version]=imports[key].split('?');
  assert.equal(file,key.split('?')[0]);
  assert.match(version,/^v=.+/);
  assert.ok(read(file).length>0);
 }
 const bundle=read('web/hosted-app.js');
 assert.ok(bundle.includes('當筆缺藥率＝缺少瓶數 ÷ 訂購瓶數'));
 assert.ok(bundle.includes('syncArrivals'));
 assert.doesNotMatch(bundle,/缺藥率採最近 10 次/);
});

test('Apps Script projection and browser agree for the latest order, including pending and rechecks',()=>{
 const gas=read('gas/cloud/Shortage.gs'),ctx=vm.createContext({});
 assert.ok(gas.includes(read('src/arrival-summary.mjs').replaceAll('export ','').trim()));
 vm.runInContext(gas,ctx);
 const group=(received,flags={})=>({sheet,closed:true,lines:[{code,name,quantity:10,received}],...flags});
 for(const [latest,status,percent] of [
  [group(0),'缺藥','100%'],[group(7),'部分缺藥','30%'],[group(10),'到齊','0%'],
  [group(0,{closed:false}),'待到貨',''],[group(0,{closed:false,review:true}),'待核對','']
 ]){
  const groups=[latest,group(4)];
  const display=arrivalFields(arrivalIndex(groups),{code,name:sheet,drug:name});
  const [[key,drug,ordered,received,flag]]=ctx.arrivalRows_(groups);
  assert.equal(key,sheet+'|'+code);
  assert.equal(drug,name);
  assert.equal(flag,status);
  assert.equal(display.stockout,status);
  assert.equal(display.shortage,percent);
  assert.equal(display.rate,received===''?null:(ordered-received)/ordered*100);
 }
});

test('closing, reopening and resyncing invalidate previously read K/L values without posting stock',async t=>{
 const info={},button={},select={},count={},writes=[],requests=[];
 const bar={querySelector:k=>k==='[role=status]'?info:k==='[data-refresh-arrivals]'?button:{querySelector:()=>({})}};
 const row={querySelector:()=>count,querySelectorAll:()=>group.closed?[]:[4,3].map(value=>({value,validity:{valid:true}}))};
 const detail={querySelector:()=>({}),querySelectorAll:()=>[row]};
 let save;
 const footer={querySelector:()=>save,append:b=>{save=b;}};
 const dialog={setAttribute(){},addEventListener(){},querySelector:k=>({select,footer,'[data-detail]':detail})[k]||{},
  showModal(){this.open=true;},close(){this.open=false;},remove(){}};
 const root={append(){},addEventListener(){},removeEventListener(){}};
 const line={code,name,quantity:10,received:0,choices:[{id:'rec1',quantity:4},{id:'rec2',quantity:3}]};
 const group={sheet,id:'order1',key:'key1',closed:false,lines:[line]};
 const rpc=(op,input)=>{
  requests.push(op);
  if(op==='saveArrival'){
   writes.push(input);
   group.closed=input.kind==='close';group.revision=input.operationId;
   line.received=group.closed?7:0;
   return {operationId:input.operationId};
  }
  return {groups:[group],revision:'rev1'};
 };
 const globals={
  document:{createElement:k=>k==='div'?bar:k==='dialog'?dialog:{dataset:{},remove(){}}},
  window:{addEventListener(){},removeEventListener(){}},localStorage:{setItem(){}},
  google:{script:{run:{withSuccessHandler:ok=>({withFailureHandler:()=>({erpHosted:(op,input)=>ok(rpc(op,input))})})}}}
 };
 for(const [k,v] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,k);
  t.after(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k];});
  Object.defineProperty(globalThis,k,{configurable:true,value:v});
 }
 t.after(clearCatalogReads);
 const caches=[supplierCache,receiptGridCache,overviewCache];
 const prime=()=>Promise.all(caches.map(c=>c.read(()=>({stockout:'前次結果'}))));
 const check=()=>caches.forEach(c=>assert.equal(c.peek(),undefined));
 const review=mountArrivals(root,{after(){}},String,{review:true,photo:true});
 await prime();
 await button.onclick();
 assert.ok(supplierCache.peek());
 assert.match(count.textContent,/部分缺藥 30%/);
 await save.onclick();
 check();
 assert.deepEqual(writes[0].used,[[code,'rec1',4],[code,'rec2',3]]);
 assert.match(info.textContent,/已結單/);
 await prime();
 await button.onclick();
 select.value='0';select.onchange();
 await save.onclick();
 check();
 assert.equal(writes[1].kind,'open');
 assert.match(info.textContent,/重新開啟/);
 await prime();
 await review.refresh(false,null,true);
 check();review.stop();
 assert.deepEqual(requests,['readArrivals','saveArrival','readArrivals','readArrivals','saveArrival','readArrivals','syncArrivals']);
});

test('new orders show read-only results after sync and the manual no-show action only while waiting',async t=>{
 const info={},button={},legacy={querySelector:()=>({})},select={},detail={},requests=[],listeners=new Map();
 const bar={querySelector:k=>k==='[role=status]'?info:k==='[data-refresh-arrivals]'?button:legacy};
 let marker;
 const footer={querySelector:()=>marker,append:b=>{marker=b;}};
 const dialog={setAttribute(){},addEventListener(){},querySelector:k=>({select,footer,'[data-detail]':detail})[k]||{},
  showModal(){this.open=true;},close(){this.open=false;},remove(){}};
 const root={append(){},addEventListener(){},removeEventListener(){}};
 const line={code,name,quantity:10,received:0,choices:[]};
 const group={sheet,date:'2026-12-23',id:'order1',key:'key1',closed:false,autoOrder:true,lines:[line]};
 const rpc=(op,data)=>{
  requests.push(op);
  if(op==='saveArrival'){
   assert.equal(data.kind,'missing');assert.deepEqual(data.used,[]);
   group.noDelivery=true;group.revision=data.operationId;line.confirmed=true;
   return {operationId:data.operationId};
  }
  return {groups:[group],revision:'rev1'};
 };
 const globals={
  document:{createElement:k=>k==='div'?bar:k==='dialog'?dialog:{dataset:{},remove(){marker=undefined;}}},
  window:{addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k),confirm:()=>true},
  localStorage:{setItem(){}},
  google:{script:{run:{withSuccessHandler:ok=>({withFailureHandler:()=>({erpHosted:(op,input)=>ok(rpc(op,input))})})}}}
 };
 for(const [k,v] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,k);
  t.after(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k];});
  Object.defineProperty(globalThis,k,{configurable:true,value:v});
 }
 t.after(clearCatalogReads);
 const review=mountArrivals(root,{after(){}},String,{review:true,photo:true});
 assert.match(info.textContent,/AI 進貨入帳後自動/);
 await button.onclick();
 assert.match(detail.innerHTML,/待到貨/);assert.equal(marker.textContent,'標記整批未到');
 await marker.onclick();assert.match(info.textContent,/已記錄整批未到/);
 await button.onclick();
 assert.match(detail.innerHTML,/缺藥 100%/);assert.equal(marker.textContent,'取消手動標記');
 delete group.noDelivery;group.autoReceived=true;line.received=7;line.automatic=true;
 listeners.get('erp-synced')();await new Promise(resolve=>setImmediate(resolve));
 assert.match(info.textContent,/自動更新 K、L/);
 assert.equal(requests.at(-1),'readArrivals');
 await button.onclick();
 assert.match(detail.innerHTML,/部分缺藥 30%/);
 assert.doesNotMatch(detail.innerHTML,/input|結單/);assert.equal(marker,undefined);
 line.columnReceived=7;line.postedReceived=5;
 await button.onclick();
 assert.match(detail.innerHTML,/M 欄 7 瓶，網站入帳 5 瓶，取較大值/);
 assert.match(info.textContent,/不會增加庫存/);
 assert.match(detail.innerHTML,/部分缺藥 30%/);assert.equal(marker,undefined);
 assert.equal(requests.filter(v=>v==='saveArrival').length,1);
 review.stop();assert.equal(listeners.has('erp-synced'),false);
});
