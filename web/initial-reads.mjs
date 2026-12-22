// A response lives only for the first render of this authenticated HTML document.
const allowed = new Set(['readStaff','readOrderCatalog','readOverviewCatalog','readDailyLossGrid','readLossPlanning','readLog','readShortage']);
let initial;
export function clearPageReads() { initial = undefined; }
export function installPageReads(element) {
 clearPageReads();
 if (!element) return;
 element.remove();
 try {
  const data = JSON.parse(element.textContent);
  if (!Array.isArray(data?.reads) || typeof data.page !== 'string') return;
  initial = data;
  return data.page;
 } catch {
  // Incomplete HTML falls back to the normal Google route and live reads.
 }
}
export function takePageRead(operation, input = null) {
 if (!initial || !allowed.has(operation)) return;
 const age = Date.now() - initial.readAt;
 if (!(age >= 0 && age < 15000)) return clearPageReads();
 const index = initial.reads.findIndex(entry => entry?.operation === operation &&
  JSON.stringify(entry.input) === JSON.stringify(input));
 if (index < 0) return;
 const [entry] = initial.reads.splice(index, 1);
 if (entry.value && typeof entry.value === 'object') return entry.value;
}
