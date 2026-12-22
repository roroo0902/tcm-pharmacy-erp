const collator=new Intl.Collator('zh-TW',{numeric:true,sensitivity:'base'});
export const projectedStock=line=>Number.isFinite(line.before)&&Number.isFinite(line.quantity)?line.before+line.quantity:'待核對';

const sortHead=columns=>columns.map(([key,label])=>
 `<th scope="col"><button type="button" data-order-sort="${key}">${label}<span aria-hidden="true">↕</span></button></th>`
).join('');

export const orderReviewHead=sortHead([['code','藥品'],['quantity','本次訂貨數量'],['before','原庫存'],['projected','入帳後預計庫存']]);
export const lossReviewHead=sortHead([['code','藥品'],['quantity','本次耗損'],['before','原庫存'],['after','入帳後庫存']]);
export const receiptReviewHead=sortHead([['code','藥品'],['quantity','本次實收'],['before','原庫存'],['after','入帳後庫存']]);

// Values and rows are captured in server order. Invalid edits sort last, never as zero.
export function receiptReviewValues(lines,values){
 return lines.map((line,i)=>{
  const n=Number(values[i]);
  const quantity=Number.isInteger(n)&&n>0&&n<=1000000?n:null;
  const adjusted=Number.isFinite(line.before)&&quantity!==null?line.before+quantity:null;
  const after=quantity===line.quantity?(line.after??line.stockAfter??adjusted):adjusted;
  return {...line,quantity,after};
 });
}

// Sort row indices only. The preview token, draft and original line order stay paired.
export function orderReviewIndices(lines,key,descending){
 const values=lines.map(line=>{
  if(key==='code')return line.code||null;
  const value=key==='projected'?projectedStock(line):line[key];
  return Number.isFinite(value)?value:null;
 });
 return lines.map((_,i)=>i).sort((i,j)=>{
  const a=values[i],b=values[j];
  if(a===null||b===null)return a===b?0:a===null?1:-1;
  const cmp=key==='code'?collator.compare(a,b)||collator.compare(lines[i].name,lines[j].name):a-b;
  return descending?-cmp:cmp;
 });
}

export function bindOrderReview(root,lines,{readLines=()=>lines,state={}}={}){
 const table=root?.querySelector('table[data-order-review]');
 if(!table?.tBodies?.[0])return;
 const body=table.tBodies[0],rows=Array.from(body.rows);
 const buttons=table.querySelectorAll('[data-order-sort]');
 let {key='quantity',descending=true}=state;
 let pending=false;
 function headers(){
  table.dataset.orderReview=pending?'':key;
  for(const button of buttons){
   const active=!pending&&button.dataset.orderSort===key;
   button.title=pending&&button.dataset.orderSort===key?'數量已變更，點選重新排序':'';
   if(active)button.parentElement.setAttribute('aria-sort',descending?'descending':'ascending');
   else button.parentElement.removeAttribute('aria-sort');
   button.querySelector('span').textContent=active?(descending?'↓':'↑'):'↕';
  }
 }
 function render(){
  pending=false;
  headers();
  body.replaceChildren(...orderReviewIndices(readLines(),key,descending).map(i=>rows[i]));
 }
 for(const button of buttons)button.addEventListener('click',()=>{
  descending=!pending&&key===button.dataset.orderSort&&!descending;
  key=button.dataset.orderSort;
  Object.assign(state,{key,descending});
  render();
  table.parentElement.scrollTop=0;
 });
 render();
 // Do not move a stepper out from under the pointer mid-edit. Only show a
 // direction if the displayed order still agrees with the current quantities.
 return edited=>{
  if(key!=='quantity'&&key!=='projected')return;
  const stale=orderReviewIndices(edited,key,descending).some((i,j)=>body.rows[j]!==rows[i]);
  if(stale!==pending){pending=stale;headers();}
 };
}

