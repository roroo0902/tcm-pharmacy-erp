import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudDraft,cloudPlan} from '../src/cloud-transaction.mjs';
const make=(action='進貨')=>({kind:'tcm-cloud',version:1,id:'ERP-test-12345678',action,date:'2026-10-29',actor:'QA',note:'測試',lines:[{sheet:'科達單方',code:'QA',name:'測試品',quantity:5}]});
const row={sheet:'科達單方',code:'QA',name:'測試品',stock:10,row:173,sheetId:1};
test('cancelling after delivery and losses reads current stock, without changing the original order or replaying its weekly edit',()=>{
 const d=cloudDraft({...make('訂貨'),version:2,currency:'TWD',lines:[{...make().lines[0],unitPriceCents:12000}]});
 const ordered=cloudPlan(d,[row]).lines;
 Object.assign(ordered[0],{orderBefore:'',orderAfter:5});
 const e={draft:d,lines:ordered},snapshot=structuredClone(e);
 const cancel=cloudDraft({...d,id:'ERP-cancel-12345',action:'取消訂貨',reverses:d.id});
 const [line]=cloudPlan(cancel,[{...row,stock:14,row:4}],[e]).lines;
 assert.deepEqual([line.before,line.after,line.row,line.amountCents],[14,14,4,60000]);
 assert.equal('orderAfter' in line,false);
 line.orderBefore=5;line.orderAfter='';
 assert.deepEqual(e,snapshot);
});
test('unmatched or unreadable stock never appears as a current quantity on an order cancellation',()=>{
 const d=cloudDraft(make('訂貨')),e={draft:d,lines:cloudPlan(d,[row]).lines};
 const cancel=cloudDraft({...d,id:'ERP-cancel-12345',action:'取消訂貨',reverses:d.id});
 for(const rows of [[],[row,row],[{...row,name:'替代品'}],[{...row,formula:'=1'}],[{...row,stock:-1}],[{...row,stock:''}]]){
  const [line]=cloudPlan(cancel,rows,[e]).lines;
  assert.equal(line.before,'待核對');
  assert.equal(line.after,'待核對');
 }
});

test('order cancellation preserves stock, requires original and cannot cancel twice',()=>{const d=cloudDraft(make('訂貨')),p=cloudPlan(d,[row]),e={draft:d,lines:p.lines};const cancel=cloudDraft({...d,id:'ERP-cancel-12345',action:'取消訂貨',reverses:d.id});assert.equal(cloudPlan(cancel,[row],[e]).lines[0].after,10);assert.throws(()=>cloudPlan(cancel,[],[]));assert.throws(()=>cloudPlan(cancel,[],[e,{draft:{...cancel,id:'ERP-other-12345'}}]));});
test('receipt adds, order never adds stock',()=>{assert.equal(cloudPlan(cloudDraft(make()),[row]).lines[0].after,15);assert.equal(cloudPlan(cloudDraft(make('訂貨')),[row]).lines[0].after,10);});
test('catalog does not use historical quantities or overwrite existing code/name',()=>{assert.equal(cloudPlan(cloudDraft(make('建檔')),[]).lines[0].after,5);assert.throws(()=>cloudPlan(cloudDraft(make('建檔')),[row]),/已存在/);assert.throws(()=>cloudPlan(cloudDraft(make('建檔')),[{...row,code:'other'}]),/已存在/);});
test('idempotent retry and conflicting ID',()=>{const d=cloudDraft(make()),p=cloudPlan(d,[row]),events=[{draft:d,lines:p.lines}];assert.equal(cloudPlan(d,[{...row,stock:15}],events).duplicate,true);assert.throws(()=>cloudPlan({...d,note:'changed'},[row],events),/內容不同/);});
test('reject blank fractional negative and duplicate lines',()=>{for(const q of ['',null,1.5,-1,1000001,0]){const d=make();d.lines[0].quantity=q;assert.throws(()=>cloudDraft(d));}const d=make();d.lines.push({...d.lines[0]});assert.throws(()=>cloudDraft(d),/重複/);});
test('reject invalid dates, missing actor, unknown sheets and stock formulas',()=>{for(const date of ['2026-02-30','10/29'])assert.throws(()=>cloudDraft({...make(),date}));assert.throws(()=>cloudDraft({...make(),actor:''}));for(const stock of ['',null,-1,0.5])assert.throws(()=>cloudPlan(cloudDraft(make()),[{...row,stock}]));assert.throws(()=>cloudPlan(cloudDraft(make()),[{...row,formula:'=1'}]));});
test('exact identity and duplicate cloud codes are rejected',()=>{assert.throws(()=>cloudPlan(cloudDraft(make()),[{...row,name:'other'}]));assert.throws(()=>cloudPlan(cloudDraft(make()),[row,row]));});
test('reversal checks original, original lines, already reversed, and remaining stock',()=>{const d=cloudDraft(make()),p=cloudPlan(d,[row]),e={draft:d,lines:p.lines};const reverse=cloudDraft({...d,id:'ERP-reverse-12345',action:'沖銷',reverses:d.id});assert.equal(cloudPlan(reverse,[{...row,stock:15}],[e]).lines[0].after,10);assert.throws(()=>cloudPlan(reverse,[row],[]));assert.throws(()=>cloudPlan(reverse,[row],[e,{draft:{...reverse,id:'ERP-other-12345'}}]));assert.throws(()=>cloudPlan(reverse,[{...row,stock:0}],[e]));const bad=structuredClone(reverse);bad.lines[0].quantity=4;assert.throws(()=>cloudPlan(bad,[row],[e]));});

