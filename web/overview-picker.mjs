// The empty selection means every available value in this filter.
export function mountOverviewPicker(container, label, unit, onChange, initial = []) {
 const details = document.createElement('details');
 details.className = 'overview-picker';
 details.name = 'overview-filters';
 const labelId = container.getAttribute?.("aria-labelledby") || container.id+"-label";
 details.innerHTML = `<summary aria-labelledby="${labelId} ${container.id}-selection"><span id="${container.id}-selection"></span></summary>
  <div class="overview-options" role="group" aria-labelledby="${labelId}"></div>`;
 container.append(details);
 const summary = details.querySelector('summary');
 const caption = summary.querySelector('span');
 const menu = details.querySelector('.overview-options');
 const selected = new Set(initial);
 let optionKey = '';

 function makeOption(value, enabled) {
  const row = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.value = value;
  input.disabled = !enabled;
  row.append(input, value || '全部' + label);
  if (!enabled) {
   const note = document.createElement('small');
   note.textContent = '未啟用';
   row.append(note);
  }
  return row;
 }

 function render(available, registered = available) {
  const enabled = new Set(available);
  const next = new Map([['', true], ...available.map(v => [v, true])]);
  for (const value of registered) if (value && !enabled.has(value)) next.set(value, false);
  for (const value of selected) if (!enabled.has(value)) selected.delete(value);

  // Preserve checkbox focus and menu scroll when only the results change.
  const nextKey = JSON.stringify([...next]);
  if (nextKey !== optionKey) {
   const focused = menu.contains(document.activeElement) ? document.activeElement.value : null;
   const scrollTop = menu.scrollTop;
   menu.replaceChildren(...Array.from(next, ([value, on]) => makeOption(value, on)));
   if (focused !== null) {
    const input = Array.from(menu.querySelectorAll('input')).find(el => el.value === focused && !el.disabled);
    (input || summary).focus({preventScroll:true});
   }
   menu.scrollTop = scrollTop;
   optionKey = nextKey;
  }
  for (const input of menu.querySelectorAll('input')) {
   input.checked = input.value ? selected.has(input.value) : selected.size === 0;
  }
  const names = [...selected];
  caption.textContent = names.length > 2 ? names.slice(0, 2).join('、') + ' 等 ' + names.length + ' ' + unit
   : names.join('、') || '全部' + label;
  summary.title = names.join('、') || '全部' + label;
  return names;
 }

 menu.addEventListener('change', event => {
  const input = event.target;
  if (!input.matches('input[type=checkbox]') || input.disabled) return;
  if (!input.value) selected.clear();
  else if (input.checked) selected.add(input.value);
  else selected.delete(input.value);
  onChange();
 });
 details.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !details.open) return;
  event.preventDefault();
  details.open = false;
  summary.focus();
 });
 render.select = value => {
  selected.clear();
  if (value) selected.add(value);
 };
 return render;
}
