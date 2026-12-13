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
  }
  return app.addMetaTag('viewport', viewport).setTitle('本草藥庫｜站內同步');
}
function doPost(e){loss3Actor_();const text=String(e&&e.parameter&&e.parameter.payload||'');if(text.length>300000)throw Error('清單過大');const d=JSON.parse(text);if(d.kind==='tcm-cloud'){CloudTransaction.cloudDraft(d);return HtmlService.createHtmlOutput(erpHtml_(text)).addMetaTag('viewport','width=device-width, initial-scale=1').setTitle('藥庫雲端同步確認');}loss3Draft_(text);return HtmlService.createHtmlOutput(loss3Html_(text)).addMetaTag('viewport','width=device-width, initial-scale=1').setTitle('每日耗損｜確認差額');}