test('mixed receipt creates new item only on explicit flag and preserves idempotency and reversal',()=>{
 const d=cloudDraft({...make(),lines:[make().lines[0],{sheet:'科達單方',code:'NEW',name:'新品',quantity:2,create:true}]});
 const plan=cloudPlan(d,[row]);assert.equal(plan.lines[1].before,0);assert.equal(plan.lines[1].after,2);
 const event={draft:d,lines:plan.lines};assert.equal(cloudPlan(d,[],[event]).duplicate,true);
 assert.throws(()=>cloudPlan(d,[row,{...row,code:'NEW',name:'新品'}]),/已存在/);
 const reversal=cloudDraft({...d,id:'ERP-reverse-1234',action:'沖銷',reverses:d.id,note:'撤銷'});
 assert.equal(cloudPlan(reversal,[{...row,stock:15},{...row,code:'NEW',name:'新品',stock:2}],[event]).lines[1].after,0);
 assert.throws(()=>cloudDraft({...d,action:'訂貨'}),/標記/);
});
test('priced receipt reversal restores original cell values and preserves later writes',()=>{
 const receipt=cloudDraft({...make(),version:2,currency:'TWD',lines:make().lines.map(l=>({...l,unitPriceCents:20100}))});
 const originalRow={...row,price:200,updateDate:{formulaValue:'=TODAY()-1'}};
 const first={draft:receipt,lines:cloudPlan(receipt,[originalRow]).lines,time:'2026-10-29T00:00:00.000Z'};
 assert.deepEqual(first.lines[0].updateDateAfter,{stringValue:'2026/10/29'});
 const current={...originalRow,stock:15,price:201,updateDate:first.lines[0].updateDateAfter};
 const reverse=cloudDraft({...receipt,id:'ERP-rtest-12345',action:'沖銷',reverses:receipt.id,note:'驗收沖銷'});
 const restored=cloudPlan(reverse,[current],[first]).lines[0];
 assert.equal(restored.after,10);
 assert.equal(restored.priceAfter,200);
 assert.deepEqual(restored.updateDateAfter,{formulaValue:'=TODAY()-1'});
 const newerLoss=cloudPlan(reverse,[{...current,lastLossAt:'2026-10-29T01:00:00.000Z'}],[first]).lines[0];
 assert.equal(newerLoss.priceAfter,200);
 assert.equal(newerLoss.updateDateAfter,undefined);
 const later=cloudDraft({...receipt,id:'ERP-newer-12345'});
 const second={draft:later,lines:cloudPlan(later,[current]).lines};
 const olderReversal=cloudPlan(reverse,[{...current,stock:20}],[first,second]).lines[0];
 assert.equal(olderReversal.priceAfter,undefined);
 assert.equal(olderReversal.updateDateAfter,undefined);
 const reverseSecond=cloudDraft({...later,id:'ERP-rtest-67890',action:'沖銷',reverses:later.id,note:'驗收沖銷'});
 const cascade=cloudPlan(reverseSecond,[current],[first,second,{draft:reverse,lines:[olderReversal]}]).lines[0];
 assert.equal(cascade.priceAfter,200);
 assert.deepEqual(cascade.updateDateAfter,originalRow.updateDate);
});
test('legacy receipt without a saved date keeps the current F cell and restores only evidenced prices',()=>{
 const receipt=cloudDraft({...make(),version:2,currency:'TWD',lines:[{...make().lines[0],unitPriceCents:20100}]});
 const current={...row,stock:15,price:201,updateDate:{stringValue:'2026/10/29'}};
 const event={draft:receipt,lines:[{...receipt.lines[0],before:10,after:15,priceBefore:200,priceAfter:201}],time:'2026-10-29T00:00:00.000Z'};
 const reverse=cloudDraft({...receipt,id:'ERP-legacy-undo',action:'沖銷',reverses:receipt.id});
 const untouched=cloudPlan(reverse,[current],[event]).lines[0];
 assert.equal(untouched.priceAfter,200);
 assert.equal(untouched.updateDateAfter,undefined);
 const changed=cloudPlan(reverse,[{...current,price:220}],[event]).lines[0];
 assert.equal(changed.after,10);
 assert.equal(changed.priceAfter,undefined);
});
