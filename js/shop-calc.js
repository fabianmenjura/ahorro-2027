// Los cálculos de «Mi negocio»: existencias, costo, utilidad e informes.
// Funciones puras, como las de calc.js. La plata va en pesos enteros.
import { MONTH_NAMES, WEEKDAY_NAMES, addMonths, daysBetween, isoOf, monthEndIso } from './calc.js';

export const LOW_STOCK = 3; // «quedan pocos» si el producto no dice otra cosa
export const MAX_QTY = 100_000; // el mismo tope que pone la base
const DAY_MS = 86_400_000;

export const addDays = (iso, n) => isoOf(new Date(Date.parse(iso) + n * DAY_MS));

/** "12" → 12. Null si no es un entero de 1 (o de `min`) al tope. */
export function parseQty(text, min = 1) {
  const clean = String(text ?? '').trim().replace(/\./g, '');
  if (!/^\d+$/.test(clean)) return null;
  const value = Number(clean);
  return value >= min && value <= MAX_QTY ? value : null;
}

/** Lo que se gana en una unidad y qué parte del precio de venta es (el margen). */
export function marginOf(cost, price) {
  return { profit: price - cost, ratio: price ? (price - cost) / price : 0 };
}

/** items: [{ qty, price, cost }] → lo vendido, lo ganado y cuántas unidades. */
export function totalsOf(items) {
  const total = { total: 0, profit: 0, units: 0 };
  for (const { qty, price, cost } of items) {
    total.total += qty * price;
    total.profit += qty * (price - cost);
    total.units += qty;
  }
  return total;
}

/**
 * Lo que hay de cada producto. Nada de esto se guarda: sale de repasar, en
 * orden de fecha, lo que entró (`entries`: con lo que se empezó, compras, y
 * correcciones que suman o restan) y lo que se vendió. Así borrar una venta devuelve el producto solo.
 *
 * El costo es el promedio de lo que hay: 10 a $1.000 y otros 10 a $2.000
 * cuestan $1.500 cada uno. Al vender se copia en la venta y ya no cambia.
 * `cost` es null si nunca se ha comprado.
 */
export function summarizeStock(products, entries, sales) {
  const stock = new Map(products.map((p) => [p.id, { stock: 0, cost: null, sold: 0, revenue: 0, profit: 0 }]));
  const moves = [
    ...entries.map((e) => ({ day: e.day, entry: e })), // el mismo día, primero lo que entró
    ...sales.flatMap((s) => s.items.map((item) => ({ day: s.day, item }))),
  ].sort((a, b) => a.day.localeCompare(b.day));

  for (const { entry, item } of moves) {
    const p = stock.get((entry ?? item).productId);
    if (!p) continue;
    if (item) {
      p.stock -= item.qty;
      p.sold += item.qty;
      p.revenue += item.qty * item.price;
      p.profit += item.qty * (item.price - item.cost);
    } else {
      if (entry.cost !== null) { // una corrección solo cambia la cantidad
        const had = Math.max(p.stock, 0);
        p.cost = p.cost === null ? entry.cost : (had * p.cost + entry.qty * entry.cost) / (had + entry.qty);
      }
      p.stock += entry.qty;
    }
  }
  for (const p of stock.values()) {
    if (p.cost !== null) p.cost = Math.round(p.cost);
    p.value = Math.max(p.stock, 0) * (p.cost ?? 0);
  }
  return stock;
}

/** Lo que ha comprado cada cliente: Map(id → { count, total, profit, units, last }). */
export function summarizeCustomers(sales) {
  const customers = new Map();
  for (const sale of sales) {
    if (!sale.customerId) continue;
    const c = customers.get(sale.customerId) ?? { count: 0, total: 0, profit: 0, units: 0, last: '' };
    const { total, profit, units } = totalsOf(sale.items);
    c.count += 1;
    c.total += total;
    c.profit += profit;
    c.units += units;
    if (sale.day > c.last) c.last = sale.day;
    customers.set(sale.customerId, c);
  }
  return customers;
}

// ── Informes: el período que se mira y cómo se parte en barras ──

/** El lunes de la semana de esa fecha. */
export function weekStart(iso) {
  const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, -((weekday + 6) % 7));
}

/** El período completo donde cae `iso`. mode: 'semana' (lunes a domingo) | 'mes' | 'ano'. */
export function periodOf(mode, iso) {
  if (mode === 'semana') return { from: weekStart(iso), to: addDays(weekStart(iso), 6) };
  if (mode === 'mes') return { from: `${iso.slice(0, 7)}-01`, to: monthEndIso(iso) };
  return { from: `${iso.slice(0, 4)}-01-01`, to: `${iso.slice(0, 4)}-12-31` };
}

