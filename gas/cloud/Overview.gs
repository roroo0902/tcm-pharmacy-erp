function erpOverviewCatalog() {
  orderDeliveryAuth_();
  const config = erpInventoryRegistry_();
  if (!config) return erpSupplierInventoryCatalog_();
  const {sources, registry} = config;
  const sheets = {};
  if (!sources.length) return {sources, sheets, registry};
  const ranges = sources.flatMap(({gid}) => [[1,2],[3,7],[10,12]].map(([startColumnIndex,endColumnIndex]) => ({
    sheetId:gid, startColumnIndex, endColumnIndex
  })));
  const data = erpInventoryRangesById_(ranges);
  for (const [i, source] of sources.entries()) {
    const name = data[i*3].name;
    source.name = name;
    const [codes, details, flags] = data.slice(i*3,i*3+3).map(range => range.values);
    sheets[name] = Array.from({length:Math.max(codes.length,details.length,flags.length)}, (_, n) => {
      const [drug='', price='', updated='', stock=''] = details[n] || [];
      return ['', codes[n]?.[0] || '', '', drug, price, updated, stock, '', '', '', ...(flags[n] || [])];
    });
    erpSupplierHeaders_(name, sheets[name]);
  }
  return {sources, sheets, registry};
}

// Supplier forms accept only standard categories, while the overview also lists custom groups.
function erpInventoryRegistry_(supplier = false) {
  let config;
  try {
    config = Sheets.Spreadsheets.Values.get(ERP.inventory, "'廠商設定'!A:E", {valueRenderOption:'UNFORMATTED_VALUE'}).values || [];
  } catch (error) {
    // Only an absent registry permits discovering suppliers by tab name.
    const sheet = SpreadsheetApp.openById(ERP.inventory).getSheetByName('廠商設定');
    if (!sheet) return null;
    throw error;
  }
  return erpRegistryRows_(config, supplier);
}

function erpRegistryRows_(config, supplier) {
  if (supplier && config.length > 1000) throw Error('廠商設定超過 1000 列');
  const [header = [], ...rows] = config;
  if (header.slice(0, 5).join('|') !== '啟用|廠商|類別|工作表ID|顯示順序') throw Error('廠商設定表頭有變動');
  const sources = [], registry = [], seen = new Set(), groups = new Set();
  rows.sort((a, b) => Number(a[4] || 0) - Number(b[4] || 0));
  for (const [active, vendor, kind, tabId] of rows) {
    const brand = String(vendor || '').trim(), category = String(kind || '').trim();
    const enabled = active === true || ['是','啟用'].includes(String(active).trim()) || (!supplier && String(active).trim() === 'TRUE');
    if (brand && category) registry.push({brand, category});
    if (!enabled) continue;
    if (supplier && !['單方','複方','OTC'].includes(category)) throw Error('廠商名稱或分類無效');
    const gid = Number(tabId), group = JSON.stringify([brand,category]);
    if (!/^\d+$/.test(String(tabId).trim()) || !Number.isSafeInteger(gid) || !brand || !category || seen.has(gid) || groups.has(group)) throw Error('請核對已啟用的廠商、類別及工作表 ID');
    seen.add(gid); groups.add(group);
    sources.push({brand, category, gid});
  }
  return {sources, registry};
}

// Google can return ID filters in any order. Restore request order and check each tab title.
function erpInventoryRangesById_(ranges, valueRenderOption='FORMATTED_VALUE', dateTimeRenderOption='FORMATTED_STRING') {
  const dataFilters = ranges.map(gridRange => ({gridRange}));
  const {valueRanges = []} = Sheets.Spreadsheets.Values.batchGetByDataFilter({
    dataFilters, valueRenderOption, majorDimension:'ROWS',
    ...(valueRenderOption==='UNFORMATTED_VALUE'?{dateTimeRenderOption}:{})
  }, ERP.inventory);
  return erpInventoryResultsById_(ranges, valueRanges);
}

function erpInventoryResultsById_(ranges, valueRanges) {
  const incomplete = '庫存品項來源未完整讀取';
  if (valueRanges.length !== ranges.length) throw Error(incomplete);
  const key = grid => [grid.sheetId, grid.startColumnIndex || 0, grid.endColumnIndex, grid.startRowIndex || 0, grid.endRowIndex].join(':');
  const order = new Map(ranges.map((grid,i) => [key(grid), i]));
  const titles = new Map(), results = [];
  for (const {dataFilters:matches, valueRange} of valueRanges) {
    const grid = matches?.[0]?.gridRange;
    if (!grid || matches.length !== 1) throw Error(incomplete);
    const index = order.get(key(grid));
    if (index === undefined || results[index]) throw Error(incomplete);
    const a1 = valueRange?.range || '';
    const split = a1.lastIndexOf('!');
    if (split <= 0) throw Error(incomplete);
    const name = a1.slice(0, split).replace(/^'(.*)'$/, (_, title) => title.replace(/''/g, "'"));
    if (!name || (titles.has(grid.sheetId) && titles.get(grid.sheetId) !== name)) throw Error(incomplete);
    titles.set(grid.sheetId, name);
    results[index] = {name, range:a1, values:valueRange.values || []};
  }
  return results;
}

