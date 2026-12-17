// Cálculos de la planilla. Funciones puras: no tocan la pantalla ni la red,
// así se prueban solas (tests/calc.test.js) y la interfaz solo las pinta.

export const YEAR = 2027;
export const GOAL = 40_000_000;
export const MAX_AMOUNT = 100_000_000; // el mismo tope que pone la base

// Cuota por día de la semana (0 = domingo … 6 = sábado). Viernes y sábado son
// los días fuertes. Suma $770.000 a la semana y $40.200.000 en el año:
// 2027 empieza en viernes y tiene 52 semanas y un viernes de más.
export const WEEKDAY_QUOTAS = Object.freeze([120_000, 70_000, 80_000, 80_000, 100_000, 160_000, 160_000]);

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
export function buildYear(year = YEAR, quotas = WEEKDAY_QUOTAS) {
  const days = [];
  let planned = 0;
  for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; t += DAY_MS) {
    const date = new Date(t);
    const index = days.length;
    const quota = quotas[date.getUTCDay()];
    planned += quota;
    days.push({
      index,
      iso: isoOf(date),
      month: date.getUTCMonth(),
      dayOfMonth: date.getUTCDate(),
      weekday: date.getUTCDay(),
      week: Math.floor(index / 7) + 1, // semana 1 = 1 al 7 de enero
      quota,
      plannedCum: planned,
    });
  }
  return days;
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
export function summarizeYear(days, entries, todayIso) {
  const year = summarizeDays(days, entries);
  const due = dueDays(days, todayIso);
  const plannedToDate = due === 0 ? 0 : days[due - 1].plannedCum;
  const activeIndex = Math.min(Math.max(due - 1, 0), days.length - 1);
  const activeWeek = days[activeIndex].week;
  const week = summarizeDays(days.filter((d) => d.week === activeWeek), entries);

  return {
    goal: GOAL,
    planned: year.planned,
    saved: year.saved,
    remaining: Math.max(GOAL - year.saved, 0),
    progress: Math.min(year.saved / GOAL, 1),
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

/** El año entero en CSV (separado por punto y coma, como lo abre Excel en español). */
export function toCSV(days, entries) {
  const quote = (text) => `"${String(text).replaceAll('"', '""')}"`;
  const rows = [['Fecha', 'Día', 'Cuota', 'Acumulado esperado', 'Ahorro real', 'Acumulado real', 'Listo', 'Nota']];
  let real = 0;
  for (const day of days) {
    const entry = entryOf(entries, day.iso);
    real += entry.amount;
    rows.push([
      day.iso,
      WEEKDAY_NAMES[day.weekday],
      day.quota,
      day.plannedCum,
      entry.amount,
      real,
      entry.done ? 'Sí' : 'No',
      quote(entry.note),
    ]);
  }
  return rows.map((row) => row.join(';')).join('\r\n');
}
