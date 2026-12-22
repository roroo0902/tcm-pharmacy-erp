export const pickerStyles = `.overview-picker { position:relative; min-width:0; }
.overview-picker summary {
 display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:44px;
 padding:8px 14px; cursor:pointer; list-style:none; font-weight:600; background:#fffaf0;
 border:1px solid #b89956; border-radius:5px; color:#203b54;
}
.overview-picker summary::-webkit-details-marker { display:none; }
.overview-picker summary span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.overview-picker summary::after {
 content:''; flex:none; width:8px; height:8px; margin:0 2px 4px; border:solid currentColor;
 border-width:0 2px 2px 0; transform:rotate(45deg);
}
.overview-picker[open] summary { border-color:#416481; background:#f5f1e6; }
.overview-picker[open] summary::after { margin-block:4px 0; transform:rotate(225deg); }
.overview-picker summary:focus-visible,.overview-options label:focus-within { outline:2px solid #35658b; outline-offset:-2px; }
.overview-options {
 position:absolute; z-index:6; inset-inline:0; top:calc(100% + 4px); max-height:min(20rem,45dvh);
 overflow:auto; overscroll-behavior:contain; display:grid; grid-template-columns:repeat(2,minmax(0,1fr));
 gap:1px; padding:5px; background:#fffdf7; border:1px solid #baa372; border-radius:5px;
 box-shadow:0 5px 14px #25344726;
}
#cloud-overview .overview-options label {
 display:flex; align-items:center; gap:9px; min-width:0; min-height:44px; padding:6px 10px;
 margin:0; border-radius:3px; font-size:.95rem; color:#203b54; cursor:pointer; overflow-wrap:anywhere;
}
.overview-options label:first-child { grid-column:1/-1; border-bottom:1px solid #dfd2b4; }
.overview-options label:hover,.overview-options label:has(:checked) { background:#f4ecd7; }
#cloud-overview .overview-options input[type=checkbox] {
 appearance:auto; flex:0 0 18px; width:18px; min-width:0; height:18px; min-height:0; margin:0;
 padding:0; accent-color:#264965; box-shadow:none;
}
#cloud-overview .overview-options label:has(:disabled) { color:#666; cursor:default; }
.overview-options small { margin-inline-start:auto; }
`;
// These rules are mounted with the overview so the Google-hosted shell and preview use the same layout.
export const overviewStyles = `<style>
#cloud-overview { color:#203b54; background:#fffdf5; }
#cloud-overview .overview-titlebar,
#cloud-details .detail-tools { display:flex; align-items:center; flex-wrap:wrap; gap:10px; }
#cloud-overview .overview-titlebar {
 justify-content:space-between; border-bottom:1px solid #d8bf85; padding-bottom:14px;
}
#cloud-overview .section-plaque { color:#fff6dc; }
#cloud-overview .section-plaque img { width:29px; height:34px; }
#cloud-total { display:flex; flex-wrap:wrap; gap:2px 12px; margin:12px 0 5px; font-size:1.1rem; font-weight:700; line-height:1.5; }
#cloud-total span { text-wrap:balance; }
@media(min-width:761px) { #cloud-total span+span::before { content:'·'; margin-right:12px; color:#9c783f; } }
@media(max-width:760px) {
 #cloud-total { display:grid; font-size:1rem; }
 #cloud-total span+span { font-size:.93rem; color:#426176; font-weight:600; }
}
#cloud-overview #cloud-status { margin:5px 0 14px; border-inline-start:3px solid #648198; }
#cloud-overview .overview-filters { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 24px; }
#cloud-overview .cloud-selector-label { margin:0 0 4px; width:100%; }
${pickerStyles}
#cloud-overview .overview-search {
 display:block; width:100%; margin:16px 0 0; padding-top:14px; border-top:1px solid #d8bf85; font-size:.94rem;
}
#cloud-search { display:block; width:100%; margin-top:5px; }
#cloud-cards { grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin:16px 0; }
#cloud-cards button.card {
 width:100%; min-width:0; min-height:76px; display:flex; align-items:center; justify-content:center;
 gap:clamp(6px,1vw,16px); padding:10px; text-align:left; background:#fffaf0;
 border:1px solid #c6a362; color:#173650; font:inherit; cursor:pointer;
}
#cloud-cards button.card img { width:clamp(36px,4.4vw,66px); height:50px; object-fit:contain; flex:none; }
#cloud-cards .metric-copy { border-inline-start:1px solid #bca575; padding-inline-start:clamp(6px,1vw,16px); min-width:0; }
#cloud-cards .metric-copy small { display:block; font-size:.9rem; font-weight:700; color:inherit; letter-spacing:0; }
#cloud-cards .metric-copy strong { display:block; margin:2px 0 0; color:inherit; font-size:1.5rem; overflow-wrap:anywhere; }
#cloud-cards .metric-copy em { display:inline; color:inherit; font:600 .8rem/1 system-ui; margin-inline-start:4px; }
#cloud-cards button.card::after { content:none; }
#cloud-cards button.card:hover { background:#f7f0df; }
#cloud-cards button.card[aria-pressed=true] { background:#19364e; color:#fff6dc; border-color:#a88036; box-shadow:inset 0 0 0 2px #edc56d; }
#cloud-cards button.card:focus-visible { outline:3px solid #8c6928; outline-offset:3px; }
#cloud-details { scroll-margin-top:16px; }
#cloud-detail-title { margin:0; margin-inline-end:auto; }
#cloud-detail-title::before { content:none; }
#cloud-detail-title:focus { outline:2px solid #315e81; outline-offset:4px; }
#cloud-details .detail-tools :is(button,a) { display:inline-flex; align-items:center; justify-content:center; min-height:42px; }
#cloud-original { text-decoration:none; }
#cloud-export-status { margin:4px 0 8px; }
#cloud-details .actions { justify-content:flex-end; }
#cloud-table .overview-sort-mobile { display:none; }
#cloud-table .tablewrap { overflow-x:auto; border:1px solid #cbb47f; }
#cloud-table .overview-grid { width:100%; min-width:860px; border-collapse:collapse; table-layout:fixed; }
#cloud-table .overview-grid :is(th,td) {
 padding:9px 10px; text-align:left; vertical-align:middle; white-space:normal; overflow-wrap:anywhere;
 color:#21394f; border-inline-end:1px solid #dfcfa9; border-bottom:1px solid #dfd5bb;
}
#cloud-table .overview-grid :is(th,td):last-child { border-inline-end:0; }
#cloud-table .overview-grid tbody tr:last-child td { border-bottom:0; }
#cloud-table .overview-grid th {
 width:auto; background:#f5e4b3; border-bottom-color:#c8ac70; font-size:.875rem; line-height:1.35;
}
#cloud-table .overview-grid th.overview-code { width:8%; }
#cloud-table .overview-grid th.overview-name { width:15%; }
#cloud-table .overview-grid th.overview-brand { width:12%; }
#cloud-table .overview-grid th.overview-price { width:14%; }
#cloud-table .overview-grid th.overview-bottles { width:12%; }
#cloud-table .overview-grid th.overview-updated { width:13%; }
#cloud-table .overview-grid th.overview-stockout { width:8%; }
#cloud-table .overview-grid th.overview-shortage { width:8%; }
#cloud-table .overview-grid th.overview-warning { width:10%; }
#cloud-table .overview-grid :is(th,td):is(.overview-updated,.overview-stockout) { text-align:center; }
#cloud-table .overview-grid :is(th,td).num { text-align:right; font-variant-numeric:tabular-nums; }
#cloud-table .overview-grid .sort-heading {
 width:100%; min-height:32px; padding:3px 0; text-align:inherit; white-space:normal;
 font:inherit; font-weight:700; line-height:1.4; color:#223b51; background:transparent;
}
#cloud-table .overview-grid .sort-heading:hover { background:#ebd394; }
#cloud-table .overview-grid .sort-heading:focus-visible { outline:2px solid #355e7b; outline-offset:2px; }
#cloud-table .overview-grid tr { background:#fffdf7; }
#cloud-table .overview-grid tr:nth-child(even) { background:#fcf8ee; }
#cloud-table .overview-grid tbody tr:hover { background:#f4eddc; }
#cloud-table .overview-grid td { font-size:.9rem; line-height:1.5; }
#content #cloud-table .overview-grid td.overview-code { padding-inline-start:10px; background-image:none; }
#content #cloud-table .overview-grid td.overview-code::before { display:none; }
#cloud-table .overview-drug { display:flex; align-items:center; gap:8px; }
#cloud-table .overview-drug b { min-width:0; }
#cloud-table .overview-drug-icon {
 display:inline-block; flex:0 0 28px; height:28px;
 background:url("./web/assets/herbal-powder.png") center/contain no-repeat;
}
#cloud-table tr[data-category="複方"] .overview-drug-icon {
 background-image:url("./web/assets/potion-categories.png"); background-size:200% 100%; background-position:right center;
}
#cloud-table .overview-warning .pill { white-space:normal; overflow-wrap:anywhere; }
@media screen and (min-width:761px) {
 #cloud-table .tablewrap { max-height:74vh; overflow:auto; }
 #cloud-table .overview-grid th { position:sticky; top:0; z-index:1; }
}
@media (min-width:761px) and (max-width:1390px) {
 #cloud-table .overview-grid :is(th,td),
 #content #cloud-table .overview-grid td.overview-code { padding-inline:5px; }
 #cloud-table .overview-grid th.overview-name { width:13.5%; }
 #cloud-table .overview-grid th.overview-stockout { width:9.5%; }
}
@media (max-width:1050px) {
 #cloud-cards { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
@media (max-width:760px) {
 #cloud-overview .overview-filters { grid-template-columns:1fr; gap:14px; }
 .overview-options { position:relative; top:auto; margin-top:4px; grid-template-columns:1fr; }
 #cloud-search { font-size:1rem; }
 #cloud-details .detail-tools { gap:8px; }
 #cloud-detail-title { flex-basis:100%; }
 #cloud-table .overview-sort-mobile { display:grid; gap:4px; margin:12px 0; }
 #cloud-table .overview-sort-mobile select { width:100%; }
 #cloud-table .tablewrap { overflow:visible; border:0; }
 #cloud-table .overview-grid,
 #cloud-table .overview-grid tbody { display:block; width:100%; min-width:0; }
 #cloud-table .overview-grid thead { display:none; }
 #cloud-table .overview-grid tbody tr {
  display:block; border:1px solid #cbb47f; border-radius:5px; overflow:hidden; margin-block:10px;
 }
 #content #cloud-table .overview-grid td {
  width:auto; display:grid; grid-template-columns:minmax(5.4em,.85fr) minmax(0,1.3fr);
  align-items:center; gap:8px; text-align:right; padding:7px 10px; border:0; border-bottom:1px solid #e4d8ba;
 }
 #content #cloud-table .overview-grid td:last-child { border-bottom:0; }
 #content #cloud-table .overview-grid td::after {
  content:attr(data-label); grid-column:1; grid-row:1; text-align:left; color:#48586a; font-size:.84rem; font-weight:600;
 }
 #content #cloud-table .overview-grid td > span { grid-column:2; grid-row:1; min-width:0; }
 #cloud-table .overview-grid td.overview-code { background-color:#f5e4b3; font-weight:700; }
 #cloud-table .overview-drug { justify-content:flex-end; }
}
@media(max-width:420px) {
 #cloud-cards { gap:8px; }
 #cloud-cards button.card { padding:8px 5px; gap:5px; }
 #cloud-cards button.card img { width:30px; height:38px; }
 #cloud-cards .metric-copy { padding-inline-start:5px; }
}
</style>`;
