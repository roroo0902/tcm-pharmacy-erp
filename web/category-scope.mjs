import {mountOverviewPicker} from './overview-picker.mjs';
import {pickerStyles} from './overview-layout.mjs';
import {previousOverview} from './overview-read.mjs';

const standard=['單方','複方','OTC'];
const fallback=[...standard,'成方','膠囊','藥錠'];
export const categoryStyles=`<style>
${pickerStyles.replaceAll('#cloud-overview','#content .category-field')}
#content .category-field{display:block;min-width:0;width:100%;overflow:visible}
#content .category-field .overview-options{z-index:30;text-align:left}
@media(max-width:760px){
 .category-field .overview-options{position:relative;top:auto;margin-top:4px;grid-template-columns:1fr}
}
</style>`;

export function categoryScope(sources,brand,choices){
 const active=sources.filter(s=>s.brand===brand&&(!choices.length||choices.includes(s.category)));
 const categories=active.map(s=>s.category);
 return {brand,active,categories,category:categories.join('、'),source:active.length===1?active[0]:undefined};
}

export function categoryFilter(id,change){
 let render,lastBrand,restore;
 function select(sources,brand,other=false){
  const brands=[...new Set(sources.map(s=>s.brand))];
  if(!brands.includes(brand))brand=brands[0]||'';
  const available=other?standard:sources.filter(s=>s.brand===brand).map(s=>s.category);
  const key=other?null:brand;
  if(!render){
   const container=document.querySelector('#'+id+'-categories');
   render=mountOverviewPicker(container,'類別','類',change);
   const details=container.querySelector('details');
   const close=e=>{if(!container.contains(e.target))details.open=false;};
   const root=document.querySelector('#content');
   root.addEventListener('pointerdown',close);
   root.addEventListener('focusin',close);
   select.dispose=()=>{
    root.removeEventListener('pointerdown',close);
    root.removeEventListener('focusin',close);
   };
  }
  if(lastBrand!==key||restore)render.select(restore);
  restore=undefined;
  lastBrand=key;
  const registry=previousOverview()?.snapshot?.registry;
  const registered=registry?.length?[...new Set(registry.map(s=>s.category))]:fallback;
  const choices=render(available,registered);
  const scope=categoryScope(sources,brand,choices);
  if(other)scope.category=choices.length===1?choices[0]:'';
  return {...scope,brands};
 }
 select.restore=value=>{restore=value;};
 select.dispose=()=>{};
 return select;
}
