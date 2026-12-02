import {csvRows,parseSheet,SHEET_ID} from './sheets-data.mjs?v=compact20261030';
export const LOSS_ENDPOINT='https://script.google.com/macros/s/AKfycbwsXafoCVk_UzEwqhTD4shlbLerTzPh1sxv1EH8wxjTovy_fZUNH6F8btpo_oYLYUVF4Q/exec';
export const LOSS_SHEET='https://docs.google.com/spreadsheets/d/1zQr0awr9wJr2Fbsk2PQgiMd1C640AokVmT2pPU9-fU4/edit';
export function lossExportUrl(source){return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${source.gid}&range=A1:ZZ5000`;}
export function parseLossSheet(text,source,date){
 return lossPostedRows(parseSheet(text,source),{[source.name]:csvRows(text)},date);
}
export function lossPostedRows(rows,sheets,date){
 const columnsBySheet=new Map();
 return rows.map(r=>{const grid=sheets[r.name];if(!grid)throw Error('來源缺少 '+r.name);let columns=columnsBySheet.get(r.name);if(!columns){columns=[];
 for(let c=13;c<(grid[0]||[]).length;c++)if(String(grid[0][c]||'').replaceAll('/','-')===date&&/^[一二三四五六日]$/.test(grid[1]?.[c]))columns.push(c);
 columnsBySheet.set(r.name,columns);}
 const raw=columns.length===1?(grid[r.row-1][columns[0]]??''):null;const n=raw===''?0:raw!==null&&/^\d+(\.\d+)?$/.test(raw)?Number(raw):null;return {...r,posted:n};});
}
export function lossCorrectionReason(value){
 const reason=String(value??'').trim();
 return reason==='由每日耗損頁調整當日累計'||/^其他原因[：:\s]*$/.test(reason)?'':reason;
}
export function lossDraft(lines,{date,actor,reason,completionSheets}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error('請選擇耗損日期');
 if(!String(actor).trim())throw Error('請填經手人');if(!lines.length&&!completionSheets?.length)throw Error('請至少填一項當日累計');
 const correction=lossCorrectionReason(reason);
 if(correction.length>500)throw Error('更正原因最多 500 字');
 const seen=new Set();const result=lines.map(({row,total})=>{const key=JSON.stringify([row.name,row.code]);if(seen.has(key))throw Error('藥品重複');seen.add(key);if(!Number.isInteger(total)||total<0||total>1000000)throw Error('累計瓶數須為 0 或正整數，不接受小數');if((total===0||row.posted!=null&&total<row.posted)&&!correction)throw Error('調低累計或歸零請填更正原因');return {sheet:row.name,code:row.code,name:row.drug,total};});
 return {kind:'tcm-loss-cumulative',version:3,date,actor:actor.trim(),reason:correction,lines:result,...(completionSheets?{completionSheets:[...new Set(completionSheets)],confirmBlankZero:true}:{})};
}
