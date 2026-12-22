import {lossReasons} from './loss-reasons.mjs';
import {lossCorrectionReason} from './loss-cloud.mjs?v=lossrevision20261120';

const units=n=>Number.isInteger(n)&&n>=0&&n<=1000000;
const key=l=>JSON.stringify([l.sheet,l.code?.trim()]);
const mismatch=()=>{throw Error('雲端耗損品項、累計或庫存與預覽不符，請重新核對。');};

// The server's "before" is the booked daily total. The shared sort control
// uses "before" for stock instead, so keep the two fields distinct here.
export function lossReviewLine(row,value){
 const n=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;
 const delta=n-row.posted,after=row.before-delta;
 const error=!units(n)?'請輸入 0 到 1,000,000 的整數':after<0?'庫存不足':after>1000000?'加回後超出庫存上限':'';
 return {...row,quantity:error?null:n,delta:error?null:delta,after:error?null:after,error,correct:!error&&(delta<0||n===0)};
}
export function lossReviewRows(draft,preview){
 if(!preview?.token||!Array.isArray(preview.lines)||preview.lines.length!==draft.lines.length)mismatch();
 const byItem=new Map(preview.lines.map(line=>[key(line),line]));
 return draft.lines.map(item=>{
  const id=key(item),line=byItem.get(id);
  if(!line||line.date!==draft.date||line.name!==item.name.trim()||line.total!==item.total||
     !units(line.stock)||!units(line.before)||!units(line.total)||!Number.isInteger(line.revision)||line.revision<0)mismatch();
  byItem.delete(id);
  const row=lossReviewLine({sheet:line.sheet,code:line.code,name:line.name,posted:line.before,before:line.stock,original:line.total},line.total);
  if(row.error||row.delta!==line.delta||row.after!==line.stockAfter)mismatch();
  return row;
 });
}
export function lossReviewTotals(rows){
 let quantity=0,posted=0,subtract=0,restore=0;
 for(const row of rows){
  if(row.error)return null;
  quantity+=row.quantity;posted+=row.posted;
  if(row.delta>=0)subtract+=row.delta;else restore-=row.delta;
 }
 return {quantity,posted,subtract,restore,net:subtract-restore};
}

export function lossReasonFields(value){
 const reason=lossCorrectionReason(value);
 const choice=lossReasons.find(([,label,legacy])=>reason===label||reason.startsWith(label+'：')||(legacy&&reason===legacy));
 if(!choice)return {kind:reason?'other':'',note:reason};
 const [kind,label]=choice;
 return {kind,note:reason===label?'':reason.startsWith(label+'：')?reason.slice(label.length+1):reason};
}
export function lossReviewReason(kind,value){
 const choice=lossReasons.find(([id])=>id===kind);
 if(!choice)throw Error('調低累計或歸零時，請選擇更正原因。');
 const note=value.trim(),[,label,defaultText]=choice;
 if(kind==='other'&&!note)throw Error('請填寫其他原因的說明。');
 const reason=!note?label:note===defaultText?note:label+'：'+note;
 if(reason.length>500)throw Error('更正原因最多 500 字。');
 return reason;
}

// Called only inside the same Web Lock as remove/commit. Never revive
// a submitted slip or overwrite a newer revision from another tab.
export function reviseLossSlip(record,live,{totals,reason}){
 if(!live||record.phase!=='draft'||record.verified||JSON.stringify(record)!==JSON.stringify(live))
  throw Error('耗損單已變更或移除，請重新核對。');
 const {draft}=record;
 if(totals.length!==draft.lines.length||totals.some(n=>!units(n)))mismatch();
 const correction=lossCorrectionReason(reason);
 if(totals.includes(0)&&!correction)throw Error('歸零請填寫更正原因。');
 if(correction.length>500)throw Error('更正原因最多 500 字。');
 const lines=draft.lines.map((l,i)=>({...l,total:totals[i]}));
 return {...record,draft:{...draft,lines,reason:correction}};
}
