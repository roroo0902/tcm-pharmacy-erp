import {checkBadges,checkIcon} from './overview-checks.mjs';
import {mountCheckDialog} from './check-dialog.mjs';
import {checkStyles} from './overview-check-styles.mjs';
import {matchesCorrection,moveDraft} from './inventory-editor.mjs';
import {parseSupplierCatalog} from './supplier-catalog.mjs?v=receiptread20261119';
import {markCatalogWrite} from './catalog-events.mjs';
import {runDirect} from './direct-sync.mjs?v=release20261120r1';

// Keep the editor outside the transaction form. A correction must never submit an
// order or receipt, reset filters, or reuse a pending row from another product.
export function mountGridChecks(root,esc,{rows,busy,stale,quantities,prices,key,receipt=false,apply,onError}){
 const controller=new AbortController(),{signal}=controller;
 root.insertAdjacentHTML('beforeend',checkStyles);
 let visible=[],writing=false;
 const scope=()=>({all:rows(),list:visible,matching:visible,errors:stale()?new Map([['catalog',true]]):new Map()});
 async function save(input){
  if(writing||busy()||stale())throw Error('請先重新讀取工作表。');
  const before=rows(),old=before.find(r=>r.gid===input.gid&&r.row===input.row);
  if(!old||old.pendingCreate)throw Error('請先確認原表品項。');
  const from=key(old);
  if(input.changes.some(x=>x.key==='code'||x.key==='duplicate')&&(quantities.has(from)||prices.has(from))&&
     before.filter(r=>key(r)===from).length!==1)throw Error('同名同編號有多筆，請先核對已填的數量與單價。');
  writing=true;
  try{
   let ack;
   try{ack=await runDirect('saveInventoryCheck',input,null,{fresh:true})}
   finally{markCatalogWrite()}
   if(signal.aborted)return;
   const raw=await runDirect('readOrderCatalog',receipt?{receipt:true}:{orderGrid:true},null,{fresh:true});
   if(signal.aborted)return;
   const data=parseSupplierCatalog(raw);
   const fresh=data.rows.find(r=>r.gid===input.gid&&r.row===input.row);
   if(busy()||before!==rows()||!matchesCorrection(input,fresh)||!ack||
      !['gid','row','name','drug','code','stockRaw'].every(k=>fresh[k]===ack[k]))
    throw Error('品項剛有異動，尚未確認原表結果。');
   moveDraft(before,data.rows,old,fresh,key,[quantities,prices]);
   await apply(raw);
   if(stale())throw Error('品項清單尚未完成同步。');
   return ack;
  }catch(error){
   if(!signal.aborted)onError();
   throw Error(error.message+' 請先重新讀取工作表，勿重複提交。');
  }finally{writing=false}
 }
 const editor=mountCheckDialog(root,esc,checkIcon,signal,busy,save,scope);
 root.addEventListener('click',e=>{
  const button=e.target.closest('[data-check-id]');
  if(button&&!busy()&&!writing)editor.open(button.dataset.checkId);
 },{signal});
 return {
  badge:r=>r.warning&&!r.pendingCreate?checkBadges(r,esc):'',
  update(list){visible=list;editor.refreshDialog()},
  refresh:editor.refreshDialog,
  stop(){controller.abort()}
 };
}
