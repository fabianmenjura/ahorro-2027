// Lo que se pinta. Recibe datos ya calculados y devuelve o llena elementos.
// Nunca usa innerHTML con lo que escribe la persona: todo va por textContent.
import {
  BILL_KINDS, EARN_CATEGORIES, MONTH_NAMES, SOON_DAYS, SPEND_CATEGORIES, WEEKDAY_NAMES, entryOf, formatMoney, groupThousands, summarizeMonth, summarizeQuarter,
} from './calc.js';

const rateText = (rate) => rate.toLocaleString('es-CO', { maximumFractionDigits: 3 });
export const monthLabel = (iso) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const dayLabel = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()].slice(0, 3).toLowerCase()} ${iso.slice(0, 4)}`;
};

export const $ = (selector) => document.querySelector(selector);

/** Crea un elemento: el('td', { className: 'num' }, 'texto', otroNodo). */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

export function setText(selector, text) {
  $(selector).textContent = text;
}

export const percent = (ratio) => `${(ratio * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;

/** Los cuatro indicadores de arriba. `account` es lo que rinde la plata ya ahorrada. */
export function renderKpis(summary, account) {
  setText('#k-saved', formatMoney(summary.saved));
  setText('#k-progress', percent(summary.progress));
  setText('#k-remaining', formatMoney(summary.remaining));
  $('#k-bar').style.width = `${summary.progress * 100}%`;

  setText('#k-done', summary.doneDays);
  setText('#k-streak', `${summary.streak} ${summary.streak === 1 ? 'día' : 'días'}`);

  setText('#k-account', formatMoney(account.saved + account.earned));
  setText('#k-earned', `+${formatMoney(account.earned)}`);
  setText('#k-monthly', `+${formatMoney(account.monthly)}`);
  setText('#k-year-end', `${formatMoney(account.yearEnd)} (+${formatMoney(account.yearEndInterest)})`);
}

/** La tarjeta del TAXI: lo que lleva ese ahorro contra su propia meta. */
export function renderTaxi(summary) {
  setText('#t-saved', formatMoney(summary.saved));
  setText('#t-goal', formatMoney(summary.goal));
  setText('#t-progress', percent(summary.progress));
  setText('#t-remaining', formatMoney(summary.remaining));
  setText('#t-done', summary.doneDays);
  $('#t-bar').style.width = `${summary.progress * 100}%`;
}

export function renderMonthTabs(activeMonth) {
  $('#months').replaceChildren(...MONTH_NAMES.map((name, month) => el('a', {
    href: `?mes=${month + 1}`,
    className: 'months__tab',
    dataset: { month: String(month) },
    'aria-current': month === activeMonth ? 'page' : 'false',
  }, name.slice(0, 3))));
}

export function renderMonthHead(days, entries, month) {
  const s = summarizeMonth(days, entries, month);
  setText('#month-title', `${MONTH_NAMES[month]} 2027`);
  setText('#month-sub', `Ahorrado ${formatMoney(s.saved)} de ${formatMoney(s.planned)} · ${s.done} de ${s.count} días listos`);
}

/** Un renglón de la tabla. Los campos llevan el día en data-iso para los eventos. */
export function dayRow(day, entry, todayIso) {
  const label = `${WEEKDAY_NAMES[day.weekday]} ${day.dayOfMonth}`;
  return el('tr', {
    dataset: { iso: day.iso },
    className: [entry.done && 'is-done', day.strong && 'is-strong', day.iso === todayIso && 'is-today'].filter(Boolean).join(' '),
  },
  el('th', { scope: 'row' },
    el('span', { className: 'day__name' }, label, day.strong ? el('span', { className: 'star', title: 'Día fuerte' }, ' ★') : null),
    day.iso === todayIso ? el('span', { className: 'day__today' }, 'Hoy') : null,
    el('span', { className: 'day__quota' }, `Cuota ${formatMoney(day.quota)}`)),
  el('td', { className: 'num col-quota' }, formatMoney(day.quota)),
  el('td', { className: 'num col-wide muted' }, formatMoney(day.plannedCum)),
  el('td', { className: 'num' }, el('input', {
    className: 'money',
    type: 'text',
    inputMode: 'numeric',
    autocomplete: 'off',
    value: entry.amount ? entry.amount.toLocaleString('es-CO') : '',
    placeholder: day.quota.toLocaleString('es-CO'),
    'aria-label': `Ahorro del ${label}`,
    dataset: { iso: day.iso, field: 'amount' },
  })),
  el('td', { className: 'num col-mid muted', dataset: { cum: day.iso } }),
  el('td', { className: 'col-wide' }, el('input', {
    className: 'note',
    type: 'text',
    maxLength: 200,
    value: entry.note,
    'aria-label': `Nota del ${label}`,
    dataset: { iso: day.iso, field: 'note' },
  })),
  el('td', { className: 'center' }, el('label', { className: 'check' },
    el('input', {
      type: 'checkbox',
      checked: entry.done,
      'aria-label': `${label} listo`,
      dataset: { iso: day.iso, field: 'done' },
    }),
    el('span', { className: 'check__box', 'aria-hidden': 'true' }))));
}

/** Pone el «Llevo» (acumulado real) en los renglones visibles. */
export function renderCumulative(days, entries) {
  let total = 0;
  const byIso = new Map();
  for (const day of days) {
    total += entryOf(entries, day.iso).amount;
    byIso.set(day.iso, total);
  }
  for (const cell of document.querySelectorAll('[data-cum]')) {
    cell.textContent = formatMoney(byIso.get(cell.dataset.cum));
  }
}

export function renderQuarters(days, entries) {
  $('#quarters').replaceChildren(...[1, 2, 3, 4].map((q) => {
    const s = summarizeQuarter(days, entries, q);
    const ratio = s.planned ? Math.min(s.saved / s.planned, 1) : 0;
    return el('article', { className: 'card' },
      el('h3', { className: 'card__label' }, `Trimestre ${q}`),
      el('p', { className: 'card__value' }, formatMoney(s.saved)),
      el('div', { className: 'bar', 'aria-hidden': 'true' }, el('span', { style: `width:${ratio * 100}%` })),
      el('p', { className: 'card__sub' }, `de ${formatMoney(s.planned)} · ${s.done} de ${s.count} días listos`));
  }));

  const months = MONTH_NAMES.map((name, m) => ({ name, ...summarizeMonth(days, entries, m) }));
  const top = Math.max(...months.map((m) => Math.max(m.planned, m.saved)));
  $('#month-bars').replaceChildren(...months.map((m) => el('div', {
    className: 'mbar',
    title: `${m.name}: ${formatMoney(m.saved)} de ${formatMoney(m.planned)}`,
  },
  el('div', { className: 'mbar__track' },
    el('span', { className: 'mbar__plan', style: `height:${(m.planned / top) * 100}%` }),
    el('span', { className: 'mbar__real', style: `height:${(m.saved / top) * 100}%` })),
  el('span', { className: 'mbar__label' }, m.name.slice(0, 3)))));
}

/**
 * El panel de cajitas: una tarjeta por cajita, el selector del formulario,
 * los intereses mes a mes y los movimientos.
 */
export function renderBoxes(summary, movements) {
  const { perBox, months, total } = summary;
  const current = months.find((m) => m.status === 'current');

  $('#boxes-sub').textContent = perBox.length
    ? `Hoy hay ${formatMoney(total.balance)} en tus cajitas: metiste ${formatMoney(total.deposited)} `
      + `y te han dado ${formatMoney(total.earned)}.`
      + (current ? ` Este mes vas en ${formatMoney(current.soFar)} y cerraría en ≈ ${formatMoney(current.total)}.` : '')
    : 'Crea tu primera cajita (por ejemplo, la de Nu con su tasa E.A.) y anota cada vez que le metes plata.';

  $('#boxes-list').replaceChildren(...perBox.map((box) => el('article', { className: 'box', dataset: { box: box.id } },
    el('div', { className: 'box__top' },
      el('span', { className: 'box__name' }, box.name),
      el('button', { type: 'button', className: 'box__delete', dataset: { deleteBox: box.id }, 'aria-label': `Borrar ${box.name}` }, 'Borrar')),
    el('p', { className: 'box__value' }, formatMoney(box.balance)),
    el('p', { className: 'card__sub' }, 'Metiste ', el('strong', {}, formatMoney(box.deposited)),
      ' · te ha dado ', el('strong', {}, `+${formatMoney(box.earned)}`)),
    el('label', { className: 'box__rate' }, 'Tasa',
      el('input', {
        type: 'text', inputMode: 'decimal', value: rateText(box.rate),
        dataset: { rateBox: box.id }, 'aria-label': `Tasa de ${box.name} en % E.A.`,
      }), '% E.A.'))));

  const select = $('#move-box');
  const chosen = select.value;
  select.replaceChildren(...perBox.map((b) => el('option', { value: b.id }, b.name)));
  if (perBox.some((b) => b.id === chosen)) select.value = chosen;
  $('#move-form').hidden = perBox.length === 0;

  const table = $('#box-months');
  $('#box-months-empty').hidden = months.length > 0;
  table.hidden = months.length === 0;
  const multi = perBox.length > 1;
  table.replaceChildren(
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col' }, 'Mes'),
      ...(multi ? perBox.map((b) => el('th', { scope: 'col', className: 'num' }, b.name)) : []),
      el('th', { scope: 'col', className: 'num' }, multi ? 'Total' : 'Intereses'))),
    el('tbody', {}, ...months.map((m) => el('tr', { className: m.status === 'past' ? '' : `is-${m.status}` },
      el('th', { scope: 'row' }, monthLabel(m.iso),
        m.status === 'current' ? el('span', { className: 'tag' }, `en curso · va ${formatMoney(m.soFar)}`) : null,
        m.status === 'future' ? el('span', { className: 'tag' }, 'estimado') : null),
      ...(multi ? m.cells.map((c) => el('td', { className: 'num' }, formatMoney(c))) : []),
      el('td', { className: 'num total' }, formatMoney(m.total))))),
  );

  const names = new Map(perBox.map((b) => [b.id, b.name]));
  const moves = [...movements].reverse();
  $('#box-moves-empty').hidden = moves.length > 0;
  $('#box-moves').hidden = moves.length === 0;
  $('#box-moves').replaceChildren(
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col' }, 'Fecha'),
      el('th', { scope: 'col' }, 'Cajita'),
      el('th', { scope: 'col', className: 'num' }, 'Monto'),
      el('th', { scope: 'col', className: 'col-wide' }, 'Nota'),
      el('th', { scope: 'col' }, el('span', { className: 'sr-only' }, 'Borrar')))),
    el('tbody', {}, ...moves.map((m) => el('tr', {},
      el('th', { scope: 'row' }, dayLabel(m.day)),
      el('td', {}, names.get(m.boxId) ?? ''),
      el('td', { className: `num${m.amount < 0 ? ' out' : ''}` }, (m.amount > 0 ? '+' : '−') + formatMoney(Math.abs(m.amount))),
      el('td', { className: 'col-wide' }, m.note),
      el('td', { className: 'center' }, el('button', {
        type: 'button', className: 'row-delete', dataset: { deleteMove: m.id }, 'aria-label': 'Borrar movimiento',
      }, '✕'))))),
  );
}

