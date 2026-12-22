import {bindOrderReview,orderReviewStyle,lossReviewStyle,lossReviewHead} from './order-review-sort.mjs';
import {lossReviewRows,lossReviewLine,lossReviewTotals,lossReasonFields,lossReviewReason} from './loss-review.mjs';
import {lossCompletionPreview} from './loss-unified.mjs';
import {lossReasons} from './loss-reasons.mjs';

const fmt=n=>n.toLocaleString('zh-TW');
const movement=n=>n===0?'不變':(n>0?'扣 ':'加回 ')+fmt(Math.abs(n))+' 瓶';
const hint='「本次耗損」請填當日累計，可按 −／＋ 或直接輸入。已入帳的瓶數不會重複扣除。';

function summary(rows){
 const total=lossReviewTotals(rows),count='共 '+rows.length+' 項';
 if(!total)return '<span>'+count+'</span><p class="price-total">庫存異動待核對</p>';
 const {quantity,posted,subtract,restore,net}=total;
 const description=restore?'扣 '+fmt(subtract)+' 瓶　·　加回 '+fmt(restore)+' 瓶':
  '當日累計 '+fmt(quantity)+' 瓶　·　已入帳 '+fmt(posted)+' 瓶';
 const title=!restore?'本次實扣':net>0?'庫存淨減':net<0?'庫存淨增':'庫存淨變動';
 return '<span>'+count+'　·　'+description+'</span><p class="price-total">'+title+'　'+fmt(Math.abs(net))+' 瓶</p>';
}

function markup(draft,preview,rows,esc){
 const body=rows.map((row,i)=>{
  const label=esc(row.sheet+' '+row.code+' '+row.name);
  const step=(n,title)=>`<button type="button" data-review-index="${i}" data-review-step="${n}" aria-label="${label} ${title}一瓶">${n<0?'−':'＋'}</button>`;
  return `<tr><td data-label="藥品">${label}</td>
  <td data-label="本次耗損"><div class="review-quantity">${step(-1,'減少')}
  <input type="number" inputmode="numeric" min="0" max="1000000" step="1" required data-review-qty value="${row.quantity}" aria-label="${label} 本次耗損" title="填入當日累計耗損瓶數">
  ${step(1,'增加')}</div></td>
  <td data-label="原庫存">${fmt(row.before)}</td><td data-label="入帳後庫存">${fmt(row.after)}</td>
  <td data-label="今日已入帳">${fmt(row.posted)} 瓶</td><td data-label="庫存異動">${movement(row.delta)}</td></tr>`;
 }).join('');
 const options=lossReasons.map(([id,title])=>`<option value="${id}">${esc(title)}</option>`).join('');
 const scope=draft.completionSheets?`<details class="review-add-disclosure loss-review-scope">
  <summary>一併完成正常品項登錄<span>${esc(draft.completionSheets.join('、'))}</span><small>查看範圍</small></summary>
  ${lossCompletionPreview(draft,preview.completion)}</details>`:'';
 return `${orderReviewStyle}${lossReviewStyle}${styles}
 <form id="loss-review-form"><p class="loss-meta"><span>${esc(draft.date)}　·　${esc(draft.actor)}</span><span>單位　瓶</span></p>
 <p data-review-note role="status">${hint}</p>
 <div class="tablewrap"><table class="direct-review-table" data-order-review data-loss-review aria-label="每日耗損核對">
 <thead><tr>${lossReviewHead}<th scope="col">今日已入帳</th><th scope="col">庫存異動</th></tr></thead>
 <tbody>${body}</tbody></table></div>
 <div class="loss-summary" data-loss-summary aria-live="polite">${summary(rows)}</div>
 <div data-loss-correction hidden>
  <label for="review-loss-reason">更正原因（必填）</label>
  <select id="review-loss-reason"><option value="">請選擇原因</option>${options}</select>
  <textarea id="review-loss-note" rows="1" aria-label="更正原因說明" placeholder="補充說明，選其他原因時必填" maxlength="490"></textarea>
 </div>${scope}</form>`;
}

