import {orderDateKey} from './order-sort.mjs';

// Display only. Keep the source text for sorting, exports and reconciliation.
export function formatStockDate(value) {
  const text = String(value ?? '').trim();
  // A leap year allows a yearless 2/29 without assuming the current year.
  const key = orderDateKey(text, 2000);
  if (key === null) return text;
  return new Date(key).toISOString().slice(5, 10).replace('-', '/');
}