/** La tarjeta de La Perla y, si está abierto, su mes a mes. */
export function renderIncome(summary, incomes, open) {
  const signed = (n) => (n < 0 ? `− ${formatMoney(-n)}` : formatMoney(n));
  setText('#p-total', signed(summary.total.net));
  $('#p-total').dataset.tone = summary.total.net < 0 ? 'bad' : '';
  setText('#p-in', formatMoney(summary.total.in));
  setText('#p-out', formatMoney(summary.total.out));
  setText('#p-this', signed(summary.thisMonth.net));
  setText('#p-last', signed(summary.lastMonth.net));
  setText('#p-average', summary.average
    ? `Neto promedio por mes: ${signed(summary.average)}`
    : 'Aparte del ahorro: lo que entra y sale del negocio.');
  if (!open) return;

  const { months } = summary;
  $('#income-empty').hidden = months.length > 0;
  $('#income-months').hidden = months.length === 0;
  $('#income-list').hidden = months.length === 0;
  $('#income-months').replaceChildren(
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col' }, 'Mes'),
      el('th', { scope: 'col', className: 'num' }, 'Entró'),
      el('th', { scope: 'col', className: 'num' }, 'Salió'),
      el('th', { scope: 'col', className: 'num' }, 'Neto'))),
    el('tbody', {}, ...months.map((m) => monthRow(monthLabel(m.iso), m, signed))),
    el('tfoot', {}, monthRow('Total', summary.total, signed, 'is-current')),
  );

  $('#income-list').replaceChildren(
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col' }, 'Fecha'),
      el('th', { scope: 'col', className: 'num' }, 'Monto'),
      el('th', { scope: 'col', className: 'col-wide' }, 'Nota'),
      el('th', { scope: 'col' }, el('span', { className: 'sr-only' }, 'Borrar')))),
    el('tbody', {}, ...[...incomes].reverse().map((i) => el('tr', {},
      el('th', { scope: 'row' }, dayLabel(i.day)),
      el('td', { className: `num ${i.amount < 0 ? 'is-out' : 'is-in'}` }, i.amount < 0 ? `− ${formatMoney(-i.amount)}` : `+ ${formatMoney(i.amount)}`),
      el('td', { className: 'col-wide' }, i.note),
      el('td', { className: 'center' }, el('button', {
        type: 'button', className: 'row-delete', dataset: { deleteIncome: i.id }, 'aria-label': 'Borrar',
      }, '✕'))))),
  );
}

