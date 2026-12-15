import {clearCatalogReads} from './recent-read.mjs';
const WRITE_KEY='tcm-supplier-catalog-write-v1';
export const isCatalogWrite=event=>event.key===WRITE_KEY&&!!event.newValue;
globalThis.window?.addEventListener?.('storage',event=>{
 if(event.key===WRITE_KEY||event.key===KEY)clearCatalogReads();
});
export function markCatalogWrite(){
 clearCatalogReads();
 try{localStorage.setItem(WRITE_KEY,`${Date.now()}-${Math.random()}`);}catch{}
}
const KEY='tcm-supplier-catalog-change-v1',EVENT='supplier-catalog-changed';
// A timestamp-only signal; drug and transaction data stay in Google Sheets.
export function notifySupplierCatalogChanged(target=window,storage=localStorage){
 clearCatalogReads();
 try{storage.setItem(KEY,`${Date.now()}-${Math.random()}`);}catch{}
 target.dispatchEvent(new Event(EVENT));
}
export function watchSupplierCatalog(callback,target=window,onWrite){
 const local=()=>callback(),remote=e=>{
  if(e.key===KEY&&e.newValue)callback();
  else if(isCatalogWrite(e))onWrite?.();
 };
 target.addEventListener(EVENT,local);target.addEventListener('storage',remote);
 return ()=>{target.removeEventListener(EVENT,local);target.removeEventListener('storage',remote);};
}

// Do not interrupt an editor, discard a price override, or let an older
// response dismiss the notice for a write that arrived while it was in flight.
export function gridUpdates(notice,refresh,canRefresh){
 let version=0,pending=false;
 return {
  get pending(){return pending;},
  changed(){
   version++;pending=true;notice.hidden=false;
   if(canRefresh())return refresh();
  },
  startRead(){
   const current=version;
   return ()=>{if(current===version){pending=false;notice.hidden=true;}};
  }
 };
}