export function lossReviewEditor(draft,preview,esc){
 const rows=lossReviewRows(draft,preview);
 const html=markup(draft,preview,rows,esc);
 return {html,bind(root,commit,label,state){
  // Hold the original controls in draft order. Sort only the rendered row nodes.
  const inputs=Array.from(root.querySelectorAll('[data-review-qty]'));
  if(inputs.length!==rows.length)throw Error('耗損預覽欄位不完整，請重新核對。');
  const last=rows.map(r=>r.quantity);
  const steps=Array.from(root.querySelectorAll('[data-review-step]'));
  const note=root.querySelector('[data-review-note]'),counts=root.querySelector('[data-loss-summary]');
  const correction=root.querySelector('[data-loss-correction]'),kind=root.querySelector('#review-loss-reason'),reason=root.querySelector('#review-loss-note');
  const initial=lossReasonFields(draft.reason);
  kind.value=initial.kind;reason.value=initial.note;
  const readLines=()=>rows.map((row,i)=>lossReviewLine(row,inputs[i].value));
  function read(returning=false){
   const lines=readLines(),invalid=lines.find(l=>l.error),changed=lines.filter(l=>l.quantity!==l.original);
   const totals=lines.map((l,i)=>l.quantity??last[i]);
   const required=lines.some((l,i)=>totals[i]===0||totals[i]<l.posted);
   let text='',issue=invalid?invalid.name+'　'+invalid.error+'。':'';
   if(required){
    try{
     const value=lossReviewReason(kind.value,reason.value);
     text=kind.value===initial.kind&&reason.value===initial.note?draft.reason||value:value;
    }catch(e){issue||=e.message;}
   }
   const dirty=changed.length>0||text!==(draft.reason||'');
   if(returning)return {totals,reason:text};
   return {lines,changed,required,issue,dirty,totals,reason:text};
  }
  function update(){
   const {lines,changed,required,issue,dirty}=read();
   for(const [i,input] of inputs.entries()){
    const row=input.closest('tr'),line=lines[i];
    if(!line.error)last[i]=line.quantity;
    input.setAttribute('aria-invalid',String(!!line.error));
    input.classList.toggle('wide-qty',input.value.length>4);
    row.classList.toggle('loss-edited',line.quantity!==line.original);
    row.cells[3].textContent=line.error?'—':fmt(line.after);
    row.cells[5].textContent=line.error?(line.error==='庫存不足'?line.error:'待核對'):movement(line.delta);
    row.cells[5].className=line.error?'loss-invalid':line.delta<0?'loss-restore':'';
   }
   for(const b of steps){
    const l=lines[Number(b.dataset.reviewIndex)];
    b.disabled=l.quantity!==null&&(Number(b.dataset.reviewStep)<0?l.quantity===0:l.after===0||l.quantity===1000000);
   }
   counts.innerHTML=summary(lines);
   correction.hidden=!required;
   kind.disabled=reason.disabled=!required;
   kind.required=required;reason.required=required&&kind.value==='other';
   commit.disabled=!!issue;
   commit.textContent=dirty||issue?'重新核對數量':label;
   note.className=issue?'loss-warning':'';
   if(issue)note.textContent=issue;
   else if(changed.length===1){
    const r=changed[0];
    note.textContent=r.name+'當日累計由 '+fmt(r.original)+' 瓶改為 '+fmt(r.quantity)+' 瓶，已入帳 '+fmt(r.posted)+' 瓶，'+
     (r.delta?'本次'+movement(r.delta):'庫存不變')+'。請重新核對數量。';
   }else if(dirty)note.textContent=changed.length?'已修改 '+changed.length+' 項。請重新核對數量及入帳後庫存。':'更正原因已更新，請重新核對。';
   else note.textContent=hint;
  }
  inputs.forEach(input=>input.addEventListener('input',update));
  for(const b of steps)b.onclick=()=>{
   const i=Number(b.dataset.reviewIndex),input=inputs[i],n=Number(input.value);
   const start=input.value!==''&&Number.isInteger(n)&&n>=0&&n<=1000000?n:last[i];
   input.value=String(Math.min(1000000,Math.max(0,start+Number(b.dataset.reviewStep))));
   update();
  };
  kind.addEventListener('change',()=>{
   reason.value=lossReasons.find(([id])=>id===kind.value)?.[2]||'';
   update();
  });
  reason.addEventListener('input',update);
  update();
  bindOrderReview(root,rows,{readLines,state});
  return read;
 }};
}

