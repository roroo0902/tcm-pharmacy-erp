import {checkTypes,checkType,checksFor,checkSummary} from './inventory-checks.mjs';
import {editorView,mountCheckDialog} from './check-dialog.mjs';

const paths={
 chart:'M10 3a9 9 0 1 0 11 11H10ZM14 2a9 9 0 0 1 8 8h-8Z',
 missing:'M8 3h8v4H8zM9 7v2l-3 3v7q0 2 2 2h8q2 0 2-2v-7l-3-3V7m-6 9h6',
 negative:'m10.5 4-8 14q-1 2 1.8 2h15.4q3 0 1.8-2l-8-14q-1.5-2.5-3 0ZM12 9v5M12 17v.1',
 duplicate:'M10 9h9q2 0 2 2v8q0 2-2 2h-8q-2 0-2-2v-8q0-2 1-2ZM15 5V4q0-1.5-2-1.5H4Q2.5 2.5 2.5 4v9q0 2 1.5 2h1',
 code:'m10 3-4 18M18 3l-4 18M4 8h17M3 16h17',
 format:'M3 8V5h18v3M12 5v14M8 19h8',
 next:'m9 5 7 7-7 7', up:'m5 15 7-7 7 7', check:'m4 12 5 5L20 6', close:'m5 5 14 14M5 19 19 5',
 grid:'M3 3h18v18H3zM3 9h18M3 15h18M10 9v12',
 open:'M14 4h6v6M20 4 10 14m-1-9H5Q3 5 3 7v12q0 2 2 2h12q2 0 2-2v-4'
};
export const checkIcon=name=>`<svg class="ic-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
const icon=checkIcon;
const color=key=>'ic-'+key;

export function checkBadges(row,esc){
 if(!row.warning)return '—';
 const keys=checksFor(row);
 if(!keys.length || !row.id)return `<span class="pill warn">${esc(row.warning)}</span>`;
 const labels=keys.map(k=>checkType(k).label);
 const badges=keys.map((k,i)=>`<span class="ic-pill ${color(k)}">${icon(k)}${labels[i]}${icon('next')}</span>`).join('');
 return `<button type="button" class="ic-badges" data-check-id="${esc(row.id)}" aria-haspopup="dialog" aria-label="${esc(row.drug)}，${labels.join('、')}，查看核對明細">${badges}</button>`;
}

function ring(counts,total,selected){
 const point=(angle,r)=>[100+Math.sin(angle)*r,100-Math.cos(angle)*r].map(x=>x.toFixed(4)).join(' ');
 let start=0;
 const arcs=checkTypes.map(({key,label})=>{
  const count=counts[key];
  if(!count)return '';
  const slice=2*Math.PI*count/total;
  const gap=count===total?0:Math.min(.021,slice/8);
  const a=start+gap,b=start+slice-gap;
  start+=slice;
  const big=b-a>Math.PI?1:0;
  const shape=count===total
   ? 'M100 5a95 95 0 1 0 0 190a95 95 0 1 0 0-190M100 31a69 69 0 1 1 0 138a69 69 0 1 1 0-138'
   : `M${point(a,95)}A95 95 0 ${big} 1 ${point(b,95)}L${point(b,69)}A69 69 0 ${big} 0 ${point(a,69)}Z`;
  return `<path class="${color(key)}${selected&&key!==selected?' ic-dim':''}" fill-rule="evenodd" d="${shape}" data-check-type="${key}"><title>${label} ${count} 筆</title></path>`;
 }).join('');
 const active=checkType(selected);
 return `<div class="ic-ring">
  <svg viewBox="0 0 200 200" aria-hidden="true">${arcs}<circle cx="100" cy="100" r="63" fill="none" stroke="#d5c5a0"/></svg>
  <button type="button" data-check-type="" aria-label="顯示全部待核對" title="顯示全部待核對">
   <b>${active?counts[selected]:total}<small>${active?'筆':'項'}</small></b>${active?active.label:'待核對'}
  </button>
 </div>`;
}

export function checkChart(matching,selected,partial=false){
 const {items,total,counts}=checkSummary(matching);
 const hint=items===total?'點選分類篩選明細':`${items} 筆品項，共 ${total} 項缺失`;
 const rows=checkTypes.map(({key,label})=>{
  const amount=counts[key],percent=total?100*amount/total:0;
  return `<button type="button" class="ic-choice ${color(key)}" data-check-type="${key}" aria-pressed="${key===selected}"${!amount&&key!==selected?' disabled':''}>
    <span class="ic-symbol">${icon(key)}</span>${label}
    <span class="ic-track"><i style="width:${percent}%"></i></span>
    <span class="ic-pct">${Number(percent.toFixed(1))}%</span>
    <span class="ic-count">${amount}<small>筆</small></span>${icon(key===selected?'check':'next')}
   </button>`;
 }).join('');
 return `<div class="ic-box">
  <div class="ic-head"><h3>${icon('chart')}核對事項分布</h3>
   ${total?`<span class="ic-hint${items===total?'':' ic-multi'}">${hint}</span>`:''}
   <button class="ic-link" type="button" data-check-toggle aria-expanded="true" aria-controls="cloud-checks">收合圖表${icon('up')}</button>
  </div>
  ${partial?'<p class="ic-notice">資料尚未完整同步，請以同步成功後的結果為準。</p>':''}
  ${total?`<div class="ic-graph">${ring(counts,total,selected)}<div class="ic-legend">${rows}</div></div>`:
     partial?'':'<p class="ic-notice">目前條件下沒有待核對的品項。</p>'}
 </div>`;
}

export function checkDialog(row,all,esc,options){
 return editorView(row,all,esc,icon,options);
}

export function mountChecks(root,esc,onSelect,signal,isSyncing,save){
 const chart=root.querySelector('#cloud-checks'),tools=root.querySelector('#cloud-check-tools');
 let selected='',expanded=false,scope;
 const editor=mountCheckDialog(root,esc,icon,signal,isSyncing,save,()=>scope);
 function paintControls({matching,partial}){
  const active=document.activeElement;
  const focused=tools.contains(active)||chart.contains(active)?active:null;
  const type=checkType(selected);
  chart.hidden=!expanded;
  chart.innerHTML=expanded?checkChart(matching,selected,partial):'';
  tools.innerHTML=(type?`<button type="button" class="ic-pill ${color(selected)}" data-check-clear aria-label="清除${type.label}篩選">${type.label}${icon('close')}</button>`:'')+
    (expanded?'':`<button type="button" class="ic-link" data-check-toggle aria-expanded="false" aria-controls="cloud-checks">${icon('chart')}核對圖表</button>`);
  if(focused){
   const selector=focused.hasAttribute('data-check-type')?`button[data-check-type="${focused.dataset.checkType}"]`:
    focused.hasAttribute('data-check-clear')?'[data-check-clear]':'[data-check-toggle]';
   const button=root.querySelector(selector);
   (button&&!button.disabled?button:root.querySelector('[data-check-toggle]'))?.focus({preventScroll:true});
  }
 }
 function update(data){
  scope=data;
  paintControls(scope);
  editor.refreshDialog();
 }
 root.addEventListener('click',event=>{
  const button=event.target.closest('button,[data-check-type]');
  if(!button)return;
  const d=button.dataset;
  if(d.checkId)editor.open(d.checkId);
  else if('checkToggle' in d){
   expanded=!expanded;
   if(scope.warning)paintControls(scope);
   else onSelect();
  }else if('checkType' in d || 'checkClear' in d){
   selected=d.checkType&&selected!==d.checkType?d.checkType:'';
   onSelect();
  }
 },{signal});
 return {update,open:editor.open,refreshDialog:editor.refreshDialog,get selected(){return selected;},reset(warning){selected='';expanded=warning;}};
}
