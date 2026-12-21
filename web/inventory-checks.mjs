import {sheetUrl} from './sheets-data.mjs?v=stockread20261119';

// Short labels are for the controls. The sheet parser's wording is also
// used for ordering and exports, and is shared by other inventory screens.
export const checkTypes = [
  {key:'missing', label:'未填庫存', warning:'未填庫存', column:'G'},
  {key:'negative', label:'負庫存', warning:'負庫存', column:'G'},
  {key:'duplicate', label:'編號重複', warning:'同分頁編號重複', column:'B'},
  {key:'code', label:'缺少編號', warning:'缺編號', column:'B'},
  {key:'format', label:'格式異常', warning:'瓶數格式待核對', column:'G'}
];
export const checkType = key => checkTypes.find(type=>type.key===key);
const byWarning = new Map(checkTypes.map(t=>[t.warning,t.key]));

export function checksFor(row) {
  if (!row.warning) return [];
  const keys = row.warning.split('；').map(s=>byWarning.get(s)).filter(Boolean);
  // parseSheet reports a missing code first. Also expose the stock issue,
  // without modifying the shared record or the sort value.
  if (row.warning==='缺編號') {
    if (row.stockRaw==='') keys.push('missing');
    else if (row.bottles===null) keys.push('format');
    else if (row.bottles<0) keys.push('negative');
  }
  return keys;
}

export function checkSummary(rows) {
  const counts=Object.fromEntries(checkTypes.map(t=>[t.key,0]));
  let items=0,total=0;
  for (const row of rows) {
    if (!row.warning) continue;
    items++;
    for (const key of checksFor(row)) {
      counts[key]++;
      total++;
    }
  }
  return {items,total,counts};
}

export function relatedRows(rows,row) {
  if (!row.code) return [];
  return rows.filter(other=>other.gid===row.gid && other.code===row.code && other.row!==row.row);
}

export function checkLink(row,key) {
  const type=checkType(key);
  if (!type || !Number.isSafeInteger(row.gid) || row.gid<0 ||
      !Number.isSafeInteger(row.row) || row.row<3) return '';
  return sheetUrl(row)+'&range='+type.column+row.row;
}
