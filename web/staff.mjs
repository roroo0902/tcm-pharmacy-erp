import {createReadCache} from './recent-read.mjs';
import {hostedEnabled,runDirect} from './direct-sync.mjs?v=release20261120r1';

// Share one request between dynamically mounted pages and review dialogs.
export function staffLoader(read=()=>runDirect('readStaff')){
 const cache=createReadCache(300000);
 const fetchNames=async()=>{
  const result=await read();
  const names=[...new Set((result.names||[]).map(n=>String(n).trim()).filter(Boolean))];
  if(!names.length)throw Error('員工名冊尚未填寫姓名');
  return names;
 };
 return (options)=>cache.read(fetchNames,options);
}
export function installStaffSelectors(){
 const load=staffLoader(), initialized=new WeakSet();
 if(!document.getElementById('staff-controls-style')){const style=document.createElement('style');style.id='staff-controls-style';style.textContent='.staff-controls{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:6px}.staff-controls small{font-size:12px;line-height:1.5}.staff-controls button.staff-refresh{width:auto;min-width:0;min-height:26px!important;height:26px;padding:2px 7px!important;margin:0;font-size:11px!important;line-height:1.4;box-shadow:none;white-space:nowrap;flex:0 0 auto}@media(max-width:650px){.staff-controls button.staff-refresh{min-height:30px!important;height:30px;padding:4px 7px!important}}';document.head.append(style);}

 function mount(){
  document.querySelectorAll('select[data-staff]').forEach(el=>{
   if(initialized.has(el))return;initialized.add(el);
   const status=document.createElement('small');status.setAttribute('role','status');
   const refresh=document.createElement('button');refresh.type='button';refresh.className='secondary small staff-refresh';refresh.textContent='更新員工名冊';
   const controls=document.createElement('span');controls.className='staff-controls';controls.append(status,refresh);el.after(controls);
   let sequence=0;
   async function update(fresh=false){
    const current=++sequence,previous=el.value;el.disabled=true;el.value='';refresh.disabled=true;
    controls.hidden=false;status.textContent='正在讀取員工名冊…';
    try{
     const names=await load({fresh:fresh||!hostedEnabled()});if(!el.isConnected||current!==sequence)return;
     el.replaceChildren(new Option('請選擇經手人',''),...names.map(n=>new Option(n,n)));
     const wanted=el.dataset.restoreActor??previous;
     el.value=names.includes(wanted)?wanted:'';
     delete el.dataset.restoreActor;
     el.disabled=false;status.textContent='來源：員工名冊 B 欄';controls.hidden=el.hasAttribute('data-staff-compact');
    }catch(e){if(el.isConnected&&current===sequence){el.replaceChildren(new Option('員工名冊尚未載入',''));status.textContent=e.message.includes('不支援的操作')?'線上同步版本尚未更新，請重新整理後再試。':e.message;}}
    finally{if(el.isConnected&&current===sequence)refresh.disabled=false;}
   }
   refresh.onclick=()=>update(true);update();
  });
 }
 const observer=new MutationObserver(mount);observer.observe(document.body,{childList:true,subtree:true});mount();
 const retry=()=>document.querySelectorAll('select[data-staff]').forEach(el=>el.nextElementSibling?.querySelector('.staff-refresh')?.click());
 window.addEventListener('erp-synced',retry);
 return ()=>{observer.disconnect();window.removeEventListener('erp-synced',retry);};
}
