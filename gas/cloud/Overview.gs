function erpOverviewCatalog() {
  orderDeliveryAuth_();
  let config;
  try {
    config = Sheets.Spreadsheets.Values.get(ERP.inventory, "'廠商設定'!A:E", {valueRenderOption:'UNFORMATTED_VALUE'}).values || [];
  } catch (error) {
    // Only an absent registry permits discovering suppliers by tab name.
    const sheet = SpreadsheetApp.openById(ERP.inventory).getSheetByName('廠商設定');
    if (!sheet) return erpSupplierInventoryCatalog_();
    throw error;
  }
  const [header = [], ...rows] = config;
  if (header.slice(0, 5).join('|') !== '啟用|廠商|類別|工作表ID|顯示順序') throw Error('廠商設定表頭有變動');
  const sources = [], registry = [], seen = new Set(), groups = new Set();
  rows.sort((a, b) => Number(a[4] || 0) - Number(b[4] || 0));
  for (const [active, vendor, kind, tabId] of rows) {
    const brand = String(vendor || '').trim(), category = String(kind || '').trim();
    const enabled = active === true || ['是','啟用','TRUE'].includes(String(active).trim());
    if (brand && category) registry.push({brand, category});
    if (!enabled) continue;
    const gid = Number(tabId), group = JSON.stringify([brand,category]);
    if (!/^\d+$/.test(String(tabId).trim()) || !Number.isSafeInteger(gid) || !brand || !category || seen.has(gid) || groups.has(group)) throw Error('請核對已啟用的廠商、類別及工作表 ID');
    seen.add(gid); groups.add(group);
    sources.push({brand, category, gid});
  }
  const sheets = {};
  if (!sources.length) return {sources, sheets, registry};
  const data = erpOverviewRanges_(sources);
  for (const source of sources) {
    const {name, columns} = data.get(source.gid);
    source.name = name;
    const codes = columns.get(1), details = columns.get(3), flags = columns.get(10);
    sheets[name] = Array.from({length:Math.max(codes.length,details.length,flags.length)}, (_, n) => {
      const [drug='', price='', updated='', stock=''] = details[n] || [];
      return ['', codes[n]?.[0] || '', '', drug, price, updated, stock, '', '', '', ...(flags[n] || [])];
    });
    erpSupplierHeaders_(name, sheets[name]);
  }
  return {sources, sheets, registry};
}

// Read B, D:G and K:L by configured ID. A sheet rename requires no metadata scan.
function erpOverviewRanges_(sources) {
  const ranges = new Map([[1,2], [3,7], [10,12]]);
  const dataFilters = sources.flatMap(({gid}) => Array.from(ranges, ([startColumnIndex,endColumnIndex]) => ({
    gridRange:{sheetId:gid, startColumnIndex, endColumnIndex}
  })));
  const {valueRanges = []} = Sheets.Spreadsheets.Values.batchGetByDataFilter({
    dataFilters, valueRenderOption:'FORMATTED_VALUE', majorDimension:'ROWS'
  }, ERP.inventory);
  const incomplete = '庫存品項來源未完整讀取';
  if (valueRanges.length !== dataFilters.length) throw Error(incomplete);
  const data = new Map(sources.map(({gid}) => [gid, {name:'', columns:new Map()}]));
  for (const {dataFilters:matches, valueRange} of valueRanges) {
    const grid = matches?.[0]?.gridRange;
    const sheet = data.get(grid?.sheetId);
    if (!sheet || matches.length !== 1 || !ranges.has(grid.startColumnIndex) ||
        ranges.get(grid.startColumnIndex) !== grid.endColumnIndex || sheet.columns.has(grid.startColumnIndex)) throw Error(incomplete);
    const a1 = valueRange?.range || '';
    const split = a1.lastIndexOf('!');
    if (split <= 0) throw Error(incomplete);
    const name = a1.slice(0, split).replace(/^'(.*)'$/, (_, title) => title.replace(/''/g, "'"));
    if (!name || (sheet.name && sheet.name !== name)) throw Error(incomplete);
    sheet.name = name;
    sheet.columns.set(grid.startColumnIndex, valueRange.values || []);
  }
  return data;
}