/** Una fecha del período de al lado: `step` semanas, meses o años más allá. */
export function shiftPeriod(mode, iso, step) {
  if (mode === 'semana') return addDays(iso, 7 * step);
  return addMonths(`${iso.slice(0, 7)}-01`, mode === 'mes' ? step : 12 * step);
}

/**
 * Contra qué se compara: el período anterior. Si el de ahora va por la mitad,
 * solo hasta el mismo punto: 10 días de este mes contra 10 del pasado.
 */
export function previousPeriod(mode, { from, to }, todayIso) {
  const length = daysBetween(from, to) + 1;
  const previous = mode === 'rango'
    ? { from: addDays(from, -length), to: addDays(from, -1) }
    : periodOf(mode, addDays(from, -1));
  if (todayIso < from || todayIso >= to) return { ...previous, partial: false };
  const cut = addDays(previous.from, daysBetween(from, todayIso));
  return { from: previous.from, to: cut < previous.to ? cut : previous.to, partial: true };
}

/** Las maneras de partir un período que dejan barras legibles; la primera es la de siempre. */
export function groupingsOf(from, to) {
  const days = daysBetween(from, to) + 1;
  if (days <= 14) return ['dia'];
  if (days <= 62) return ['dia', 'semana'];
  if (days <= 185) return ['semana', 'mes'];
  return days <= 400 ? ['mes', 'semana'] : ['mes'];
}

const shortMonth = (iso) => MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase();
const dayAndMonth = (iso) => `${Number(iso.slice(8))} ${shortMonth(iso)}`;

/** Las barras del período, también las que no vendieron nada: un hueco es un dato. */
export function bucketsOf(from, to, by) {
  const buckets = [];
  const week = daysBetween(from, to) < 7;
  for (let start = from; start <= to;) {
    const natural = by === 'dia' ? start : by === 'semana' ? addDays(weekStart(start), 6) : monthEndIso(start);
    const end = natural < to ? natural : to;
    const weekday = WEEKDAY_NAMES[new Date(`${start}T00:00:00Z`).getUTCDay()];
    buckets.push({
      from: start,
      to: end,
      label: by === 'mes' ? shortMonth(start) : by === 'semana' ? dayAndMonth(start) : week ? weekday : String(Number(start.slice(8))),
      name: by === 'mes' ? `${MONTH_NAMES[Number(start.slice(5, 7)) - 1]} ${start.slice(0, 4)}`
        : start === end ? `${weekday} ${dayAndMonth(start)}` : `${dayAndMonth(start)} al ${dayAndMonth(end)}`,
    });
    start = addDays(end, 1);
  }
  return buckets;
}

/** Lo vendido entre dos fechas: el total, las barras, los productos y los clientes, de más a menos. */
export function reportOf(sales, from, to, by) {
  const inside = sales.filter((s) => s.day >= from && s.day <= to);
  const buckets = bucketsOf(from, to, by).map((b) => ({ ...b, total: 0, profit: 0, units: 0, count: 0 }));
  const products = new Map();
  for (const sale of inside) {
    const { total, profit, units } = totalsOf(sale.items);
    const bucket = buckets.find((b) => sale.day <= b.to);
    bucket.total += total;
    bucket.profit += profit;
    bucket.units += units;
    bucket.count += 1;
    for (const item of sale.items) {
      const p = products.get(item.productId) ?? { id: item.productId, units: 0, total: 0, profit: 0 };
      p.units += item.qty;
      p.total += item.qty * item.price;
      p.profit += item.qty * (item.price - item.cost);
      products.set(item.productId, p);
    }
  }
  const all = totalsOf(inside.flatMap((s) => s.items));
  return {
    ...all,
    count: inside.length,
    margin: all.total ? all.profit / all.total : 0,
    buckets,
    products: [...products.values()].sort((a, b) => b.units - a.units || b.total - a.total),
    customers: [...summarizeCustomers(inside)].map(([id, c]) => ({ id, ...c })).sort((a, b) => b.total - a.total),
  };
}

/** Divisiones redondas para el eje, que siempre incluyen el cero: 0, 50.000, 100.000… */
export function axisTicks(min, max, count = 4) {
  const span = Math.max(max, 0) - Math.min(min, 0) || 1;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= rough) * power;
  const ticks = [];
  for (let n = Math.floor(Math.min(min, 0) / step); n <= Math.ceil(Math.max(max, 0) / step); n += 1) ticks.push(n * step + 0);
  return ticks;
}