function monthRow(label, m, signed, className = '') {
  return el('tr', { className },
    el('th', { scope: 'row' }, label),
    el('td', { className: 'num is-in' }, m.in ? formatMoney(m.in) : '—'),
    el('td', { className: 'num is-out' }, m.out ? formatMoney(m.out) : '—'),
    el('td', { className: `num total ${m.net < 0 ? 'is-out' : ''}` }, signed(m.net)));
}

let toastTimer;
/** Aviso breve abajo. kind: 'ok' | 'error'. */
export function toast(message, kind = 'ok') {
  const box = $('#toast');
  box.textContent = message;
  box.dataset.kind = kind;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, kind === 'error' ? 6000 : 2000);
}

// ── Gastos ──

/** Los botones de «¿En qué?» cambian según si se gastó o entró. */
export function renderWalletCategories(kind) {
  const names = kind === 'in' ? EARN_CATEGORIES : SPEND_CATEGORIES;
  setText('#wallet-ask', kind === 'in' ? '¿De qué?' : '¿En qué?');
  $('#wallet-categories').replaceChildren(...names.map((name, i) => el('label', { className: 'pick' },
    el('input', { type: 'radio', name: 'category', value: name, checked: i === 0 }),
    el('span', {}, name))));
}

export function renderWallet(summary, monthIso, todayIso) {
  const signed = (n) => (n < 0 ? `− ${formatMoney(-n)}` : formatMoney(n));
  const { month, today } = summary;
  setText('#w-label', monthIso.slice(0, 7) === todayIso.slice(0, 7) ? 'Te queda este mes' : `Quedó en ${monthLabel(monthIso).toLowerCase()}`);
  setText('#w-net', signed(month.net));
  $('#w-net').dataset.tone = month.net < 0 ? 'bad' : '';
  setText('#w-in', formatMoney(month.in));
  setText('#w-out', formatMoney(month.out));
  setText('#w-today-out', formatMoney(today.out));
  setText('#w-today-in', formatMoney(today.in));
  setText('#wallet-month', monthLabel(monthIso));

  $('#wallet-where').hidden = summary.categories.length === 0;
  $('#wallet-cats').replaceChildren(...summary.categories.map((c) => el('li', { className: 'cat' },
    el('span', { className: 'cat__name' }, c.name),
    el('span', { className: 'cat__money' }, `${formatMoney(c.total)} · ${Math.round(c.share * 100)} %`),
    el('span', { className: 'bar', 'aria-hidden': 'true' }, el('span', { style: `width:${c.share * 100}%` })))));

  $('#wallet-empty').hidden = summary.days.length > 0;
  $('#wallet-days').replaceChildren(...summary.days.map((d) => el('section', { className: 'wday' },
    el('h4', { className: 'wday__head' },
      el('span', {}, d.iso === todayIso ? 'Hoy' : dayLabel(d.iso)),
      el('span', {}, signed(d.net))),
    ...d.items.map((i) => el('div', { className: 'wrow' },
      el('span', { className: 'wrow__what' }, el('strong', {}, i.category), i.note ? el('small', {}, i.note) : null),
      el('span', { className: `wrow__money ${i.amount < 0 ? 'is-out' : 'is-in'}` }, `${i.amount < 0 ? '−' : '+'} ${formatMoney(Math.abs(i.amount))}`),
      el('button', { type: 'button', className: 'row-delete', dataset: { deleteWallet: i.id }, 'aria-label': `Borrar ${i.category}` }, '✕'))))));
}

