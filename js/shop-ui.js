// Lo que se pinta de «Mi negocio». Igual que ui.js: recibe datos ya calculados
// y nunca usa innerHTML con lo que escribe la persona.
import { formatMoney, groupThousands } from './calc.js';
import { marginOf, totalsOf } from './shop-calc.js';
import { barChart } from './chart.js';
import { $, dayLabel, el, percent, plural, shortDay, signedMoney } from './ui.js';

/** Para buscar sin que importen mayúsculas ni tildes. */
export const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const kpi = ({ label, value, sub, tone = '' }) => el('article', { className: 'card' },
  el('h3', { className: 'card__label' }, label),
  el('p', { className: 'card__value', dataset: { tone } }, value),
  el('p', { className: 'card__sub' }, sub));

const kpis = (selector, list) => $(selector).replaceChildren(...list.map(kpi));
const empty = (text) => el('p', { className: 'empty' }, text);
const tone = (profit) => (profit < 0 ? 'bad' : '');
const sales = (n) => plural(n, 'venta', 'ventas');

/** Vuelve a pintar una lista sin que quien usa el teclado pierda el botón donde estaba. */
function repaint(box, nodes) {
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  box.replaceChildren(...nodes);
  if (focused) box.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

/** «Te cuesta $2.500 y lo vendes a $4.000: ganas $1.500 en cada una (38 %)». */
export function renderMargin(selector, cost, price, extra = '') {
  const box = $(selector);
  box.hidden = cost === null || !price;
  if (box.hidden) return;
  const { profit, ratio } = marginOf(cost, price);
  box.dataset.tone = profit < 0 ? 'bad' : 'good';
  box.replaceChildren(
    el('strong', {}, profit < 0 ? `Pierdes ${formatMoney(-profit)} en cada una` : `Ganas ${formatMoney(profit)} en cada una`),
    el('span', { className: 'margin__ratio' }, percent(ratio)),
    el('small', {}, `Te cuesta ${formatMoney(cost)} y la vendes a ${formatMoney(price)}.${extra && ` ${extra}`}`),
  );
}

// ── Vender ──

export function renderSellKpis(today, month) {
  kpis('#sell-kpis', [
    { label: 'Vendido hoy', value: formatMoney(today.total), sub: `${sales(today.count)} · ganaste ${signedMoney(today.profit)}` },
    { label: 'Este mes', value: formatMoney(month.total), sub: `${sales(month.count)} · ganaste ${signedMoney(month.profit)}` },
  ]);
}

/** Los productos para tocar. `inCart` dice cuántos van ya en la venta. */
export function renderTiles({ products, hidden, query, any }) {
  repaint($('#sell-products'), products.map(({ product, stock, inCart }) => el('button', {
    type: 'button',
    className: 'tile',
    dataset: { sell: product.id, key: product.id, tone: stock <= 0 ? 'out' : '' },
    'aria-label': `${product.name}, ${formatMoney(product.price)}, ${stock > 0 ? `hay ${stock}` : 'agotado'}${inCart ? `, llevas ${inCart}` : ''}`,
  },
  el('strong', {}, product.name),
  el('span', { className: 'tile__price' }, formatMoney(product.price)),
  el('small', {}, stock > 0 ? `Hay ${stock}` : 'Agotado'),
  inCart ? el('span', { className: 'tile__count' }, String(inCart)) : null)));
  const more = $('#sell-more');
  more.hidden = hidden === 0;
  more.textContent = `Ver ${hidden} más`;
  const none = $('#sell-none');
  none.hidden = products.length > 0;
  $('#sell-none-text').textContent = any ? `No hay ningún producto con «${query}».` : 'Todavía no tienes productos. Crea el primero y aquí lo tocas para venderlo.';
}

export function renderCart(lines) {
  $('#cart').replaceChildren(...(lines.length ? lines.map(({ product, qty, price, stock }) => el('div', { className: 'line', dataset: { line: product.id } },
    el('div', { className: 'line__top' }, el('strong', {}, product.name), el('span', { className: 'line__total' })),
    el('div', { className: 'stepper' },
      el('button', { type: 'button', dataset: { step: '-1' }, 'aria-label': `Uno menos de ${product.name}` }, '−'),
      el('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', maxLength: 6, value: String(qty), dataset: { qty: product.id }, 'aria-label': `Cantidad de ${product.name}, hay ${stock}` }),
      el('button', { type: 'button', dataset: { step: '1' }, 'aria-label': `Uno más de ${product.name}` }, '+')),
    el('label', { className: 'line__price' }, el('span', {}, 'c/u'),
      el('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', value: groupThousands(price), dataset: { price: product.id, money: '' }, 'aria-label': `Precio de cada ${product.name}` })),
    el('button', { type: 'button', className: 'row-delete line__remove', dataset: { drop: product.id }, 'aria-label': `Quitar ${product.name}` }, '✕'),
    el('small', { className: 'line__warn', hidden: true })))
    : [el('p', { className: 'hint' }, 'Toca un producto para agregarlo.')]));
  renderCartTotals(lines);
}