const styles=`<style>
#confirm #loss-review-form{display:block;margin:0;padding:0;background:transparent;color:inherit;border:0}
#confirm #loss-review-form .loss-meta{display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:17px}
#confirm .loss-meta span+span{font-size:14px;font-weight:400;color:#d4e4f0}
#confirm #loss-review-form p.loss-warning{color:#ffc6ad}
#confirm #loss-review-form [data-loss-review] td:nth-child(4){font-weight:650}
#confirm [data-loss-review] td:nth-child(5){color:#41566a}
#confirm [data-loss-review] td:nth-child(6){font-weight:650}
#confirm #loss-review-form [data-loss-review] tr td.loss-restore{color:#116554}
#confirm #loss-review-form [data-loss-review] tr td.loss-invalid{color:#9a2c16}
#confirm [data-loss-review] .review-quantity input[aria-invalid=true]{background:#ffe5db;border-color:#b75030}
#confirm [data-loss-review] .review-quantity input.wide-qty{font-size:14px;width:83px}
#confirm [data-loss-review] .review-quantity button:disabled{opacity:.45;cursor:default}
#confirm [data-loss-correction]{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border:1px solid #cfae60;border-radius:6px;background:#203b56;margin-bottom:10px;padding:10px 12px}
#confirm [data-loss-correction][hidden]{display:none!important}
#confirm [data-loss-correction] label{margin:0;width:auto;font-weight:600;color:#ffe39b}
#confirm [data-loss-correction] :is(select,textarea){min-width:0;width:auto;max-width:100%;min-height:38px;margin:0;border-radius:5px;padding:6px 10px;color:#122c48;background:#fffbed;border:1px solid #d7bf83;font-size:16px}
#confirm #review-loss-note{flex:1 1 260px;resize:vertical;line-height:1.45;font-family:inherit;max-height:140px}
#confirm .loss-review-scope summary{flex-wrap:wrap;font-weight:600}
#confirm .loss-review-scope summary span{font-size:.95em;font-weight:400;padding-left:10px;border-left:1px solid #8ba2b6;color:#dfebf4;overflow-wrap:anywhere}
#confirm .loss-review-scope summary small{margin-left:auto;color:#d7e3ec}
#confirm .loss-review-scope summary::after{margin-left:0}
#confirm .loss-review-scope[open] summary small,#confirm .loss-review-scope h3{display:none}
#confirm .loss-review-scope[open] summary::after{margin-left:auto}
#confirm .loss-review-scope .loss-completion-preview{background:#1d3652;color:#ebf4ff;padding:8px 14px;border:0;border-top:1px solid #7790a5;margin:0;overflow-wrap:anywhere}
#confirm .loss-review-scope .loss-completion-preview strong{color:#ffe7a7}
#confirm .loss-review-scope details{color:inherit}
#confirm .loss-review-scope details summary{color:#ffe7a7}
#confirm [data-loss-summary] .price-total{color:#ffdb80;line-height:1.45}
@media(min-width:761px){
 #confirm [data-loss-review] td:nth-child(n+5){text-align:center;padding-inline:5px}
 #confirm [data-loss-review] tr.loss-edited td:nth-child(4){background:#ffefb3}
 #confirm:has([data-loss-review]) #commit{min-width:246px}
 #confirm .tablewrap:has([data-loss-review]){max-height:clamp(180px,calc(93dvh - 350px),62dvh)}
 #confirm:has([data-loss-correction]:not([hidden])) .tablewrap:has([data-loss-review]){max-height:clamp(165px,calc(93dvh - 420px),60dvh)}
}
@media(min-width:761px) and (max-height:815px){
 #confirm:has([data-loss-review]){padding-block:14px 16px}
 #confirm:has([data-loss-review]) .actions{margin-top:10px;padding-top:10px}
 #confirm .tablewrap:has([data-loss-review]){margin-top:9px;max-height:max(180px,calc(94dvh - 300px))}
 #confirm:has([data-loss-correction]:not([hidden])) .tablewrap:has([data-loss-review]){max-height:max(170px,calc(94dvh - 369px))}
 #confirm #loss-review-form .loss-summary{margin:8px 0}
 #confirm [data-loss-correction]{padding-block:7px;margin-bottom:8px}
 #confirm .loss-review-scope{margin:7px 0}
}
@media(min-width:761px) and (max-height:680px){
 #confirm .tablewrap:has([data-loss-review]){max-height:max(165px,calc(94dvh - 282px))}
 #confirm:has([data-loss-correction]:not([hidden])) .tablewrap:has([data-loss-review]){max-height:max(160px,calc(94dvh - 348px))}
}
@media(max-width:760px){
 #confirm .tablewrap:has([data-loss-review]){max-height:max(190px,calc(90dvh - 360px));overflow:auto;overscroll-behavior:contain}
 #confirm [data-loss-review] thead{position:sticky;top:0;z-index:2;background:#142c48}
 #confirm #loss-review-form .loss-meta{font-size:14px}
 #confirm .loss-review-scope summary{gap:5px;font-size:14px}
 #confirm .loss-review-scope summary span{padding-left:6px}
 #confirm .loss-review-scope summary small{display:none}
 #confirm .loss-review-scope summary::after{margin-left:auto}
 #confirm:has([data-loss-review]) .actions{display:flex;flex-wrap:wrap;gap:8px}
 #confirm:has([data-loss-review]) .actions button{min-width:0;min-height:44px;white-space:normal;flex:1 1 0;padding-inline:7px}
 #confirm:has([data-loss-review]) #commit{flex-grow:2}
 #confirm [data-loss-correction]{gap:7px}
 #confirm [data-loss-correction] :is(select,textarea){width:100%}
}
</style>`;
