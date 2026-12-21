export const checkStyles=`<style>
.ic-missing {--ink:#85500a;--tint:#fff2d1;--edge:#efc575;--bar:#e4a12c}
.ic-negative {--ink:#a83628;--tint:#ffebe5;--edge:#ecb5a9;--bar:#d36351}
.ic-duplicate {--ink:#5f4c99;--tint:#f1edff;--edge:#c7bdeb;--bar:#8274b5}
.ic-code {--ink:#245b8b;--tint:#eaf4fc;--edge:#a9ceea;--bar:#518cba}
.ic-format {--ink:#13675e;--tint:#e0f5f0;--edge:#96d2c8;--bar:#39978c}
.ic-icon {display:inline-block;flex:none;vertical-align:middle;width:1.18em;height:1.18em;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}
#cloud-checks[hidden],#cloud-check-tools:empty {display:none}
#cloud-checks,#cloud-check-tools,#content .ic-dialog,#cloud-table .ic-badges {
 font:500 15px/1.45 "Noto Sans TC","Microsoft JhengHei",sans-serif;letter-spacing:.01em;color:#1b354d
}
#cloud-checks button,#cloud-check-tools button,#cloud-table .ic-badges,#content .ic-dialog button {
 display:inline-flex;justify-content:center;align-items:center;gap:6px;margin:0;padding:0;
 min-height:0;min-width:0;font:inherit;line-height:1.35;text-shadow:none;letter-spacing:inherit;
 border:none;background:none;box-shadow:none;color:inherit;transform:none;cursor:pointer;white-space:normal
}
#content :is(#cloud-checks,#cloud-check-tools,.ic-dialog) :is(button,a):focus-visible,
#cloud-table .ic-badges:focus-visible {outline:3px solid #2987ab;outline-offset:2px}
#cloud-check-tools {display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.ic-exports {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#cloud-checks .ic-box {
 margin:0 0 16px;border:1px solid #d5c39c;border-radius:9px;
 background:linear-gradient(106deg,#fcf6e8,#fffdf7 29%,#fffefa 53%)
}
.ic-head {display:flex;align-items:center;gap:12px;padding:10px 18px 0}
#content .ic-head h3 {
 display:flex;align-items:center;gap:9px;margin:0;padding:0;
 font:700 20px/1.5 "Noto Sans TC","Microsoft JhengHei",sans-serif;letter-spacing:.02em;
 white-space:nowrap;color:#1b354d;text-shadow:none;background:none;border:none
}
.ic-head h3 .ic-icon {color:#987127}
.ic-hint {font-size:13px;color:#596b7b;padding-left:12px;border-left:1px solid #d2c7af}
#cloud-checks .ic-link,#cloud-check-tools .ic-link {
 padding:5px 0;gap:5px;font-size:14px;color:#395973;min-height:36px;white-space:nowrap
}
#cloud-checks .ic-link {margin-left:auto}
#cloud-checks .ic-link:hover,#cloud-check-tools .ic-link:hover {color:#8e5303;text-decoration:underline;text-underline-offset:4px}
.ic-graph {display:grid;grid-template-columns:30% 1fr;align-items:center;padding:4px 20px 13px 0}
.ic-ring {width:min(17vw,186px);aspect-ratio:1;position:relative;justify-self:center}
.ic-ring svg {display:block;width:100%;height:100%}
.ic-ring path {fill:var(--bar);cursor:pointer}
.ic-ring path:hover {stroke:#1d3b54;stroke-width:2}
.ic-ring path.ic-dim {opacity:.24}
#cloud-checks .ic-ring button {
 position:absolute;inset:20%;flex-direction:column;gap:1px;border-radius:50%;
 font-size:13px;color:#516576;white-space:nowrap
}
#cloud-checks .ic-ring button:hover {background:#fff5de}
.ic-ring b {font-size:35px;color:#1b354d;letter-spacing:-.03em;line-height:1.15}
#cloud-checks small {display:inline;font:500 13px/1.4 "Noto Sans TC","Microsoft JhengHei",sans-serif;margin-left:4px;color:#526575}
.ic-legend {display:grid;gap:2px;padding-left:clamp(18px,3vw,44px);border-left:1px solid #e4dac6}
#cloud-checks .ic-choice {
 border:1px solid transparent;border-radius:7px;padding:4px 10px;display:grid;gap:12px;
 grid-template-columns:27px 92px minmax(60px,1fr) 64px 64px 18px;text-align:left;
 min-height:37px;justify-content:normal;font-size:15px;font-variant-numeric:tabular-nums
}
.ic-symbol {display:grid;place-items:center;width:27px;height:27px;border-radius:6px;color:var(--ink);background:var(--tint)}
.ic-track {display:block;background:#f0eee7;width:100%;height:10px;border-radius:4px;overflow:hidden}
.ic-track i {display:block;background:var(--bar);height:100%;border-radius:4px}
.ic-pct {text-align:right;color:#586977;font-size:14px;font-weight:450}
.ic-count {text-align:right;font-weight:700;font-size:17px;white-space:nowrap}
.ic-choice>.ic-icon {color:#657782;width:16px}
#cloud-checks .ic-choice:not(:disabled):hover,#cloud-checks .ic-choice[aria-pressed=true] {background:var(--tint);border-color:var(--edge)}
.ic-choice[aria-pressed=true] .ic-track,.ic-choice[aria-pressed=true] .ic-symbol {background:#fffefa}
.ic-choice[aria-pressed=true]>.ic-icon {color:var(--ink);stroke-width:2.5}
#cloud-checks .ic-choice:disabled {opacity:.64;cursor:default}
#content .ic-notice {color:#75510f;font-size:14px;margin:6px 18px 14px;line-height:1.5}
#cloud-table .ic-badges {display:inline-grid;justify-items:start;gap:4px;text-align:left;max-width:100%;min-height:34px}
#cloud-check-tools .ic-pill,#cloud-table .ic-pill {
 display:inline-flex;align-items:center;gap:4px;border:1px solid var(--edge);border-radius:6px;
 background:var(--tint);color:var(--ink);padding:5px 7px;font:600 13px/1.35 "Noto Sans TC","Microsoft JhengHei",sans-serif;
 white-space:nowrap;min-height:31px;box-shadow:0 1px #243e4812
}
.ic-pill .ic-icon:last-child {width:14px;height:14px;stroke-width:2.2}
#cloud-table .ic-badges:hover .ic-pill,#cloud-check-tools .ic-pill:hover {border-color:var(--ink)}
#cloud-table .overview-grid th[aria-sort]:not([aria-sort="none"]) {background:#edd598}
#cloud-table .overview-grid th.overview-warning {width:13%}
#cloud-table .overview-grid th.overview-price {width:13%}
#cloud-table .overview-grid th.overview-updated {width:11%}
#cloud-table .overview-grid td.overview-warning {padding-inline:7px}
#cloud-table .overview-grid td.overview-warning .out {display:block;margin-top:3px}
#cloud-cards button.card[aria-pressed=true] strong {color:#ffe2a0}
#content dialog.ic-dialog {
 width:min(442px,calc(100% - 28px));max-width:none;max-height:calc(100dvh - 32px);overflow:auto;
 margin:auto;padding:0;border:1px solid #bf9955;box-shadow:0 14px 52px #0c1b3044,0 0 0 4px #fffcf133;
 border-radius:13px;background:#fffdf6;text-shadow:none;overflow-wrap:anywhere
}
.ic-dialog::backdrop {background:#122b42a3}
.ic-dialog .ic-head {justify-content:space-between;border-bottom:1px solid #dfcca4;padding:12px 18px 12px 21px;background:linear-gradient(100deg,#faf0d6,#fffbef)}
#content .ic-dialog h3 {font-family:"Noto Serif TC","PMingLiU",serif;font-weight:800}
.ic-dialog .ic-head img {width:34px;height:34px;object-fit:contain}
#content .ic-dialog .ic-close {width:36px;height:36px;color:#526472;font-size:18px;border-radius:6px}
#content .ic-dialog .ic-close:hover {background:#ebdfbf}
.ic-body {padding:20px 24px 22px}
.ic-identity {display:flex;align-items:center;gap:11px}
.ic-herb {width:43px;height:43px;flex:none;background:url("./web/assets/herbal-powder.png") center/contain no-repeat}
.ic-herb.ic-mix {background-image:url("./web/assets/potion-categories.png");background-size:200% 100%;background-position:right center}
#content .ic-identity h4 {display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;color:#1b354d;margin:0;font:700 22px/1.35 "Noto Sans TC","Microsoft JhengHei",sans-serif}
#content .ic-identity small {font-size:14px;font-weight:500;letter-spacing:.03em;color:#586a7c}
#content .ic-identity p {margin:3px 0 0;font-size:14px;color:#576b7c}
#content .ic-dialog .ic-notice {margin:12px 0 0}
.ic-issue {margin:16px 0 10px;border-radius:7px;padding:12px 15px;background:var(--tint);border:1px solid var(--edge)}
#content .ic-issue strong {font-size:16px;color:var(--ink);display:flex;gap:7px;align-items:center}
#content .ic-issue p {margin:5px 0 0;line-height:1.6;color:#1b354d}
.ic-location {display:flex;align-items:center;gap:7px;color:#526574;font-size:14px;margin-top:5px}
.ic-location b {margin-left:auto;color:#1b354d;font-size:15px;text-align:right;max-width:68%}
#content .ic-dialog .ic-peer {margin-left:auto;min-height:35px;color:#235c85;text-decoration:underline;text-underline-offset:3px;font-weight:600;max-width:70%;text-align:right}
.ic-actions {display:flex;justify-content:flex-end;flex-wrap:wrap;gap:10px;margin-top:20px}
.ic-links {display:contents}
#content .ic-actions button,#content .ic-actions .ic-open {
 display:inline-flex;justify-content:center;align-items:center;gap:6px;padding:0 14px;min-height:43px;
 border-radius:6px;font-size:15px;color:#314c60;font-weight:550;background:linear-gradient(#fffdf7,#f5ecd8);border:1px solid #c9b68c;
 box-shadow:0 2px #e4dac2;text-decoration:none;white-space:nowrap
}
#content .ic-actions .ic-open {background:linear-gradient(150deg,#2b506e,#1c3a54);color:white;border-color:#17324b;box-shadow:0 2px #13283c}
#content .ic-actions .ic-open:hover {background:#315b7c}
#content .ic-actions span.ic-open {position:relative;pointer-events:none;background:#f1eee6;color:#475867;border-color:#cdc4b1;box-shadow:none}
.ic-open .ic-size {visibility:hidden;display:inline-flex;align-items:center;gap:6px}
.ic-open .ic-size + span {position:absolute}
#content .ic-dialog .ic-peer:disabled {cursor:default;text-decoration:none;color:#64717a}
#content .ic-actions button:hover {background:#faefd3}
@media(min-width:761px) and (max-width:1420px) {
 #cloud-table .overview-grid td.overview-warning {padding-inline:4px}
 #cloud-table .ic-pill {gap:3px;font-size:12px;padding:5px 4px}
 #cloud-table .ic-pill .ic-icon {width:13px}
}
@media(min-width:1000px) and (max-width:1230px) {
 #cloud-table .overview-grid {min-width:680px}
 #cloud-table .overview-grid :is(th,td) {font-size:13px}
 #cloud-table .ic-pill .ic-icon:first-child {display:none}
}
@media(min-width:761px) and (max-width:999px) {
 /* Leave the first three columns completely visible at the left edge.
    The five middle columns scroll behind the pinned check controls. */
 #cloud-table {container-type:inline-size}
 #cloud-table .tablewrap {scroll-padding-right:116px}
 #cloud-table .overview-grid {width:calc(100cqw + 529px)}
 #cloud-table .overview-grid th.overview-code {width:76px}
 #cloud-table .overview-grid th.overview-name {width:auto}
 #cloud-table .overview-grid th.overview-brand {width:120px}
 #cloud-table .overview-grid th.overview-price {width:128px}
 #cloud-table .overview-grid th.overview-bottles {width:112px}
 #cloud-table .overview-grid th.overview-updated {width:112px}
 #cloud-table .overview-grid th.overview-stockout {width:96px}
 #cloud-table .overview-grid th.overview-shortage {width:83px}
 #cloud-table .overview-grid th.overview-warning {width:116px}
 #cloud-table .overview-grid .overview-warning {
  position:sticky;right:0;box-shadow:inset 1px 0 #d8c28c,-6px 0 7px #6e60321c
 }
 #cloud-table .overview-grid td.overview-warning {background:inherit}
 #cloud-table .overview-grid th.overview-warning {z-index:2}
}
@media(max-width:1050px) {
 #cloud-checks .ic-choice {padding:5px;gap:7px;grid-template-columns:25px 70px minmax(20px,1fr) 55px 17px;font-size:14px}
 .ic-choice .ic-pct {display:none}
 .ic-ring {width:min(88%,150px)}
 .ic-ring b {font-size:29px}
 .ic-legend {padding-left:12px}
 .ic-graph {padding-right:12px}
}
@media(max-width:760px) {
 #cloud-cards {gap:10px;margin-block:13px}
 #cloud-cards button.card {padding:7px 4px;gap:9px;min-height:64px}
 #cloud-cards button.card img {width:42px;height:41px}
 #cloud-cards .metric-copy small {font-size:12px}
 #cloud-cards .metric-copy strong {font:700 21px/1.2 "Noto Sans TC","Microsoft JhengHei",sans-serif}
 #cloud-checks .ic-box {background:linear-gradient(155deg,#fdf7e7,#fffefa 38%)}
 .ic-head {padding:9px 11px 4px;gap:6px;flex-wrap:wrap}
 #content .ic-head h3 {font-size:17px;gap:5px}
 #cloud-checks .ic-link {font-size:13px}
 .ic-hint {display:none}
 .ic-hint.ic-multi {display:block;order:3;flex-basis:100%;padding-left:0;border:0}
 .ic-graph {grid-template-columns:34% minmax(0,1fr);padding:0 7px 9px 4px}
 .ic-legend {border:0;padding-left:4px;gap:1px}
 #cloud-checks .ic-choice {min-height:40px;grid-template-columns:9px 1fr auto 14px;gap:6px;padding:5px 4px;white-space:nowrap}
 .ic-track,.ic-symbol .ic-icon {display:none}
 .ic-symbol,.ic-choice[aria-pressed=true] .ic-symbol {width:9px;height:9px;background:var(--bar);border-radius:50%}
 .ic-count {font-size:15px}
 .ic-ring {width:min(100%,144px)}
 #cloud-checks .ic-ring button {font-size:11px}
 .ic-ring b {font-size:clamp(20px,6.3vw,28px)}
 #cloud-checks .ic-ring small {display:none}
 #cloud-detail-title {flex-basis:auto;font-size:18px}
 #cloud-check-tools .ic-link {font-size:13px}
 #cloud-table .overview-sort-mobile {display:flex;align-items:center;gap:10px;margin:10px 0}
 #cloud-table .overview-sort-mobile select {flex:1;min-width:0}
 #cloud-table .overview-grid tbody tr {display:grid;grid-template-columns:1fr 1fr}
 #content #cloud-table .overview-grid tbody tr td {
  display:flex;justify-content:space-between;align-items:center;gap:4px;padding:7px 10px;
  font-size:13px;border-bottom:1px solid #e6dcc4;min-width:0;line-height:1.5
 }
 #content #cloud-table .overview-grid td::after {order:-1;font-size:12px;white-space:nowrap;color:#536674}
 #content #cloud-table .overview-grid tr td:is(.overview-brand,.overview-price,.overview-warning) {grid-column:1/-1}
 #content #cloud-table .overview-grid tr td:is(.overview-bottles,.overview-stockout) {border-right:1px solid #e6dcc4}
 #content #cloud-table .overview-grid tr td.overview-code,
 #content #cloud-table .overview-grid tr td.overview-name {grid-row:1;background:#f8e8ba;min-height:46px}
 #content #cloud-table .overview-grid tr td.overview-code {grid-column:2;justify-content:flex-end;padding-left:0;font-size:13px;color:#566371}
 #content #cloud-table .overview-grid tr td.overview-name {grid-column:1;justify-content:flex-start;text-align:left;font-size:15px;padding-right:0}
 #content #cloud-table .overview-grid tr td:is(.overview-code,.overview-name)::after {display:none}
 #cloud-table .overview-drug {gap:5px;justify-content:flex-start}
 #content #cloud-table .overview-grid tr td.overview-warning {border:0}
 #content #cloud-table td.overview-warning::after {font-size:14px;color:#1b354d}
 #cloud-table .ic-pill {min-height:36px;padding:6px 11px;font-size:14px}
 .ic-dialog .ic-head {padding:10px 14px 10px 18px}
 #content .ic-dialog h3 {font-size:19px}
 .ic-body {padding:17px 18px 19px}
 #content .ic-identity h4 {font-size:20px}
 .ic-issue {padding:12px}
 #content .ic-actions .ic-open {flex:1;font-size:14px}
 #content .ic-actions button {font-size:14px}
 .ic-location {font-size:13px}
 .ic-location b {font-size:14px}
}
@media(max-width:375px) {
 #cloud-cards button.card {gap:5px}
 #cloud-cards button.card img {width:33px;height:36px}
 #cloud-cards .metric-copy strong {font-size:19px}
 #content .ic-head h3 {font-size:16px}
 .ic-head {padding-inline:8px}
 .ic-ring b {font-size:19px}
 #cloud-checks .ic-ring button {font-size:10px}
 .ic-graph {grid-template-columns:32% minmax(0,1fr);padding-inline:2px}
 #cloud-checks .ic-choice {gap:4px;font-size:13px}
 .ic-count {font-size:14px}
 #content #cloud-table .overview-grid tbody tr td {padding-inline:6px}
 .ic-body {padding:14px 13px}
 .ic-location {gap:4px}
 .ic-location b {font-size:13px}
 #content .ic-actions .ic-open,#content .ic-actions button {padding:0 8px}
}
@media(max-width:340px) {
 #cloud-cards button.card img {width:28px}
 #cloud-cards .metric-copy small {font-size:11px}
 #cloud-cards button.card {gap:4px}
}
</style>`;
