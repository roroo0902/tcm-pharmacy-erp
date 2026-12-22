// Minimal DOM for exercising the shared checkbox picker in the shortage page tests.
import assert from 'node:assert/strict';
export function pickerNode(selector){
 return {id:selector.slice(1),dataset:{},style:{},append(details){this.details=details;}};
}
export function pickerElement(tag){
 if(tag==='input')return {matches:s=>s==='input[type=checkbox]'};
 if(tag==='small')return {};
 if(tag==='label')return {children:[],append(...nodes){this.children.push(...nodes);}};
 assert.equal(tag,'details');
 const caption={},summary={querySelector:()=>caption,focus(){}};
 const menu={contains:()=>false,addEventListener(type,fn){this[type]=fn;},
  replaceChildren(...rows){this.inputs=rows.map(r=>r.children[0]);},
  querySelectorAll:()=>menu.inputs};
 return {caption,menu,querySelector:s=>s==='summary'?summary:menu,addEventListener(){}};
}
export function picker(node,id){
 const details=()=>node('#sh-'+id).details;
 const inputs=()=>details().menu.inputs;
 return {
  caption:()=>details().caption.textContent,
  checked:()=>inputs().filter(x=>x.checked).map(x=>x.value),
  disabled:()=>inputs().filter(x=>x.disabled).map(x=>x.value),
  values:()=>inputs().map(x=>x.value),
  toggle(value){
   const input=inputs().find(x=>x.value===value);
   assert.ok(input&&!input.disabled,'Expected an enabled checkbox for '+value);
   input.checked=!input.checked;
   details().menu.change({target:input});
  }
 };
}
