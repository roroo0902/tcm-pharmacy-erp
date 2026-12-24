import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
const origin='https://roroo0902.github.io/tcm-pharmacy-erp/';
// Updating only the Apps Script shell must preserve the already published Pages bundle.
if(!process.argv.includes('--html-only')){
 const result=await build({entryPoints:['web/app.mjs'],bundle:true,write:false,format:'iife',target:'es2022',minify:true,charset:'utf8'});
 let js=result.outputFiles[0].text.replaceAll('./web/assets/',origin+'web/assets/');
 const mobile=await readFile('web/mobile.css','utf8');
 const marker='/* RPG workstation:';
 const markerOffset=mobile.indexOf(marker);
 if(markerOffset===-1)throw new Error('Missing workstation styles');
 const workspaceCss=mobile.slice(markerOffset).trim();
 // An already-published Apps Script shell also loads this bundle. Apply only the
 // new workstation rules there, without requiring a full backend redeployment.
 js+='\n;(()=>{if(!document.head||Array.from(document.querySelectorAll("style")).some(node=>node.textContent.includes('+JSON.stringify(marker)+')))return;const style=document.createElement("style");style.id="workstation-layout";style.textContent='+JSON.stringify(workspaceCss)+';document.head.append(style);})();\n';
 await writeFile('web/hosted-app.js',js);
}
let html=await readFile('index.html','utf8');
// The Apps Script page loads one IIFE. The import map belongs to the Pages module entry only.
html=html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/,'');
const bundle=origin+'web/hosted-app.js?v=substitutionStaff20261224a';
const standalone=process.argv.includes('--private');
if(!standalone)html=html.replace('<head>',()=>'<head><link rel="preload" as="script" href="'+bundle+'">');
const script=standalone
 ?'<script id="pharmacy-per-order">\n'+(await readFile('web/hosted-app.js','utf8')).replaceAll('<?xml','\\x3c?xml').replace(/<\/script/gi,'<\\/script')+'\n</script>'
 :'<script src="'+bundle+'"></script>';
html=html.replace(/<script type="module"[^>]*><\/script>/,()=>script);
const lateStyles=[];
function takeStyleTail(css,marker){
 const start=css.indexOf(marker);
 if(start<0)throw Error('Missing hosted style section: '+marker);
 return [css.slice(0,start),css.slice(start)];
}
for(const path of ['web/style.css','web/quest-theme.css','web/mobile.css']){
 let css=(await readFile(path,'utf8')).replace(/url\((['"]?)(?!data:|https:)([^)'"\s]+)\1\)/g,(_,q,url)=>'url("'+new URL(url,origin+path).href+'")');
 // Retain the deployed cascade: the table, output and mail overrides follow the mobile stylesheet.
 if(path==='web/style.css'){
  const [base,axis]=takeStyleTail(css,'/* Jar center shares');
  css=base;
  lateStyles.push('<style>'+axis+'</style>','<style>'+await readFile('gas/cloud/hosted-loss-axis.css','utf8')+'</style>');
 }
 if(path==='web/quest-theme.css'){
  const [base,outputs]=takeStyleTail(css,'/* Order output:');
  const [order,mail]=takeStyleTail(outputs,'/* Pixel postbird');
  css=base;
  lateStyles.push('<style id="order-output-quest-style">'+order+'</style>','<style id="postbird-mail-style">'+mail+'</style>');
 }
 html=html.replace(new RegExp('<link rel="stylesheet" href="\\./'+path.replaceAll('.','\\.')+'[^\"]*">'),()=>'<style>'+css+'</style>');
}
html=html.replace('</head>',()=>lateStyles.join('')+'</head>');
html=html.replaceAll('./web/assets/',origin+'web/assets/');
const planningCompat=await readFile('web/planning-compat.js','utf8');
const wordAxisSource=(await readFile('web/order-word-axis.mjs','utf8')).replace('export function','function');
const wordAxisInline='<script>(()=>{'+wordAxisSource+';let previous=null,stop=()=>{};const root=document.querySelector("#content");const attach=()=>{const table=root.querySelector("#order-grid,#loss-table");if(table===previous)return;stop();previous=table;stop=table?alignOrderWord(table):()=>{};};new MutationObserver(attach).observe(root,{childList:true,subtree:true});attach();})();</script>';
const enhancements='<script>'+planningCompat.replaceAll('</script','<\\/script')+'</script>'+wordAxisInline;
html=html.replace(/<script src="[^"]*\/period-rpg-loading\.js[^"]*"><\/script>/,loading=>enhancements+loading);
if(standalone){
 const {mkdir}=await import('node:fs/promises');
 await mkdir('dist/private',{recursive:true});
}
await writeFile(standalone?'dist/private/App.html':'gas/cloud/App.html',html.replaceAll('\r\n','\n'));
console.log('Built authenticated hosted app:',Buffer.byteLength(html),'bytes');