export function renderCartTotals(lines) {
  for (const { product, qty, price, cost, stock } of lines) {
    const row = $(`[data-line="${product.id}"]`);
    row.querySelector('.line__total').textContent = formatMoney(qty * price);
    const warn = row.querySelector('.line__warn');
    warn.hidden = price >= cost && qty < stock;
    warn.textContent = price < cost ? `Te costó ${formatMoney(cost)}: así pierdes.` : `Es todo lo que hay (${stock}).`;
    warn.dataset.tone = price < cost ? 'bad' : '';
  }
  const { total, profit, units } = totalsOf(lines);
  $('#sell-total').textContent = formatMoney(total);
  $('#sell-profit').textContent = lines.length ? `${plural(units, 'unidad', 'unidades')} · ${profit < 0 ? 'pierdes' : 'ganas'} ${formatMoney(Math.abs(profit))}` : 'Sin productos todavía';
  $('#sell-form button[type="submit"]').disabled = lines.length === 0;
}

/** Los clientes que se pueden escoger de un toque, y qué pasa con el nombre escrito. */
export function renderCustomerPicks(customers, typed, chosen) {
  $('#sell-customers').replaceChildren(...customers.map((c) => el('button', { type: 'button', className: 'chip', dataset: { pickCustomer: c.id } }, c.name)));
  const note = $('#sell-customer-note');
  note.hidden = !typed;
  note.textContent = chosen ? 'La venta queda en su historial.' : `«${typed}» es nuevo: se crea al guardar la venta.`;
}

/** Ventas agrupadas por día. Con `customers`, cada una dice a quién; sin él, van las de una sola persona. */
export function renderSales(selector, list, { products, customers = null, todayIso, none }) {
  const days = new Map();
  for (const sale of [...list].reverse()) {
    if (!days.has(sale.day)) days.set(sale.day, []);
    days.get(sale.day).push(sale);
  }
  const itemsText = (sale) => sale.items.map((i) => `${i.qty} × ${products.get(i.productId)?.name ?? 'Producto'}`).join(' · ');
  const groups = [...days].sort(([a], [b]) => b.localeCompare(a));
  $(selector).replaceChildren(...(groups.length ? groups.map(([day, daySales]) => el('section', { className: 'wday' },
    el('h4', { className: 'wday__head' },
      el('span', {}, day === todayIso ? 'Hoy' : dayLabel(day)),
      el('span', {}, formatMoney(totalsOf(daySales.flatMap((s) => s.items)).total))),
    ...daySales.map((sale) => {
      const { total, profit } = totalsOf(sale.items);
      const customer = customers?.get(sale.customerId);
      const detail = [customers ? itemsText(sale) : null, sale.note].filter(Boolean).join(' · ');
      return el('div', { className: 'wrow' },
        el('span', { className: 'wrow__what' },
          customer ? el('button', { type: 'button', className: 'link link--name', dataset: { customer: customer.id } }, customer.name)
            : el('strong', {}, customers ? 'Sin cliente' : itemsText(sale)),
          detail ? el('small', {}, detail) : null),
        el('span', { className: 'wrow__sums' },
          el('span', { className: 'wrow__money' }, formatMoney(total)),
          el('small', { dataset: { tone: tone(profit) } }, `${profit < 0 ? 'perdiste' : 'ganaste'} ${formatMoney(Math.abs(profit))}`)),
        el('button', { type: 'button', className: 'row-delete', dataset: { deleteSale: sale.id }, 'aria-label': `Borrar la venta de ${formatMoney(total)}` }, '✕'));
    }))) : [empty(none)]));
}

