import {orderReviewModel,orderSummary,orderHint,bindOrderEditor} from './order-review-editor.mjs';
import {lossReviewEditor} from './loss-review-editor.mjs';
import {orderReviewHead,orderReviewStyle,bindOrderReview,projectedStock,purchaseReviewStyle,receiptReviewHead,receiptReviewValues,receiptReviewStyle} from './order-review-sort.mjs';
import {transactionLabel} from '../src/order-label.mjs';
import {receiptLabel} from './receipt-label.mjs';
import {markCatalogWrite} from './catalog-events.mjs';
import {orderAddMarkup,bindOrderAdd} from './order-add.mjs';
import {receiptAddMarkup,bindReceiptAdd} from './receipt-review-add.mjs';
import {orderHistoryOutputLink} from './order-print.mjs';
import {lossCompletionPreview,assertLossCompletion,assertLossReadback} from './loss-unified.mjs';
import {beginProcessing,isProcessing} from './processing-screen.mjs';
import {DIRECT} from './direct-config.mjs';
import {takePageRead} from './initial-reads.mjs';
export const hostedEnabled=()=>!!globalThis.google?.script?.run;
export const directEnabled=()=>hostedEnabled()||(DIRECT.enabled&&!!DIRECT.clientId&&!!DIRECT.deploymentId);
const scopes=['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/script.container.ui','https://www.googleapis.com/auth/userinfo.email'];
let token='',expires=0,client,signing;
let refreshConnectionNotice;
let snapshotRequest,writing=false,reviewSequence=0;
export const directPollMs=()=>DIRECT.pollMs;
export function setupDirect(onConnectionChange){
 if(!directEnabled())return;
 if(hostedEnabled()){
  document.querySelector('.notice').hidden=true;
  document.querySelector('.sidefoot small').textContent='Google 已登入・站內確認後直接同步';
  return;
 }
 const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
 document.head.append(script);
 const button=document.createElement('button');button.id='google-connect';button.textContent='登入 Google 同步';
 const notice=document.querySelector('.notice');notice.textContent='Google Sheets 為唯一正式庫存；在站內核對後按「確認入帳」直接同步。訂貨不增加庫存。';notice.append(button);
 const foot=document.querySelector('.sidefoot small');if(foot)foot.textContent='正式帳務儲存於 Google Sheets；站內核對後直接同步';
 let expiryTimer,lastConnected=false;
 refreshConnectionNotice=()=>{
  clearTimeout(expiryTimer);
  const remaining=expires-Date.now();
  const connected=!!token&&remaining>0;
  notice.hidden=connected;
  if(connected!==lastConnected){
   lastConnected=connected;
   onConnectionChange?.(connected);
  }
  if(notice.hidden)expiryTimer=setTimeout(refreshConnectionNotice,remaining);
  else button.textContent='登入 Google 同步';
 };
 refreshConnectionNotice();
 window.addEventListener('pageshow',refreshConnectionNotice);
 button.onclick=()=>authorize().then(()=>{window.dispatchEvent(new CustomEvent('erp-synced',{detail:{connected:true}}));}).catch(e=>{button.textContent=e.message+'（重新連線）';});
}
export function authorize(){
 if(hostedEnabled())return Promise.resolve();
 if(token&&Date.now()<expires)return Promise.resolve();
 if(signing)return signing;
 if(!directEnabled())return Promise.reject(Error('站內同步尚未完成部署設定'));
 if(!globalThis.google?.accounts?.oauth2)return Promise.reject(Error('Google 登入元件尚未載入，請稍後重試'));
 signing=new Promise((resolve,reject)=>{
  const fail=e=>{signing=null;reject(Error(e.error_description||e.message||'Google 登入未完成'));};
  client=google.accounts.oauth2.initTokenClient({client_id:DIRECT.clientId,scope:scopes.join(' '),callback:r=>{
   if(r.error)return fail(r);
   if(!google.accounts.oauth2.hasGrantedAllScopes(r,...scopes))return fail({message:'尚未授權所有必要權限'});
   token=r.access_token;expires=Date.now()+(Number(r.expires_in)-60)*1000;refreshConnectionNotice?.();signing=null;resolve();
  },error_callback:fail});client.requestAccessToken({prompt:''});
 });return signing;
}
export async function runDirect(operation,draft,previewToken,{fresh=false}={}){
 if(hostedEnabled()){
  if(!fresh&&operation.startsWith('read')){
   const initial=takePageRead(operation,draft);
   if(initial)return initial;
  }
  if(operation==='readOverviewCatalog')return new Promise((resolve,reject)=>google.script.run.withSuccessHandler(resolve).withFailureHandler(e=>reject(Error(e.message||'庫存讀取失敗'))).erpOverviewCatalog());
  const call=(op)=>new Promise((resolve,reject)=>google.script.run.withSuccessHandler(resolve).withFailureHandler(e=>reject(Error(e.message||'同步失敗，請重新核對同一筆資料'))).erpHosted(op,draft??null,previewToken??null));
  // V3 stores dates in the independent ledger. Preview already validates that ledger.
  return call(operation);
 }
 if(!token||Date.now()>=expires){refreshConnectionNotice?.();throw Error('請先點「登入 Google 同步」重新連線；輸入仍保留');}
 const requestToken=token;
 const response=await fetch('https://script.googleapis.com/v1/scripts/'+encodeURIComponent(DIRECT.deploymentId)+':run',{
  method:'POST',headers:{Authorization:'Bearer '+requestToken,'Content-Type':'application/json'},
  body:JSON.stringify(operation==='readOverviewCatalog'?{function:'erpOverviewCatalog',parameters:[],devMode:false}:{function:'erpDirect',parameters:[operation,draft??null,previewToken??null],devMode:false})
 });
 if(response.status===401&&token===requestToken){token='';expires=0;refreshConnectionNotice?.();}
 const result=await response.json();
 if(!response.ok||result.error)throw Error(result.error?.details?.[0]?.errorMessage||result.error?.message||'同步失敗；請以同一交易重新核對，勿重複建立');
 if(!result.done||!result.response||!Object.hasOwn(result.response,'result'))throw Error('結果未明，請以同一交易重新核對');
 return result.response.result;
}
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const priceMoney=c=>'NT$ '+(c/100).toLocaleString('zh-TW',{minimumFractionDigits:0,maximumFractionDigits:2});
const priceCells=(l,order=false,reversal=false)=>`<td data-label="${reversal?'原單價':'單價'}（元／瓶）">${l.unitPriceCents===undefined?'未提供':priceMoney(l.unitPriceCents)}</td><td data-label="${reversal?'原進貨小計（元）':order?'訂貨小計（元）':'小計（元）'}">${l.unitPriceCents===undefined?'—':priceMoney(l.unitPriceCents*l.quantity)}</td>`;
function priceChange(line){
 if(line.priceAfter===undefined)return '';
 const oldPrice=String(line.priceBefore??'').trim();
 const numericPrice=oldPrice.replace(/^(?:NT\$|\$)\s*/i,'').replace(/,/g,'');
 if(numericPrice&&Number(numericPrice)===line.priceAfter)return '';
 return `<li>${escape(line.sheet)} ${escape(line.name)}：${escape(oldPrice||'未提供')} → ${priceMoney(line.unitPriceCents)}</li>`;
}
function priceTotal(lines,order=false,reversal=false){const missing=lines.filter(l=>l.unitPriceCents===undefined).length,total=lines.reduce((n,l)=>n+(l.unitPriceCents??0)*l.quantity,0);return `<p class="price-total">${reversal?(missing?'原進貨已填單價小計':'原進貨金額合計'):missing?'已填單價小計':order?'訂貨金額合計':'進貨金額合計'}：${priceMoney(total)}${missing?'（'+missing+' 項未提供單價）':''}</p>`;}
const matchingReceiptLink=(draft,line)=>draft.shortageLinks?.find(a=>a.sheet===line.sheet&&a.code===line.code);
const receiptLinkKey=a=>JSON.stringify([a.shortageId,a.sheet,a.code]);
function partialReceiptLinkKeys(draft){
 return new Set((draft.shortageLinks||[]).filter(a=>draft.lines.some(l=>l.sheet===a.sheet&&l.code===a.code&&a.quantity<l.quantity)).map(receiptLinkKey));
}
export function revisedReceipt(draft,previewLines,values,partialLinks=partialReceiptLinkKeys(draft)){
 if(draft.kind!=='tcm-cloud'||draft.action!=='進貨')throw Error('僅支援進貨數量修改');
 if(values.length!==previewLines.length||values.length!==draft.lines.length)throw Error('品項數量不一致，請重新核對');
 const next=JSON.parse(JSON.stringify(draft)),seen=new Set();
 previewLines.forEach((line,i)=>{
  const n=Number(values[i]);if(String(values[i]).trim()===''||!Number.isInteger(n)||n<1||n>1000000)throw Error('進貨數量須為 1 到 1000000 的整數');
  const matches=next.lines.filter(l=>l.sheet===line.sheet&&l.code===line.code&&l.name===line.name);
  if(matches.length!==1||seen.has(matches[0]))throw Error('品項不一致，請重新核對');
  const item=matches[0],link=matchingReceiptLink(next,item);
  if(link)link.quantity=!partialLinks.has(receiptLinkKey(link))&&link.quantity===item.quantity?n:Math.min(link.quantity,n);
  seen.add(item);item.quantity=n;
 });return next;
}
function receiptSummary(lines){
 if(lines.some(l=>l.quantity===null))return '<span>共 '+lines.length+' 項</span><p class="price-total">進貨金額待核對</p>';
 const count=lines.reduce((sum,l)=>sum+l.quantity,0);
 return '<span>共 '+lines.length+' 項　·　'+count.toLocaleString('zh-TW')+' 瓶</span>'+priceTotal(lines);
}
const receiptNote=linked=>'可使用 −／＋ 或直接輸入實收數量，修改後需要重新核對。'+(linked?' 請一併核對本次實收與缺藥關聯量。':'');
function receiptEditor(reviewed,preview,onChange,partialLinks,state){
 // Capture inputs once, before sorting. Buttons, draft edits and account links all use server indices.
 const root=document.querySelector('#confirm-detail'),inputs=[...root.querySelectorAll('[data-review-qty]')],commit=document.querySelector('#commit');
 const values=()=>inputs.map(input=>input.value);
 const read=()=>revisedReceipt(reviewed,preview.lines,values(),partialLinks);
 const readLines=()=>receiptReviewValues(preview.lines,values());
 const note=root.querySelector('[data-review-note]');
 // While a field is incomplete, preserve its last valid draft value. The actual
 // preview/commit path above always reads and validates every current input.
 const lastValid=preview.lines.map(l=>l.quantity);
 const update=()=>{
  const lines=readLines(),changed=[];
  const invalid=lines.some(l=>l.quantity===null);
  commit.disabled=invalid;
  inputs.forEach((input,i)=>{
   const row=input.closest('tr'),line=lines[i],valid=line.quantity!==null;
   const dirty=line.quantity!==preview.lines[i].quantity;
   if(dirty)changed.push(i);
   if(valid)lastValid[i]=line.quantity;
   row.classList.toggle('receipt-edited',dirty);
   row.querySelector('[data-label="入帳後庫存"]').textContent=valid?String(line.after):'—';
   if(line.unitPriceCents!==undefined)row.querySelector('[data-label="小計（元）"]').textContent=valid?priceMoney(line.unitPriceCents*line.quantity):'—';
  });
  root.querySelector('[data-receipt-summary]').innerHTML=receiptSummary(lines);
  commit.textContent=changed.length?'重新核對數量':'確認入帳';
  try{
   const next=revisedReceipt(reviewed,preview.lines,lastValid,partialLinks);
   inputs.forEach((input,i)=>{
    const link=matchingReceiptLink(next,lines[i]),label=input.closest('tr').querySelector('[data-receipt-link]');
    if(link&&label)label.textContent=lines[i].quantity===null?'':'缺藥關聯 '+link.quantity+' 瓶';
   });
   if(invalid)note.textContent='請輸入 1 到 1,000,000 的整數，返回時將保留各項上次有效的數量。';
   else if(changed.length){
    const i=changed[0];
    const detail=changed.length===1?lines[i].name+'實收由 '+preview.lines[i].quantity+' 瓶改為 '+lines[i].quantity+' 瓶':'已修改 '+changed.length+' 項';
    note.textContent=detail+'，請重新核對數量後再確認入帳。'+(next.shortageLinks?.length?' 請一併核對本次實收與缺藥關聯量。':'');
   }else note.textContent=receiptNote(next.shortageLinks?.length);
   onChange(next);
  }catch(e){
   commit.textContent='重新核對數量';
   note.textContent=e.message;
  }
 };
 inputs.forEach(input=>input.addEventListener('input',update));
 root.querySelectorAll('[data-review-step]').forEach(b=>b.onclick=()=>{
  const index=Number(b.dataset.reviewIndex),input=inputs[index],n=Number(input.value);
  const value=Number.isInteger(n)&&n>=1&&n<=1000000?n:lastValid[index];
  input.value=String(Math.min(1000000,Math.max(1,value+Number(b.dataset.reviewStep))));
  update();
 });
 bindOrderReview(root,preview.lines,{readLines,state});
 return read;
}
// Release only the new reservation when the server explicitly rejected its ID.
// An unresolved retry or a reservation replaced by another tab stays intact.
export async function restoreNewSubmission(submitted,before,storage=localStorage,stillCurrent=()=>true){
 const key='tcm-cloud-pending-v1';
 const restore=()=>{
  if(!submitted||storage.getItem(key)!==submitted||!stillCurrent())return false;
  if(before===null)storage.removeItem(key);
  else{
   if(JSON.parse(before)?.verified!==true)return false;
   storage.setItem(key,before);
  }
  return true;
 };
 return globalThis.navigator?.locks?navigator.locks.request(key,restore):restore();
}
export async function directHistory(snapshot){
 const keys=['inventory','orders','loss'];
 const complete=value=>keys.every(k=>Array.isArray(value?.[k])&&value[k].every(Array.isArray));
 if(complete(snapshot))return snapshot;
 if(hostedEnabled()){
  const initial=Object.fromEntries(keys.map(log=>[log,takePageRead('readLog',{log})?.values]));
  if(complete(initial))return initial;
 }
 try{
  const result=await runDirect('readHistory');
  if(complete(result))return result;
 }catch{/* Older deployments and partial failures use individual reads with per-source diagnostics. */}
}
export async function directReview(draft,ask,onSuccess,status,options={}){
 if(writing||isProcessing()){status('上一筆仍在處理，請稍候');return;}
 const sequence=++reviewSequence;let readingScreen;
 try{
  await authorize();readingScreen=beginProcessing({reading:true});status('正在讀取最新雲端資料…');
  const reviewed=JSON.parse(JSON.stringify(draft));
  if(reviewed.kind==='tcm-loss-cumulative'&&options.onLossConflict)reviewed.reportLossConflict=true;
  const prepared=options.receiptPreview;
  if(prepared)options={...options,receiptPreview:undefined}; // quantity edits and additions always require a new token
  const preview=reviewed.action==='進貨'&&prepared?.id===reviewed.id&&prepared?.token&&Array.isArray(prepared.lines)
   ?prepared:await runDirect('preview',reviewed);
  if(sequence!==reviewSequence)return;
  if(options.requireUnposted&&preview.duplicate)throw Error(reviewed.action==='訂貨'?'上一筆已同步。請再查一次同步結果。':'上一筆已入帳。請再查一次入帳結果。');
  if(options.requirePosted&&!preview.duplicate)throw Error('無法再次確認原交易已入帳，請核對工作表。未重複送出。');
  if(reviewed.completionSheets)assertLossCompletion(reviewed,preview.completion,false);
  if(reviewed.version===2&&reviewed.kind==='tcm-cloud')for(const l of reviewed.lines){const p=preview.lines.find(p=>p.sheet===l.sheet&&p.code===l.code&&p.name===l.name);if(!p||p.quantity!==l.quantity||p.unitPriceCents!==l.unitPriceCents||(l.unitPriceCents!==undefined&&p.amountCents!==l.unitPriceCents*l.quantity))throw Error('單價預覽不一致，請重新載入最新版再核對，尚未入帳');}
  readingScreen.close();readingScreen=null;
  const reversing=reviewed.action==='沖銷';
  const order=['訂貨','取消訂貨'].includes(reviewed.action),priced=reviewed.kind==='tcm-cloud'&&['進貨','沖銷','訂貨','取消訂貨'].includes(reviewed.action),priceHead=priced?'<th>'+(reversing?'原單價':'單價')+'（元／瓶）</th><th>'+(reversing?'原進貨小計（元）':order?'訂貨小計（元）':'小計（元）')+'</th>':'';
  const loss=reviewed.kind==='tcm-loss-cumulative',editable=reviewed.kind==='tcm-cloud'&&reviewed.action==='進貨'&&typeof options.onDraftChange==='function';let readEdited;
  // Keep originally partial allocations partial throughout this review; never persist review metadata.
  if(editable&&!options.receiptLinkBasis)options={...options,receiptLinkBasis:partialReceiptLinkKeys(reviewed)};
  const forecast=reviewed.action==='訂貨',cancelling=reviewed.action==='取消訂貨';
  const editOrder=forecast&&typeof options.onOrderRevision==='function';
  if(editOrder&&preview.duplicate)throw Error('此筆訂貨已同步，請先核對交易紀錄。');
  const orderModel=editOrder?orderReviewModel(reviewed,preview.lines):null;
  if(editOrder&&!options.orderSort)options={...options,orderSort:{}};
  let readOrder;
  const applyOrder=(returning=false)=>{
   const next=readOrder?.(returning);
   if(next)options.onOrderRevision(next);
   return next;
  };
  const quantityCell=(l,i)=>editable||editOrder?`<div class="review-quantity"><button type="button" data-review-step="-1" data-review-index="${i}" aria-label="${escape(l.sheet+' '+l.code+' '+l.name)} 減少一瓶">−</button><input data-review-qty type="number" min="1" max="1000000" step="1" required inputmode="numeric" aria-label="${escape(l.sheet+' '+l.code+' '+l.name)} ${editOrder?'本次訂貨數量':'確認進貨數量'}" value="${escape(l.quantity)}"><button type="button" data-review-step="1" data-review-index="${i}" aria-label="${escape(l.sheet+' '+l.code+' '+l.name)} 增加一瓶">＋</button></div>`:escape(l.quantity??l.total);
  const linkedQuantity=l=>{const a=reviewed.action==='進貨'&&matchingReceiptLink(reviewed,l);return a?'<small class="muted" data-receipt-link>缺藥關聯 '+escape(a.quantity)+' 瓶</small>':'';};
  const receipt=reviewed.kind==='tcm-cloud'&&reviewed.action==='進貨';
  if(editable&&!options.receiptSort)options={...options,receiptSort:{}};
  const actorReason=escape(reviewed.actor)+(cancelling||reversing?(cancelling?' · 取消原因：':' · 沖銷原因：')+escape(reviewed.note):'');
  const stockHeading=forecast?'入帳後預計庫存':cancelling?'取消後庫存':reversing?'沖銷後庫存':'入帳後庫存';
  const lines=preview.lines.map((l,i)=>`<tr><td data-label="藥品">${escape(l.sheet)} ${escape(l.code)} ${escape(l.name)}${l.create?'<br><small>新建檔・期初 0 瓶</small>':l.manual?'<br><small>手動新增・僅訂貨，不異動庫存</small>':''}</td><td data-label="${loss?'新累計':reviewed.action==='進貨'?'本次實收':forecast?'本次訂貨數量':cancelling?'取消訂量':reversing?'沖銷數量':'數量'}">${quantityCell(l,i)}${linkedQuantity(l)}</td><td data-label="${loss?'原累計':cancelling?'目前庫存':'原庫存'}">${escape(l.before)}</td><td data-label="${stockHeading}">${escape(forecast?projectedStock(l):(l.after??l.stockAfter))}</td>${priced?priceCells(l,order,reversing):''}</tr>`).join('');
  const weeklyChanges=forecast?'':preview.lines.filter(line=>line.orderAfter!==undefined).map(line=>{
   const before=String(line.orderBefore??'').trim();
   const after=String(line.orderAfter??'').trim();
   const quantityLabel=value=>value===''?'空白':' '+escape(value)+' 瓶';
   const same=before===after;
   return `<li><strong>${escape(line.sheet)}｜${escape(line.name||line.code)}</strong><br>本周訂貨量：原為${quantityLabel(before)}，確認後${same?'仍為':'為'}${quantityLabel(after)}。</li>`;
  }).join('');
  const priceChanges=reviewed.action==='進貨'?preview.lines.map(priceChange).join(''):'';
  const reversalDetails=items=>items.map(line=>{
   const date=value=>value.stringValue??value.formulaValue??(value.numberValue===undefined?'空白':new Date(Date.UTC(1899,11,30)+value.numberValue*86400000).toISOString().slice(0,10));
   const fields=[];
   if(line.priceAfter!==undefined)fields.push('單價 '+(line.priceBefore===''?'空白':line.priceBefore)+' → '+(line.priceAfter===''?'空白':line.priceAfter));
   if(line.updateDateAfter!==undefined)fields.push('更新日期 '+date(line.updateDateBefore)+' → '+date(line.updateDateAfter));
   return fields.length?'<li>'+escape(line.sheet+' '+line.code+' '+line.name+'：'+fields.join('、'))+'</li>':'';
  }).join('');
  const reversalChanges=reversing?reversalDetails(preview.lines):'';
  const lossEditor=loss&&reviewed.lines.length&&options.onLossRevision?lossReviewEditor(reviewed,preview,escape):null;
  const lossSort=options.lossSort||{};
  const reviewLabel=options.reviewLabel??(reversing?'確認沖銷這筆進貨':order?(reviewed.action==='取消訂貨'?'確認取消訂貨並還原':'確認訂貨並同步 Google Sheet'):reviewed.completionSheets?'確認入帳並完成正常品項登錄':'確認入帳');
  let readLoss;
  const returnFromPreview=options.onReturn && (()=>{
   if(sequence!==reviewSequence||writing)return;
   reviewSequence++;
   if(readOrder)try{applyOrder(true);}catch(e){options.onReturn();status(e.message);return;}
   return readLoss?options.onReturn(readLoss(true)):options.onReturn();
  });
  const head=forecast?orderReviewHead:receipt?receiptReviewHead:`<th>藥品</th><th>${loss?'新累計':cancelling?'取消訂量':reversing?'沖銷數量':'數量'}</th><th>${loss?'原累計':cancelling?'目前庫存':'原庫存'}</th><th>${stockHeading}</th>`;
  const explanation=loss?'當日累計以差額入帳；原值欄為已登錄累計。':
   editOrder?orderHint:forecast?'預計庫存以本次訂貨全數到貨計算，完成進貨登錄後才會更新實際庫存。':
   cancelling?'本次取消保留原交易，不異動庫存。下列金額為原訂貨金額。':
   reversing?'請核對這筆進貨要扣回的數量和沖銷後庫存。':
   editable?receiptNote(reviewed.shortageLinks?.length):'請核對數量與庫存。';
  const reviewTable=receipt?' data-order-review data-receipt-review':editOrder?' data-order-review data-purchase-review':forecast?' data-order-review':'';
  ask(lossEditor?lossEditor.html:`${forecast||receipt?orderReviewStyle:''}${receipt?receiptReviewStyle:editOrder?purchaseReviewStyle:''}${options.reviewIntro?.(reviewed)??''}
   ${editable?'<form id="receipt-review-form">':editOrder?'<form id="order-review-form">':''}<p>${escape(reviewed.date)} · ${actorReason}${editOrder?'<span class="order-unit">單位　瓶</span>':''}</p>
   <p${editable||editOrder?' data-review-note role="status"':''}>${explanation}</p>
   <div class="tablewrap"><table class="direct-review-table"${reviewTable}><thead><tr>${head}${priceHead}</tr></thead><tbody>${lines}</tbody></table></div>
   ${weeklyChanges?'<p>尚未儲存；確認後同步各廠商分頁：</p><ul>'+weeklyChanges+'</ul>':''}
   ${editOrder?`<div class="purchase-summary" data-order-summary aria-live="polite">${orderSummary(orderModel(preview.lines.map(l=>l.quantity)))}</div>`:receipt?`<div class="receipt-summary" data-receipt-summary aria-live="polite">${receiptSummary(preview.lines)}</div>`:priced?priceTotal(preview.lines,order,reversing):''}
   ${priceChanges?'<p>確認入帳後同步更新原表價格：</p><ul>'+priceChanges+'</ul>':''}
   ${reviewed.action==='沖銷'?'<p>上述金額為原進貨金額；本筆將沖銷原進貨，可核對的原單價與更新日期會一併還原；缺少原值或已有後續更新的欄位會保留目前內容。</p>'+(reversalChanges?'<ul>'+reversalChanges+'</ul>':''):''}
   ${lossCompletionPreview(reviewed,preview.completion)}
   ${loss?'<p>'+preview.lines.map(l=>escape(l.sheet+' '+l.code+' '+l.name)+'：本次差額 '+escape(l.delta)+' 瓶').join('；')+'</p>':''}
   ${editable&&options.receiptRows?receiptAddMarkup:''}
   ${editable||editOrder?'</form>':''}
   ${reviewed.action==='訂貨'&&options.orderRows?orderAddMarkup:''}`,
   async()=>{if(writing||sequence!==reviewSequence)return;
    if(lossEditor){
     if(!readLoss){status('預覽未完成，請重新核對。');return;}
     const edit=readLoss();
     if(edit.issue){status(edit.issue);return;}
     if(edit.dirty){
      reviewSequence++;
      return options.onLossRevision({totals:edit.totals,reason:edit.reason},lossSort);
     }
    }
    if(editOrder){
     if(!readOrder){status('預覽未完成，請重新核對。');return;}
     let next;
     try{next=applyOrder();}catch(e){status(e.message);return;}
     if(next)return directReview(next,ask,onSuccess,status,options);
    }
    if(editable){let next;try{next=readEdited();}catch(e){status(e.message);options.onPreviewError?.(e.message);return;}if(next.lines.some((l,i)=>l.quantity!==reviewed.lines[i].quantity)){options.onDraftChange(next);return directReview(next,ask,onSuccess,status,options);}}
    writing=true;const controls=[...document.querySelectorAll('#content input,#content select,#content button')].map(el=>[el,el.disabled]);controls.forEach(([el])=>el.disabled=true);status(order?(reviewed.action==='取消訂貨'?'正在取消訂單…':'正在同步訂單…'):'正在入帳與讀回核對，請勿重複送出…');let screen,requested=false;try{screen=beginProcessing({action:reviewed.action});
    if(options.beforeCommit){
     const reserve=()=>options.beforeCommit(reviewed);
     // Two tabs sharing the pending record must check and reserve it together.
     if((order||reversing||reviewed.action==='進貨')&&globalThis.navigator?.locks)await navigator.locks.request('tcm-cloud-pending-v1',reserve);
     else await reserve();
    }
    let result;
    const input=loss?reviewed:{...reviewed,...(options.onCloudConflict?{reportCloudConflict:true}:{}),...(options.refreshView?{refreshView:options.refreshView}:{})};
    requested=true;
    try{result=await runDirect('commit',input,preview.token);}
    finally{markCatalogWrite();}
    if(!loss&&result?.rejected){
     if(result.rejected!=='CLOUD_PREVIEW_CHANGED'||result.written!==false||!reviewed.id||result.id!==reviewed.id||!options.onCloudConflict)throw Error('送出結果不完整，請核對原交易');
     const editable=await options.onCloudConflict(restoreNewSubmission);
     const detail=editable||'請先核對原交易與其他分頁的處理狀態，避免重複登錄。';
     screen.close();
     status('雲端資料已變動，這次未入帳。'+detail);
     ask('<h3>雲端資料已變動，這次未入帳</h3><p>'+escape(detail)+'</p>',()=>{},editable?'返回修改':'返回核對',null);
     return;
    }
    if(!loss&&(options.refreshView||options.onCloudConflict)){
     const fields=['sheet','code','name','quantity','unitPriceCents','after'];
     if(!reviewed.id||result?.id!==reviewed.id||!Array.isArray(result.lines)||!result.lines.length||
      result.lines.length!==preview.lines.length||result.lines.some((line,i)=>!line||fields.some(key=>line[key]!==preview.lines[i][key])))
      throw Error('讀回明細與預覽不符，請核對原交易');
    }
    if(loss){
     if(result?.rejected){
      if(result.rejected!=='LOSS_PREVIEW_CHANGED'||result.written!==false||!options.onLossConflict)throw Error('送出結果不完整，請核對原交易');
      const editable=await options.onLossConflict()&&options.onReturn;
      const detail=editable?'已保留輸入，請對照最新庫存與已入帳累計，再決定是否修改。':'請先核對原耗損單的入帳結果，避免重複登錄。';
      screen.close();
      status('雲端資料已變動，這次未入帳。'+detail);
      ask('<h3>雲端資料已變動，這次未入帳</h3><p>'+detail+'</p>',editable||(()=>{}),editable?'返回修改':'返回核對',null);
      return;
     }
     screen.readback();
     if(!result.readback)options.onReadback?.();
     const check=result.readback||await runDirect('preview',reviewed);
     if(result.readback&&!check.grid)throw Error('缺少寫後庫存資料，請查詢原操作');
     assertLossReadback(reviewed,preview,check);
     result.completion=check.completion;
     result.lines=check.lines;
    }
    // Invalidate in-flight snapshots so a post-write read cannot reuse older data.
    snapshotRequest=null;
    const completionMessage=reversing?'本筆進貨已沖銷，原交易與沖銷紀錄均已保留。':order?(reviewed.action==='取消訂貨'?'本筆訂單已取消，交易紀錄已保留。':'訂貨量已同步至廠商工作表，尚未入庫。'):result.message;
    const notice=result.warning?(loss?'庫存與耗損明細已入帳，不必重複入帳。':'')+result.warning:'';
    const message=completionMessage||'已同步 Google Sheets';
    screen.readback();await onSuccess(result);status(message+(notice?(/[。！？]$/.test(message)?'':'。')+notice:''));
    window.dispatchEvent(options.refreshOwner?new CustomEvent('erp-synced',{detail:{refreshed:options.refreshOwner}}):new Event('erp-synced'));
    const posted=result.lines||preview.lines;
    const updates=posted.map(l=>'<tr><td data-label="品項">'+escape(l.sheet)+' '+escape(l.code)+' '+escape(l.name)+'</td><td data-label="本次數量／累計">'+escape(l.quantity??l.total)+'</td><td data-label="目前庫存">'+escape(l.after??l.stockAfter)+'</td>'+(priced?priceCells(l,order,reversing):'')+'</tr>').join('');
    const mergeIds=options.historyMergeIds?.();
    const orderOutputNote=reviewed.action==='訂貨'?'<p>後續操作請至「交易紀錄」展開本筆明細。</p>'+(mergeIds?orderHistoryOutputLink(reviewed.id,mergeIds):''):'';
    const cancellationInfo=cancelling?'<p>'+actorReason+'</p><p>原交易已保留，庫存未異動。下列金額為原訂貨金額。</p>':'';
    const restored=reversing?reversalDetails(posted):'';
    const reversalInfo=reversing?'<p>'+actorReason+'</p>'+(restored?'<p>已還原的庫存表欄位</p><ul>'+restored+'</ul>':'<p>原表單價與更新日期保持不變。</p>'):'';
    const warningHtml=notice?'<p role="status" class="loss-warning">'+escape(notice)+'</p>':'';
    screen.close();ask('<h3>同步完成・工作表已讀回核對</h3><p>'+escape(completionMessage||'已完成')+'</p>'+cancellationInfo+reversalInfo+warningHtml+lossCompletionPreview(reviewed,result.completion,true)+'<div class="tablewrap"><table class="direct-review-table"><thead><tr><th>品項</th><th>本次數量／累計</th><th>目前庫存</th>'+priceHead+'</tr></thead><tbody>'+updates+'</tbody></table></div>'+(priced?priceTotal(posted,order,reversing):'')+'<p>'+escape(reviewed.action==='進貨'?receiptLabel(result.time):transactionLabel({...reviewed,id:result.id},result.time)||'')+'</p>'+orderOutputNote,options.onContinue||(()=>{}),options.completionLabel||options.returnLabel||'完成',options.onContinue?options.returnLabel:null);
   }catch(e){
    screen?.close();
    const next=!requested?'本次尚未送出，請先核對其他分頁或原交易的狀態，再重新預覽。':
     reviewed.action==='訂貨'?'請至交易紀錄核對原單。若廠商訂貨顯示「處理上一筆訂貨」，請先查詢結果，請勿重複送出。':
     cancelling?'請回到廠商訂貨，按「重新確認同步結果」核對原單，請勿重複送出。':
     '請保留同一筆交易，先查詢同步結果，請勿另外建立或重複送出。';
    status(e.message+'。'+next);
    ask('<h3>結果尚待核對</h3><p>'+escape(e.message)+'</p><p>'+next+'</p>',()=>{},'返回核對',null);
   }finally{
    screen?.close();writing=false;controls.forEach(([el,disabled])=>{if(el.isConnected)el.disabled=disabled;});
    options.afterCommit?.();
   }},reviewLabel,options.returnLabel,returnFromPreview);
  if(lossEditor)readLoss=lossEditor.bind(document.querySelector('#confirm-detail'),document.querySelector('#commit'),reviewLabel,lossSort);
  if(editOrder)readOrder=bindOrderEditor(document.querySelector('#confirm-detail'),document.querySelector('#commit'),preview.lines,orderModel,options.orderSort,reviewLabel,escape);
  else if(forecast||(receipt&&!editable))bindOrderReview(document.querySelector('#confirm-detail'),preview.lines);
  if(forecast&&options.orderRows)bindOrderAdd(document.querySelector('#confirm-detail'),options.orderRows,()=>reviewed.lines,async line=>{
   if(writing||sequence!==reviewSequence)throw Error('訂單狀態已變更，請重新預覽。');
   const current=applyOrder()||reviewed;
   const next={...current,lines:[...current.lines,line]};
   options.onOrderAdd(line);options.onOrderDraft(next);
   document.querySelector('#confirm').close();
   await directReview(next,ask,onSuccess,status,options);
  });
  if(options.onDiscard){
   const discard=document.createElement('button');
   discard.type='button';discard.className='secondary';discard.id='receipt-review-discard';
   discard.textContent=reviewed.action==='進貨'?'放棄本次進貨草稿':'取消這次訂單';
   document.querySelector('#commit').before(discard);
   discard.onclick=()=>{
    if(writing||sequence!==reviewSequence)return;
    if(readOrder)try{applyOrder(true);}catch(e){status(e.message);document.querySelector('#confirm').close();return;}
    document.querySelector('#confirm').close();options.onDiscard();
   };
  }
  if(editable){
   readEdited=receiptEditor(reviewed,preview,options.onDraftChange,options.receiptLinkBasis,options.receiptSort);
   if(options.receiptRows)bindReceiptAdd(document.querySelector('#confirm-detail'),options.receiptRows(),readEdited,async next=>{
    options.onDraftChange(next);
    document.querySelector('#confirm').close();
    await directReview(next,ask,onSuccess,status,options);
   });
  }
 }catch(e){
  if(sequence!==reviewSequence)return;
  readingScreen?.close();
  status(e.message);
  options.onPreviewError?.(e.message);
 }finally{readingScreen?.close();}
}
export async function directSheet(source,signal){
 // Parallel consumers share one request, without keeping stale stock between refreshes.
 if(!snapshotRequest){const request=runDirect('readAll');snapshotRequest=request;request.finally(()=>{if(snapshotRequest===request)snapshotRequest=null;}).catch(()=>{});}
 const r=await snapshotRequest,values=r.sheets[source.name];
 if(!values)throw Error('來源缺少 '+source.name);
 if(signal?.aborted)throw Error('已取消讀取');
 return csvResponse(values);
}
export async function directLog(log,options){return csvResponse((await runDirect('readLog',{log},undefined,options)).values);}
function csvResponse(values){return new Response(values.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv'}});}
