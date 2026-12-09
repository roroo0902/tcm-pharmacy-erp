// Pure helpers: OCR suggestions never write inventory and never resolve fuzzy matches automatically.
export const normalizeDrug = value => String(value ?? '').normalize('NFKC').toUpperCase().replace(/[\s\-—_()（）\[\]【】.,，。:：/／]+/g, '');

function canonicalDrugName(value) {
  const printedName = String(value ?? '').normalize('NFKC');
  // OCR sometimes includes the printed package weight in the drug name.
  const name = normalizeDrug(printedName.replace(/(?:\s+|[（(]|(?<=濃縮細粒))\d+(?:\.\d+)?\s*(?:g|公克|克)\s*[）)]?\s*$/iu, ''));
  const withoutForm = name.replace(/(?<=.)濃縮細粒$/, '');
  // The supplier receipt and catalog use these two spellings for the same formula.
  return withoutForm === '香砂六君子湯' ? '香砂六君子' : withoutForm;
}

function isSingleFormulaPack(line) {
  const label = [line.unit, line.name, line.evidence].map(value => String(value ?? '').normalize('NFKC'));
  return label.some(text => /(?:^|[^0-9.])100(?:\.0+)?\s*(?:g(?![a-z])|公克|克)/i.test(text));
}

export function receiptCandidates(line, candidates) {
  return isSingleFormulaPack(line) ? candidates.filter(row => row.category === '單方') : candidates;
}

export function matchRecognized(line, candidates) {
  const code = normalizeDrug(line.code), name = canonicalDrugName(line.name);
  const valid = receiptCandidates(line, candidates).filter(row => row.code && row.drug);
  const byCode = code ? valid.filter(row => normalizeDrug(row.code) === code || normalizeDrug(row.vendorCode) === code) : [];
  if (byCode.length === 1) {
    const nameDiffers = !!name && canonicalDrugName(byCode[0].drug) !== name;
    return nameDiffers ? {row:null,reason:'品號與藥名衝突，請人工選擇',warning:true} : {row:byCode[0],reason:'已依品號配對',warning:false};
  }
  if (byCode.length > 1) return {row: null, reason: '庫存編號重複，禁止自動比對', warning: true};
  if (code) return {row:null,reason:'照片品號未找到，請人工核對藥名與編號',warning:true};
  const byName = name ? valid.filter(row => canonicalDrugName(row.drug) === name) : [];
  if (byName.length === 1) return {row: byName[0], reason: '已依藥名配對，請核對品號', warning: false};
  return {row: null, reason: byName.length > 1 ? '同名品項不只一筆' : '未找到完全相符品項，請手動選擇', warning: true};
}

export function cleanRecognized(payload) {
  const lines = payload?.lines;
  if (!Array.isArray(lines) || lines.length > 100) throw Error('AI 回傳的品項格式異常');
  return lines.map((line, index) => ({
    id: String(index),
    name: String(line?.name ?? '').slice(0, 120).trim(),
    code: String(line?.code ?? '').slice(0, 60).trim(),
    quantity: Number.isInteger(Number(line?.quantity)) && Number(line.quantity) > 0 ? String(line.quantity) : '',
    unit: String(line?.unit ?? '').slice(0, 20).trim(),
    evidence: String(line?.evidence ?? '').slice(0, 150).trim(),
    confidence: ['high', 'medium', 'low'].includes(line?.confidence) ? line.confidence : 'low',
    selected: '', reviewed: false, removed: false
  }));
}

export function addToBasket(basket, pendingLines, candidates, brand) {
  const next = basket.map(x => ({...x}));
  const lookup = new Map(candidates.map(r => [String(r.id), r]));
  if (!pendingLines.length) throw Error('沒有待加入品項');
  for (const line of pendingLines) {
    if (line.removed) continue;
    const r = lookup.get(line.selected);
    if (!r) throw Error('請為所有保留品項選擇既有庫存藥名');
    if (isSingleFormulaPack(line) && r.category !== '單方') throw Error('100g 品項只能加入單方');
    if (!line.reviewed) throw Error('每項都必須由人員勾選「已核對」');
    const qty = Number(line.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) throw Error('入庫瓶數必須為 1～1,000,000 的整數');
    if (!Number.isInteger(r.bottles) || r.bottles < 0) throw Error(r.drug + '：現有庫存待核對');
    if (!r.code || r.warning?.includes('編號')) throw Error(r.drug + '：庫存編號待核對');
    if (r.brand !== brand) throw Error('品項不屬於所選廠商');
    const sheet = r.name;
    if (!sheet || !['單方','複方','OTC'].includes(r.category)) throw Error('品項分類不明');
    const key = sheet + '|' + r.code;
    const prior = next.find(x => x.key === key);
    if (prior) {
      if (prior.quantity + qty > 1000000) throw Error(r.drug + '：同批進貨合計過大');
      prior.quantity += qty;
    } else next.push({key, sheet, code: r.code, name: r.drug, quantity: qty});
  }
  if (!next.length) throw Error('沒有可加入的進貨品項');
  if (next.length > 100) throw Error('每次最多 100 個不同品項');
  return next;
}

// Rebuild totals from the current revision of each photo, including repeat items.
export function photoBasket(photos) {
  const merged = new Map();
  for (const photo of photos) {
    for (const line of photo.recognized) {
      if (line.removed) continue;
      const item = line.item;
      const prior = merged.get(item.key);
      if (prior && prior.unitPriceCents !== item.unitPriceCents) {
        throw Error(item.name + ' 的同批單價不同，請核對或分批入帳。');
      }
      const quantity = (prior?.quantity ?? 0) + item.quantity;
      if (quantity > 1000000 || (!prior && merged.size >= 100)) throw Error('超過單批進貨上限');
      merged.set(item.key, {...item, quantity});
    }
  }
  return [...merged.values()];
}
