import {cloudDraft} from '../src/cloud-transaction.mjs?v=compact20261030';

export const registrationKey = 'tcm-registration-pending-v1';
const parkedKey = 'tcm-registration-parked-v1';

export async function registrationLock(work,locks=globalThis.navigator?.locks) {
  if (!locks?.request) throw Error('無法鎖定跨分頁建檔，原資料已保留。請使用新版 Chrome 或 Edge。');
  return locks.request(registrationKey,work);
}

// The active ID may have been reserved in another tab while Sheets was reading.
function currentRegistration(storage, expected) {
  const raw = storage.getItem(registrationKey);
  if (!raw || raw !== expected) throw Error('建檔狀態已變動，請重新核對。');
  const d = JSON.parse(raw);
  if (d.action !== '建檔' || !d.id || d.verified) throw Error('沒有可處理的建檔草稿。');
  return d;
}

export function parkedRegistrations(storage) {
  const saved = JSON.parse(storage.getItem(parkedKey) ?? '[]');
  if (!Array.isArray(saved) || saved.some(d => d?.action !== '建檔' || !d.id ||
    !d.lines?.length || d.verified || d.registrationSubmitted)) throw Error('暫存建檔資料異常，請先核對。');
  return saved;
}

function registeredEvent(records,draft) {
  const [header,...rows]=records;
  if (header?.[0]!=='交易編號'||header[1]!=='交易JSON') throw Error('交易紀錄表頭無法核對，原草稿已保留。');
  const invalid=()=>Error('交易紀錄內容無法核對，原草稿已保留。');
  let match;
  for(const row of rows){
    if(row[0]!==draft.id&&!String(row[1]).includes(draft.id))continue;
    let event;
    try{event=JSON.parse(row[1]);}catch{throw invalid();}
    if(row[0]!==draft.id&&event?.draft?.id!==draft.id)continue;
    if(match||row[0]!==draft.id||event?.draft?.id!==draft.id||event.draft.action!=='建檔'||
      (row[3]&&row[3]!=='建檔'))throw invalid();
    try{
      if(JSON.stringify(cloudDraft(event.draft))!==JSON.stringify(cloudDraft(draft)))throw invalid();
    }catch{throw invalid();}
    match=event;
  }
  return match;
}

// The inventory log and the order/print workbooks are written in separate steps.
// A positive log lookup must leave the original ID available for idempotent completion.
export async function checkRegistration(storage,expected,{read,preview,lock=registrationLock,active=()=>true}) {
  const pending=currentRegistration(storage,expected),draft=cloudDraft(pending);
  let event=registeredEvent(await read(),draft),conflict=false;
  if(!event&&pending.inventoryPosted)throw Error('先前已查到庫存入帳，這次無法核對。請保留原交易並檢查工作表。');
  if(!event&&pending.registrationSubmitted){
    currentRegistration(storage,expected);
    try{
      const result=await preview(draft);
      if(result?.duplicate)event=registeredEvent(await read(),draft);
    }catch(e){
      // A failed transport or an empty log alone is never proof of rejection.
      if(!draft.lines.some(l=>String(e.message).trim().endsWith(l.code+' 編號或藥名已存在')))throw e;
      event=registeredEvent(await read(),draft);
      conflict=!event;
    }
  }
  return lock(()=>{
    if(!active())return;
    currentRegistration(storage,expected);
    if(event){
      storage.setItem(registrationKey,JSON.stringify({...pending,registrationSubmitted:true,inventoryPosted:true}));
      return '庫存已入帳，請沿用原交易核對並補齊訂貨與列印分頁，不會重複建檔。';
    }
    if(conflict){
      storage.setItem(registrationKey,JSON.stringify(draft));
      return '編號或藥名已存在，查無這筆交易入帳。請核對後修改，或先暫存這筆。';
    }
    return '尚未查到這筆操作，請按「重新確認這筆操作」再次預覽。尚未確認完成。';
  });
}

export function parkRegistration(storage, expected, records) {
  const d = currentRegistration(storage, expected);
  if (d.registrationSubmitted) throw Error('這筆資料曾送出，請先查詢入帳結果或用原交易重新確認。');
  if (registeredEvent(records,d)) throw Error('這筆已入帳，請查詢同步結果。');
  const saved = parkedRegistrations(storage).filter(item => item.id !== d.id);
  // Save first. A quota error must leave the original transaction intact.
  storage.setItem(parkedKey, JSON.stringify([...saved, d]));
  currentRegistration(storage, expected);
  storage.removeItem(registrationKey);
}

export function restoreRegistration(storage, id) {
  const current = JSON.parse(storage.getItem(registrationKey) || 'null');
  if (current && !current.verified) throw Error('上一筆尚未核對，請先處理目前的建檔草稿。');
  const saved = parkedRegistrations(storage);
  const draft = saved.find(item => item.id === id);
  if (!draft) throw Error('暫存草稿已變動，請重新載入。');
  storage.setItem(registrationKey, JSON.stringify(draft));
  storage.setItem(parkedKey, JSON.stringify(saved.filter(item => item.id !== id)));
}

export function saveRegistration(storage, d, reuseId, editSnapshot) {
  const raw = storage.getItem(registrationKey);
  const prior = JSON.parse(raw || 'null');
  if (prior && !prior.verified && prior.registrationSubmitted) throw Error('上一筆已送出，請先查詢同步結果。');
  if (reuseId && (raw !== editSnapshot || prior?.id !== reuseId || prior.verified || d.id !== reuseId)) throw Error('建檔狀態已變動，請重新核對。');
  if (prior && !prior.verified && prior.id !== reuseId) throw Error('上一筆尚未核對，請先查詢同步結果或暫存這筆。');
  const overlap = parkedRegistrations(storage).some(saved => saved.lines.some(a =>
    d.lines.some(b => a.sheet === b.sheet && (a.code === b.code || a.name === b.name))));
  if (overlap) throw Error('暫存中有同分類的相同編號或藥名，請先取回原草稿核對。');
  storage.setItem(registrationKey, JSON.stringify(d));
}

export function reserveRegistration(storage, expected) {
  const draft = currentRegistration(storage, expected);
  const submitted = JSON.stringify({...draft, registrationSubmitted:true,registrationAttempt:crypto.randomUUID()});
  storage.setItem(registrationKey, submitted);
  return submitted;
}

export function finishRegistration(storage,expected,draft,time) {
  const submitted=currentRegistration(storage,expected);
  if(!submitted.registrationSubmitted||JSON.stringify(cloudDraft(submitted))!==JSON.stringify(cloudDraft(draft))){
    throw Error('建檔狀態已變動，請重新核對。');
  }
  storage.setItem(registrationKey,JSON.stringify({...cloudDraft(draft),verified:true,orderTime:time}));
}

export function preserveLegacyRegistration(storage,locks=globalThis.navigator?.locks) {
  const sharedKey = 'tcm-cloud-pending-v1';
  const raw = storage.getItem(sharedKey);
  if (!raw) return;
  let prior;
  try { prior = JSON.parse(raw); } catch { return; }
  if (prior?.action !== '建檔' || !prior.id) return;
  return registrationLock(()=>locks.request(sharedKey,()=>{
    if(storage.getItem(sharedKey)!==raw)return false;
    const existing=storage.getItem(registrationKey);
    if(existing&&existing!==raw)return false;
    storage.setItem(registrationKey,raw);
    if(storage.getItem(sharedKey)===raw)storage.removeItem(sharedKey);
    return true;
  }),locks);
}