/** Las cifras del menú: `{ dias: 28000, inventario: '2 por acabarse' }`, una por sección. */
export function renderMenuFigures(figures) {
  for (const [view, value] of Object.entries(figures)) setText(`[data-figure="${view}"]`, typeof value === 'number' ? signedMoney(value) : value);
}

// ── Pagos e Inicio ──

export const signedMoney = (n) => (n < 0 ? `− ${formatMoney(-n)}` : formatMoney(n));
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** «Venció hace 3 días», «Vence hoy», «Vence mañana», «Vence en 5 días». */
function whenText(days, verb = ['Venció', 'Vence']) {
  if (days < 0) return days === -1 ? `${verb[0]} ayer` : `${verb[0]} hace ${-days} días`;
  if (days === 0) return `${verb[1]} hoy`;
  return days === 1 ? `${verb[1]} mañana` : `${verb[1]} en ${days} días`;
}

/** «Vie 1 ene»: en los avisos el año sobra, y en el celular no cabe. */
export const shortDay = (iso) => dayLabel(iso).slice(0, -5);
const toneOf = (days) => (days < 0 ? 'late' : days <= SOON_DAYS ? 'soon' : 'later');

function dueRow({ tone, title, detail, amount, action }) {
  return el('div', { className: 'due', dataset: { tone } },
    el('span', { className: 'due__what' }, el('strong', {}, title), el('small', {}, detail)),
    el('span', { className: 'due__money' }, formatMoney(amount)),
    action);
}

