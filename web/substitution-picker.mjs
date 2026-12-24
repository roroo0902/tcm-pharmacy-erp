export function substitutionChoices(rows,brand='',category=''){
 const valid=rows.filter(r=>r.code&&!r.warning?.includes('編號'));
 return {brands:[...new Set(rows.map(r=>r.brand))],categories:[...new Set(rows.filter(r=>r.brand===brand).map(r=>r.category))],items:valid.filter(r=>r.brand===brand&&r.category===category)};
}
// Use ordinary text for every part of the identity. Native selects only paint one line.
export function medicineLabel({name,code,sheet},bottles,esc){
 const stock=bottles==null?'待核對':esc(String(bottles))+' 瓶';
 return `<span class="sh-medicine"><strong class="sh-drug-name">${esc(name)}</strong>
  <span class="sh-drug-code">編號 ${esc(code)}</span>
  <span class="sh-drug-stock">${sheet?esc(sheet)+' · ':''}未拆封 ${stock}</span></span>`;
}

export function matchingMedicines(items,search){
 const query=search.trim().toLowerCase();
 return items.filter(r=>(r.drug+' '+r.code).toLowerCase().includes(query));
}

export function substitutionPicker(name,label,esc){
 const caption=esc(label+' 藥品');
 return `<fieldset class="sub-picker" data-picker="${name}"><legend>${esc(label)}</legend>
  <label>${esc(label)} 廠商<select data-pick-brand aria-label="${esc(label)} 廠商" required><option value="">請選擇廠商</option></select></label>
  <label>${esc(label)} 類別<select data-pick-category aria-label="${esc(label)} 類別" required disabled><option value="">請先選擇廠商</option></select></label>
  <label class="sh-native-drug">${caption}<select name="${name}" aria-label="${caption}" required disabled><option value="">請先選擇類別</option></select></label>
  <div class="sh-mobile-drug">
   <span id="sh-caption-${name}">${caption}</span>
   <button type="button" data-pick-toggle aria-expanded="false" aria-controls="sh-options-${name}" aria-labelledby="sh-caption-${name} sh-value-${name}" aria-describedby="sh-status-${name}" disabled><span id="sh-value-${name}">請先選擇類別</span></button>
   <div class="sh-choices" id="sh-options-${name}" hidden>
    <input type="search" aria-label="搜尋${caption}" placeholder="搜尋藥名或編號" autocomplete="off">
    <div data-pick-list role="group" aria-label="${caption}選項"></div>
   </div>
  </div>
  <small id="sh-status-${name}" data-pick-status role="status"></small></fieldset>`;
}

export function mountSubstitutionPicker(root,rows,initial,esc){
 const brand=root.querySelector('[data-pick-brand]'),category=root.querySelector('[data-pick-category]'),drug=root.querySelector('select[name]'),status=root.querySelector('[data-pick-status]');
 const toggle=root.querySelector('[data-pick-toggle]'),panel=root.querySelector('.sh-choices');
 const search=panel.querySelector('input'),list=panel.querySelector('[data-pick-list]');
 const value=r=>r.name+'|'+r.code,original=initial&&rows.find(r=>r.name===initial.sheet&&r.code===initial.code&&r.drug===initial.name);
 const options=(list,placeholder)=>'<option value="">'+placeholder+'</option>'+list.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('');
 const label=r=>medicineLabel({name:r.drug,code:r.code},r.bottles,esc);
 let items=[];
 function showSelection(){
  const row=items.find(r=>value(r)===drug.value);
  toggle.firstElementChild.innerHTML=row?label(row):esc(drug.options[0].textContent);
  toggle.disabled=drug.disabled||!items.length;
  toggle.removeAttribute('aria-invalid');
  status.textContent=category.value?items.length+' 項可選藥品':'';
 }
 function showMatches(){
  const matches=matchingMedicines(items,search.value);

  list.innerHTML=matches.map(r=>`<button type="button" data-pick-value="${esc(value(r))}" aria-pressed="${value(r)===drug.value}">${label(r)}</button>`).join('')||'<small>查無符合的藥品</small>';
  list.scrollTop=0;
 }
 function expand(open){
  panel.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
  search.value='';
  if(open){
   showMatches();
   panel.scrollIntoView?.({block:'nearest',inline:'nearest'});
  }else list.replaceChildren();
 }
 toggle.onclick=()=>expand(panel.hidden);
 search.oninput=showMatches;
 panel.onkeydown=e=>{
  if(e.key==='Escape'){
   e.preventDefault();e.stopPropagation();expand(false);toggle.focus();
  }else if(e.target===search&&e.key==='Enter'){
   e.preventDefault();list.querySelector('button')?.focus();
  }
 };
 // Both views submit the same validated sheet/code and run the same change handlers.
 list.onclick=e=>{
  const button=e.target.closest('[data-pick-value]');
  if(!button)return;
  drug.value=button.dataset.pickValue;
  drug.dispatchEvent(new Event('change',{bubbles:true}));
  toggle.focus();
 };
 drug.onchange=()=>{expand(false);showSelection()};
 // Changing the source can clear a duplicate error on the other picker.
 drug.form.addEventListener('change',()=>{
  if(toggle.hasAttribute('aria-invalid'))queueMicrotask(()=>{if(drug.validity.valid)showSelection()});
 });
 drug.oninvalid=e=>{
  if(!toggle.getClientRects().length)return;
  e.preventDefault();
  status.textContent=drug.validity.valueMissing?(items.length?'請選擇藥品':'此分類沒有可選藥品，請更換類別。'):drug.validationMessage;
  toggle.setAttribute('aria-invalid','true');
  const firstInvalid=Array.from(drug.form.elements).find(el=>el.willValidate&&!el.validity.valid);
  if(firstInvalid===drug)(toggle.disabled?category:toggle).focus();
 };
 brand.innerHTML=options(substitutionChoices(rows).brands,'請選擇廠商');
 function renderItems(selected=''){
  items=substitutionChoices(rows,brand.value,category.value).items;
  const hint=!category.value?'請先選擇類別':items.length?'請選擇藥品':'此分類沒有可選藥品';
  drug.innerHTML='<option value="">'+hint+'</option>'+items.map(r=>`<option value="${esc(value(r))}">${esc(r.code+' '+r.drug)}（${r.bottles??'待核對'}瓶）</option>`).join('');
  drug.disabled=!category.value;
  drug.value=selected;
  expand(false);showSelection();
 }
 function renderCategories(selected='',selectedDrug=''){
  category.innerHTML=options(substitutionChoices(rows,brand.value).categories,brand.value?'請選擇單方／複方／OTC':'請先選擇廠商');
  category.disabled=!brand.value;category.value=selected;renderItems(selectedDrug);
 }
 brand.onchange=()=>renderCategories();category.onchange=()=>renderItems();
 if(original){
  brand.value=original.brand;renderCategories(original.category,value(original));
  if(!drug.value)status.textContent='原品項目前待核對，請重新選擇有效藥品。';
 }else if(initial)status.textContent='原品項已變更或不在目前藥品來源，請重新選擇。';
}

