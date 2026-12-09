// Keep in-page keyboard navigation separate from the ERP's hash-based router.
export function wireSkipLink(link, region) {
 if (!link || !region) return;
 link.addEventListener('click', event => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
  event.preventDefault();
  region.focus({preventScroll:true});
  region.scrollIntoView({block:'start', inline:'nearest'});
 });
}
export function activateNavigation(nav, page) {
 if (!nav) return;
 const current='#'+(page==='orderPlanning'?'orders':page);
 for (const link of nav.querySelectorAll('a')) {
  const active=link.getAttribute('href')===current;
  link.classList.toggle('active',active);
  if (active) link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 }
}
