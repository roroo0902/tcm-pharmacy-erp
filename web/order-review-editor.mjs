import {money,pricingTotal} from './receipt-pricing.mjs';
import {bindOrderReview,projectedStock} from './order-review-sort.mjs';

const identity=l=>JSON.stringify([l.sheet,l.code,l.name]);
const valid=q=>Number.isInteger(q)&&q>=1&&q<=1000000;
const mismatch='訂貨品項或數量不一致，請返回重新預覽。';

// Input nodes stay in server order even after sorting. Only quantities are copied
// into the original draft, never the inventory, price calculation or weekly plan.
export function orderReviewModel(draft,preview){
 const index=new Map(preview.map((l,i)=>[identity(l),i]));
 const positions=draft.lines.map(l=>index.get(identity(l)));
 if(draft.action!=='訂貨'||preview.length!==draft.lines.length||index.size!==preview.length||
    new Set(positions).size!==preview.length||positions.some((i,j)=>{
     const row=preview[i],l=draft.lines[j];
     return !row||row.quantity!==l.quantity||row.unitPriceCents!==l.unitPriceCents||!!row.manual!==!!l.manual;
    }))throw Error(mismatch);
 const baseline=pricingTotal(draft.lines).cents;
 return values=>{
  if(values.length!==preview.length)throw Error(mismatch);
  const changed=[];
  const lines=preview.map((row,i)=>{
   const n=Number(values[i]),quantity=valid(n)?n:null;
   if(quantity!==row.quantity)changed.push(i);
   const amountCents=quantity!==null&&row.unitPriceCents!==undefined?quantity*row.unitPriceCents:undefined;
   return {...row,quantity,amountCents};
  });
  if(lines.some(l=>l.quantity===null))return {lines,changed,issue:'請輸入 1 到 1,000,000 的整數，返回時保留上次有效數量。'};
  let cost;
  try{cost=pricingTotal(lines);}catch(error){return {lines,changed,issue:error.message};}
  const count=lines.reduce((n,l)=>n+l.quantity,0);
  const next={...draft,lines:draft.lines.map((l,j)=>({...l,quantity:lines[positions[j]].quantity}))};
  if(draft.shortageLinks)next.shortageLinks=draft.shortageLinks.map(link=>{
   const j=draft.lines.findIndex(l=>l.sheet===link.sheet&&l.code===link.code);
   if(j<0)throw Error(mismatch);
   const q=next.lines[j].quantity;
   return {...link,quantity:link.quantity===draft.lines[j].quantity?q:Math.min(link.quantity,q)};
  });
  return {lines,changed,next,count,...cost,delta:cost.cents-baseline};
 };
}

export const orderHint='可按 −／＋ 或直接輸入訂貨數量。預計庫存以全數到貨計算，完成進貨登錄後才更新實際庫存。';
const fmt=n=>n.toLocaleString('zh-TW');

export function orderSummary(edit){
 const {lines,issue,count,cents,missing,delta}=edit;
 const items='共 '+lines.length+' 項';
 if(issue)return '<span>'+items+'</span><p class="price-total">訂貨金額待核對</p>';
 const change=delta?'<span class="order-delta">'+(missing?'已填單價':'')+(delta>0?'增加 ':'減少 ')+money(Math.abs(delta))+'</span>':'';
 const total=(missing?'已填單價小計':'訂貨金額合計')+'：'+money(cents)+(missing?'（'+missing+' 項未提供單價）':'');
 return '<span>'+items+'　·　'+fmt(count)+' 瓶</span>'+change+'<p class="price-total">'+total+'</p>';
}

function orderNote(edit,preview,esc){
 if(edit.issue)return esc(edit.issue);
 if(!edit.changed.length)return orderHint;
 if(edit.changed.length>1)return '已調整 '+edit.changed.length+' 項訂貨數量，請重新核對數量。';
 const i=edit.changed[0],old=preview[i],line=edit.lines[i];
 const pieces=[esc(line.name)+'訂貨量 '+fmt(old.quantity)+' → '+fmt(line.quantity)+' 瓶'];
 if(Number.isFinite(line.before))pieces.push('預計庫存 '+fmt(projectedStock(old))+' → '+fmt(projectedStock(line))+' 瓶');
 if(line.amountCents!==undefined)pieces.push('訂貨小計 '+money(old.amountCents)+' → '+money(line.amountCents));
 return pieces.map(p=>'<span>'+p+'</span>').join('');
}

export function bindOrderEditor(root,commit,preview,model,state,label,esc){
 // Sorting moves complete rows. Capture the server order just once.
 const inputs=[...root.querySelectorAll('[data-review-qty]')];
 const steps=[...root.querySelectorAll('[data-review-step]')];
 const note=root.querySelector('[data-review-note]'),summary=root.querySelector('[data-order-summary]');
 const values=()=>inputs.map(el=>el.value);
 let lastValid=preview.map(l=>l.quantity);
 function update(){
  const edit=model(values());
  const retained=edit.lines.map((l,i)=>l.quantity??lastValid[i]);
  if(!edit.issue||!model(retained).issue)lastValid=retained;
  inputs.forEach((input,i)=>{
   const row=input.closest('tr'),line=edit.lines[i];
   row.classList.toggle('purchase-edited',line.quantity!==preview[i].quantity);
   row.querySelector('[data-label="入帳後預計庫存"]').textContent=line.quantity===null?'—':String(projectedStock(line));
   row.querySelector('[data-label="訂貨小計（元）"]').textContent=line.amountCents===undefined?'—':money(line.amountCents);
  });
  for(const b of steps){
   const q=edit.lines[Number(b.dataset.reviewIndex)].quantity;
   b.disabled=q===(b.dataset.reviewStep==='1'?1000000:1);
  }
  syncHeader(edit.lines);
  summary.innerHTML=orderSummary(edit);
  note.innerHTML=orderNote(edit,preview,esc);
  commit.disabled=!!edit.issue;
  commit.textContent=edit.issue||edit.changed.length?'重新核對數量':label;
 }
 inputs.forEach(input=>input.addEventListener('input',update));
 for(const b of steps)b.onclick=()=>{
  const i=Number(b.dataset.reviewIndex),input=inputs[i],q=Number(input.value);
  input.value=String(Math.min(1000000,Math.max(1,(valid(q)?q:lastValid[i])+Number(b.dataset.reviewStep))));
  update();
 };
 const syncHeader=bindOrderReview(root,preview,{state,readLines:()=>model(values()).lines});
 update();
 return (returning=false)=>{
  const edit=model(returning?lastValid:values());
  if(edit.issue)throw Error(edit.issue);
  return edit.changed.length?edit.next:null;
 };
}
