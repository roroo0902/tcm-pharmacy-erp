import {cloudDraft} from '../src/cloud-transaction.mjs?v=compact20261030';
import {directLog,directReview} from './direct-sync.mjs?v=release20261120r1';
import {csvRows} from './sheets-data.mjs?v=compact20261030';

const KEY='tcm-cloud-pending-v1';

export async function lookupPostedTransaction(draft,{repair=false}={}){
 const log=['訂貨','取消訂貨'].includes(draft.action)?'orders':'inventory';
 const [header,...records]=csvRows(await (await directLog(log,{fresh:true})).text());
 if(header&&(header[0]!=='交易編號'||header[1]!=='交易JSON'))throw Error('交易紀錄表頭無法核對');
 const found=records.find(row=>row[0]===draft.id);
 if(!found)return null;
 const event=JSON.parse(found[1]);
 if(event.draft?.id!==draft.id||event.draft.action!==draft.action)throw Error('交易紀錄內容無法核對');
 if(!repair&&event.draft.action==='進貨'&&event.draft.lines?.some(line=>line.create)){
  throw Error('庫存已入帳，新增藥品的訂貨與列印分頁待核對。請至進貨登錄處理待核對進貨。');
 }
 return {...event,time:event.time||found[8]};
}

export async function recoverPendingTransaction({action,ask,status,isActive,onChange,onResolved,receiptRows,returnLabel,storageKey=KEY,onContinue,completionLabel,reviewIntro,reviewLabel}){
 const receipt=action==='進貨',resultLabel=receipt?'入帳':'同步';
 status(`正在查詢上一筆${action}的${resultLabel}結果…`);
 let saved,current,draft,event;
 try{
  saved=localStorage.getItem(storageKey);
  current=JSON.parse(saved||'null');
  if(current?.action!==action||current.verified){
   onChange();
   status('上一筆狀態已更新。');
   return;
  }
  draft=cloudDraft(current);
  event=await lookupPostedTransaction(draft,{repair:true});
 }catch(e){
  status(`暫時無法確認${resultLabel}狀態。`+e.message);
  return 'retry';
 }

 if(!isActive())return;
 if(saved!==localStorage.getItem(storageKey)){
  onChange();
  status('上一筆狀態已更新，請查看目前狀態。');
  return;
 }
 const storeResult=completed=>{
  if(saved===localStorage.getItem(storageKey)){
   localStorage.setItem(storageKey,JSON.stringify({...completed.draft,verified:true,...(receipt?{receiptEvent:completed}:{orderTime:completed.time}),...(current.receiptInput?{receiptInput:current.receiptInput}:{})}));
  }
 };
 if(event){
  if(receipt&&event.draft.lines?.some(line=>line.create)){
   const posted=cloudDraft(event.draft);
   if(JSON.stringify(posted)!==JSON.stringify(draft)){
    status('原進貨已入帳，但品項與本機內容不同。請先核對交易紀錄。');
    return 'retry';
   }
   await directReview(posted,ask,async()=>{
    storeResult(event);
    if(isActive())await onResolved({alreadyPosted:true,posted,pending:current});
   },status,{
    requirePosted:true,returnLabel,onContinue,completionLabel,reviewLabel:'核對並補齊對應分頁',
    reviewIntro:()=>'<p>庫存已入帳。確認只核對並補齊新增品項的訂貨與列印分頁，不會重複入庫。</p>',
    beforeCommit:()=>{if(!isActive()||saved!==localStorage.getItem(storageKey))throw Error('待核對的交易已變動，請重新查詢。');}
   });
   return;
  }
  storeResult(event);
  await onResolved({alreadyPosted:true,posted:event.draft,pending:current});
  return;
 }

 status(`查無${resultLabel}紀錄，正在開啟上一筆${action}預覽…`);
 await directReview(draft,ask,async result=>{
  storeResult({draft,lines:result.lines||[],time:result.time});
  if(isActive())await onResolved({alreadyPosted:false,posted:draft,pending:current});
 },status,{
  requireUnposted:true,receiptRows,returnLabel,onContinue,completionLabel,reviewIntro,reviewLabel,
  beforeCommit:()=>{
   if(saved!==localStorage.getItem(storageKey))throw Error('待核對的交易已變動，請重新查詢。');
  },
  onDraftChange:receipt?next=>{
   Object.assign(draft,next);
   if(saved===localStorage.getItem(storageKey)){
    saved=JSON.stringify({...current,...draft});
    localStorage.setItem(storageKey,saved);
   }
   if(isActive())onChange();
  }:undefined
 });
}
