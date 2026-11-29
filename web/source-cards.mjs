import {sheetUrl} from './sheets-data.mjs?v=stockread20261119';

export const sourceCardStyles = `<style>
#cloud-source-panel {padding:clamp(14px,2vw,28px);border-color:#b69a59;background:#fff8e8}
#cloud-source-panel h2 {margin:0}
.source-summary {display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 16px;margin:10px 0 16px;color:#25485a}
.source-summary strong {color:#215241}
.source-summary .source-alert,.source-issue {color:#7c311c}
.source-summary small {font-size:.87em}
.source-scroll {overflow-x:auto;border-block:1px solid #bea575}
#cloud-sources table {width:100%;min-width:0;border-collapse:collapse;white-space:normal}
#cloud-sources th,#cloud-sources td {color:#182e47;text-align:center;vertical-align:middle;border:0;border-bottom:1px solid #d7c8a6;padding:8px;min-width:84px}
#cloud-sources thead th {font-weight:650;font-size:.95rem;background:#f1e6cc}
#cloud-sources tbody th {background:transparent;font-size:1.05rem;font-weight:650}
#cloud-sources tbody tr {background:#fffaed}
#cloud-sources tbody tr:nth-child(even) {background:#f8f1df}
#cloud-sources tbody tr:last-child > * {border-bottom:0}
#cloud-sources th:first-child {text-align:left;padding-inline-start:clamp(10px,3vw,42px);overflow-wrap:anywhere}
#cloud-sources td {vertical-align:middle}
.source-group {display:grid;gap:4px;justify-items:center}
.source-group + .source-group {margin-top:8px}
#cloud-sources .source-card {position:relative;display:inline-grid;place-items:center;isolation:isolate;min-width:104px;min-height:44px;padding:4px 16px;color:#122846;background:#f7e4b6;text-decoration:none;border:2px solid #211b17;border-radius:6px;box-shadow:0 1px 1px #837454;font:700 1.75rem/1 Georgia,'Times New Roman',serif;font-variant-numeric:lining-nums tabular-nums}
#cloud-sources .source-card::before {content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;border:8px solid transparent;border-image:url('./web/assets/source-parchment.webp') 36 fill / 8px stretch}
#cloud-sources .source-card:hover {color:#004c80;filter:brightness(1.045)}
.source-card:focus-visible {outline:3px solid #19679a;outline-offset:2px}
.source-arrow {position:absolute;top:5px;right:6px;width:7px;height:7px;border-top:1.5px solid currentColor;border-right:1.5px solid currentColor}
.source-arrow::after {content:'';position:absolute;right:0;top:0;width:9px;border-top:1.5px solid currentColor;transform-origin:right top;transform:rotate(-45deg)}
.source-issue,.source-group small {font:.83rem/1.45 system-ui;overflow-wrap:anywhere}
#cloud-source-panel details {margin-top:12px}
#cloud-source-panel summary {width:fit-content;cursor:pointer;color:#365873}
@media(max-width:540px) {
 #cloud-sources th,#cloud-sources td {min-width:66px;padding:7px 4px}
 #cloud-sources .source-card {min-width:84px;min-height:44px;padding-inline:13px;font-size:1.4rem}
 #cloud-sources th:first-child {padding-inline-start:8px}
}
</style>`;

export function sourceCards({sources,snapshots,errors,busy,esc,fmt,time}) {
  const catalogFailed = errors.has('catalog');
  const latest = sources.filter(s => snapshots.has(s.gid) && !catalogFailed && !errors.has(s.gid));
  const total = latest.reduce((sum,s) => sum + snapshots.get(s.gid).rows.length, 0);
  const lastRead = latest.reduce((max,s) => Math.max(max,snapshots.get(s.gid).time), 0);
  let status = `✓ ${latest.length} 個來源已同步`;
  if (busy) status = '正在同步來源…';
  else if (catalogFailed) status = '來源清單讀取失敗';
  else if (!sources.length) status = '目前沒有啟用的來源';
  else if (latest.length !== sources.length) status = `${latest.length} / ${sources.length} 個來源已同步`;
  const partial = latest.length !== sources.length;
  const summary = `<div class="source-summary"><strong class="${errors.size?'source-alert':''}">${status}</strong>${latest.length?`<span>${busy?'上次讀取':partial?'已同步來源合計':'共'} ${fmt(total)} 筆</span><small>最近讀取 ${esc(time(lastRead))}</small>`:''}</div>`;
  const catalogIssue = catalogFailed ? `<p class="source-issue">${esc(errors.get('catalog'))}</p>` : '';
  if (!sources.length) return summary + catalogIssue;

  function tile(source,showName) {
    const snapshot = snapshots.get(source.gid);
    const failed = catalogFailed || errors.has(source.gid);
    const count = snapshot ? fmt(snapshot.rows.length) : '—';
    const info = failed ? (snapshot ? '同步失敗，上次讀取' : '讀取失敗') : snapshot ? '' : '尚未讀取';
    const detail = [source.name, snapshot && count+' 筆', info, snapshot && time(snapshot.time), '另開 Google 原表'].filter(Boolean).join('，');
    const reason = errors.get(source.gid);
    return `<div class="source-group">${showName?`<small>${esc(source.name)}</small>`:''}<a class="source-card" data-source-gid="${esc(source.gid)}" href="${esc(sheetUrl(source))}" target="_blank" rel="noopener" aria-label="${esc(detail)}" title="${esc(detail)}"><span>${count}</span><span class="source-arrow" aria-hidden="true"></span></a>${info?`<small class="source-issue">${info}${failed && snapshot?' · '+esc(time(snapshot.time)):''}${reason?' · '+esc(reason):''}</small>`:''}</div>`;
  }

  const brands = [...new Set(sources.map(s=>s.brand))];
  const categories = [...new Set(sources.map(s=>s.category))];
  const rows = brands.map(brand => {
    const cells = categories.map(category => {
      const matches = sources.filter(s=>s.brand===brand && s.category===category);
      return `<td>${matches.length?matches.map(s=>tile(s,matches.length>1)).join(''):'<small>未設定</small>'}</td>`;
    });
    return `<tr><th scope="row">${esc(brand)}</th>${cells.join('')}</tr>`;
  });
  return summary + catalogIssue + `<div class="source-scroll"><table aria-label="各廠商來源筆數與原表連結"><thead><tr><th scope="col">廠商</th>${categories.map(c=>`<th scope="col">${esc(c)}（筆）</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