function billRow({ bill, due, days, number, amount }) {
  const step = bill.monthly && bill.total ? ` · cuota ${number} de ${bill.total}` : '';
  const partial = bill.owed && amount < bill.amount ? ` · eran ${formatMoney(bill.amount)}` : '';
  return dueRow({
    tone: bill.owed ? 'owed' : toneOf(days),
    title: bill.owed ? `${bill.name} te debe` : bill.name,
    detail: `${bill.owed ? whenText(days, ['Debía pagarte', 'Te paga']) : whenText(days)} · ${shortDay(due)}${step}${partial}`,
    amount,
    action: el('button', { type: 'button', className: 'btn btn--plain', dataset: { payBill: bill.id, payDue: due }, 'aria-label': `${bill.owed ? 'Cobrar a' : 'Pagar'} ${bill.name}` }, bill.owed ? 'Cobrar' : 'Pagar'),
  });
}

export function renderBillKinds() {
  $('#bill-kinds').replaceChildren(...BILL_KINDS.map((name, i) => el('label', { className: 'pick' },
    el('input', { type: 'radio', name: 'kind', value: name, checked: i === 0 }),
    el('span', {}, name))));
}

/** El formulario pregunta distinto según de qué lado va la deuda. */
export function renderBillSide(owed) {
  setText('#bill-name-ask', owed ? '¿Quién te debe?' : '¿Qué es?');
  $('#bill-form').elements.namedItem('name').placeholder = owed ? 'Carlos, la vecina…' : 'Luz, arriendo, cuota de la moto…';
  setText('#bill-due-ask', owed ? '¿Cuándo te paga?' : 'Vence el');
  $('#bill-kind-field').hidden = owed;
}

