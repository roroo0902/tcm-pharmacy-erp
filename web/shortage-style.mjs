import {pickerStyles} from './overview-layout.mjs';
export const shortageStyle = `<style>
dialog:has(#shortage-edit), dialog:has(#sub-edit), dialog:has(#allocation-edit) {
  width: min(960px, 94vw); max-width: 960px; max-height: 88vh; overflow: auto;
  background: #fffdf4; color: #24445a;
}
dialog:has(#sub-edit) label, dialog:has(#shortage-edit) label, dialog:has(#allocation-edit) label { color: #24445a }
.sub-picker { min-width: 0; margin: 0; padding: 14px; border: 1px solid #d1bd8f; border-radius: 8px }
.sub-picker legend { padding: 0 6px; font-weight: 600 }
.sub-picker label { margin-bottom: 12px }
.sub-picker select { width: 100%; min-width: 0 }
.sub-picker small { display: block; line-height: 1.6 }
.sh-tracked, .sh-mobile-drug { min-width:0; font-size:13px; color:#24445a }
.sh-medicine { display:grid; grid-template-columns:minmax(0,1fr); gap:3px; width:100%; min-width:0; text-align:start; line-height:1.45 }
.sh-medicine > *, .sh-history-title, .sh-drug, .sh-drug-name, .sh-drug small, .sh-item, #sh-list > .notice {
 min-width:0; white-space:normal; overflow-wrap:anywhere; word-break:normal
}
.sh-medicine .sh-drug-name { color:#163652; font:700 16px/1.45 system-ui,sans-serif }
.sh-medicine .sh-drug-code { color:#274966; font:500 14px/1.45 system-ui,sans-serif; font-variant-numeric:tabular-nums }
.sh-medicine .sh-drug-stock { color:#536878; font:400 13px/1.5 system-ui,sans-serif }
.sh-tracked .sh-medicine { margin-top:8px; padding:10px 12px; border:1px solid #d8c69a; border-inline-start:4px solid #b58b3e; border-radius:6px; background:#fbf4df }
/* Both sides of a substitution need a wrapping label. The select still owns validation and submission. */
.sh-mobile-drug { display:none; margin:12px 0 6px }
#sub-edit .sh-native-drug { display:none }
#sub-edit .sh-mobile-drug { display:block }
.sh-mobile-drug .sh-choices[hidden] { display:none }
.sh-mobile-drug button:is([data-pick-toggle],[data-pick-value]) {
 display:block; width:100%; max-width:100%; min-width:0; min-height:44px; height:auto; margin:0; padding:10px;
 border:1px solid #aabbbf; border-radius:6px; background:#fffefa; color:#203b55; box-shadow:none;
 text-align:start; font:500 16px/1.5 system-ui,sans-serif; white-space:normal; overflow-wrap:anywhere;
}
.sh-mobile-drug button[data-pick-toggle] {
 display:grid; grid-template-columns:minmax(0,1fr) 10px; gap:9px; margin-top:7px; align-items:center
}
.sh-mobile-drug [data-pick-toggle]::after { content:''; width:7px; height:7px; border-right:2px solid; border-bottom:2px solid; transform:rotate(45deg); justify-self:center }
.sh-mobile-drug [data-pick-toggle][aria-expanded=true]::after { transform:rotate(225deg) }
.sh-mobile-drug button[aria-expanded=true], .sh-mobile-drug button[aria-pressed=true] { background:#edf4f2; border-color:#527668 }
.sh-mobile-drug button[aria-invalid=true] { border-color:#a73721; outline:1px solid #a73721 }
.sh-mobile-drug button:focus-visible { outline:2px solid #9b7528; outline-offset:1px }
.sh-mobile-drug .sh-choices { margin-top:7px }
.sh-mobile-drug input[type=search] { width:100%; min-width:0; margin:0 0 5px; font-size:16px }
.sh-mobile-drug [data-pick-list] { max-height:15rem; max-height:min(15rem,38dvh); overflow-y:auto; padding:3px }
.sh-mobile-drug [data-pick-value] + [data-pick-value] { margin-top:6px }
@media (hover:hover) {
 #sub-edit [data-pick-value]:hover, #sub-edit [data-pick-toggle]:enabled:hover { border-color:#527668; background:#edf4f2 }
}
@media (max-width:760px), (pointer:coarse) and (max-width:1000px) {
 #shortage-edit .grid, #sub-edit .grid { grid-template-columns:minmax(0,1fr) }
 #shortage-edit .grid > *, #sub-edit .grid > * { min-width:0; max-width:100% }
 .sub-picker { padding:12px; width:100% }
 #shortage-edit .sh-native-drug { display:none }
 #shortage-edit .sh-mobile-drug { display:block }
}
.shortage-alchemist { display: block; width: 160px; height: 160px; object-fit: contain; margin: 0 auto 12px }
.shortage-illustration { padding-block: 14px; text-align: center }

.shortage-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 15px }
.shortage-cards { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px; margin: 16px 0 20px }
#content .shortage-cards > button {
  position: relative; display: flex; justify-content: center; align-items: center; gap: clamp(8px,1vw,18px);
  padding: 16px 12px; min-width: 0; min-height: 108px; text-align: start; background: var(--quest-paper);
  color: var(--quest-ink); border: 1px solid #cfb889; line-height: 1.35;
}
.shortage-cards img { flex: none; width: clamp(56px,5vw,80px); height: 60px; object-fit: contain; image-rendering: pixelated }
.sh-metric-copy { display: grid; min-width: 0; gap: 3px; border-inline-start: 1px solid #bfaa7e; padding-inline-start: clamp(6px,1vw,16px); font-size: clamp(1rem,1.1vw,1.2rem); font-weight: 700 }
.sh-metric-value { font-size: .9rem; white-space: nowrap }
.sh-metric-value strong { margin-inline-end: .15em; font-size: clamp(1.8rem,2.3vw,2.4rem); line-height: 1.1 }
.shortage-cards button:disabled .sh-metric-value { white-space: normal; overflow-wrap: anywhere }
#content .shortage-cards button:disabled .sh-metric-value strong { margin: 0; font-size: 1rem; line-height: 1.35 }
#content .shortage-cards button[aria-pressed=false]:hover:enabled {
  background: #fbf2d9; border-color: #a5813c;
}
#content .shortage-cards button[aria-pressed=true] {
  background: #142f49; color: #fff; border-color: #a88036;
  box-shadow: inset 0 0 0 3px #edc56d;
}
#content .shortage-cards button[aria-pressed=true] strong { color: inherit }
#content .shortage-cards button[aria-pressed=true]::after {
  content: '✓'; position: absolute; inset-block-start: 5px; inset-inline-end: 5px;
  display: grid; place-items: center; width: 18px; height: 18px;
  background: #ffda85; color: #142f49; border-radius: 50%; font: bold 14px/1 sans-serif;
}
.shortage-panel .panelhead { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px }
.shortage-panel .panelhead h2 { margin: 0; text-align: left }
.shortage-panel .panelhead .actions { margin: 0 }
${pickerStyles.replaceAll('#cloud-overview','#content .shortage-filters')}
.shortage-filters { --sh-gap:10px; display:grid; grid-template-columns:minmax(0,1.5fr) repeat(2,minmax(0,1fr)); gap:var(--sh-gap); margin-block:16px; align-items:start }
.shortage-filters:has(#sh-filter) { grid-template-columns:minmax(0,1.5fr) repeat(3,minmax(0,1fr)) }
#content .shortage-filters > * { min-width: 0; width: 100%; margin: 0 }
.shortage-filters .overview-picker summary { min-height:47px; font-size:1rem; font-weight:400 }
.shortage-filters .overview-options { z-index:30; width:calc(200% + var(--sh-gap)); inset-inline:0 auto; text-align:start }
#sh-category .overview-options { inset-inline:auto 0 }
.shortage-section { margin: 12px 0; border: 1px solid #d6c8ab; border-radius: 6px; background: var(--quest-paper) }
.shortage-section > summary { cursor: pointer; padding: 10px 15px; font-weight: 700; color: #213b57; background: #f4eedf; border-radius: 5px }
.shortage-section[open] > summary { border-bottom: 1px solid #d6c8ab; border-radius: 5px 5px 0 0 }
.shortage-row {
  display: grid; grid-template-columns: minmax(0,1.15fr) minmax(0,.8fr) minmax(0,1.15fr) minmax(0,1.35fr);
  align-items: center; gap: 14px; padding: 14px 16px; border-bottom: 1px solid #ded5c2; text-align: left;
}
.shortage-row:last-child { border-bottom: 0; border-radius: 0 0 6px 6px }
.shortage-row > * { min-width: 0; overflow-wrap: anywhere }
.shortage-row small { display: block; line-height: 1.55 }
.sh-item b, .sh-progress strong { color: #203b55 }
.sh-item .check-label { display: flex; align-items: center; gap: 8px; margin: 0 }
.sh-item .check-label input { margin: 0 }
.sh-progress, .sh-stock { font-variant-numeric: tabular-nums }
.sh-actions { display: flex; align-items: flex-start; justify-content: flex-end; flex-wrap: wrap; gap: 8px }
.sh-actions button, .sh-more summary { min-height: 38px; padding: 8px 12px; margin: 0; font-size: 13px }
.sh-more { min-width: 0 }
.sh-more summary {
  cursor: pointer; padding: 8px 12px; background: #f0ead9; color: #39516a; border: 1px solid #c4b792;
  border-radius: 5px; box-shadow: 0 2px 0 #b7ae99; font-weight: 600;
}
.sh-more summary:hover { background: #e7ddc5 }
.sh-more[open] { flex: 1 1 100% }
.sh-more[open] button { margin: 6px 4px 0 0 }
.shortage-panel summary:focus-visible { outline: 3px solid #cda95f; outline-offset: 2px }
.sh-batch { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-top: 16px }
@media (max-width: 1150px) {
  .shortage-row { grid-template-columns: repeat(3,minmax(0,1fr)) }
  .shortage-row .sh-actions { grid-column: 1/-1; justify-content: flex-start }
}
@media (max-width: 1050px) {
  .shortage-cards { grid-template-columns: repeat(2,minmax(0,1fr)) }
  .shortage-filters, .shortage-filters:has(#sh-filter) { --sh-gap:8px; grid-template-columns:repeat(2,minmax(0,1fr)) }
  #sh-search, #sh-filter { grid-column:1/-1 }
}
@media (max-width: 760px) {
  .shortage-cards { gap: 8px }
  .shortage-filters .overview-picker summary { gap:6px; padding-inline:10px }
  .shortage-filters .overview-options { position:relative; top:auto; margin-top:4px }
  #sh-category .overview-options { inset-inline:calc(-100% - var(--sh-gap)) auto }
  .shortage-row { grid-template-columns: repeat(2,minmax(0,1fr)); padding: 12px; gap: 8px }
  .sh-item { grid-column: 1/-1 }
  .sh-actions button, .sh-more summary { min-height: 44px }
  .shortage-tabs button { flex: 1 }
}
@media (max-width: 450px) {
  .shortage-filters .overview-options { grid-template-columns:minmax(0,1fr) }
  .shortage-row { font-size: 14px }
  #content .shortage-cards > button { min-height: 84px; gap: 6px; padding: 10px 6px }
  .shortage-cards img { width: 44px }
  .sh-metric-copy { font-size: .875rem }
  .sh-batch button { width: 100% }
}

#sh-list {container: shortage-list / inline-size}
.sh-medicine-table {width:100%; table-layout:fixed; border-collapse:collapse; white-space:normal; color:#203b55}
.sh-medicine-table .sh-qty-col {width:18%}
.sh-medicine-table .sh-status-col {width:clamp(9rem,20%,17rem)}
.sh-medicine-table .sh-action-col {width:10.5rem}
.sh-medicine-table :is(th,td) {padding:11px 16px; text-align:left; vertical-align:middle; overflow-wrap:anywhere}
.sh-medicine-table th {color:#344f64; background:#f7f3e9; font-size:.875rem; font-weight:600; border-bottom:1px solid #d6c8ab}
.sh-medicine-table td {font-size:1rem; border-bottom:1px solid #e1d9c7}
.sh-medicine-table tbody tr:nth-child(even) {background:#fcfaf2}
.sh-medicine-table .sh-qty {text-align:right; font-variant-numeric:tabular-nums}
.sh-medicine-table .sh-drug-name {display:block; margin:0; font:700 1rem/1.45 system-ui,sans-serif; color:#203b55}
.sh-medicine-table small {display:block; font-size:.875rem; line-height:1.5; color:#4d6373}
.sh-select-drug {display:grid; grid-template-columns:auto minmax(0,1fr); align-items:start; gap:8px}
.sh-select-drug input[type=checkbox] {margin:3px 0 0; width:18px; height:18px; min-height:0}
.sh-followup strong {display:block}
.sh-pending-tag {display:inline-block; padding:2px 8px; border:1px solid #d8b36b; border-radius:5px; background:#fff0cb; color:#6d470c; font-weight:600; font-size:.875rem}
.sh-medicine-table .sh-row-actions :is(button,.sh-more summary) {box-sizing:border-box; width:100%; min-height:44px; margin:0; padding:8px; font:600 .875rem/1.4 system-ui,sans-serif}
.sh-row-actions > * + *, .sh-row-actions .sh-more[open] button {margin-top:6px}
.sh-mobile-label {display:none}
@container shortage-list (max-width:44rem) {
 .sh-medicine-table, .sh-medicine-table tbody {display:block}
 .sh-medicine-table colgroup, .sh-medicine-table thead {display:none}
 .sh-medicine-table tbody {padding:8px; background:#f5f2e8}
 .sh-medicine-table tbody tr {display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-items:center; gap:8px 12px; padding:12px; border:1px solid #d6c8ab; border-radius:6px; background:#fffdf5}
 .sh-medicine-table tbody tr + tr {margin-top:8px}
 .sh-medicine-table tbody td {display:block; min-width:0; padding:0; border:0}
 .sh-medicine-table .sh-qty {text-align:left}
 .sh-medicine-table .sh-drug, .sh-medicine-table .sh-row-actions {grid-column:1/-1}
 .sh-mobile-label {display:inline}
}
.shortage-edit-heading{display:flex;align-items:center;justify-content:space-between;gap:1rem}.shortage-edit-heading h3{margin:0}.shortage-edit-heading button{min-height:44px}
#shortage-edit .grid > label { margin-top: 0 }
#shortage-edit .sh-reasons { grid-column: 1/-1; min-width: 0; margin: 0; padding: 0; border: 0 }
#shortage-edit .sh-reasons[hidden] { display: none }
#shortage-edit .sh-reasons legend { padding: 0; margin-bottom: 8px; color: #1d3b53; font-size: 15px; font-weight: 700 }
#shortage-edit .sh-reasons small { margin-left: 4px; color: #805116; font-size: 12px; font-weight: 500 }
#shortage-edit .sh-reasons > div { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px }
#shortage-edit .sh-reasons label {
 display: flex; align-items: center; min-width: 0; min-height: 44px; margin: 0; padding: 7px 11px;
 gap: 8px; border: 1px solid #cdb57e; border-radius: 6px; background: #fffbef;
 color: #24445a; font-size: 14px; line-height: 1.4; cursor: pointer;
}
#shortage-edit .sh-reasons input[type="radio"] {
 appearance: auto; flex: 0 0 16px; width: 16px; height: 16px; min-height: 16px; margin: 0; padding: 0;
 accent-color: #e9bf63; cursor: pointer; box-shadow: none;
}
#shortage-edit .sh-reasons label:hover { border-color: #ac782a; background: #fff3d6 }
#shortage-edit .sh-reasons label:has(:checked) {
 border-color: #17334b; background: #1e405a; color: #fff; box-shadow: inset 0 0 0 1px #f0c665;
}
#shortage-edit .sh-reasons label:has(:focus-visible) { outline: 2px solid #ac782a; outline-offset: 2px }
#shortage-edit .sh-note textarea { min-height: 66px; resize: vertical }
@media(max-width: 650px) {
 #shortage-edit .sh-reasons > div { grid-template-columns: repeat(2,minmax(0,1fr)) }
 #shortage-edit .sh-reasons label { gap: 6px; padding: 6px 8px; font-size: 13px }
}
@media(max-width: 360px) {
 dialog:has(#shortage-edit), dialog:has(#sub-edit) { padding: 14px }
 #shortage-edit .sh-reasons label { gap: 4px; padding: 6px 5px }
}
</style>`;
