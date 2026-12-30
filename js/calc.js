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

// ── Pagos: facturas, cuotas y demás cosas por pagar ──

export const BILL_KINDS = Object.freeze(['Factura', 'Cuota', 'Arriendo', 'Suscripción', 'Otro']);
export const SOON_DAYS = 7;
export const HORIZON_DAYS = 30;

/** El mismo día `n` meses después; si ese mes es más corto, su último día (31 ene → 28 feb → 31 mar). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return isoOf(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
}

/**
 * bills: [{ id, name, kind, amount, due, monthly, total }]: `due` es el primer
 * vencimiento y `total` cuántas cuotas son (null = una sola vez, o sin fin si
 * es mensual). `owed` = me lo deben a mí. payments: [{ billId, due, day, amount }]:
 * `due` dice cuál cuota pagó. Lo que debo queda saldado con su pago, así llegue por
 * otro valor; lo que me deben puede llegar por partes y sigue pendiente lo que falte.
 *
 * Los vencimientos no se guardan: salen de la cuenta. `pending` trae todo lo
 * vencido, lo de los próximos 30 días y, si no hay, el siguiente de cada cuenta;
 * `owed.pending`, igual, lo que me deben.
 */
export function summarizeBills(bills, payments, todayIso) {
  const paid = new Map();
  for (const p of payments) paid.set(`${p.billId}|${p.due}`, (paid.get(`${p.billId}|${p.due}`) ?? 0) + p.amount);
  const all = [];
  for (const bill of bills) {
    const count = bill.monthly ? bill.total ?? Infinity : 1;
    let hasNext = false;
    for (let n = 0; n < count; n += 1) {
      const due = addMonths(bill.due, n);
      const days = daysBetween(todayIso, due);
      if (days > HORIZON_DAYS && hasNext) break;
      const got = paid.get(`${bill.id}|${due}`);
      if (got !== undefined && (!bill.owed || got >= bill.amount)) continue;
      all.push({ bill, due, days, number: n + 1, amount: bill.amount - (got ?? 0) });
      if (days > 0) hasNext = true;
    }
  }
  all.sort((a, b) => a.due.localeCompare(b.due) || b.amount - a.amount);
  const pending = all.filter((p) => !p.bill.owed);
  const owed = all.filter((p) => p.bill.owed);

  // Todo lo que falta por cobrar, también las cuotas lejanas. Lo que no tiene fin
  // cuenta solo lo que ya está a la vista.
  const left = (bill) => {
    if (bill.monthly && !bill.total) return owed.filter((p) => p.bill === bill).reduce((acc, p) => acc + p.amount, 0);
    let rest = 0;
    for (let n = 0; n < (bill.monthly ? bill.total : 1); n += 1) {
      rest += Math.max(bill.amount - (paid.get(`${bill.id}|${addMonths(bill.due, n)}`) ?? 0), 0);
    }
    return rest;
  };
  const debts = bills.filter((b) => b.owed).map(left).filter((rest) => rest > 0);

  const owedIds = new Set(bills.filter((b) => b.owed).map((b) => b.id));
  const sum = (list) => ({ count: list.length, total: list.reduce((acc, i) => acc + i.amount, 0) });
  return {
    pending,
    late: sum(pending.filter((p) => p.days < 0)),
    soon: sum(pending.filter((p) => p.days >= 0 && p.days <= SOON_DAYS)),
    next30: sum(pending.filter((p) => p.days >= 0 && p.days <= HORIZON_DAYS)),
    paidThisMonth: sum(payments.filter((p) => p.day.slice(0, 7) === todayIso.slice(0, 7) && !owedIds.has(p.billId))),
    owed: { pending: owed, late: sum(owed.filter((p) => p.days < 0)), count: debts.length, total: debts.reduce((acc, rest) => acc + rest, 0) },
  };
}

/** Lo que un ahorro por días tiene pendiente: los días que se pasaron sin marcar y el que toca. */
export function savingsReminder(days, entries, todayIso) {
  const left = (day) => Math.max(day.quota - entryOf(entries, day.iso).amount, 0);
  const open = (day) => !entryOf(entries, day.iso).done;
  const late = days.filter((d) => d.iso < todayIso && open(d));
  const start = daysBetween(todayIso, days[0].iso);
  // Antes de que empiece el año, el primer día avisa desde una semana antes.
  const next = start > 0 && start <= SOON_DAYS ? days[0] : days.find((d) => d.iso === todayIso);
  return {
    late: { count: late.length, total: late.reduce((acc, d) => acc + left(d), 0) },
    next: next && open(next) ? { iso: next.iso, days: daysBetween(todayIso, next.iso), amount: left(next) } : null,
  };
}