/** Las tarjetas de pagos y el aviso de la cabecera, que se ven también en Inicio. */
export function renderBillKpis({ late, soon, next30, paidThisMonth, owed }) {
  setText('#b-owed', formatMoney(owed.total));
  setText('#b-owed-sub', !owed.count ? 'Nadie te debe.'
    : `${plural(owed.count, 'deuda', 'deudas')}${owed.late.count ? ` · atrasado: ${formatMoney(owed.late.total)}` : ''}`);
  setText('#b-due', formatMoney(next30.total));
  setText('#b-due-sub', next30.count
    ? `${plural(next30.count, 'pago', 'pagos')} · esta semana: ${formatMoney(soon.total)}`
    : 'Nada por vencer.');
  setText('#b-late', formatMoney(late.total));
  setText('#b-late-sub', late.count ? `${plural(late.count, 'pago atrasado', 'pagos atrasados')}` : 'Estás al día.');
  $('#b-late').dataset.tone = late.count ? 'bad' : '';
  setText('#b-paid', formatMoney(paidThisMonth.total));
  setText('#b-paid-sub', plural(paidThisMonth.count, 'pago', 'pagos'));
  setText('#top-alert-count', late.count + soon.count);
  $('#top-alert').hidden = late.count + soon.count === 0;
  $('#top-alert').dataset.tone = late.count ? 'late' : 'soon';
}

export function renderBills(summary, bills, payments) {
  $('#bills-pending').replaceChildren(...(summary.pending.length
    ? summary.pending.map(billRow)
    : [el('p', { className: 'empty' }, 'No tienes nada por pagar.')]));
  $('#bills-owed').replaceChildren(...(summary.owed.pending.length
    ? summary.owed.pending.map(billRow)
    : [el('p', { className: 'empty' }, 'Nadie te debe plata.')]));

  $('#bills-all-wrap').hidden = bills.length === 0;
  $('#bills-all').replaceChildren(...bills.map((bill) => {
    const paid = new Set(payments.filter((p) => p.billId === bill.id).map((p) => p.due)).size;
    const rhythm = !bill.monthly ? `Una vez, ${dayLabel(bill.due)}`
      : `Cada mes, el ${Number(bill.due.slice(8))}${bill.total ? ` · ${paid} de ${bill.total} pagadas` : ''}`;
    return el('div', { className: 'due' },
      el('span', { className: 'due__what' }, el('strong', {}, bill.name), el('small', {}, `${bill.owed ? 'Me deben' : bill.kind} · ${rhythm}`)),
      el('input', { type: 'text', inputMode: 'numeric', className: 'money due__amount', value: groupThousands(bill.amount), dataset: { money: '', billAmount: bill.id }, 'aria-label': `Valor de ${bill.name}` }),
      el('button', { type: 'button', className: 'row-delete', dataset: { deleteBill: bill.id }, 'aria-label': `Borrar ${bill.name}` }, '✕'));
  }));

  const last = payments.slice(-8).reverse();
  const names = new Map(bills.map((b) => [b.id, b.name]));
  const owed = new Set(bills.filter((b) => b.owed).map((b) => b.id));
  $('#bills-paid-wrap').hidden = last.length === 0;
  $('#bills-paid').replaceChildren(...last.map((p) => dueRow({
    tone: 'paid',
    title: names.get(p.billId),
    detail: `${owed.has(p.billId) ? 'Te pagó' : 'Pagado'} el ${shortDay(p.day)}`,
    amount: p.amount,
    action: el('button', { type: 'button', className: 'btn btn--plain', dataset: { undoPayment: p.id }, 'aria-label': `Deshacer el pago de ${names.get(p.billId)}` }, 'Deshacer'),
  })));
}