// ── Inventario ──

export function renderStockKpis({ value, units, selling, low }) {
  kpis('#stock-kpis', [
    { label: 'En inventario', value: formatMoney(value), sub: `${plural(units, 'unidad', 'unidades')}, a lo que te costó` },
    { label: 'Si lo vendes todo', value: formatMoney(selling), sub: `Ganas ${signedMoney(selling - value)}` },
    { label: 'Por acabarse', value: String(low), sub: low ? 'Míralos en «Se acaban»' : 'Nada por ahora', tone: low ? 'bad' : '' },
  ]);
}

const stockBadge = (stock, minStock) => el('span', { className: 'stock', dataset: { tone: stock <= 0 ? 'out' : stock <= minStock ? 'low' : '' } }, stock <= 0 ? 'Agotado' : `Hay ${stock}`);

/** Un renglón por producto: tabla en el computador, tarjeta en el celular. */
export function renderProducts(rows, message) {
  const head = ['Producto', 'Hay', 'Te cuesta', 'Lo vendes a', 'Ganas c/u', 'Margen', 'Vendidos'];
  $('#products').replaceChildren(
    el('thead', {}, el('tr', {}, ...head.map((name, i) => el('th', { scope: 'col', className: i > 1 ? 'num' : '' }, name)))),
    el('tbody', {}, ...rows.map(({ product, stock, cost, sold }) => {
      const { profit, ratio } = marginOf(cost ?? 0, product.price);
      const known = cost !== null;
      return el('tr', { dataset: { product: product.id } },
        el('th', { scope: 'row' },
          el('button', { type: 'button', className: 'link link--name', dataset: { product: product.id } }, product.name),
          el('small', { className: 'item__more' }, `${known ? `Cuesta ${formatMoney(cost)} · ` : ''}se vende a ${formatMoney(product.price)}`),
          el('small', { className: 'item__more' }, `${known ? `Margen ${percent(ratio)} · ` : ''}${plural(sold, 'vendido', 'vendidos')}`)),
        el('td', {}, stockBadge(stock, product.minStock)),
        el('td', { className: 'num' }, known ? formatMoney(cost) : '—'),
        el('td', { className: 'num' }, formatMoney(product.price)),
        el('td', { className: 'num', dataset: { tone: known ? tone(profit) : '' } }, known ? signedMoney(profit) : '—'),
        el('td', { className: 'num', dataset: { tone: known ? tone(profit) : '' } }, known ? percent(ratio) : '—'),
        el('td', { className: 'num' }, String(sold)));
    })));
  $('#products').hidden = rows.length === 0;
  $('#products-empty').hidden = rows.length > 0;
  $('#products-empty').textContent = message;
}

// ── Compras ──

export function renderBuyKpis({ month, units, count, value }) {
  kpis('#buy-kpis', [
    { label: 'Comprado este mes', value: formatMoney(month), sub: `${plural(units, 'unidad', 'unidades')} en ${plural(count, 'compra', 'compras')}` },
    { label: 'En inventario', value: formatMoney(value), sub: 'Lo que tienes, a lo que te costó' },
  ]);
}

export function renderProductPicks(products, typed, chosen) {
  $('#buy-products').replaceChildren(...products.map((p) => el('button', { type: 'button', className: 'chip', dataset: { pickProduct: p.id } }, p.name)));
  const note = $('#buy-product-note');
  note.hidden = !typed || Boolean(chosen);
  note.textContent = `«${typed}» es nuevo: se crea al guardar la compra.`;
}

