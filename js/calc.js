// Cálculos de la planilla. Funciones puras: no tocan la pantalla ni la red,
// así se prueban solas (tests/calc.test.js) y la interfaz solo las pinta.

export const YEAR = 2027;
export const GOAL = 40_000_000;
export const MAX_AMOUNT = 100_000_000; // el mismo tope que pone la base

// Cuota por día de la semana (0 = domingo … 6 = sábado). Viernes y sábado son
// los días fuertes. Suma $770.000 a la semana y $40.200.000 en el año:
// 2027 empieza en viernes y tiene 52 semanas y un viernes de más.
export const WEEKDAY_QUOTAS = Object.freeze([120_000, 70_000, 80_000, 80_000, 100_000, 160_000, 160_000]);

// TAXI: otro ahorro, aparte del de arriba. Lo que toca cada mes (enero …
// diciembre); suma $10.000.000.
export const TAXI_MONTHS = Object.freeze([
  850_000, 770_000, 850_000, 820_000, 850_000, 820_000,
  850_000, 850_000, 820_000, 850_000, 820_000, 850_000,
]);
export const TAXI_GOAL = TAXI_MONTHS.reduce((sum, amount) => sum + amount, 0);

export const WEEKDAY_NAMES = Object.freeze(['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']);
export const MONTH_NAMES = Object.freeze([
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]);

const DAY_MS = 86_400_000;

/** "2027-03-05" a partir de una fecha en UTC (sin zona horaria de por medio). */
export function isoOf(date) {
  return date.toISOString().slice(0, 10);
}

/** Los 365 días del año con su cuota y lo que se esperaba llevar al cerrarlo. */
export function buildYear(year = YEAR, quotaFor = (date) => WEEKDAY_QUOTAS[date.getUTCDay()]) {
  const days = [];
  let planned = 0;
  for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; t += DAY_MS) {
    const date = new Date(t);
    const index = days.length;
    const quota = quotaFor(date);
    planned += quota;
    days.push({
      index,
      iso: isoOf(date),
      month: date.getUTCMonth(),
      dayOfMonth: date.getUTCDate(),
      weekday: date.getUTCDay(),
      strong: date.getUTCDay() >= 5,
      week: Math.floor(index / 7) + 1, // semana 1 = 1 al 7 de enero
      quota,
      plannedCum: planned,
    });
  }
  return days;
}

/**
 * Reparte un valor entre `count` días en miles cerrados: a todos les toca lo
 * mismo y los primeros llevan $1.000 más hasta que la suma dé exacta.
 */
export function splitMonth(amount, count, step = 1_000) {
  const base = Math.floor(amount / count / step) * step;
  const extra = Math.round((amount - base * count) / step);
  return Array.from({ length: count }, (_, i) => base + (i < extra ? step : 0));
}

/** Los 365 días del TAXI: cada mes suma exactamente lo suyo y no hay días fuertes. */
export function buildTaxiYear(year = YEAR, months = TAXI_MONTHS) {
  const quotas = months.map((amount, m) => splitMonth(amount, new Date(Date.UTC(year, m + 1, 0)).getUTCDate()));
  return buildYear(year, (date) => quotas[date.getUTCMonth()][date.getUTCDate() - 1])
    .map((day) => ({ ...day, strong: false }));
}

