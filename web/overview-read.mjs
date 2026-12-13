import {overviewCache} from './recent-read.mjs';

export const previousOverview = () => overviewCache.peek();

// Only the authenticated Apps Script page supplies the initial read. Consume it once.
function takeInitialRead(element) {
 if (!element) return;
 element.remove();
 try {
  const data = JSON.parse(element.textContent);
  const age = Date.now() - data.readAt;
  if (age >= 0 && age < 15000 && Array.isArray(data.snapshot?.sources) && data.snapshot.sheets) return data;
 } catch {
  // An incomplete response must fall back to a live read.
 }
}

export function loadOverview(read, initialElement) {
 const initial = takeInitialRead(initialElement);
 let first = true;
 return overviewCache.read(async () => {
  // The cache may restart an in-flight read after a write.
  if (first && initial) {
   first = false;
   return initial;
  }
  const snapshot = await read();
  return {snapshot, readAt:Date.now()};
 }, {fresh:true});
}
