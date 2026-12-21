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

// The server already orders by order date, breaking ties by transaction time.
// Use the same first row and result as the inventory grid, never a rolling average.
export function arrivalHistory(entries,esc){
 const recent=entries.slice(0,10);
 const multi=recent.length>1;
 const {g,line}=recent[0];
 const {rate,status}=arrivalResult_(recent[0]);
 const supplier=g.sheet.replace(/^(.+)(單方|複方|OTC|成方|膠囊|藥錠)$/,'$1 ／ $2');
 const badge=rate===null?status:arrivalPercent(rate);
 const tone=rate===null?'pending':rate===0?'full':'short';
 const rows=recent.map(entry=>{
  const {g,line}=entry;
  const {rate,status}=arrivalResult_(entry);
  const known=rate!==null;
  const short=known?Math.max(0,line.quantity-line.received):null;
  const source=columnDetail(line);
  const receipt=(known?deliveries(line):'')+(source?'<div class="ah-source">'+esc(source)+'</div>':'');
  return `<tbody><tr>
   <td>${dateLabel(g.date)}</td>
   <td>${esc(line.quantity)} 瓶</td>
   <td class="ah-received">${known?line.received+' 瓶':'—'}</td>
   <td class="${short?'ah-missing':''}">${known?short+' 瓶':'—'}</td>
   ${multi?`<td class="${known?(short?'ah-missing':'ah-received'):'ah-status'}">${known?arrivalPercent(rate):status}</td>`:''}
  </tr>${receipt?`<tr><td class="ah-batches" colspan="${multi?5:4}">${receipt}</td></tr>`:''}</tbody>`;
 }).join('');
 return `<div class="ah-history">
  <div class="ah-top">
   <div class="ah-icon${g.sheet.endsWith('複方')?' ah-formula':''}" aria-hidden="true"></div>
   <div class="ah-item"><h3>${esc(line.name)}</h3><div>${esc(supplier)}</div></div>
   <div class="ah-badge ah-${tone}"><span>${multi?'最新':''}缺藥率</span><b>${badge}</b></div>
  </div>
  <div class="ah-title">訂貨與到貨紀錄${multi?`<span>最近 ${recent.length} 筆</span>`:''}</div>
  <div class="ah-scroll"${multi?' tabindex="0" role="region" aria-label="最近訂貨明細"':''}>
   <table aria-label="訂貨與到貨紀錄">
    <thead><tr><th scope="col">訂貨日期</th><th scope="col">訂貨量</th><th scope="col">到貨量</th><th scope="col">缺藥量</th>${multi?'<th scope="col">缺藥率</th>':''}</tr></thead>
    ${rows}
   </table>
  </div>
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
`;