// Only erpDirect invokes this private handler after the standard login and staff checks.
// Read formatted identity and underlying formula metadata together. Never trust a client range.
function erpCheckSnapshot_(item) {
  const range = "'" + item.name.replace(/'/g,"''") + "'!B1:G";
  const book = Sheets.Spreadsheets.get(ERP.inventory, {
    ranges:[range],
    fields:'sheets(properties(sheetId,title),merges,data(startColumn,rowData(values(formattedValue,userEnteredValue,effectiveValue))))'
  });
  const sheet = book.sheets?.[0], grid = sheet?.data?.[0];
  if (!grid || grid.startColumn !== 1 || sheet.properties.sheetId !== item.gid ||
      sheet.properties.title !== item.name) throw Error('分頁已變動，請重新同步。');
  const rows = grid.rowData || [];
  const text = (row, i) => String(row?.values?.[i]?.formattedValue ?? '').trim();
  if (text(rows[0],0) !== '編號' || text(rows[0],2) !== '藥品名稱' || text(rows[1],5) !== '未拆封')
    throw Error('原表欄位已變動，請重新核對。');
  const record = rows[item.row-1];
  if (!record || !text(record,2)) throw Error('原表品項已變動，請重新同步。');
  const others = rows.slice(2).filter((r,i) => i+3 !== item.row && text(r,2)).map(r => text(r,0)).filter(Boolean);
  return {gid:item.gid, name:item.name, row:item.row, drug:text(record,2), code:text(record,0), stockRaw:text(record,5),
    cells:record.values, merges:sheet.merges || [], others};
}

function erpCheckRequest_(before,change,used) {
  const {key,value} = change || {};
  const isCode = key === 'code' || key === 'duplicate';
  const columnIndex = isCode ? 1 : 6, rowIndex = before.row-1;
  if (used.has(columnIndex)) throw Error('同一個欄位只能修改一次。');
  used.add(columnIndex);
  const cell = before.cells[columnIndex-1] || {};
  if (cell.userEnteredValue?.formulaValue || (!cell.userEnteredValue && cell.effectiveValue) ||
      before.merges.some(m=>rowIndex >= (m.startRowIndex||0) && rowIndex < m.endRowIndex &&
        columnIndex >= (m.startColumnIndex||0) && columnIndex < m.endColumnIndex))
    throw Error('這一格含公式、連動資料或合併儲存格，請前往原表核對。');
  let userEnteredValue;
  if (isCode) {
    if (before.code ? key !== 'duplicate' || !before.others.includes(before.code) : key !== 'code')
      throw Error('編號已變動，請重新核對。');
    if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,59}$/.test(value))
      throw Error('請核對藥品編號格式。');
    const canonical = s => s.trim().normalize('NFKC').toUpperCase();
    if (canonical(before.code) === canonical(value) || before.others.some(s=>canonical(s) === canonical(value)))
      throw Error('編號已在同分頁使用，請核對。');
    userEnteredValue = {stringValue:value};
  } else {
    const s = before.stockRaw;
    const n = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s) ? Number(s) : NaN;
    const issue = !s ? 'missing' : !Number.isFinite(n) ? 'format' : n < 0 ? 'negative' : '';
    if (!issue || issue !== key) throw Error('庫存已變動，請重新核對。');
    if (!Number.isSafeInteger(value) || value < 0 || value > 1000000) throw Error('請填入 0 至 1000000 的整數瓶數。');
    userEnteredValue = {numberValue:value};
  }
  return {updateCells:{start:{sheetId:before.gid,rowIndex,columnIndex},rows:[{values:[{userEnteredValue}]}],fields:'userEnteredValue'}};
}

function erpSaveInventoryCheck_(input) {
  if (!input || !Number.isSafeInteger(input.gid) || input.gid < 0 || !Number.isSafeInteger(input.row) ||
      input.row < 3 || typeof input.name !== 'string' || !input.name.trim() ||
      !Array.isArray(input.changes) || input.changes.length < 1 || input.changes.length > 2)
    throw Error('核對位置有誤，請重新整理。');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw Error('其他交易處理中，請重新核對後再試。');
  try {
    const config = erpInventoryRegistry_();
    if (!config?.sources.some(s => s.gid === input.gid)) throw Error('此分頁尚未啟用，請核對廠商設定。');
    const before = erpCheckSnapshot_(input);
    if (before.drug !== input.drug || before.code !== input.code || before.stockRaw !== input.stockRaw)
      throw Error('原表資料已更新，請重新同步後再核對。');
    const used = new Set();
    const requests = input.changes.map(change=>erpCheckRequest_(before,change,used));
    Sheets.Spreadsheets.batchUpdate({requests},ERP.inventory);
    const after = erpCheckSnapshot_(input);
    const matched = requests.every(({updateCells:{start,rows}}) => {
      const expected = rows[0].values[0].userEnteredValue;
      const actual = after.cells[start.columnIndex-1]?.userEnteredValue;
      return start.columnIndex === 1 ?
        actual?.stringValue === expected.stringValue && after.code === expected.stringValue :
        actual?.numberValue === expected.numberValue && Number(after.stockRaw) === expected.numberValue && after.stockRaw !== '';
    });
    if (!matched || after.drug !== before.drug || (!used.has(1) && after.code !== before.code) ||
        (!used.has(6) && after.stockRaw !== before.stockRaw))
      throw Error('尚未確認原表結果，請重新讀取，勿重複提交。');
    return {gid:after.gid,name:after.name,row:after.row,drug:after.drug,code:after.code,stockRaw:after.stockRaw};
  } finally {
    lock.releaseLock();
  }
}