/** Los avisos de Inicio: pagos vencidos y de esta semana, y las cuotas de los dos ahorros. */
export function renderReminders(summary, savings) {
  const goTo = (view, name) => el('button', { type: 'button', className: 'btn btn--plain', dataset: { go: view }, 'aria-label': `Abrir ${name}` }, 'Abrir');
  const rows = [
    ...summary.pending.filter((p) => p.days < 0).map(billRow),
    ...savings.filter((s) => s.late.count).map((s) => dueRow({
      tone: 'late', title: `Ahorro ${s.name}`, detail: `${plural(s.late.count, 'día', 'días')} sin marcar`, amount: s.late.total, action: goTo(s.view, s.name),
    })),
    ...summary.owed.pending.filter((p) => p.days < 0).map(billRow),
    ...savings.filter((s) => s.next).map((s) => dueRow({
      tone: 'soon', title: `Cuota ${s.name}`, detail: s.next.days ? `${whenText(s.next.days, ['', 'Empieza'])} · ${shortDay(s.next.iso)}` : 'La de hoy', amount: s.next.amount, action: goTo(s.view, s.name),
    })),
    ...summary.pending.filter((p) => p.days >= 0 && p.days <= SOON_DAYS).map(billRow),
    ...summary.owed.pending.filter((p) => p.days >= 0 && p.days <= SOON_DAYS).map(billRow),
  ];
  $('#reminders').replaceChildren(...(rows.length ? rows : [el('p', { className: 'empty' }, 'Estás al día: nada vencido ni por vencer esta semana.')]));
}

/** `message` en vez de los recordatorios y la lista: cargando, o que no se pudo. */
export function renderBillsMessage(message) {
  for (const box of ['#reminders', '#bills-pending', '#bills-owed']) $(box).replaceChildren(el('p', { className: 'empty' }, message));
}

/** Las cifras de Inicio que no son de pagos, y «Cómo vas»: una línea por sección. */
export function renderHome({ month, dias, taxi, boxes, perla, shop }) {
  setText('#h-left', signedMoney(month.net));
  $('#h-left').dataset.tone = month.net < 0 ? 'bad' : '';
  setText('#h-in', formatMoney(month.in));
  setText('#h-out', formatMoney(month.out));
  setText('#h-saved', formatMoney(dias.saved + taxi.saved));
  setText('#h-saved-sub', `Días ${formatMoney(dias.saved)} · TAXI ${formatMoney(taxi.saved)}`);

  const pace = (s) => (s.variance < 0 ? `vas ${formatMoney(-s.variance)} por debajo del plan`
    : s.variance > 0 ? `vas ${formatMoney(s.variance)} por encima del plan` : 'vas al día con el plan');
  const goal = (view, name, value, detail, progress) => el('a', { href: `?vista=${view}`, className: 'goal', dataset: { go: view } },
    el('span', { className: 'goal__name' }, name),
    el('span', { className: 'goal__value' }, value),
    progress === undefined ? null : el('span', { className: 'bar', 'aria-hidden': 'true' }, el('span', { style: `width:${progress * 100}%` })),
    el('small', {}, detail));
  $('#goals').replaceChildren(
    shop ? goal('vender', 'Mi negocio', formatMoney(shop.total), `Vendido este mes · ganaste ${signedMoney(shop.profit)}${shop.low ? ` · ${plural(shop.low, 'producto', 'productos')} por acabarse` : ''}`) : '',
    goal('dias', 'Días', `${percent(dias.progress)}`, `${formatMoney(dias.saved)} de ${formatMoney(dias.goal)} · ${pace(dias)}`, dias.progress),
    goal('taxi', 'TAXI', `${percent(taxi.progress)}`, `${formatMoney(taxi.saved)} de ${formatMoney(taxi.goal)} · ${pace(taxi)}`, taxi.progress),
    goal('cajitas', 'Cajitas', formatMoney(boxes.balance), `Te han dado ${formatMoney(boxes.earned)} de intereses`),
    goal('perla', 'La Perla', signedMoney(perla.net), 'Neto de este mes'),
  );
}
