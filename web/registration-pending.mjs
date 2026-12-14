export const registrationKey = 'tcm-registration-pending-v1';
const parkedKey = 'tcm-registration-parked-v1';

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

export function parkRegistration(storage, expected, records) {
  const d = currentRegistration(storage, expected);
  if (d.registrationSubmitted) throw Error('這筆資料曾送出，請先查詢入帳結果或用原交易重新確認。');
  const [header, ...rows] = records;
  if (header?.[0] !== '交易編號' || header[1] !== '交易JSON') throw Error('交易紀錄表頭無法核對，原草稿已保留。');
  if (rows.some(row => row[0] === d.id)) throw Error('這筆已入帳，請查詢同步結果。');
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
  const submitted = JSON.stringify({...draft, registrationSubmitted:true});
  storage.setItem(registrationKey, submitted);
  return submitted;
}

export function preserveLegacyRegistration(storage) {
  const sharedKey = 'tcm-cloud-pending-v1';
  const raw = storage.getItem(sharedKey);
  if (!raw) return;
  let prior;
  try { prior = JSON.parse(raw); } catch { return; }
  if (prior?.action !== '建檔' || !prior.id) return;
  const existing = storage.getItem(registrationKey);
  if (existing && existing !== raw) return;
  storage.setItem(registrationKey, raw);
  if (storage.getItem(sharedKey) === raw) storage.removeItem(sharedKey);
}
