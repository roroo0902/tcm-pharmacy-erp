import {formatStockDate} from './stock-date.mjs';
import {arrivalCell} from './arrival-fields.mjs';
import {checkBadges} from './overview-checks.mjs';
const columns = [
  ['code', '編號', 'overview-code'],
  ['drug', '藥品名稱', 'overview-name'],
  ['brand', '廠牌／類別', 'overview-brand'],
  ['price', '單價（元／瓶）', 'overview-price num'],
  ['bottles', '未拆封瓶數', 'overview-bottles num'],
  ['updated', '原表更新欄', 'overview-updated'],
  ['stockout', '缺藥標記', 'overview-stockout'],
  ['shortage', '缺藥率', 'overview-shortage num'],
  ['warning', '核對事項', 'overview-warning']
];

const priceFormat = new Intl.NumberFormat('zh-TW', {maximumFractionDigits: 2});

function renderRow(row, esc, stale) {
  const price = Number.isFinite(row.unitPriceCents)
    ? priceFormat.format(row.unitPriceCents / 100)
    : row.priceWarning ? esc(row.priceRaw) + '（待核對）' : '未填';
  const warning = checkBadges(row,esc);
  const values = [
    esc(row.code || '未填編號'),
    `<span class="overview-drug-icon" aria-hidden="true"></span><b>${esc(row.drug)}</b>`,
    esc([row.brand, row.category].filter(Boolean).join('／') || '—'),
    price,
    esc(row.stockRaw || '未填') + (Number.isFinite(row.bottles) ? ' 瓶' : ''),
    esc(formatStockDate(row.updated) || '未填'),
    arrivalCell(row,esc,'status'),
    arrivalCell(row,esc,'rate'),
    warning + (stale ? '<span class="pill out">舊資料・同步失敗</span>' : '')
  ];
  const cells = columns.map(([key, label, classes], index) => {
    const wrapper = key === 'drug' ? ' class="overview-drug"' : '';
    return `<td class="${classes}" data-label="${label}"><span${wrapper}>${values[index]}</span></td>`;
  });
  return `<tr data-category="${esc(row.category)}">${cells.join('')}</tr>`;
}

export function overviewTable(rows, {sortKey, sortDirection, errors, esc}) {
  const headings = columns.map(([key, label, classes]) => {
    const active = sortKey === key;
    const arrow = active ? (sortDirection === 'asc' ? '↑' : '↓') : '↕';
    const order = active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" class="${classes}" aria-sort="${order}"><button type="button" class="sort-heading" data-sort="${key}" aria-label="依${label}排序">${label} ${arrow}</button></th>`;
  });
  const options = columns.flatMap(([key, label]) => ['asc', 'desc'].map(direction => {
    const selected = sortKey === key && sortDirection === direction ? ' selected' : '';
    return `<option value="${key}:${direction}"${selected}>${label}（${direction === 'asc' ? '升冪' : '降冪'}）</option>`;
  }));
  return `<label class="overview-sort-mobile">排序<select data-overview-sort>${options.join('')}</select></label>
    <div class="tablewrap"><table class="overview-grid" aria-labelledby="cloud-detail-title">
      <thead><tr>${headings.join('')}</tr></thead>
      <tbody>${rows.map(row => renderRow(row, esc, errors.has('catalog') || errors.has(row.gid))).join('')}</tbody>
    </table></div>`;
}