// Keep the private Apps Script shell and the public page on the same dialog layout.
export const orderReviewStyle=`<style>
#confirm:has([data-order-review]){color:#fff9e9;border-color:#efca77;background:#142c48}
#confirm:has([data-order-review]) h2{color:#fff9ef;border-bottom:1px solid #efca77;margin:0 0 10px;padding-bottom:10px}
#confirm:has([data-order-review]) p{margin:8px 0;line-height:1.55;font-size:15px}
#confirm:has([data-order-review]) .price-total{font-size:clamp(18px,2vw,24px);font-weight:bold;color:#ffda7c;text-align:right;font-variant-numeric:tabular-nums;margin:12px 0}
#confirm:has([data-order-review]) .actions{margin-top:14px;padding-top:16px;border-top:1px solid #efca77;align-items:center}
#confirm:has([data-order-review]) #commit{background:linear-gradient(#ffdd87,#efb94c);color:#112942;border-color:#ffe4a5}
#confirm:has([data-order-review]) #commit:hover{background:#ffe3a4}
#confirm:has([data-order-review]) #cancel{border-color:#e8cc8c;background:transparent}
#confirm:has([data-order-review]) #cancel:hover{background:#304963}
#confirm:has([data-order-review]) #receipt-review-discard{margin-right:auto;order:-1}
#confirm .order-add-disclosure{margin:10px 0;border:1px solid #8b9fb1}
#confirm .order-add-disclosure>summary{padding:8px 12px;min-height:40px}
@media(min-width:761px){
 #confirm:has([data-order-review]){max-width:1120px;padding:clamp(16px,2vw,28px);max-height:94dvh}
 #confirm:has([data-order-review]) .actions button{font-size:15px;min-height:44px}
 #confirm .tablewrap:has([data-order-review]){max-height:clamp(225px,calc(92dvh - 390px),62dvh);overflow:auto;border-color:#ebd7a8;border-radius:8px;margin-top:14px}
 #confirm table[data-order-review]{border-collapse:separate;border-spacing:0;min-width:680px;--order-font:clamp(13px,1.35vw,16px)}
 #confirm [data-order-review] th{position:sticky;top:0;z-index:1;padding:0 5px;text-align:center;white-space:normal;color:#fff8e5;font-size:var(--order-font);font-weight:600;border-right:1px solid #d2c299}
 #confirm [data-order-review] th:first-child{width:25%;text-align:left;padding-left:0}
 #confirm [data-order-review] th:nth-child(2){width:17%}
 #confirm [data-order-review] th:nth-child(3){width:11%}
 #confirm [data-order-review] th:nth-child(4){width:18%}
 #confirm [data-order-review] th:last-child{border-right:0}
 #confirm [data-order-review] th button{display:inline-flex;align-items:center;justify-content:center;gap:5px;width:100%;min-height:48px;padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;color:inherit;font:inherit;letter-spacing:0}
 #confirm [data-order-review] th:first-child button{justify-content:flex-start;padding-left:12px}
 #confirm [data-order-review] th button span{font-size:1.2em}
 #confirm [data-order-review] th:not([aria-sort]):has(button:hover){background:#395675}
 #confirm [data-order-review] th button:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
 #confirm [data-order-review] th[aria-sort]{background:linear-gradient(#ffdf88,#f4c35a);color:#102943}
 #confirm [data-order-review] td{padding:10px 12px;font-size:var(--order-font);border-right:1px solid #e7dfcb}
 #confirm [data-order-review] td:nth-child(n+2):nth-child(-n+4){text-align:center}
 #confirm [data-order-review="code"] td:first-child,
 #confirm [data-order-review="quantity"] td:nth-child(2),
 #confirm [data-order-review="before"] td:nth-child(3),
 #confirm [data-order-review="after"] td:nth-child(4),
 #confirm [data-order-review="projected"] td:nth-child(4){font-weight:bold;background:#fff1c4;color:#122c48}
 #confirm [data-order-review] tr:hover td{box-shadow:inset 0 0 0 50px #ab803412}
}
@media(min-width:761px) and (max-height:680px){
 #confirm:has([data-order-review]){padding:12px 18px}
 #confirm:has([data-order-review]) h2{font-size:20px;margin-bottom:4px;padding-bottom:4px}
 #confirm:has([data-order-review]) p{font-size:14px;margin:4px 0}
 #confirm:has([data-order-review]) .price-total{font-size:19px;margin:6px 0}
 #confirm:has([data-order-review]) .actions{padding-top:8px;margin-top:6px}
 #confirm .tablewrap:has([data-order-review]){margin-top:6px;max-height:max(160px,calc(93dvh - 290px))}
 #confirm .order-add-disclosure{margin:6px 0}
 #confirm [data-order-review] td{padding-block:7px}
}
</style>`;

