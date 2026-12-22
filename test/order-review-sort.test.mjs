import test from 'node:test';
import assert from 'node:assert/strict';
import {orderReviewIndices,projectedStock,bindOrderReview} from '../web/order-review-sort.mjs';

const items=[
 {code:'A1027',name:'白朮',before:14,quantity:6},
 {code:'A083',name:'陳皮',before:7,quantity:6},
 {code:'A1024',name:'白芷',before:4,quantity:3},
 {code:'A2',name:'乙',before:0,quantity:12},
 {code:'',name:'手動品項',before:'',quantity:2,manual:true}
];

test('all four review columns support natural and numeric sorting with stable ties and missing values last',()=>{
 const lines=structuredClone(items);
 for(const [key,asc,desc] of [
  ['code',[3,1,2,0,4],[0,2,1,3,4]],
  ['quantity',[4,2,0,1,3],[3,0,1,2,4]],
  ['before',[3,2,1,0,4],[0,1,2,3,4]],
  ['projected',[2,3,1,0,4],[0,1,3,2,4]]
 ]){
  assert.deepEqual(orderReviewIndices(lines,key,false),asc);
  assert.deepEqual(orderReviewIndices(lines,key,true),desc);
 }
 assert.deepEqual(lines,items);
 assert.deepEqual(lines.map(projectedStock),[20,13,7,12,'待核對']);
});

test('sort reorders intact table rows without reordering the order draft or creating a new preview',()=>{
 const lines=structuredClone(items);
 const original=lines.map((line,i)=>({line,subtotal:(i+1)*line.quantity}));
 const body={rows:original,replaceChildren(...rows){this.rows=rows;}};
 const buttons=['code','quantity','before','projected'].map(key=>({
  dataset:{orderSort:key},parentElement:{setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}},
  querySelector:()=>({}),addEventListener(name,handler){assert.equal(name,'click');this.click=handler;}
 }));
 const table={parentElement:{scrollTop:0},tBodies:[body],querySelectorAll:()=>buttons,dataset:{}};
 bindOrderReview({querySelector:()=>table},lines);
 assert.equal(buttons[1].parentElement['aria-sort'],'descending');
 assert.deepEqual(body.rows, [3,0,1,2,4].map(i=>original[i]));
 for(const b of buttons){
  for(const descending of [false,true]){
   table.parentElement.scrollTop=3100;
   b.click();
   assert.equal(table.parentElement.scrollTop,0);
   assert.equal(b.parentElement['aria-sort'],descending?'descending':'ascending');
   assert.equal(buttons.filter(b=>b.parentElement['aria-sort']).length,1);
   orderReviewIndices(items,b.dataset.orderSort,descending).forEach((i,j)=>assert.equal(body.rows[j],original[i]));
   assert.deepEqual(lines,items);
  }
 }
});

test('receipt review uses current valid input, original stock and stable row identity in both directions',async()=>{
 const {receiptReviewHead,receiptReviewValues}=await import('../web/order-review-sort.mjs');
 assert.equal((receiptReviewHead.match(/<button type="button"/g)||[]).length,4);
 assert.deepEqual([...receiptReviewHead.matchAll(/data-order-sort="[^"]+">([^<]+)/g)].map(m=>m[1]),['藥品','本次實收','原庫存','入帳後庫存']);
 const source=items.slice(0,4).map(r=>({...r,after:r.before+r.quantity}));
 const next=receiptReviewValues(source,['1','12','3','']);
 assert.deepEqual(next.map(r=>r.after),[15,19,7,null]);
 assert.deepEqual(orderReviewIndices(next,'after',true),[1,0,2,3]);
 assert.deepEqual(orderReviewIndices(next,'after',false),[2,0,1,3]);
 assert.deepEqual(orderReviewIndices(next,'quantity',true),[1,2,0,3]);
 assert.deepEqual(orderReviewIndices(next,'quantity',false),[0,2,1,3]);
 assert.deepEqual(receiptReviewValues(source,['0','1.5','1000001','-2']).map(r=>r.quantity),[null,null,null,null]);
 assert.deepEqual(source.map(r=>r.quantity),[6,6,3,12]);
});

test('receipt prices keep desktop headers until the mobile card labels take over',async()=>{
 const {receiptReviewStyle,orderReviewStyle}=await import('../web/order-review-sort.mjs');
 assert.match(orderReviewStyle,/@media\(min-width:761px\)\{/);
 assert.match(receiptReviewStyle,/@media\(max-width:760px\)\{\s*#confirm \[data-receipt-review\] thead/);
});

test('while typing, sorted order rows stay put without claiming an obsolete sort direction',()=>{
 const original=items.slice(0,3),body={rows:['a','b','c'],replaceChildren(...r){this.rows=r;}};
 const b={dataset:{orderSort:'quantity'},parentElement:{setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}},querySelector:()=>({}),addEventListener(event,fn){this[event]=fn;}};
 const table={dataset:{},parentElement:{},tBodies:[body],querySelectorAll:()=>[b]};
 const edited=original.map((l,i)=>i?l:{...l,quantity:1});
 let current=original;
 const refresh=bindOrderReview({querySelector:()=>table},original,{readLines:()=>current});
 assert.equal(b.parentElement['aria-sort'],'descending');
 assert.equal(typeof refresh,'function');
 current=edited;refresh(edited);
 assert.deepEqual(body.rows,['a','b','c']);
 assert.equal(b.parentElement['aria-sort'],undefined);
 b.click();
 assert.deepEqual(body.rows,['a','c','b']);
 assert.equal(b.parentElement['aria-sort'],'ascending');
 b.click();
 assert.deepEqual(body.rows,['b','c','a']);
});