/** Lo que ha entrado, por días: compras, con lo que se empezó y correcciones. */
export function renderEntries(entries, products, todayIso) {
  const days = new Map();
  for (const entry of [...entries].reverse()) {
    if (!days.has(entry.day)) days.set(entry.day, []);
    days.get(entry.day).push(entry);
  }
  const groups = [...days].sort(([a], [b]) => b.localeCompare(a));
  $('#entries').replaceChildren(...(groups.length ? groups.map(([day, list]) => el('section', { className: 'wday' },
    el('h4', { className: 'wday__head' }, el('span', {}, day === todayIso ? 'Hoy' : dayLabel(day)),
      el('span', {}, formatMoney(list.reduce((sum, e) => sum + e.qty * (e.cost ?? 0), 0)))),
    ...list.map((e) => {
      const product = products.get(e.productId);
      const what = e.kind === 'adjust' ? 'Corrección de cantidad' : e.kind === 'initial' ? 'Con lo que empezaste' : null;
      const detail = [what, e.cost === null ? null : `a ${formatMoney(e.cost)} c/u`, e.cost === null || !product ? null : `margen hoy ${percent(marginOf(e.cost, product.price).ratio)}`, e.note].filter(Boolean).join(' · ');
      return el('div', { className: 'wrow' },
        el('span', { className: 'wrow__what' }, el('strong', {}, `${e.kind === 'adjust' ? (e.qty > 0 ? `+${e.qty}` : `−${-e.qty}`) : `${e.qty} ×`} ${product?.name ?? 'Producto'}`), el('small', {}, detail)),
        el('span', { className: 'wrow__money' }, e.cost === null ? '' : formatMoney(e.qty * e.cost)),
        el('button', { type: 'button', className: 'row-delete', dataset: { deleteEntry: e.id }, 'aria-label': `Borrar ${e.qty} de ${product?.name ?? 'producto'}` }, '✕'));
    }))) : [empty('Cuando anotes la primera compra, aquí queda con su costo y su margen.')]));
}

// ── Clientes ──

export function renderCustomers(rows, message) {
  $('#customers').replaceChildren(...(rows.length ? rows.map(({ customer, count, total, last }) => el('button', { type: 'button', className: 'due due--open', dataset: { customer: customer.id } },
    el('span', { className: 'due__what' }, el('strong', {}, customer.name),
      el('small', {}, count ? `${plural(count, 'compra', 'compras')} · última ${shortDay(last).toLowerCase()}` : 'Todavía no te ha comprado')),
    el('span', { className: 'due__money' }, count ? formatMoney(total) : ''),
    el('span', { className: 'due__go', 'aria-hidden': 'true' }, '›'))) : [empty(message)]));
}

/** El celular como enlace de WhatsApp: diez dígitos de Colombia, o con su indicativo si trae «+». */
function whatsappOf(phone) {
  const digits = phone.replace(/\D/g, '');
  if (phone.trim().startsWith('+')) return digits;
  return /^3\d{9}$/.test(digits) ? `57${digits}` : null;
}

export function renderCustomer(customer, summary, favorites) {
  $('#customer-name').textContent = customer.name;
  const whatsapp = whatsappOf(customer.phone);
  $('#customer-contact').replaceChildren(...[
    whatsapp ? el('a', { href: `https://wa.me/${whatsapp}`, target: '_blank', rel: 'noopener noreferrer' }, `WhatsApp ${customer.phone}`) : customer.phone,
    customer.note,
    customer.archived ? 'Archivado' : '',
  ].filter(Boolean).flatMap((part, i) => (i ? [' · ', part] : [part])));
  kpis('#customer-kpis', [
    { label: 'Te ha comprado', value: formatMoney(summary.total), sub: `${plural(summary.count, 'compra', 'compras')} · ${plural(summary.units, 'unidad', 'unidades')}` },
    { label: 'Le has ganado', value: signedMoney(summary.profit), sub: summary.last ? `Última compra: ${shortDay(summary.last).toLowerCase()}` : 'Sin compras todavía', tone: tone(summary.profit) },
  ]);
  $('#customer-favorites-wrap').hidden = favorites.length === 0;
  renderRanking('#customer-favorites', favorites);
}

