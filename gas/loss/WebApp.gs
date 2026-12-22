// Deploy with access MYSELF. GET/POST display drafts only; authenticated confirmation commits.
function doGet(e) {
  loss3Actor_();
  const params = e?.parameter || {};
  const viewport = 'width=device-width, initial-scale=1';
  if (params.mode === 'loss') {
    return HtmlService.createHtmlOutput(loss3Html_('')).addMetaTag('viewport', viewport).setTitle('每日耗損');
  }
  const app = HtmlService.createHtmlOutputFromFile('App');
  if (!params.page || params.page === 'overview') {
    try {
      // Use the authenticated read in this execution, saving a second Apps Script round trip.
      const snapshot = erpOverviewCatalog();
      const data = JSON.stringify({snapshot, readAt:Date.now()}).replace(/</g, '\\u003c');
      const initial = '<script type="application/json" id="erp-overview-start">' + data + '</script>';
      app.setContent(app.getContent().replace('<body>', () => '<body>' + initial));
    } catch (error) {
      // The normal catalog request can retry and display a recoverable error in the UI.
      console.warn('Overview preload unavailable, using the interactive read.');
    }
  } else if (!params.orderId) {
    try {
      const start = erpPageStartup_(params.page);
      if (start) {
        const data = JSON.stringify(start).replace(/</g, '\\u003c');
        if (data.length < 6000000) {
          const initial = '<script type="application/json" id="erp-page-start">' + data + '</script>';
          app.setContent(app.getContent().replace('<body>', () => '<body>' + initial));
        }
      }
    } catch (error) {
      console.warn('Loading page through interactive reads.');
    }
  }
  return app.addMetaTag('viewport', viewport).setTitle('本草藥庫｜站內同步');
}

// The URL may select a screen, never an operation, spreadsheet, range or draft.
// Only initial reads are embedded. Later refreshes and transaction checks stay live.
function erpPageStartup_(page) {
  if (!['orders','receive','items','photoReceive','shortage','loss','history','orderPlanning','backup'].includes(page)) return;
  orderDeliveryAuth_();
  const reads = [];
  function read(operation, input = null) {
    try {
      const value = erpDirect(operation, input);
      reads.push({operation, input, value});
      return value;
    } catch (error) {
      // Leave this request to the page's normal retry and error handling.
      console.warn('Interactive read required for ' + operation);
    }
  }
  if (page === 'history') {
    const batch = (id, logs) => {
      const ranges = logs.map(([,name,last]) => "'" + name.replace(/'/g, "''") + "'!A:" + last);
      const result = Sheets.Spreadsheets.Values.batchGet(id, {ranges, valueRenderOption:'FORMATTED_VALUE'});
      if (result.valueRanges?.length !== logs.length) throw Error('紀錄來源未完整讀取');
      logs.forEach(([log,,,width], index) => {
        const rows = result.valueRanges[index].values || [];
        if (rows.length > 10000) throw Error('紀錄範圍過大');
        const values = rows.map(row => Array.from({length:width}, (_, i) => row[i] ?? ''));
        reads.push({operation:'readLog', input:{log}, value:{values}});
      });
    };
    batch(ERP.inventory, [['inventory',ERP.log,'I',9],['loss',LOSS3.log,'N',14]]);
    batch(ERP.orders, [['orders',ERP.orderLog,'I',9]]);
  } else if (page === 'orderPlanning') {
    const end = periodToday_(), start = new Date(Date.parse(end) - 3 * 86400000).toISOString().slice(0,10);
    const result = read('readLossPlanning', {sheet:'科達單方',start,end});
    // Same source as the CSV comparison, addressed by stable sheet ID.
    if (result) try {
      const gridRange = {sheetId:1285090474, startColumnIndex:0, endColumnIndex:5, endRowIndex:1000};
      const response = Sheets.Spreadsheets.Values.batchGetByDataFilter({
        dataFilters:[{gridRange}], valueRenderOption:'FORMATTED_VALUE'
      }, ERP.orders);
      const rows = response.valueRanges?.[0]?.valueRange?.values;
      if (rows?.[0]?.[1] === '編號') result.legacy = rows;
    } catch (error) {
      // The original CSV comparison is still available in the browser.
    }
  } else if (page === 'loss') {
    const input = {date:periodToday_()};
    // Only include a complete audit. Do not hold up the HTML behind a writer.
    try {
      const value = erpDailyLossGrid_(input, true);
      if (value) reads.push({operation:'readDailyLossGrid', input, value});
    } catch (error) {
      console.warn('Interactive daily read required.');
    }
  } else if (page === 'shortage') {
    try {
      reads.push({operation:'readOverviewCatalog',input:null,value:erpOverviewCatalog()});
    } catch (error) {
      console.warn('Interactive inventory read required.');
    }
    read('readShortage', {view:'summary'});
  } else if (page !== 'backup') {
    const input = page === 'orders' ? {orderGrid:true} : page === 'receive' ? {receipt:true} : {supplierGrid:true};
    if (['orders','receive','photoReceive'].includes(page) && typeof erpGridInitialReads_ === 'function') {
      try {
        const initial = erpGridInitialReads_(input);
        if (initial) reads.push(...initial);
      } catch (error) {
        // Missing roster or mixed-filter failure must not prevent independent reads.
        console.warn('Loading supplier catalog and staff separately.');
      }
    }
    if (!reads.length) read('readOrderCatalog', input);
  }
  if (['orders','receive','items','photoReceive','loss','orderPlanning'].includes(page)
      && !reads.some(entry => entry.operation === 'readStaff')) read('readStaff');
  return {page, reads, readAt:Date.now()};
}
function doPost(e){loss3Actor_();const text=String(e&&e.parameter&&e.parameter.payload||'');if(text.length>300000)throw Error('清單過大');const d=JSON.parse(text);if(d.kind==='tcm-cloud'){CloudTransaction.cloudDraft(d);return HtmlService.createHtmlOutput(erpHtml_(text)).addMetaTag('viewport','width=device-width, initial-scale=1').setTitle('藥庫雲端同步確認');}loss3Draft_(text);return HtmlService.createHtmlOutput(loss3Html_(text)).addMetaTag('viewport','width=device-width, initial-scale=1').setTitle('每日耗損｜確認差額');}
