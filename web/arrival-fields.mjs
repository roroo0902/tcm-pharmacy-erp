import {sheetUrl} from './sheets-data.mjs?v=stockread20261119';
import {arrivalResult_} from '../src/arrival-summary.mjs';
const toPercent=new Intl.NumberFormat('zh-TW',{style:'percent',maximumFractionDigits:1});
export const arrivalPercent=rate=>rate===null?'':toPercent.format(rate);
const itemKey=(sheet,code)=>JSON.stringify([sheet,code]);
export function arrivalIndex(groups){
 const index=new Map();
 for(const g of groups)for(const line of g.lines){
  const key=itemKey(g.sheet,line.code);
  if(!index.has(key))index.set(key,[]);
  index.get(key).push({g,line});
 }
 return index;
}
export function arrivalStatus(entry){
 return arrivalResult_(entry).status;
}
export function arrivalFields(index,row){
 const key=itemKey(row.name,row.code),entry=index?.get(key)?.[0];
 const none=stockout=>({stockout,rate:null,shortage:'',arrivalKey:''});
 if(!index)return none('比對中');
 if(!entry)return none('');
 if(!row.code||/重複/.test(row.warning||'')||entry.line.name!==row.drug)return none('待核對');
 const {status,rate}=arrivalResult_(entry);
 return {stockout:status,rate:rate===null?null:rate*100,shortage:arrivalPercent(rate),arrivalKey:key};
}
export function arrivalCell(row,esc,mode='both'){
 const status=esc(row.stockout||'—'),rate=esc(row.shortage||'—');
 const tone={'缺藥':'none','部分缺藥':'part','待到貨':'wait','到齊':'full'}[row.stockout]||'off';
 const flag='<span>'+status+'</span>';
 const value=mode==='status'?flag:mode==='rate'?rate:flag+(row.shortage?'<br><span>'+rate+'</span>':'');
 if(!row.arrivalKey)return value;
 const kind=mode==='rate'?'缺藥率 '+rate:mode==='status'?status:status+' '+rate;
 return `<button type="button" class="ar-cell ar-${tone}" data-arrival-history="${esc(row.arrivalKey)}" data-arrival-name="${esc(row.drug)}" aria-label="${esc(row.drug)} · ${kind}，查看到貨量" title="查看到貨量與缺藥率">${value}</button>`;
}

// Link only an exact catalog match to a physical observation cell. Older
// per-order observations live in the journal and have no editable cell.
export function arrivalSource({g,line},row,manualUrl=''){
 if(!row||row.name!==g.sheet||row.drug!==line.name||row.code!==line.code||
    !Number.isSafeInteger(row.gid)||row.gid<0||!Number.isSafeInteger(row.row)||row.row<3)return '';
 if(line.edit?.target==='M')return sheetUrl(row)+'&range=M'+row.row;
 if(line.edit?.target!=='E'||!Number.isSafeInteger(line.sheetRow)||line.sheetRow<3)return '';
 const prefix=sheetUrl({gid:''});
 if(typeof manualUrl!=='string'||!manualUrl.startsWith(prefix)||!/^\d+$/.test(manualUrl.slice(prefix.length)))return '';
 return manualUrl+'&range=E'+line.sheetRow;
}
export function arrivalDefaults(line){
 let need=line.quantity;
 return line.choices.map(c=>{
  if(c.ambiguous)return 0;
  const n=Math.min(need,c.quantity);need-=n;return n;
 });
}

export function arrivalQuantityWarning(problem,refreshed){
 const reason=String(problem||'').replace(/^Error:\s*/,'');
 const next=refreshed?'請重開明細核對':'請重新讀取頁面核對';
 if(reason==='到貨資料已有更新，本次未寫入')return reason+'。'+next+'。';
 return (reason?reason.replace(/。$/,'')+'。':'')+'尚未確認到貨量，'+next+'，勿重複提交。';
}