/** Lista con barra, de más a menos: [{ name, value, detail, share }]. */
export function renderRanking(selector, rows, none = '') {
  $(selector).replaceChildren(...(rows.length ? rows.map((r) => el('li', { className: 'cat' },
    r.customer ? el('button', { type: 'button', className: 'link link--name', dataset: { customer: r.customer } }, r.name) : el('span', { className: 'cat__name' }, r.name),
    el('span', { className: 'cat__money' }, el('strong', {}, r.value)),
    el('span', { className: 'bar', 'aria-hidden': 'true' }, el('span', { style: `width:${Math.max(r.share * 100, 1)}%` })),
    el('small', { className: 'cat__detail' }, r.detail))) : [el('li', { className: 'hint' }, none)]));
}

// ── Informes ──

const SERIES = [
  { key: 'total', name: 'Ventas', color: 'var(--chart-sales)' },
  { key: 'profit', name: 'Utilidad', color: 'var(--chart-profit)' },
];
const BY = { dia: 'Por día', semana: 'Por semana', mes: 'Por mes' };

/** «12 % más que en los mismos días del mes pasado». */
function compare(now, before, against) {
  if (before <= 0) return `Sin ventas ${against}`;
  const change = (now - before) / before;
  if (Math.abs(change) < 0.005) return `Igual que ${against}`;
  return `${Math.round(Math.abs(change) * 100)} % ${change > 0 ? 'más' : 'menos'} que ${against}`;
}

export function renderReport({ report, previous, against, title, groupings, by, names }) {
  $('#report-title').textContent = title;
  kpis('#report-kpis', [
    { label: 'Ventas', value: formatMoney(report.total), sub: compare(report.total, previous.total, against) },
    { label: 'Utilidad', value: signedMoney(report.profit), sub: previous.profit > 0 ? compare(report.profit, previous.profit, against) : 'Lo que queda al quitar el costo', tone: tone(report.profit) },
    { label: 'Margen', value: percent(report.margin), sub: 'De cada venta, lo que te queda' },
    { label: 'Unidades', value: report.units.toLocaleString('es-CO'), sub: `Vendidas en ${sales(report.count)}` },
  ]);

  $('#report-by').hidden = groupings.length < 2;
  $('#report-by').replaceChildren(...groupings.map((g) => el('button', { type: 'button', className: 'chip', dataset: { by: g }, 'aria-pressed': String(g === by) }, BY[g])));

  const chart = $('#report-chart');
  $('#report-none').hidden = report.count > 0;
  $('#report-body').hidden = report.count === 0;
  if (report.count === 0) return;
  barChart(chart, {
    buckets: report.buckets,
    series: SERIES,
    title: `Ventas y utilidad ${BY[by].toLowerCase()}, ${title}. Las cifras están en la tabla de abajo.`,
    detail: (b) => (b.count ? `${sales(b.count)} · ${plural(b.units, 'producto', 'productos')}` : 'Sin ventas'),
  });

  const row = (tag, name, b) => el('tr', {}, el('th', { scope: 'row' }, name),
    ...[formatMoney(b.total), signedMoney(b.profit), String(b.units)].map((text) => el('td', { className: `num ${tag}` }, text)));
  $('#report-table').replaceChildren(
    el('thead', {}, el('tr', {}, ...['Cuándo', 'Ventas', 'Utilidad', 'Vendidos'].map((n, i) => el('th', { scope: 'col', className: i ? 'num' : '' }, n)))),
    el('tbody', {}, ...report.buckets.filter((b) => b.count).map((b) => row('', b.name, b))),
    el('tfoot', {}, row('total', 'Total', report)));

  const top = report.products[0].units;
  renderRanking('#report-products', report.products.map((p) => ({
    name: names.product(p.id), value: plural(p.units, 'vendido', 'vendidos'), share: p.units / top, detail: `${formatMoney(p.total)} en ventas · utilidad ${signedMoney(p.profit)}`,
  })));
  const best = report.customers[0]?.total;
  renderRanking('#report-customers', report.customers.slice(0, 10).map((c) => ({
    customer: c.id, name: names.customer(c.id), value: formatMoney(c.total), share: c.total / best, detail: `${plural(c.count, 'compra', 'compras')} · utilidad ${signedMoney(c.profit)}`,
  })), 'Ninguna venta de este período tiene cliente.');
}
