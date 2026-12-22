export const checkStyles=`<style>
.ic-missing {--ink:#85500a;--tint:#fff2d1;--edge:#efc575;--bar:#e4a12c}
.ic-negative {--ink:#a83628;--tint:#ffebe5;--edge:#ecb5a9;--bar:#d36351}
.ic-duplicate {--ink:#5f4c99;--tint:#f1edff;--edge:#c7bdeb;--bar:#8274b5}
.ic-code {--ink:#245b8b;--tint:#eaf4fc;--edge:#a9ceea;--bar:#518cba}
.ic-format {--ink:#13675e;--tint:#e0f5f0;--edge:#96d2c8;--bar:#39978c}
.ic-icon {display:inline-block;flex:none;vertical-align:middle;width:1.18em;height:1.18em;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}
#cloud-checks[hidden],#cloud-check-tools:empty {display:none}
#cloud-checks,#cloud-check-tools,#content .ic-dialog,:is(#cloud-table,#order-grid,#receipt-grid) .ic-badges {
 font:500 15px/1.45 "Noto Sans TC","Microsoft JhengHei",sans-serif;letter-spacing:.01em;color:#1b354d
}
#cloud-checks button,#cloud-check-tools button,:is(#cloud-table,#order-grid,#receipt-grid) .ic-badges,#content .ic-dialog button {
 display:inline-flex;justify-content:center;align-items:center;gap:6px;margin:0;padding:0;
 min-height:0;min-width:0;font:inherit;line-height:1.35;text-shadow:none;letter-spacing:inherit;
 border:none;background:none;box-shadow:none;color:inherit;transform:none;cursor:pointer;white-space:normal
}
#content :is(#cloud-checks,#cloud-check-tools,.ic-dialog) :is(button,a):focus-visible,
:is(#cloud-table,#order-grid,#receipt-grid) .ic-badges:focus-visible {outline:3px solid #2987ab;outline-offset:2px}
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
:is(#cloud-table,#order-grid,#receipt-grid) .ic-badges {display:inline-grid;justify-items:start;gap:4px;text-align:left;max-width:100%;min-height:34px}
#cloud-check-tools .ic-pill,:is(#cloud-table,#order-grid,#receipt-grid) .ic-pill {
 display:inline-flex;align-items:center;gap:4px;border:1px solid var(--edge);border-radius:6px;
 background:var(--tint);color:var(--ink);padding:5px 7px;font:600 13px/1.35 "Noto Sans TC","Microsoft JhengHei",sans-serif;
 white-space:nowrap;min-height:31px;box-shadow:0 1px #243e4812
}
.ic-pill .ic-icon:last-child {width:14px;height:14px;stroke-width:2.2}
:is(#cloud-table,#order-grid,#receipt-grid) .ic-badges:hover .ic-pill,#cloud-check-tools .ic-pill:hover {border-color:var(--ink)}
#cloud-table .overview-grid th[aria-sort]:not([aria-sort="none"]) {background:#edd598}
#cloud-table .overview-grid th.overview-warning {width:13%}
#cloud-table .overview-grid th.overview-price {width:13%}
#cloud-table .overview-grid th.overview-updated {width:11%}
#cloud-table .overview-grid td.overview-warning {padding-inline:7px}
#cloud-table .overview-grid td.overview-warning .out {display:block;margin-top:3px}
#cloud-cards button.card[aria-pressed=true] strong {color:#ffe2a0}
@media(min-width:761px) and (max-width:1420px) {
 #cloud-table .overview-grid td.overview-warning {padding-inline:4px}
 :is(#cloud-table,#order-grid,#receipt-grid) .ic-pill {gap:3px;font-size:12px;padding:5px 4px}
 :is(#cloud-table,#order-grid,#receipt-grid) .ic-pill .ic-icon {width:13px}
}
@media(min-width:1000px) and (max-width:1230px) {
 #cloud-table .overview-grid {min-width:680px}
 #cloud-table .overview-grid :is(th,td) {font-size:13px}
 :is(#cloud-table,#order-grid,#receipt-grid) .ic-pill .ic-icon:first-child {display:none}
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
 :is(#cloud-table,#order-grid,#receipt-grid) .ic-pill {min-height:36px;padding:6px 11px;font-size:14px}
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
}
@media(max-width:340px) {
 #cloud-cards button.card img {width:28px}
 #cloud-cards .metric-copy small {font-size:11px}
 #cloud-cards button.card {gap:4px}
}

#content .ic-dialog{max-width:none;text-shadow:none;overflow-wrap:anywhere}
#content .ic-dialog .ic-head h3{font-family:"Noto Serif TC","PMingLiU",serif;font-weight:800}
#content .ic-dialog :is(h4,p,label,input){margin:0;text-shadow:none}
#content .ic-dialog .orn{display:flex;align-items:center;gap:10px;flex:1}
#content .ic-dialog .orn:before,#content .ic-dialog .orn:after{content:"";height:1px;flex:1}
#content .ic-dialog .orn:after{transform:scaleX(-1)}
#content .ic-dialog .orn span{background:#cfae62;transform:rotate(45deg)}
#content .ic-dialog .ic-close:hover{background:#ebdfbf}
#content .ic-dialog .ic-herb{display:block;background:url("./web/assets/herbal-powder.png") center/contain no-repeat}
#content .ic-dialog .ic-herb.ic-mix{background-image:url("./web/assets/potion-categories.png");background-size:200% 100%;background-position:right center}
#content .ic-dialog .ic-feedback:not(:empty){padding:8px 17px 14px;line-height:1.45;font-size:14px;color:#a22b22}
#content .ic-dialog .multi-note{font-size:13px;color:#526574;white-space:nowrap}
#content .ic-dialog .corrector>.state-tag{display:inline-flex;margin-bottom:9px}
#content .ic-dialog .corrector+.corrector{margin-top:0}
#content .ic-dialog :is(.ic-peer,.ic-open){display:inline-flex;align-items:center;justify-content:center;text-decoration:none;flex-shrink:0}
#content .ic-dialog .ic-peer:disabled{cursor:default;color:#64717a}
#content .ic-dialog span.ic-open{position:relative;background:#f1eee6;color:#475867;border-color:#cdc4b1;box-shadow:none}
.ic-open .ic-size{visibility:hidden;display:inline-flex;align-items:center;gap:6px}
.ic-open .ic-size+span{position:absolute}
#content .ic-dialog .label-row{flex-wrap:wrap}
#content .ic-dialog .oldval b{overflow-wrap:anywhere;white-space:normal}
#content .ic-dialog .stepper button,#content .ic-dialog .ending button{padding:0}
#content .ic-dialog .source-line>div{flex-wrap:wrap}
#content .ic-dialog .ic-guidance p{margin-bottom:0}
#content .ic-dialog .aside-top+.aside-top{margin-top:6px}
#content .ic-dialog .aside-top>span{flex:1 1 auto;min-width:0}
#content .ic-dialog .delta+.delta{border-top:1px dashed #bcd5c1}
#content dialog.ic-dialog{width:min(488px,calc(100% - 28px));overflow:auto;overscroll-behavior:contain;padding:0;margin:auto;outline:1px solid #fff8e7e8;outline-offset:-3px;color:#18364e;background:#fffdf6;border:1.5px solid #b88b37;border-radius:16px;box-shadow:0 0 0 4px #fff1c447,0 24px 75px #0d243751,0 4px 16px #122f4136;max-height:calc(100dvh - 32px);scrollbar-width:thin}
#content dialog.ic-dialog::backdrop{backdrop-filter:blur(3px);background:linear-gradient(145deg,#18324895,#132e44a1)}
#content .ic-dialog .ic-head{background:linear-gradient(100deg,#fcf0d1,#fffaf0 85%);position:relative;min-height:64px;border-bottom:1px solid #e0ca98;padding:12px 18px 12px 22px;gap:17px}
#content .ic-dialog .ic-head h3{font-size:21px;gap:10px;line-height:1.4;color:#153451;letter-spacing:.04em}
#content .ic-dialog .ic-head img{width:34px;height:34px}
#content .ic-dialog .orn:before{background:linear-gradient(90deg,transparent,#cfae62)}
#content .ic-dialog .orn:after{background:linear-gradient(90deg,transparent,#cfae62)}
#content .ic-dialog .orn span{width:6px;height:6px}
#content .ic-dialog .ic-close{width:35px;height:35px;font-size:19px;color:#536573;outline-offset:0}
#content .ic-dialog .ic-close .ic-icon{stroke-width:1.65}
#content .ic-dialog .inner{padding:22px 26px 0}
#content .ic-dialog .who{display:flex;align-items:center;gap:13px;position:relative}
#content .ic-dialog .coin{width:57px;height:57px;border:1px solid #debf7c;display:grid;place-items:center;flex-shrink:0;border-radius:50%;background:radial-gradient(ellipse at top,#fffdf4,#faefd3 85%);box-shadow:inset 0 0 0 3px #fffbef,0 2px #ede2c4}
#content .ic-dialog .coin .ic-herb{width:41px;height:41px}
#content .ic-dialog .who-name{min-width:0;flex:1}
#content .ic-dialog h4{color:#17344e;font-size:22px;letter-spacing:.02em;display:flex;align-items:baseline;gap:9px;line-height:1.32;font-weight:750;flex-wrap:wrap;row-gap:2px;word-break:break-word}
#content .ic-dialog h4 small{font-size:14px;color:#54687b;font-variant-numeric:tabular-nums;font-weight:550;letter-spacing:.04em;overflow-wrap:anywhere}
#content .ic-dialog .who-name p{font-size:14px;color:#566a79;margin-top:4px;font-weight:500}
#content .ic-dialog .who-name p span{color:#97a0a2}
#content .ic-dialog .state-tag{padding:6px 10px 7px;font-size:14px;line-height:1.25;border-radius:7px;display:flex;align-items:center;flex-shrink:0;gap:6px;background:var(--tint);border:1px solid var(--edge);color:var(--ink);font-weight:680;white-space:nowrap}
#content .ic-dialog .state-tag .ic-icon{stroke-width:2}
#content .ic-dialog .corrector{margin-top:20px;padding-top:18px;position:relative;border-top:1px dashed #deccaa}
#content .ic-dialog .label-row{display:flex;gap:8px;align-items:baseline;justify-content:space-between;margin-bottom:10px}
#content .ic-dialog label{color:#18364e;font-size:16px;flex:none;font-weight:680;letter-spacing:.02em}
#content .ic-dialog .oldval{font-size:14px;margin-left:auto;color:#697580;display:flex;align-items:baseline;gap:8px;line-height:1.3;font-weight:450;white-space:nowrap}
#content .ic-dialog .oldval b{color:var(--ink);font-size:15px;font-weight:680;letter-spacing:.01em}
#content .ic-dialog input{height:52px;width:100%;min-width:0;outline:none;box-shadow:inset 0 1px 3px #273b4210,0 1px 0 #fcfbf6;border:1.4px solid #aab7bf;border-radius:8px;background:#fff;display:block;font-size:22px;color:#173b56;font-weight:630;font-variant-numeric:tabular-nums;letter-spacing:.025em;caret-color:#235779}
#content .ic-dialog input::placeholder{color:#7d8d97;font-size:16px;font-weight:400;letter-spacing:.02em}
#content .ic-dialog input:placeholder-shown{font-size:16px;line-height:1.3}
#content .ic-dialog input:focus{border-color:#3b7296;box-shadow:0 0 0 3px #558eb628}
#content .ic-dialog input[aria-invalid="true"]{border-color:#bd5137;box-shadow:0 0 0 2px #cc69431f}
#content .ic-dialog input:disabled{background:#f2efe7}
#content .ic-dialog .code-edit{position:relative}
#content .ic-dialog .code-edit input{padding:0 46px 0 16px;font-size:20px;letter-spacing:.05em}
#content .ic-dialog .code-edit>.ic-icon{position:absolute;right:16px;top:50%;transform:translateY(-50%);color:#587184;width:19px;height:19px;pointer-events:none}
#content .ic-dialog .stepper{display:grid;grid-template-columns:54px 1fr 54px auto;gap:10px;align-items:center}
#content .ic-dialog .stepper input{text-align:center;font-size:24px;font-weight:680;padding:0 3px}
#content .ic-dialog .stepper input:placeholder-shown{font-size:16px}
#content .ic-dialog .stepper button{border-radius:8px;height:51px;border:1px solid #bdad8b;box-shadow:0 2px #e0d2b6;background:linear-gradient(#fffefb,#faf2dc);color:#21445d}
#content .ic-dialog .stepper button .ic-icon{width:24px;height:24px;stroke-width:2.1}
#content .ic-dialog .stepper button:not(:disabled):hover,#content .ic-dialog .plain:hover{border-color:#ae873e;background:#fdf0c9}
#content .ic-dialog .stepper button:disabled{opacity:.57;cursor:default}
#content .ic-dialog .stepper>span{font-size:16px;font-weight:550;color:#334e62;padding-right:1px}
#content .ic-dialog .hint-case{margin-top:15px;display:flex;gap:8px;align-items:center;border:1px solid var(--edge);background:var(--tint);border-radius:8px;padding:10px 13px;min-height:60px}
#content .ic-dialog .hint-case>.ic-icon{color:var(--ink);height:19px;width:19px;stroke-width:1.9}
#content .ic-dialog .hint-case p{font-size:14px;line-height:1.55;color:#304354;font-weight:460}
#content .ic-dialog .hint-case.names{--tint:#fff4d6;--edge:#e9c781;--ink:#8e5209}
#content .ic-dialog .hint-case.names,#content .ic-dialog .hint-case.dupe{padding:9px 13px;display:block}
#content .ic-dialog .aside-top{display:flex;align-items:center;gap:7px;flex-wrap:wrap;color:var(--ink);font-size:14px;line-height:1.35}
#content .ic-dialog .aside-top b{font-weight:700}
#content .ic-dialog .aside-top>.ic-icon{width:17px;height:17px;stroke-width:2.1}
#content .ic-dialog .aside-top>span{border-left:1px solid var(--edge);padding-left:10px;margin-left:3px;color:#18364e;font-weight:620}
#content .ic-dialog .ic-peer{margin-left:auto;font-size:13px;font-weight:625;color:#215d83;gap:2px;line-height:1.65}
#content .ic-dialog .ic-peer:hover{text-decoration:underline}
#content .ic-dialog .ic-peer .ic-icon{width:15px;height:15px;stroke-width:2.1}
#content .ic-dialog .aside-top+p{margin-top:3px;font-size:13.5px}
#content .ic-dialog .input-error{font-size:14px;color:#a22b22;margin:7px 0 0;line-height:1.4}
#content .ic-dialog .source-line{display:flex;align-items:center;justify-content:space-between;gap:9px;min-height:69px}
#content .ic-dialog .source-line>div{display:flex;align-items:center;gap:6px;color:#425a69;font-size:14px;font-weight:520}
#content .ic-dialog .source-line .dot{font-weight:800;color:#8b918b}
#content .ic-dialog .source-line b{font-size:15px;color:#163c56;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.025em}
#content .ic-dialog .source-line>div>.ic-icon,#content .ic-dialog .target-name .ic-icon{width:21px;height:21px;margin-left:-2px}
#content .ic-dialog .source-line .ic-open{min-height:33px;font-size:14px;font-weight:590;border:1px solid #b6c5ce;color:#204f71;gap:6px;padding:0 10px;border-radius:6px;background:#fffefa;white-space:nowrap}
#content .ic-dialog .source-line .ic-open:hover{background:#f0f6fb}
#content .ic-dialog .source-line .ic-open .ic-icon{width:15px;height:15px;stroke-width:1.85}
#content .ic-dialog .ending{padding:15px 25px 18px;display:grid;grid-template-columns:1fr 1.9fr;gap:12px;border-top:1px solid #e5d6b5;background:linear-gradient(95deg,#fcf7ea,#faf3e2)}
#content .ic-dialog .ending button{height:46px;font-size:16px;border-radius:8px;font-weight:630;letter-spacing:.035em;white-space:nowrap;gap:9px}
#content .ic-dialog .plain{color:#304859;background:linear-gradient(#fffef9,#faf1dc);border:1px solid #c8af7b;box-shadow:0 2px #e4d7bd}
#content .ic-dialog .doit{background:linear-gradient(165deg,#2c5574,#183852);border:1px solid #16334a;color:#fffef9;box-shadow:0 2px #122b42,inset 0 1px #ffffff18}
#content .ic-dialog .doit .ic-icon{width:21px;height:21px;pointer-events:none}
#content .ic-dialog .doit:hover:not(:disabled){background:linear-gradient(#376486,#214765)}
#content .ic-dialog .ending button:disabled{background:#edece6;color:#86919a;border-color:#d9d4c4;box-shadow:0 1px #d3d0c7;cursor:not-allowed}
#content .ic-dialog button:active:not(:disabled){transform:translateY(1px);box-shadow:none}
#content .ic-dialog .success-line{display:flex;gap:16px;justify-content:center;align-items:center;min-height:98px}
#content .ic-dialog .success-line>img{width:78px;height:78px}
#content .ic-dialog .success-line h4{font-size:24px;color:#14694e;font-weight:760}
#content .ic-dialog .success-line p{margin-top:5px;font-size:15px;color:#445c67}
#content .ic-dialog .outcome{border-radius:10px;border:1px solid #afcfb8;background:linear-gradient(110deg,#f4f9ef,#ebf6ef);margin:17px 0 4px;padding:0 19px;color:#22513f;display:grid;align-content:center;min-height:146px}
#content .ic-dialog .delta{display:grid;grid-template-columns:1fr 32px 1fr;text-align:center;gap:6px;align-items:center;padding:14px 0 15px}
#content .ic-dialog .delta>div{display:grid;gap:3px}
#content .ic-dialog .delta>div span{font-size:13px;color:#536f62}
#content .ic-dialog .delta>div b{font-size:21px;overflow-wrap:anywhere}
#content .ic-dialog .delta>div:first-child b{font-weight:550;color:#546b67}
#content .ic-dialog .delta>div:last-child b{font-weight:740;color:#125837}
#content .ic-dialog .delta>.ic-icon{width:28px;height:28px;justify-self:center;color:#558775}
#content .ic-dialog .verified{border-top:1px dashed #bcd5c1;padding:13px 0;display:flex;align-items:center;gap:6px;color:#1e6350;font-size:14px;font-weight:540}
#content .ic-dialog .verified span{margin-left:auto}
#content .ic-dialog .verified b{font-size:16px;line-height:1.2}
@media(max-width:515px){
 #content dialog.ic-dialog{width:calc(100% - 24px);border-radius:14px;max-height:calc(100dvh - 24px)}
 #content .ic-dialog .ic-head{padding:9px 13px 9px 16px;min-height:55px;gap:12px}
 #content .ic-dialog .ic-head h3{font-size:19px;gap:8px}
 #content .ic-dialog .ic-head img{width:30px;height:30px}
 #content .ic-dialog .inner{padding:18px 17px 0}
 #content .ic-dialog .who{gap:10px}
 #content .ic-dialog .coin{width:46px;height:46px}
 #content .ic-dialog .coin .ic-herb{width:36px;height:36px}
 #content .ic-dialog .who-name h4{font-size:19px;gap:6px;row-gap:2px}
 #content .ic-dialog h4 small{font-size:13px}
 #content .ic-dialog .who-name p{font-size:13px}
 #content .ic-dialog .state-tag{font-size:13px;gap:4px;padding:6px}
 #content .ic-dialog .corrector{margin-top:16px;padding-top:16px}
 #content .ic-dialog .label-row{margin-bottom:9px}
 #content .ic-dialog .label-row label{font-size:15px}
 #content .ic-dialog .oldval{gap:5px;font-size:13px}
 #content .ic-dialog .oldval b{font-size:14px}
 #content .ic-dialog .stepper{grid-template-columns:47px 1fr 47px auto;gap:8px}
 #content .ic-dialog .stepper button{height:47px}
 #content .ic-dialog .stepper input{height:48px}
 #content .ic-dialog .code-edit input{height:48px}
 #content .ic-dialog .hint-case,#content .ic-dialog .hint-case.names,#content .ic-dialog .hint-case.dupe{padding:10px 11px;min-height:52px}
 #content .ic-dialog .hint-case p{font-size:13.5px}
 #content .ic-dialog .aside-top{font-size:13px;gap:5px}
 #content .ic-dialog .aside-top>span{padding-left:6px;margin-left:1px}
 #content .ic-dialog .ic-peer{font-size:13px}
 #content .ic-dialog .source-line{min-height:65px}
 #content .ic-dialog .source-line .ic-open{padding:0 9px;font-size:13.5px;min-height:36px}
 #content .ic-dialog .source-line>div{gap:4px;font-size:13.5px}
 #content .ic-dialog .source-line b{font-size:14px}
 #content .ic-dialog .ending{padding:14px 17px 17px;gap:10px}
 #content .ic-dialog .ending button{font-size:15px;height:46px;gap:7px}
 #content .ic-dialog .success-line{min-height:88px}
 #content .ic-dialog .success-line>img{width:63px;height:63px}
 #content .ic-dialog .success-line h4{font-size:21px}
 #content .ic-dialog .success-line p{font-size:14px}
 #content .ic-dialog .outcome{padding:0 13px;margin-top:13px;min-height:138px}
 #content .ic-dialog .verified{font-size:13px}
 #content .ic-dialog .delta>div b{font-size:19px}
}
@media(max-width:365px){
 #content .ic-dialog .inner{padding:15px 13px 0}
 #content .ic-dialog .ending{padding:13px 13px 16px}
 #content .ic-dialog .aside-top>.ic-icon{display:none}
 #content .ic-dialog .aside-top,#content .ic-dialog .ic-peer{font-size:12.5px}
 #content .ic-dialog .aside-top{gap:3px}
 #content .ic-dialog .source-line .ic-open{font-size:13px}
 #content .ic-dialog .state-tag{font-size:12px;gap:3px;padding:5px}
 #content .ic-dialog .coin{width:39px;height:39px}
 #content .ic-dialog .coin .ic-herb{width:31px;height:31px}
 #content .ic-dialog .who{gap:7px}
 #content .ic-dialog .who-name h4{font-size:18px}
 #content .ic-dialog .verified{gap:4px}
}
#content :is(#order-grid,#receipt-grid) .ic-badges{display:flex;flex-wrap:wrap;gap:3px;align-items:center;justify-content:flex-start;margin-top:3px;max-width:100%}
#content :is(#order-grid,#receipt-grid) .ic-badges .ic-pill{color:var(--ink);text-shadow:none;white-space:nowrap;font-size:12px;padding:4px 6px;min-height:28px;letter-spacing:0}
#content .ic-dialog .ending button:disabled{opacity:1}
#content .ic-dialog .ending button[data-waiting="true"]:disabled{background:#e5eff6;color:#1b4667;border-color:#98b2c6;cursor:progress}
</style>`;
