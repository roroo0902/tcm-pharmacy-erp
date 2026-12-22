export const pendingStyles=`
#cloud-overview #cloud-status,#content .ar-bar [role=status]{min-width:0;overflow-wrap:anywhere}
#content .pq-dialog #pq-note{font-size:13px;overflow-wrap:anywhere;text-wrap:pretty}
#content .pq-dialog .pq-flash{white-space:normal;text-wrap:pretty}
#content .pq-dialog.pq-busy :is(.pq-editor,.pq-browser){cursor:progress}
#content .ar-bar.pq-overview{display:flex;gap:12px;align-items:center;background:linear-gradient(115deg,#fff4d7,#fffdf7 60%);border:1px solid #d9bd80;border-radius:12px;margin:12px 0 18px;padding:12px 16px}
#content .pq-label{display:grid;gap:2px;min-width:max-content;color:#193853;font-size:17px;letter-spacing:.07em;line-height:1.3;padding-right:15px;border-right:1px solid #d8bf8e}
#content .pq-label small{font:500 12px/1.5 system-ui;letter-spacing:.04em;color:#65512e}
#content .ar-bar button.pq-go{display:inline-flex;gap:10px;align-items:center;justify-content:center;border:1px solid #b5c8d3;border-radius:9px;padding:7px 12px;background:#fff;color:#193b56;text-shadow:none;box-shadow:0 2px 0 #203a5312;min-height:46px;font-size:15px;font-weight:650;line-height:1.4;white-space:nowrap;max-width:100%}
#content .pq-overview .pq-go{min-width:185px}
#content .pq-go b{padding:2px 10px;background:#e3eff8;color:#194d71;border-radius:24px;font-variant-numeric:tabular-nums}
#content .pq-go[data-queue=stock] b{background:#fff0d8;color:#844214}
#content .pq-go svg{width:21px;flex:none}
#content .pq-go svg:last-child{width:15px;color:#668199}
#content .ar-bar button.pq-go:enabled:hover{background:#eff6f9;border-color:#587f99}
#content .pq-overview [role=status]{flex:1 1 150px;font-size:13px;line-height:1.5}
#content .pq-overview [data-refresh-arrivals]{margin-left:auto}
#content .pq-dialog{box-sizing:border-box;position:fixed;inset:0;margin:auto;padding:0;max-width:96vw;width:min(960px,96vw);max-height:94dvh;overflow:auto;overscroll-behavior:contain;border:1px solid #b89251;border-radius:18px;background:#fffdf7;color:#17364f;box-shadow:0 24px 70px #0d253850,0 0 0 4px #183448;font:500 15px/1.45 system-ui,sans-serif;text-align:left;text-shadow:none}
#content .pq-dialog:not([open]),#content .pq-dialog [hidden]{display:none!important}
#content .pq-dialog::backdrop{background:#132d44a8;backdrop-filter:blur(3px)}
#content .pq-dialog *{box-sizing:border-box;min-width:0;letter-spacing:normal}
#content .pq-dialog :is(button,input,select){max-width:100%;min-height:40px;width:auto;margin:0;padding:7px 12px;border:1px solid #cdd6da;border-radius:8px;box-shadow:none;background:#fff;color:#203e54;font:inherit;font-weight:600;text-shadow:none;transform:none;line-height:1.4;white-space:normal}
#content .pq-dialog :is(input,select){font-size:16px;font-weight:500;width:100%}
#content .pq-dialog button{display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
#content .pq-dialog button:disabled{opacity:.58;cursor:default}
#content .pq-dialog .pq-list button:disabled{opacity:.8}
#content .pq-dialog button:enabled:hover{background:#f3f8fc;border-color:#7193a6;box-shadow:none;transform:none}
#content .pq-dialog :is(input,button,select):focus-visible,#content .ar-bar .pq-go:focus-visible{outline:3px solid #287ba1;outline-offset:1px}
#content .pq-dialog :is(h3,h4,p,label,small,span,b){margin:0;padding:0;color:inherit;font:inherit;text-shadow:none;letter-spacing:normal}
#content .pq-dialog :is(h3,h4,b){font-weight:700}
#content .pq-dialog svg{flex:none;display:block}
#content .pq-top{display:flex;align-items:center;gap:12px;background:linear-gradient(104deg,#fff0ca,#fffaf0);border-bottom:1px solid #dfc78f;padding:12px 19px}
#content .pq-top h3{display:flex;align-items:center;gap:10px;font:700 21px/1.4 "Noto Serif TC","PMingLiU",serif;color:#173853!important;white-space:nowrap}
#content .pq-top h3 svg{width:26px;height:26px}
#content .pq-top>span{font-size:13px;color:#645539;margin-right:auto}
#content .pq-top button{border-color:#c9b487;color:#614b22;background:#fffdf7;min-height:36px;font-size:14px;padding:6px 12px}
#content .pq-top [data-pq-close]{height:38px;width:38px;border:0;background:transparent;padding:0;color:#284864}
#content .pq-top [data-pq-close] svg{width:24px;height:24px}
#content .pq-body{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(350px,1fr);height:clamp(340px,calc(92dvh - 124px),596px)}
#content .pq-dialog.pq-stock{width:min(765px,96vw)}
#content .pq-stock .pq-body{grid-template-columns:minmax(0,1fr)}
#content .pq-browser{padding:19px;display:flex;flex-direction:column;min-height:0;gap:12px;background:#faf6eb}
#content .pq-modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:#eae5d8;border-radius:10px;gap:4px;padding:4px}
#content .pq-modes button{padding:6px 2px;border:0;background:transparent;font-size:14px;font-weight:600;color:#466074;min-height:37px}
#content .pq-modes button b{font-size:13px;font-variant-numeric:tabular-nums}
#content .pq-dialog .pq-modes button[aria-pressed=true]{background:#1e3e59;color:#fff9e9;box-shadow:0 1px 3px #20395122}
#content .pq-modes button[aria-pressed=true] b{color:#ffda87}
#content .pq-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(120px,.7fr);gap:9px}
#content .pq-stock .pq-tools{grid-template-columns:1fr .7fr .65fr}
#content .pq-tools label{display:block;position:relative}
#content .pq-tools label svg{position:absolute;pointer-events:none;left:11px;top:50%;transform:translateY(-50%);color:#526b7b;width:18px}
#content .pq-tools input{padding-left:35px}
#content .pq-tools :is(select,input){height:43px}
#content .pq-caption{display:flex;gap:6px;justify-content:space-between;font-size:13px;color:#566777}
#content .pq-caption span:first-child{font-weight:700;color:#223e55}
#content .pq-list{overflow-y:auto;min-height:0;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#bfb7a6 transparent;padding:3px;margin:-4px -5px -3px -3px}
#content .pq-list [data-pq-row]{display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;width:100%;text-align:left;padding:12px 13px;margin:0 0 7px;border-radius:10px;background:#fffefa;border:1px solid #ded9c9;overflow-wrap:anywhere}
#content .pq-list [data-pq-row][aria-current=true]{border-color:#3b7290;background:#edf6fa;box-shadow:inset 4px 0 #275775}
#content .pq-list [data-pq-row] svg{color:#486b82;width:17px}
#content .pq-name,#content .pq-meta{display:grid;gap:3px}
#content .pq-name b{font-size:17px;color:#143752}
#content .pq-dialog small{display:block;color:#516879;font-size:13px;font-weight:500}
#content .pq-meta{text-align:right;font-size:14px;font-variant-numeric:tabular-nums}
#content .pq-meta .pq-issue{padding:3px 10px;font-size:13px;border-radius:6px;background:#f8ebce;color:#80531e}
#content .pq-meta :is(.pq-duplicate,.pq-negative){background:#ffe6dc;color:#943a26}
#content .pq-meta :is(.pq-code,.pq-missing){background:#e7f1f7;color:#225678}
#content .pq-list .pq-edit{display:inline-flex;align-items:center;gap:6px;color:#234e69;margin-left:8px;font-size:14px}
#content .pq-empty{display:grid;place-items:center;text-align:center;color:#526a7b;padding:35px 12px}
#content .pq-editor{min-height:0;padding:22px 25px;overflow-y:auto;border-left:1px solid #dfd5be;overscroll-behavior:contain}
#content .pq-dialog .pq-action{transition:none}
#content .pq-editor [data-pq-back]{display:none}
#content .pq-who{display:flex;align-items:center;gap:14px}
#content .pq-who .ah-icon{height:55px;flex:0 0 55px}
#content .pq-who h4{font:700 24px/1.4 "Noto Serif TC","PMingLiU",serif;overflow-wrap:anywhere;color:#183953}
#content .pq-who small{margin-top:4px;font-size:14px;overflow-wrap:anywhere}
#content .pq-order{display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px;margin:16px 0 18px;padding:13px 0;border-block:1px dashed #d3bf96;color:#526473;font-size:14px}
#content .pq-order b{color:#1b374e;font-size:15px;margin-left:5px;white-space:nowrap}
#content .pq-field{display:flex;align-items:center;justify-content:space-between;gap:4px;margin:0 0 9px}
#content .pq-field label{font-weight:700;color:#1c3850!important;font-size:16px}
#content .pq-field span{color:#586b75;font-size:13px}
#content .pq-qty{display:grid;grid-template-columns:50px minmax(0,1fr) 50px;align-items:center;position:relative;gap:9px}
#content .pq-qty :is(input,button){height:52px;border-radius:10px;font-weight:700;font-size:22px}
#content .pq-qty input{text-align:center;padding:5px 32px 5px 17px;background:#fff;border-color:#aabeca;font-variant-numeric:tabular-nums}
#content .pq-qty input[aria-invalid=true]{border-color:#ae392d;background:#fff3f2}
#content .pq-qty span{position:absolute;right:72px;color:#526473;pointer-events:none}
#content .pq-qty button{background:#fff6dc;border-color:#d5bd85}
#content .pq-shortcuts{display:grid;grid-template-columns:1.35fr 1fr .8fr;gap:7px;margin:10px 0 19px}
#content .pq-shortcuts button{padding:5px 3px;font-size:14px;min-height:36px;background:#fffefb}
#content .pq-result{display:grid;grid-template-columns:1.3fr 1fr 1fr;text-align:center;align-items:center;background:#eef3f5;border:1px solid #cfdee3;border-radius:10px;padding:13px 0}
#content .pq-result span{font-size:13px;color:#455e6e;padding:0 3px;overflow-wrap:anywhere}
#content .pq-result span+span{border-left:1px solid #c7d8dd}
#content .pq-result b{display:block;margin-top:4px;font-size:18px;color:#26475c;font-variant-numeric:tabular-nums}
#content .pq-result[data-tone=short]{background:#fff3de;border-color:#f0d4a2}
#content .pq-result[data-tone=short] b{color:#954311}
#content .pq-result[data-tone=full]{background:#edf8f2;border-color:#b3d9c8}
#content .pq-result[data-tone=full] b{color:#165b46}
#content .pq-editor p{font-size:14px;line-height:1.6;color:#516573;margin:12px 0 0}
#content .pq-editor #pq-message{min-height:24px;font-size:14px;font-weight:600;color:#1b567a;margin:7px 0}
#content .pq-dialog .pq-action{width:100%;min-height:48px;background:#1d405c;border-color:#17334c;color:#fffaf0;font-size:16px;font-weight:650;box-shadow:0 2px 0 #0c253a}
#content .pq-dialog .pq-action:enabled:hover{color:#fffaf0;background:#2c5674}
#content .pq-dialog .pq-action:disabled{background:#e9eaeb;color:#6a737b;box-shadow:none;border-color:#d0d6d8;opacity:1}
#content .pq-held{padding-top:10px}
#content .pq-held .pq-action{margin-top:18px}
#content .pq-flash:not(:empty){background:#eaf6ed;border-left:4px solid #26715a;color:#1f594c;font-weight:650;font-size:14px;padding:10px 18px;overflow-wrap:anywhere}
#content .pq-dialog .pq-error,#content .pq-editor #pq-message.pq-error{color:#a13921}
#content .pq-dialog [data-pq-reload]{display:flex;margin:6px auto 14px;background:#1e4059;color:#fff}
@media(max-width:860px){
 #content .ar-bar.pq-overview{gap:8px;padding:10px}
 #content .pq-overview button.pq-go{min-width:0;gap:6px;padding:7px 9px}
 #content .pq-editor{padding:17px}
 #content .pq-browser{padding:14px}
}
@media(max-width:730px){
 #content .ar-bar.pq-overview{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));padding:11px}
 #content .pq-overview .pq-label{display:flex;align-items:baseline;gap:8px;grid-area:1/1;border:0;font-size:16px}
 #content .pq-overview [data-refresh-arrivals]{grid-area:1/2;font-size:13px;min-height:34px;padding:5px 9px}
 #content .pq-overview [role=status]{grid-column:1/-1}
 #content .pq-overview [role=status]:empty{display:none}
 #content .pq-overview button.pq-go{width:100%;font-size:14px;gap:5px;padding:8px 4px}
 #content .pq-overview .pq-go b{padding:3px 8px}
 #content .pq-overview .pq-go svg{width:17px}
 #content .pq-overview .pq-go svg:last-child{display:none}
 #content .pq-dialog,#content .pq-dialog.pq-stock{width:calc(100vw - 20px);max-width:calc(100vw - 20px);border-radius:14px;max-height:94dvh}
 #content .pq-top{padding:9px 12px;gap:8px}
 #content .pq-top h3{font-size:19px;gap:7px;margin-right:auto}
 #content .pq-top h3 svg{width:22px}
 #content .pq-top>span{display:none}
 #content .pq-top button{padding:5px 8px;font-size:13px;min-height:38px}
 #content .pq-body{grid-template-columns:minmax(0,1fr);height:clamp(346px,calc(93dvh - 118px),670px)}
 #content .pq-dialog .pq-editor,#content .pq-detail .pq-browser{display:none}
 #content .pq-dialog.pq-detail .pq-editor{display:block;border:0;padding:10px 16px 16px}
 #content .pq-editor [data-pq-back]{display:inline-flex;min-height:37px;background:none;padding:4px 0;gap:2px;border:0;color:#2d5c78;font-size:14px;margin-bottom:6px}
 #content .pq-browser{padding:12px;gap:10px}
 #content .pq-modes button{font-size:14px;gap:3px;min-height:40px}
 #content .pq-tools,#content .pq-stock .pq-tools{grid-template-columns:1fr minmax(108px,.68fr);gap:7px}
 #content .pq-stock .pq-tools label{grid-column:1/-1}
 #content .pq-tools :is(input,select){padding-right:6px;font-size:16px}
 #content .pq-tools input::placeholder{font-size:13px}
 #content .pq-tools select{padding-left:8px}
 #content .pq-list [data-pq-row]{gap:7px;padding:11px}
 #content .pq-meta small{font-size:12px}
 #content .pq-list .pq-edit{margin:0;font-size:13px}
 #content .pq-edit svg{display:none}
 #content .pq-meta .pq-issue{padding:3px 6px}
 #content .pq-order{margin:12px 0;padding:11px 0}
 #content .pq-qty :is(input,button){height:50px}
 #content .pq-shortcuts{margin-bottom:14px}
 #content .pq-shortcuts button{min-height:40px}
 #content .pq-flash:not(:empty){padding:7px 11px;font-size:13px}
}
@media(max-width:380px){
 #content .pq-overview button.pq-go{font-size:13px}
 #content .pq-overview button.pq-go svg{display:none}
 #content .pq-editor .pq-order b{font-size:14px;margin-left:2px}
 #content .pq-dialog .pq-order,.pq-dialog .pq-modes button{font-size:13px}
 #content .pq-editor .pq-result b{font-size:16px}
 #content .pq-list [data-pq-row]{gap:5px;padding:9px}
 #content .pq-list .pq-name b{font-size:15px}
 #content .pq-tools label svg{display:none}
 #content .pq-browser .pq-tools input{padding-left:8px}
}
`;