/** Pone los puntos de miles a lo que se va escribiendo: "1500000" → "1.500.000". */
export function groupThousands(text) {
  const digits = String(text ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Lo que escribió la persona para un día, o un día vacío. */
export function entryOf(entries, iso) {
  return entries.get(iso) ?? { amount: 0, note: '', done: false };
}

/**
 * Convierte lo escrito en pesos enteros. Acepta "150.000", "150000" o "$ 150.000";
 * en es-CO el punto separa miles, así que se ignora todo lo que no sea dígito.
 * Devuelve null si no hay número o se pasa del tope.
 */
export function parseMoney(text) {
  const digits = String(text ?? '').replace(/\D/g, '');
  if (digits === '') return null;
  const value = Number(digits);
  if (!Number.isSafeInteger(value) || value > MAX_AMOUNT) return null;
  return value;
}

const moneyFormat = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

export function formatMoney(value) {
  return moneyFormat.format(Math.round(value));
}

/** Cuántos días del año ya debieron ahorrarse a la fecha de hoy (0 antes de empezar). */
export function dueDays(days, todayIso) {
  if (todayIso < days[0].iso) return 0;
  if (todayIso > days[days.length - 1].iso) return days.length;
  return days.findIndex((d) => d.iso === todayIso) + 1;
}

/** La racha más larga de días seguidos marcados como listos. */
export function longestStreak(days, entries) {
  let best = 0;
  let run = 0;
  for (const day of days) {
    run = entryOf(entries, day.iso).done ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Días entre dos fechas "AAAA-MM-DD" (negativo si b es antes que a). */
export function daysBetween(a, b) {
  return (Date.parse(b) - Date.parse(a)) / DAY_MS;
}

/**
 * Lo que rinde la plata que YA ahorraste en una cuenta que paga `rateEA`
 * (0.09 = 9 % E.A.), con interés compuesto diario. Solo cuenta lo escrito:
 * no supone cuotas futuras.
 *
 * Cada monto empieza a rendir el día que entró a la cuenta: su día de la
 * planilla, o hoy si lo adelantaste (un día de la planilla que aún no llega).
 */
export function realInterest(days, entries, rateEA, todayIso) {
  const yearEnd = days[days.length - 1].iso;
  const endIso = todayIso > yearEnd ? todayIso : yearEnd;
  let saved = 0;
  let balanceToday = 0;
  let balanceAtEnd = 0;
  for (const day of days) {
    const { amount } = entryOf(entries, day.iso);
    if (!amount) continue;
    const start = day.iso < todayIso ? day.iso : todayIso;
    saved += amount;
    balanceToday += amount * (1 + rateEA) ** (daysBetween(start, todayIso) / 365);
    balanceAtEnd += amount * (1 + rateEA) ** (daysBetween(start, endIso) / 365);
  }
  return {
    saved,
    earned: balanceToday - saved,                          // lo que ya te pagó la cuenta
    monthly: balanceToday * ((1 + rateEA) ** (1 / 12) - 1), // lo que te da en un mes con lo de hoy
    yearEnd: balanceAtEnd,                                  // al 31 dic, sin sumar nada más
    yearEndInterest: balanceAtEnd - saved,
  };
}

/** Suma lo planeado, lo ahorrado y los días listos de un grupo de días. */
export function summarizeDays(dayList, entries) {
  let planned = 0;
  let saved = 0;
  let done = 0;
  for (const day of dayList) {
    const entry = entryOf(entries, day.iso);
    planned += day.quota;
    saved += entry.amount;
    if (entry.done) done += 1;
  }
  return { planned, saved, done, count: dayList.length };
}

/** Todo lo de los indicadores de arriba, en una sola pasada de cálculo. */
export function summarizeYear(days, entries, todayIso, goal = GOAL) {
  const year = summarizeDays(days, entries);
  const due = dueDays(days, todayIso);
  const plannedToDate = due === 0 ? 0 : days[due - 1].plannedCum;
  const activeIndex = Math.min(Math.max(due - 1, 0), days.length - 1);
  const activeWeek = days[activeIndex].week;
  const week = summarizeDays(days.filter((d) => d.week === activeWeek), entries);

  return {
    goal,
    planned: year.planned,
    saved: year.saved,
    remaining: Math.max(goal - year.saved, 0),
    progress: Math.min(year.saved / goal, 1),
    plannedToDate,
    variance: year.saved - plannedToDate, // > 0 adelantado, < 0 atrasado
    doneDays: year.done,
    streak: longestStreak(days, entries),
    activeWeek,
    week,
  };
}

/** Resumen por mes (0–11) o por trimestre (1–4). */
export function summarizeMonth(days, entries, month) {
  return summarizeDays(days.filter((d) => d.month === month), entries);
}

export function summarizeQuarter(days, entries, quarter) {
  return summarizeDays(days.filter((d) => Math.floor(d.month / 3) + 1 === quarter), entries);
}


// ── Cajitas: dónde está guardada la plata y cuánto rinde cada mes ──

/** "2027-03-01" → "2027-02-28": el día anterior. */
export function previousIso(iso) {
  return isoOf(new Date(Date.parse(iso) - DAY_MS));
}

/** El último día del mes de una fecha: "2027-02-10" → "2027-02-28". */
export function monthEndIso(iso) {
  const [y, m] = iso.split('-').map(Number);
  return isoOf(new Date(Date.UTC(y, m, 0)));
}

/**
 * Lo que hay en una cajita al cerrar el día `iso`: cada movimiento (positivo si
 * entró, negativo si salió) crece con interés compuesto diario desde su fecha.
 * `rateEA` en porcentaje: 8.25 = 8,25 % E.A.
 */
export function boxBalanceAt(movements, rateEA, iso) {
  const growth = 1 + rateEA / 100;
  let balance = 0;
  for (const m of movements) {
    if (m.day > iso) continue;
    balance += m.amount * growth ** (daysBetween(m.day, iso) / 365);
  }
  return balance;
}

/** Lo que entró menos lo que salió entre dos fechas (las dos incluidas). */
function netBetween(movements, fromIso, toIso) {
  let net = 0;
  for (const m of movements) if (m.day >= fromIso && m.day <= toIso) net += m.amount;
  return net;
}

/** Los intereses que dio una cajita entre dos fechas (las dos incluidas). */
export function boxInterestBetween(movements, rateEA, fromIso, toIso) {
  if (toIso < fromIso) return 0;
  return boxBalanceAt(movements, rateEA, toIso)
    - boxBalanceAt(movements, rateEA, previousIso(fromIso))
    - netBetween(movements, fromIso, toIso);
}

/**
 * El resumen de las cajitas para la pantalla.
 * boxes: [{ id, name, rate }]; movements: [{ boxId, day, amount }].
 * Los meses van del primero con plata hasta diciembre del año de la planilla
 * (o más, si hay movimientos después). Un mes que no ha terminado es estimado:
 * supone que lo que hay hoy se queda quieto.
 */
export function summarizeBoxes(boxes, movements, todayIso, lastMonthIso = `${YEAR}-12-01`) {
  const byBox = new Map(boxes.map((b) => [b.id, []]));
  for (const m of movements) byBox.get(m.boxId)?.push(m);

  const perBox = boxes.map((box) => {
    const list = byBox.get(box.id);
    const deposited = netBetween(list, '0000-01-01', todayIso);
    const balance = boxBalanceAt(list, box.rate, todayIso);
    return { ...box, deposited, balance, earned: balance - deposited };
  });

  const days = movements.map((m) => m.day).sort();
  const months = [];
  if (days.length) {
    const start = `${days[0].slice(0, 7)}-01`;
    const last = [lastMonthIso, `${days[days.length - 1].slice(0, 7)}-01`].sort()[1];
    for (let iso = start; iso <= last; iso = isoOf(new Date(Date.parse(monthEndIso(iso)) + DAY_MS))) {
      const end = monthEndIso(iso);
      const status = end < todayIso ? 'past' : iso <= todayIso ? 'current' : 'future';
      const cells = boxes.map((box) => boxInterestBetween(byBox.get(box.id), box.rate, iso, end));
      const soFar = status === 'current'
        ? boxes.reduce((sum, box) => sum + boxInterestBetween(byBox.get(box.id), box.rate, iso, todayIso), 0)
        : null;
      months.push({ iso, status, cells, total: cells.reduce((a, b) => a + b, 0), soFar });
    }
  }

  const total = perBox.reduce((acc, b) => ({
    deposited: acc.deposited + b.deposited,
    balance: acc.balance + b.balance,
    earned: acc.earned + b.earned,
  }), { deposited: 0, balance: 0, earned: 0 });
  return { perBox, months, total };
}

/** Lee una tasa escrita a mano: "8,25", "8.25" o "8,25 %" → 8.25. null si no sirve. */
export function parseRate(text) {
  const clean = String(text ?? '').replace('%', '').trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,3})?$/.test(clean)) return null;
  const rate = Number(clean);
  return rate <= 50 ? rate : null;
}

// ── La Perla: la plata que entra y sale de ese negocio (aparte de la planilla) ──

/**
 * incomes: [{ day, amount }], amount > 0 si entró y < 0 si salió.
 * Cada mes (del más reciente al más viejo) y el total, con lo que entró, lo
 * que salió y el neto; este mes y el pasado, y el neto promedio de los meses
 * ya cerrados.
 */
export function summarizeIncome(incomes, todayIso) {
  const empty = (iso) => ({ iso, in: 0, out: 0, net: 0, count: 0 });
  const add = (acc, amount) => {
    if (amount > 0) acc.in += amount;
    else acc.out -= amount;
    acc.net += amount;
    acc.count += 1;
  };
  const byMonth = new Map();
  const total = empty(null);
  for (const { day, amount } of incomes) {
    const key = `${day.slice(0, 7)}-01`;
    if (!byMonth.has(key)) byMonth.set(key, empty(key));
    add(byMonth.get(key), amount);
    add(total, amount);
  }
  const thisKey = `${todayIso.slice(0, 7)}-01`;
  const lastKey = `${isoOf(new Date(Date.parse(thisKey) - DAY_MS)).slice(0, 7)}-01`;
  const months = [...byMonth.values()].sort((a, b) => b.iso.localeCompare(a.iso));
  const closed = months.filter((m) => m.iso < thisKey);
  return {
    total,
    thisMonth: byMonth.get(thisKey) ?? empty(thisKey),
    lastMonth: byMonth.get(lastKey) ?? empty(lastKey),
    average: closed.length ? closed.reduce((a, m) => a + m.net, 0) / closed.length : 0,
    months,
  };
}

// ── Gastos: lo que gastas y lo que te entra cada día (aparte de los ahorros) ──

export const SPEND_CATEGORIES = Object.freeze(['Comida', 'Transporte', 'Casa', 'Salidas', 'Salud', 'Otro']);
export const EARN_CATEGORIES = Object.freeze(['Trabajo', 'Extra', 'Regalo', 'Otro']);

/**
 * items: [{ id, day, amount, category, note }], amount > 0 si entró y < 0 si
 * salió. Lo de hoy, y del mes `monthIso` ("2027-03-01"): lo que entró, lo que
 * salió, en qué se fue (de lo que más pesa a lo que menos) y los días con sus
 * movimientos, del más reciente al más viejo.
 */
export function summarizeWallet(items, todayIso, monthIso) {
  const sum = (list) => {
    const total = { in: 0, out: 0, net: 0 };
    for (const { amount } of list) {
      if (amount > 0) total.in += amount;
      else total.out -= amount;
      total.net += amount;
    }
    return total;
  };
  const inMonth = items.filter((i) => i.day.slice(0, 7) === monthIso.slice(0, 7));
  const month = sum(inMonth);

  const spent = new Map();
  const byDay = new Map();
  for (const item of inMonth) {
    if (item.amount < 0) spent.set(item.category, (spent.get(item.category) ?? 0) - item.amount);
    if (!byDay.has(item.day)) byDay.set(item.day, []);
    byDay.get(item.day).unshift(item);
  }
  return {
    today: sum(items.filter((i) => i.day === todayIso)),
    month,
    categories: [...spent].map(([name, total]) => ({ name, total, share: total / month.out })).sort((a, b) => b.total - a.total),
    days: [...byDay].sort(([a], [b]) => b.localeCompare(a)).map(([iso, list]) => ({ iso, items: list, ...sum(list) })),
  };
}

/** El primer día del mes que está `step` meses adelante (o atrás). */
export function shiftMonth(monthIso, step) {
  const [y, m] = monthIso.split('-').map(Number);
  return isoOf(new Date(Date.UTC(y, m - 1 + step, 1)));
}
