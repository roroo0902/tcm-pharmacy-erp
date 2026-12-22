import {arrivalResult_} from '../src/arrival-summary.mjs';
import {arrivalPercent} from './arrival-fields.mjs';

const calendar='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1"/></svg>';
const dateLabel=date=>/^\d{4}-\d{2}-\d{2}$/.test(date)?date.replaceAll('-','/'):'未記錄';

export function columnDetail(line){
 if(line.columnInvalid)return '請檢查 M 欄的整瓶數、編號與藥名';
 if(Number.isSafeInteger(line.columnReceived))return 'M 欄 '+line.columnReceived+' 瓶，網站入帳 '+line.postedReceived+' 瓶，取較大值';
 return line.columnSibling?'同批已有其他品項填寫 M 欄':'';
}

function deliveries(line){
 if(!line.received)return '';
 // Only confirmed allocations have dates. Paper and sheet totals do not.
 const batches=[...line.choices].sort((a,b)=>a.date.localeCompare(b.date));
 const dates=batches.length?batches.map(batch=>
  `<span>${dateLabel(batch.date)}${batches.length>1||Number.isSafeInteger(line.columnReceived)?' · '+batch.quantity+' 瓶':''}</span>`
 ).join(''):'未記錄';
 return `<div class="ah-dates">${calendar}<span>到貨日期</span><div>${dates}</div></div>`;
}

// Apps Script may omit null object properties on the hosted page. Treat an
// omitted observation as blank, and send an explicit token only for a clear.
const observation=value=>value==null||value===''?null:value;

// A blank clears only the manual observation. M and posted receipts describe
// the same deliveries; they must never be summed, even in the live preview.
export function arrivalQuantityPreview({g,line},raw){
 const {target,fallback=null}=line.edit,original=observation(line.edit.value);
 if(raw!==''&&!/^[0-9]{1,15}$/.test(raw))return {error:'請填 0 或正整數，最多 15 位',rate:null,short:null,status:'請修正'};
 const value=raw===''?null:Number(raw);
 const effective=value===null?fallback:Math.max(value,fallback??0);
 const preview={...line,received:effective??0,confirmed:effective!==null};
 const {status,rate}=arrivalResult_({g:{...g,closed:false},line:preview});
 const item=value===original?undefined:{key:g.key,code:line.code,target,value:value??'clear'};
 return {status,rate,short:rate===null?null:Math.max(0,line.quantity-effective),effective,item};
}

export function arrivalQuantitiesMatch(groups,items){
 return items.every(x=>{
  const g=groups.find(g=>g.key===x.key),line=g?.lines.find(l=>l.code===x.code);
  const expected=x.value==='clear'?null:x.value;
  if(!line?.edit||line.edit.target!==x.target||observation(line.edit.value)!==expected)return false;
  const {effective,rate}=arrivalQuantityPreview({g,line},String(expected??''));
  return arrivalResult_({g,line}).rate===rate&&(effective===null||effective===line.received);
 });
}

function quantityField(g,line,i,esc){
 const {value,target,fallback}=line.edit;
 const hint=target==='E'?'舊單實收 E 欄':target==='M'?g.sheet+' M 欄':'此筆訂單的到貨紀錄';
 const placeholder=fallback==null?'未填':String(fallback);
 return `<span class="ah-qty"><input type="text" inputmode="numeric" autocomplete="off"
  data-arrival-qty="${i}" aria-label="${dateLabel(g.date)} 第 ${i+1} 筆到貨量（瓶）"
  value="${esc(value??'')}" placeholder="${esc(placeholder)}" title="儲存至${esc(hint)}"><span>瓶</span></span>`;
}