const quantityStyle=(kind,title)=>`<style>
#confirm:has([data-${kind}-review]) h2::after{content:"${title}";float:right;color:#f1dca4;font:500 15px/36px system-ui,"Microsoft JhengHei",sans-serif;letter-spacing:2px}
#confirm:has([data-${kind}-review]) .${kind}-summary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 12px;color:#dfebf4;font-size:15px;margin:12px 0}
#confirm:has([data-${kind}-review]) .${kind}-summary .price-total{margin:0 0 0 auto}
#confirm:has([data-${kind}-review]) #commit:disabled{background:#b3bcca;border-color:#acb8c4;color:#283f58;box-shadow:none;cursor:not-allowed}
#confirm:has(.${kind}-edited) [data-review-note]{color:#ffde8c}
#confirm [data-${kind}-review] td{vertical-align:middle}
#confirm [data-${kind}-review] td:nth-child(2){padding:8px}
#confirm [data-${kind}-review] .review-quantity{display:flex;justify-content:center;align-items:center;gap:6px;min-width:0}
#confirm [data-${kind}-review] .review-quantity input{appearance:textfield;width:62px;min-width:0;height:36px;min-height:36px;margin:0;padding:0 2px;text-align:center;font-size:18px;font-weight:700;color:#112a43;background:#fffef8;border:1px solid #b7a779;box-shadow:inset 0 1px 2px #172c4214;border-radius:5px}
#confirm .review-quantity input::-webkit-inner-spin-button,#confirm .review-quantity input::-webkit-outer-spin-button{appearance:none;margin:0}
#confirm [data-${kind}-review] .review-quantity button{display:inline-flex;align-items:center;justify-content:center;flex:none;width:35px;min-width:0;height:35px;min-height:35px;line-height:1;margin:0;padding:0 0 2px;border:1px solid #173755;border-radius:5px;font-size:21px;font-weight:500;color:#fff7da;background:linear-gradient(#325371,#233f5d);box-shadow:inset 0 1px 0 #ffffff20,0 2px 0 #0f2844}
#confirm [data-${kind}-review] .review-quantity button:hover{background:#3a6689}
#confirm [data-${kind}-review] .review-quantity :focus-visible{outline:2px solid #3587a5;outline-offset:1px}
#confirm [data-${kind}-review] [data-receipt-link]{display:block;text-align:center;color:#475e72;margin-top:6px;font-weight:500}
#confirm [data-${kind}-review] .${kind}-edited .review-quantity input{background:#fff1c5;border:2px solid #bf8126}
#confirm [data-${kind}-review] .review-quantity input:invalid{background:#ffe5db;border-color:#b75030}
#confirm [data-${kind}-review] tr.${kind}-edited td:first-child{border-left:4px solid #d19839}
#confirm [data-${kind}-review] tr.${kind}-edited td:is(:nth-child(4),:last-child){color:#894914;font-weight:700}
@media(min-width:761px){
 #confirm:has([data-${kind}-review]){max-width:1160px}
 #confirm:has([data-${kind}-review]) #commit{min-width:150px}
 #confirm:has([data-${kind}-review]) #cancel{min-width:112px}
 #confirm .tablewrap:has([data-${kind}-review]){max-height:clamp(180px,calc(93dvh - 382px),62dvh)}
 #confirm [data-${kind}-review] th:nth-child(2){width:max(19%,146px)}
 #confirm [data-${kind}-review] th:nth-child(4){width:15%}
 #confirm [data-${kind}-review] th:nth-child(n+5){width:15%}
 #confirm [data-${kind}-review] .review-quantity{width:100%}
}
@media(max-width:1024px){
 #confirm [data-${kind}-review] .review-quantity button{width:32px}
 #confirm [data-${kind}-review] .review-quantity{gap:4px}
 #confirm [data-${kind}-review] .review-quantity input{width:52px;font-size:16px}
 #confirm [data-${kind}-review] td:nth-child(2){padding-inline:5px}
}
@media(min-width:761px) and (max-height:815px){
 #confirm [data-${kind}-review] td:nth-child(2){padding-block:4px}
 #confirm [data-${kind}-review] .review-quantity button{height:34px;min-height:34px}
 #confirm [data-${kind}-review] .review-quantity input{height:34px;min-height:34px}
}
@media(max-height:680px) and (min-width:761px){
 #confirm .tablewrap:has([data-${kind}-review]){max-height:max(165px,calc(93dvh - 310px))}
 #confirm:has([data-${kind}-review]) .${kind}-summary{margin:6px 0}
 #confirm .review-add-disclosure{margin:6px 0}
}
@media(max-width:760px){
 #confirm [data-${kind}-review] thead{display:block}
 #confirm [data-${kind}-review] thead tr{display:grid;grid-template-columns:1fr 1fr;margin:0;gap:1px;border:1px solid #ceb97c;background:#ceb97c}
 #confirm [data-${kind}-review] thead th{display:block;width:auto;padding:0;border:0}
 #confirm [data-${kind}-review] thead th:nth-child(n+5){display:none}
 #confirm [data-${kind}-review] thead th button{width:100%;padding:8px 2px;min-height:44px;font-size:14px;border:0;border-radius:0;box-shadow:none;background:#213d59;color:#fff9ec}
 #confirm [data-${kind}-review] thead th[aria-sort] button{background:#f7cd6e;color:#112a43}
 #confirm [data-${kind}-review] thead th button span{margin-left:4px}
 #confirm [data-${kind}-review] td:nth-child(2){align-items:center;gap:6px;flex-wrap:wrap;padding-inline:12px}
 #confirm [data-${kind}-review] td:nth-child(2)::before{flex:1 1 60px}
 #confirm [data-${kind}-review] .review-quantity button{width:38px;min-height:44px}
 #confirm [data-${kind}-review] .review-quantity input{height:44px}
 #confirm [data-${kind}-review] [data-receipt-link]{width:100%;text-align:right}
 #confirm:has([data-${kind}-review]) .${kind}-summary{font-size:14px}
 #confirm:has([data-${kind}-review]) h2::after{font-size:13px}
}
#confirm .review-add-disclosure{margin:10px 0;border:1px solid #8299af;border-radius:6px}
#confirm .review-add-disclosure>summary{display:flex;align-items:center;gap:10px;min-height:42px;padding:8px 14px;cursor:pointer;list-style:none;color:#fff4d7}
#confirm .review-add-disclosure>summary::-webkit-details-marker{display:none}
#confirm .review-add-disclosure>summary::after{content:"⌄";margin-left:auto}
#confirm .review-add-disclosure[open]>summary::after{content:"⌃"}
#confirm .review-add-symbol::before{content:"＋"}
#confirm .review-add-disclosure[open] .review-add-symbol::before{content:"−"}
#confirm .review-add-disclosure>summary:focus-visible{outline:2px solid #e0c389;outline-offset:3px}
#confirm .review-add{margin:0;border:0;border-top:1px solid #d6b568;padding:16px;min-width:0}
#confirm .review-add label{display:block;margin-bottom:12px}
#confirm .review-add input,#confirm .review-add select{box-sizing:border-box;width:100%;min-width:0}
#confirm .review-add-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}
#confirm .review-add button{white-space:normal;max-width:100%}
#confirm .review-add p{overflow-wrap:anywhere}
#confirm .review-add-unit{display:flex;align-items:center;gap:8px}
#confirm .review-add-unit input{flex:1;width:0}
#confirm .review-add-unit>span{flex:none}
</style>`;
export const receiptReviewStyle=quantityStyle('receipt','進貨登錄');
export const lossReviewStyle=quantityStyle('loss','每日耗損');

