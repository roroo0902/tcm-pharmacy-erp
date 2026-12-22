const columns=[['code','藥品'],['quantity','本次訂貨數量'],['before','原庫存'],['projected','入帳後預計庫存']];
const collator=new Intl.Collator('zh-TW',{numeric:true,sensitivity:'base'});
export const projectedStock=line=>Number.isFinite(line.before)&&Number.isFinite(line.quantity)?line.before+line.quantity:'待核對';

export const orderReviewHead=columns.map(([key,label])=>
 `<th scope="col"><button type="button" data-order-sort="${key}">${label}<span aria-hidden="true">↕</span></button></th>`
).join('');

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

export function bindOrderReview(root,lines){
 const table=root?.querySelector('table[data-order-review]');
 if(!table)return;
 const body=table.tBodies[0],rows=Array.from(body.rows);
 const buttons=table.querySelectorAll('[data-order-sort]');
 let key='quantity',descending=true;
 function render(){
  table.dataset.orderReview=key;
  for(const button of buttons){
   const active=button.dataset.orderSort===key;
   if(active)button.parentElement.setAttribute('aria-sort',descending?'descending':'ascending');
   else button.parentElement.removeAttribute('aria-sort');
   button.querySelector('span').textContent=active?(descending?'↓':'↑'):'↕';
  }
  body.replaceChildren(...orderReviewIndices(lines,key,descending).map(i=>rows[i]));
 }
 for(const button of buttons)button.addEventListener('click',()=>{
  descending=key===button.dataset.orderSort&&!descending;
  key=button.dataset.orderSort;
  render();
  table.parentElement.scrollTop=0;
 });
 render();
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
@media(min-width:761px) and (min-height:501px),(min-width:951px){
 #confirm:has([data-order-review]){max-width:1120px;padding:clamp(16px,2vw,28px);max-height:94dvh}
 #confirm:has([data-order-review]) .actions button{font-size:15px;min-height:44px}
 #confirm .tablewrap:has([data-order-review]){max-height:clamp(225px,calc(92dvh - 390px),62dvh);overflow:auto;border-color:#ebd7a8;border-radius:8px;margin-top:14px}
 #confirm table[data-order-review]{border-collapse:separate;border-spacing:0;min-width:680px;--order-font:clamp(13px,1.35vw,16px)}
 #confirm [data-order-review] th{position:sticky;top:0;z-index:1;padding:0 5px;text-align:center;white-space:normal;color:#fff8e5;font-size:var(--order-font);font-weight:600;border-right:1px solid #d2c299}
 #confirm [data-order-review] th:first-child{width:25%;text-align:left;padding-left:12px}
 #confirm [data-order-review] th:nth-child(2){width:17%}
 #confirm [data-order-review] th:nth-child(3){width:11%}
 #confirm [data-order-review] th:nth-child(4){width:18%}
 #confirm [data-order-review] th:last-child{border-right:0}
 #confirm [data-order-review] button{display:inline-flex;align-items:center;justify-content:center;gap:5px;width:100%;min-height:48px;padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;color:inherit;font:inherit;letter-spacing:0}
 #confirm [data-order-review] th:first-child button{justify-content:flex-start}
 #confirm [data-order-review] button span{font-size:1.2em}
 #confirm [data-order-review] th:has(button:hover){background:#395675}
 #confirm [data-order-review] button:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
 #confirm [data-order-review] th[aria-sort]{background:linear-gradient(#ffdf88,#f4c35a);color:#102943}
 #confirm [data-order-review] td{padding:10px 12px;font-size:var(--order-font);border-right:1px solid #e7dfcb}
 #confirm [data-order-review] td:nth-child(n+2):nth-child(-n+4){text-align:center}
 #confirm [data-order-review="code"] td:first-child,
 #confirm [data-order-review="quantity"] td:nth-child(2),
 #confirm [data-order-review="before"] td:nth-child(3),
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