// The server already orders by order date, breaking ties by transaction time.
// Use the same first row and result as the inventory grid, never a rolling average.
export function arrivalHistory(entries,esc,editable=false){
 const recent=entries.slice(0,10);
 const multi=recent.length>1;
 const targets=new Set(editable?recent.map(x=>x.line.edit?.target).filter(Boolean):[]);
 const editing=targets.size>0,withRate=multi||editing;
 const {g,line}=recent[0];
 const {rate,status}=arrivalResult_(recent[0]);
 const supplier=g.sheet.replace(/^(.+)(單方|複方|OTC|成方|膠囊|藥錠)$/,'$1 ／ $2');
 const badge=rate===null?status:arrivalPercent(rate);
 const tone=rate===null?'pending':rate===0?'full':'short';
 const rows=recent.map((entry,i)=>{
  const {g,line}=entry;
  const {rate,status}=arrivalResult_(entry);
  const known=rate!==null;
  const short=known?Math.max(0,line.quantity-line.received):null;
  const input=editing&&line.edit?quantityField(g,line,i,esc):'';
  const source=input&&line.edit.target==='M'?'':columnDetail(line);
  const receipt=(known?deliveries(line):'')+(source?'<div class="ah-source">'+esc(source)+'</div>':'');
  const extra=input&&line.edit.target==='M'?`<div class="ah-source" data-effective>已入帳 ${line.postedReceived??line.received} 瓶，採手填與入帳的較大值。</div>`:'';
  return `<tbody><tr>
   <td>${dateLabel(g.date)}</td>
   <td>${esc(line.quantity)} 瓶</td>
   <td class="ah-received">${input||(known?line.received+' 瓶':'—')}</td>
   <td data-short class="${short?'ah-missing':''}">${known?short+' 瓶':'—'}</td>
   ${withRate?`<td data-rate class="${known?(short?'ah-missing':'ah-received'):'ah-status'}">${known?arrivalPercent(rate):status}</td>`:''}
  </tr>${receipt||extra?`<tr><td class="ah-batches" colspan="${withRate?5:4}">${receipt}${extra}</td></tr>`:''}</tbody>`;
 }).join('');
 const note=editing?`<div class="ah-guide">填累計瓶數，確定未到填 0。儲存不會入庫。</div>`:'';
 const column=targets.has('E')?'「舊單實收」E 欄':targets.has('M')?'廠商原表 M 欄':'';
 const mapping=[column?'最新一筆寫入'+column:'',targets.has('history')?(column?'其餘分筆保存':'舊單分筆保存'):''].filter(Boolean);
 return `<div class="ah-history${editing?' ah-edit':''}">
  <div class="ah-top">
   <div class="ah-icon${g.sheet.endsWith('複方')?' ah-formula':''}" aria-hidden="true"></div>
   <div class="ah-item"><h3>${esc(line.name)}</h3><div>${esc(supplier)}</div></div>
   <div class="ah-badge ah-${tone}"><span>${multi?'最新':''}缺藥率</span><b>${badge}</b></div>
  </div>
  <div class="ah-title">訂貨與到貨紀錄${multi?`<span>最近 ${recent.length} 筆</span>`:''}</div>
  ${note}
  <div class="ah-scroll"${multi?' tabindex="0" role="region" aria-label="最近訂貨明細"':''}>
   <table aria-label="訂貨與到貨紀錄">
    <thead><tr><th scope="col">訂貨日期</th><th scope="col">訂貨量</th><th scope="col">到貨量</th><th scope="col">缺藥量</th>${withRate?'<th scope="col">缺藥率</th>':''}</tr></thead>
    ${rows}
   </table>
  </div>
  ${editing?`<div class="ah-targets">${mapping.join('，')}。清空可取消手填值。</div>`:''}
 </div>`;
}

