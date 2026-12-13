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
