import {arrivalQuantityPreview} from './arrival-history.mjs';
import {arrivalPercent} from './arrival-fields.mjs';

// The form belongs to the dialog, not the polling catalog. Edits are staged
// locally until the user explicitly saves this exact, versioned snapshot.
export function bindArrivalEditor(dialog,entries,save,message=''){
 const footer=dialog.querySelector('footer'),back=footer.querySelector('[data-back]');
 footer.insertAdjacentHTML('afterbegin','<span class="ah-notice" role="status" aria-live="polite"></span>');
 footer.insertAdjacentHTML('beforeend','<button type="button" data-save-qty disabled>儲存到貨量</button>');
 const submit=footer.querySelector('[data-save-qty]'),notice=footer.querySelector('.ah-notice');
 const fields=Array.from(dialog.querySelectorAll('[data-arrival-qty]'));
 const badge=dialog.querySelector('.ah-badge');
 let busy=false,dirty=false;
 function report(text,error=false){
  notice.textContent=text;notice.classList.toggle('ah-error',error);
 }
 function preview(){
  const items=[];
  let error='',excess=false;
  for(const input of fields){
   const i=Number(input.dataset.arrivalQty),entry=entries[i],{line}=entry;
   const p=arrivalQuantityPreview(entry,input.value);
   const row=input.closest('tbody'),amount=row.querySelector('[data-short]'),rate=row.querySelector('[data-rate]');
   input.setAttribute('aria-invalid',String(!!p.error));
   input.classList.toggle('ah-changed',!!p.item);
   if(p.error)error=p.error;
   if(p.item){items.push(p.item);if(p.item.value>line.quantity)excess=true;}
   const text=p.rate===null?p.status:arrivalPercent(p.rate);
   amount.textContent=p.short===null?'—':p.short+' 瓶';
   amount.classList.toggle('ah-missing',!!p.short);
   rate.textContent=text;
   rate.className=p.rate===null?'ah-status':p.short?'ah-missing':'ah-received';
   const source=row.querySelector('[data-effective]');
   if(source){
    const applied=p.effective==null?'':'，採計 '+p.effective+' 瓶';
    source.textContent='網站入帳 '+(line.postedReceived??line.received)+' 瓶，與手填量取較大值'+applied+'。';
   }
   if(i===0){
    badge.querySelector('b').textContent=text;
    badge.className='ah-badge '+(p.rate===null?'ah-pending':p.rate===0?'ah-full':'ah-short');
   }
  }
  dirty=!!(items.length||error);
  back.textContent=dirty?'取消修改':'關閉';
  submit.disabled=!!(busy||error||!items.length);
  report(error||(excess?'到貨量超過訂貨量，請確認。':dirty?items.length+' 筆尚未儲存':''),!!error||excess);
  return items;
 }
 for(const input of fields){
  input.oninput=preview;
  input.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing){
    e.preventDefault();
    const next=fields[fields.indexOf(input)+1];
    if(next)next.focus();else input.blur();
   }
  };
 }
 dialog.oncancel=e=>{
  if(busy||dirty)e.preventDefault();
  if(dirty&&!busy)report('尚未儲存，請按「取消修改」放棄變更。');
 };
 submit.onclick=async()=>{
  if(busy)return;
  const items=preview();
  if(submit.disabled)return;
  busy=true;submit.disabled=true;back.disabled=true;
  for(const field of fields)field.disabled=true;
  report('儲存中，正在核對結果…');
  try{
   await save(items);
  }catch(e){
   // A reply can be lost after Sheets has committed. Keep the draft visible
   // but do not enable retries until a new version has been fetched.
   busy=false;dirty=false;back.disabled=false;back.textContent='關閉';
   report(e.message||'請重開明細核對，勿重複提交。',true);
  }
 };
 preview();report(message);
}