export const purchaseReviewStyle=quantityStyle('purchase','廠商訂貨')+`<style>
#confirm:has([data-purchase-review]) .order-unit{float:right;font-size:14px;color:#d4e4f0}
#confirm:has([data-purchase-review]) [data-review-note]{display:flex;flex-wrap:wrap;gap:2px 18px;color:#deebf4}
#confirm:has(.purchase-edited) [data-review-note]{color:#ffde8c}
#confirm:has([data-purchase-review]) [data-review-note] span+span:before{content:"·";margin-right:18px}
#confirm [data-purchase-review] .purchase-edited td:is(:nth-child(4),:last-child){background:#ffefb3}
#confirm [data-purchase-review] .review-quantity button:disabled{opacity:.45;cursor:default}
#confirm:has([data-purchase-review]) .order-delta{padding:3px 10px;color:#ffdf96;background:#2a435b;border:1px solid #957f53;border-radius:5px;margin-left:auto}
#confirm:has([data-purchase-review]) .order-delta+.price-total{margin-left:0}
#confirm:has([data-purchase-review]) .price-total{font-variant-numeric:tabular-nums}
@media(min-width:761px){
 #confirm [data-purchase-review] th:nth-child(4){width:17%}
 #confirm [data-purchase-review] th:first-child{width:23%}
 #confirm [data-purchase-review] td:nth-child(n+5){text-align:right}
 #confirm:has([data-purchase-review]) #commit{min-width:256px}
 #confirm:has([data-purchase-review]) .tablewrap:has([data-purchase-review]){max-height:clamp(180px,calc(93dvh - 370px),62dvh)}
}
@media(min-width:761px) and (max-height:815px){
 #confirm:has([data-purchase-review]){padding-block:16px 18px}
 #confirm:has([data-purchase-review]) .purchase-summary{margin-block:8px}
 #confirm:has([data-purchase-review]) .actions{margin-top:10px;padding-top:10px}
 #confirm:has([data-purchase-review]) .tablewrap:has([data-purchase-review]){max-height:clamp(165px,calc(93dvh - 338px),62dvh)}
}
@media(min-width:761px) and (max-height:680px){
 #confirm:has([data-purchase-review]) .tablewrap:has([data-purchase-review]){max-height:max(165px,calc(93dvh - 310px))}
}
@media(min-width:1025px){
 #confirm [data-purchase-review] .review-quantity input{width:70px}
}
@media(max-width:760px){
 #confirm:has([data-purchase-review]) [data-review-note] span+span:before{display:none}
 #confirm:has([data-purchase-review]) .order-delta{padding:2px 6px;font-size:13px;margin-left:0}
 #confirm:has([data-purchase-review]) .order-delta+.price-total{margin-left:auto}
}
</style>`;