export const arrivalHistoryStyles=`
#content .ar-dialog:has(.ah-history){
 width:min(730px,calc(100vw - 36px));max-width:none;max-height:90dvh;
 border:4px double #c99f51;border-radius:11px;background:#fffaf0;padding:clamp(16px,2.5vw,32px);
 box-shadow:0 0 0 5px #162f48,0 20px 56px #081e3366;color:#172f48;
}
#content .ar-dialog:has(.ah-history)::backdrop{background:#10294299;backdrop-filter:blur(2px)}
.ah-history{font-size:16px;line-height:1.45;font-variant-numeric:tabular-nums;text-align:left}
.ah-top,.ah-title,.ah-badge,.ah-dates,.ah-dates div{display:flex;align-items:center}
.ah-top{gap:16px;padding-bottom:18px;border-bottom:1px solid #cda859}
.ah-icon{flex:0 0 72px;height:72px;background:url("./web/assets/herbal-powder.png") center/contain no-repeat;image-rendering:pixelated}
.ah-icon.ah-formula{background-image:url("./web/assets/potion-categories.png");background-size:200% 100%;background-position:right center}
.ah-item{min-width:0;flex:1;color:#476787;font-size:18px}
#content .ar-dialog .ah-item h3{font:700 29px/1.3 Georgia,"Noto Serif TC","PMingLiU",serif;margin:0 0 4px;letter-spacing:.035em}
.ah-badge{gap:10px;border-radius:12px;background:#faedce;padding:9px 17px;white-space:nowrap;font-weight:600;font-size:17px}
.ah-badge b{font-size:34px;line-height:1.25;color:#ae4905}
.ah-badge.ah-full{background:#e3f2e9}.ah-badge.ah-full b{color:#07675c}
.ah-badge.ah-pending{background:#e9eff1}.ah-badge.ah-pending b{font-size:21px;color:#385878}
.ah-title{justify-content:space-between;font-size:20px;font-weight:700;margin:15px 0 12px}
.ah-title span{color:#48617a;font-size:14px;font-weight:500}
.ah-scroll{max-height:min(46dvh,480px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;border:1px solid #d4b478;border-radius:6px}
.ah-scroll:focus-visible{outline:2px solid #416989;outline-offset:2px}
#content .ah-scroll table{display:table;width:100%;min-width:0;table-layout:fixed;border-collapse:separate;border-spacing:0;white-space:normal}
#content .ah-scroll thead{display:table-header-group}
#content .ah-scroll tbody{display:table-row-group}
#content .ah-scroll tr{display:table-row;background:transparent}
#content .ah-scroll :is(th,td){
 display:table-cell;min-width:0;vertical-align:middle;text-align:center;padding:13px 5px;
 background:#fffcf5;color:#183451;border:0;border-right:1px solid #e3cfaa;
 font-size:20px;font-weight:700;line-height:1.4;
}
#content .ah-scroll th{position:sticky;top:0;z-index:1;background:linear-gradient(#f8e8b8,#f6e2a8);border-bottom:1px solid #d3b574;font-size:16px;padding-block:8px}
#content .ah-scroll th:first-child{width:29%}
#content .ah-scroll :is(td,th):last-child{border-right:0}
#content .ah-scroll :is(td,th)::before{content:none}
#content .ah-scroll td:first-child{font-size:17px;font-weight:500}
#content .ah-scroll td.ah-received{color:#07685f}
#content .ah-scroll td.ah-missing{background:#fff3e0;color:#ae4905}
#content .ah-scroll td.ah-status{color:#455f78;font-size:15px}
#content .ah-scroll tbody+tbody td{border-top:1px solid #d4b478}
#content .ah-scroll td.ah-batches{border-top:1px solid #e3cfaa;background:#fff9ee;padding:10px 14px;color:#23415b;font-size:16px}
.ah-dates{gap:10px;text-align:left}
.ah-dates>span,.ah-dates svg{flex:none}
.ah-dates div{flex-wrap:wrap;gap:5px 18px}
.ah-dates div span{white-space:nowrap}
.ah-source{font-weight:500;white-space:normal;text-align:left;font-size:.9em}
.ah-dates+.ah-source{margin-top:6px}
#content .ar-dialog:has(.ah-history) footer{position:static;margin:18px 0 0;padding:16px 0 1px;border-color:#cda859}
#content .ar-dialog:has(.ah-history) [data-back]{min-height:42px;padding:8px 24px;font-size:16px;border-radius:6px;color:#fff}
@media(max-width:610px){
 #content .ar-dialog:has(.ah-history){width:calc(100vw - 22px);padding:13px 10px;max-height:94dvh}
 .ah-top{gap:9px;flex-wrap:wrap;padding-bottom:12px}
 .ah-icon{flex-basis:44px;height:44px}
 #content .ar-dialog .ah-item h3{font-size:21px}
 .ah-item{font-size:15px;flex:1 0 50%}
 .ah-badge{padding:5px 10px;font-size:15px;flex:auto;justify-content:space-between}
 .ah-badge b,.ah-badge.ah-pending b{font-size:22px}
 .ah-title{font-size:17px;margin:12px 0 9px}
 #content .ah-scroll :is(th,td){font-size:14px;padding:9px 2px}
 #content .ah-scroll :is(td:first-child,td.ah-status,td.ah-batches,th){font-size:clamp(11px,3.2vw,14px)}
 #content .ah-scroll td.ah-batches{padding:8px}
 .ah-dates{gap:6px}
 .ah-dates svg{width:15px;height:15px}
 #content .ar-dialog:has(.ah-history) footer{margin-top:12px;padding-top:10px}
}
#content .ar-dialog[open]:has(.ah-edit){display:flex;flex-direction:column;overflow:auto}
#content .ar-dialog .ah-edit{display:flex;flex-direction:column;min-height:0}
#content .ah-edit .ah-scroll{min-height:108px;scroll-padding:45px 0 8px;max-height:min(45dvh,470px)}
#content .ah-edit .ah-title{margin-bottom:4px}
.ah-guide,.ah-targets,.ah-notice{font-size:14px;font-weight:500;line-height:1.5;color:#405e77}
.ah-guide{margin-bottom:12px;text-wrap:pretty}
.ah-targets{text-wrap:pretty}
.ah-targets{margin-top:10px;font-size:13px}
#content .ah-edit th:first-child{width:24%}
#content .ah-edit th:nth-child(3){width:23%}
#content .ah-edit td{padding-block:8px}
#content .ah-edit .ah-qty{display:flex;align-items:center;justify-content:center;gap:6px;font-size:16px}
#content .ah-edit input[data-arrival-qty]{
 display:block;margin:0;width:78px;max-width:calc(100% - 24px);min-width:0;min-height:42px;
 box-sizing:border-box;border:1px solid #829db0;border-radius:6px;padding:4px 3px;
 background:#fff;color:#144432;font:600 18px/1.2 system-ui,sans-serif;text-align:center
}
#content .ah-edit input::placeholder{color:#607487;font-size:14px;font-weight:400}
#content .ah-edit input.ah-changed{border-color:#967024;background:#fff8df}
#content .ah-edit input:focus-visible{outline:2px solid #326887;outline-offset:1px}
#content .ah-edit input[aria-invalid="true"]{border-color:#a43317;background:#fff0e9}
#content .ar-dialog:has(.ah-edit) footer{align-items:center;flex:none;margin-top:12px;padding:14px 0 1px}
#content .ar-dialog:has(.ah-edit) footer button{min-height:44px;padding:8px 18px;font-size:16px;border-radius:6px}
#content .ar-dialog:has(.ah-edit) footer [data-back]{background:#fffaf0;color:#254765;border:1px solid #6c8499;box-shadow:none}
#content .ar-dialog [data-save-qty]{background:#1e4564;color:white;border:1px solid #132f48;box-shadow:0 2px 0 #112a3e}
#content .ar-dialog [data-save-qty]:disabled{background:#e5eaec;color:#536678;border-color:#acbac5;box-shadow:none;opacity:1;cursor:default}
#content .ar-dialog [data-save-qty]:enabled:hover{background:#16587b}
.ah-notice{margin-right:auto;flex:1 1 150px;text-align:left;color:#0b6658}
.ah-notice.ah-error{color:#9b3916}
@media(max-width:610px){
 #content .ah-edit .ah-scroll{max-height:43dvh}
 .ah-guide,.ah-targets,.ah-notice{font-size:13px}
 .ah-guide{margin-bottom:9px}
 #content .ah-edit th:first-child{width:26%}
 #content .ah-edit th:nth-child(3){width:22%}
 #content .ah-edit .ah-qty{gap:2px;font-size:13px}
 #content .ah-edit input[data-arrival-qty]{max-width:calc(100% - 16px);padding:3px 1px;min-height:42px;font-size:16px}
 #content .ah-edit input::placeholder{font-size:12px}
 #content .ar-dialog:has(.ah-edit) footer{gap:8px;margin-top:9px;padding-top:9px}
 #content .ar-dialog:has(.ah-edit) footer button{padding:8px;flex:1 1 auto}
 .ah-notice{flex:1 0 100%}
 .ah-notice:empty{display:none}
}
@media(max-width:610px) and (max-height:660px){
 .ah-edit .ah-top{padding-bottom:7px;gap:6px}
 .ah-edit .ah-icon{flex-basis:36px;height:36px}
 .ah-edit .ah-item{flex:1 1 80px;font-size:13px}
 .ah-edit .ah-badge{flex:0 0 auto;flex-direction:column;gap:1px;font-size:12px;padding:4px 9px}
 .ah-edit .ah-badge b{font-size:18px}
 #content .ah-edit .ah-title{margin-top:6px}
 .ah-edit .ah-guide{margin-bottom:6px}
 #content .ah-edit td{padding-block:5px}
 .ah-edit .ah-targets{margin-top:6px}
}
@media(max-height:540px){
 #content .ar-dialog .ah-edit{min-height:auto}
 #content .ah-edit .ah-scroll{max-height:none}
 #content .ar-dialog:has(.ah-edit) footer{position:sticky;bottom:-14px;z-index:2}
}
`;
