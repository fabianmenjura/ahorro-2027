// Pruebas de los cálculos con el runner que trae Node (sin instalar nada):
//   node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYear, daysBetween, dueDays, formatMoney, longestStreak, parseMoney,
  realInterest, summarizeMonth, summarizeYear, groupThousands,
  boxBalanceAt, parseRate, summarizeBoxes, summarizeIncome,
  TAXI_GOAL, TAXI_MONTHS, buildTaxiYear, splitMonth,
  shiftMonth, summarizeWallet,
  addMonths, savingsReminder, summarizeBills,
} from '../js/calc.js';

const days = buildYear();
const entriesOf = (pairs) => new Map(pairs.map(([iso, e]) => [iso, { note: '', done: false, amount: 0, ...e }]));

test('el año tiene 365 días, del viernes 1 de enero al viernes 31 de diciembre', () => {
  assert.equal(days.length, 365);
  assert.equal(days[0].iso, '2027-01-01');
  assert.equal(days[0].weekday, 5);
  assert.equal(days.at(-1).iso, '2027-12-31');
  assert.equal(days.at(-1).weekday, 5);
});

test('las cuotas suman $770.000 a la semana y $40.200.000 en el año', () => {
  const firstWeek = days.filter((d) => d.week === 1).reduce((s, d) => s + d.quota, 0);
  assert.equal(firstWeek, 770_000);
  assert.equal(days.at(-1).plannedCum, 40_200_000);
});

test('enero pide $3.520.000', () => {
  assert.equal(summarizeMonth(days, new Map(), 0).planned, 3_520_000);
});

test('parseMoney lee pesos colombianos y rechaza lo que no es plata', () => {
  assert.equal(parseMoney('150.000'), 150_000);
  assert.equal(parseMoney('$ 1.250.000'), 1_250_000);
  assert.equal(parseMoney('80000'), 80_000);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney('abc'), null);
  assert.equal(parseMoney('999999999999'), null);
});

test('formatMoney no muestra centavos', () => {
  assert.match(formatMoney(150000), /150\.000/);
  assert.doesNotMatch(formatMoney(150000), /,00/);
});

test('días que ya debieron ahorrarse', () => {
  assert.equal(dueDays(days, '2026-12-17'), 0);
  assert.equal(dueDays(days, '2027-01-01'), 1);
  assert.equal(dueDays(days, '2027-01-10'), 10);
  assert.equal(dueDays(days, '2028-02-01'), 365);
});

test('la racha cuenta solo días seguidos', () => {
  const entries = entriesOf([
    ['2027-01-01', { done: true }], ['2027-01-02', { done: true }], ['2027-01-03', { done: true }],
    ['2027-01-05', { done: true }],
  ]);
  assert.equal(longestStreak(days, entries), 3);
});

test('el balance compara lo ahorrado contra lo que tocaba a hoy', () => {
  const entries = entriesOf([['2027-01-01', { amount: 200_000, done: true }]]);
  const s = summarizeYear(days, entries, '2027-01-02'); // tocaban vie 160k + sáb 160k
  assert.equal(s.plannedToDate, 320_000);
  assert.equal(s.variance, -120_000);
  assert.equal(s.doneDays, 1);
  assert.equal(s.activeWeek, 1);
});

test('sin plata ahorrada no hay intereses', () => {
  const r = realInterest(days, new Map(), 0.09, '2027-06-01');
  assert.equal(r.saved, 0);
  assert.equal(r.monthly, 0);
  assert.equal(r.yearEnd, 0);
});

test('los intereses salen solo de lo ahorrado, desde el día que entró', () => {
  const entries = entriesOf([['2027-01-01', { amount: 1_000_000, done: true }]]);
  // Un año exacto después, al 9 % E.A., $1.000.000 son $1.090.000.
  const r = realInterest(days, entries, 0.09, '2028-01-01');
  assert.equal(r.saved, 1_000_000);
  assert.ok(Math.abs(r.earned - 90_000) < 1, `ganado: ${r.earned}`);
  // A mitad de año ya rindió algo, y al cierre rinde más.
  const mid = realInterest(days, entries, 0.09, '2027-07-01');
  assert.ok(mid.earned > 40_000 && mid.earned < 45_000, `ganado: ${mid.earned}`);
  assert.ok(mid.yearEndInterest > mid.earned);
  assert.ok(Math.abs(mid.monthly - (1_000_000 + mid.earned) * (1.09 ** (1 / 12) - 1)) < 1e-6);
});

test('lo adelantado antes de que empiece el año rinde desde hoy', () => {
  const entries = entriesOf([['2027-03-01', { amount: 500_000, done: true }]]);
  const r = realInterest(days, entries, 0.09, '2026-12-17');
  assert.equal(r.earned, 0); // entró hoy: aún no ha rendido
  assert.ok(r.yearEndInterest > 0.09 * 500_000); // más de un año completo hasta el 31 dic 2027
});

test('daysBetween cuenta días de calendario', () => {
  assert.equal(daysBetween('2027-01-01', '2027-12-31'), 364);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('los montos se escriben con puntos de miles', () => {
  assert.equal(groupThousands('1500000'), '1.500.000');
  assert.equal(groupThousands('1.500.0001'), '15.000.001');
  assert.equal(groupThousands('$ 160000'), '160.000');
  assert.equal(groupThousands('999'), '999');
  assert.equal(groupThousands('0050000'), '50.000');
  assert.equal(groupThousands(''), '');
});

test('una cajita al 9 % E.A. da un año exacto de intereses', () => {
  const moves = [{ boxId: 'a', day: '2027-01-01', amount: 1_000_000 }];
  assert.ok(Math.abs(boxBalanceAt(moves, 9, '2028-01-01') - 1_090_000) < 1);
  assert.equal(boxBalanceAt(moves, 9, '2026-12-31'), 0); // antes de meterla no hay nada
});

test('los intereses de los meses suman lo ganado, sin contar lo que se metió', () => {
  const boxes = [{ id: 'a', name: 'Nu', rate: 9 }, { id: 'b', name: 'Otra', rate: 12 }];
  const moves = [
    { boxId: 'a', day: '2027-01-01', amount: 1_000_000 },
    { boxId: 'a', day: '2027-02-15', amount: 500_000 },
    { boxId: 'b', day: '2027-03-10', amount: 2_000_000 },
    { boxId: 'b', day: '2027-06-01', amount: -300_000 },
  ];
  const s = summarizeBoxes(boxes, moves, '2027-12-31');
  assert.equal(s.months.length, 12);
  assert.equal(s.months[0].iso, '2027-01-01');
  const sumMonths = s.months.reduce((a, m) => a + m.total, 0);
  assert.ok(Math.abs(sumMonths - s.total.earned) < 1e-6, `${sumMonths} vs ${s.total.earned}`);
  assert.equal(s.total.deposited, 3_200_000);
  assert.equal(s.months[0].cells[1], 0); // la cajita b aún no tenía plata en enero
  // Enero: $1.000.000 durante 30 días (del 1 al 31) al 9 % E.A.
  assert.ok(Math.abs(s.months[0].cells[0] - 1_000_000 * (1.09 ** (30 / 365) - 1)) < 1e-6);
});

test('el mes en curso se marca y dice cuánto lleva', () => {
  const boxes = [{ id: 'a', name: 'Nu', rate: 9 }];
  const moves = [{ boxId: 'a', day: '2027-01-01', amount: 1_000_000 }];
  const s = summarizeBoxes(boxes, moves, '2027-03-15');
  const march = s.months.find((m) => m.iso === '2027-03-01');
  assert.equal(march.status, 'current');
  assert.ok(march.soFar > 0 && march.soFar < march.total);
  assert.equal(s.months[0].status, 'past');
  assert.equal(s.months.at(-1).status, 'future');
});

test('parseRate acepta coma o punto y rechaza lo raro', () => {
  assert.equal(parseRate('8,25'), 8.25);
  assert.equal(parseRate('9 %'), 9);
  assert.equal(parseRate('abc'), null);
  assert.equal(parseRate('80'), null);
});

test('La Perla separa entradas, salidas y neto por mes', () => {
  const s = summarizeIncome([
    { day: '2027-01-10', amount: 1_000_000 },
    { day: '2027-01-25', amount: -200_000 },
    { day: '2027-02-15', amount: 2_000_000 },
    { day: '2027-02-20', amount: -500_000 },
    { day: '2027-03-01', amount: 300_000 },
  ], '2027-03-05');
  assert.deepEqual([s.total.in, s.total.out, s.total.net], [3_300_000, 700_000, 2_600_000]);
  assert.equal(s.thisMonth.net, 300_000);
  assert.deepEqual([s.lastMonth.in, s.lastMonth.out, s.lastMonth.net], [2_000_000, 500_000, 1_500_000]);
  assert.equal(s.average, 1_150_000); // (800.000 + 1.500.000) / 2: el mes en curso no cuenta
  assert.deepEqual(s.months.map((m) => [m.iso, m.net, m.count]),
    [['2027-03-01', 300_000, 1], ['2027-02-01', 1_500_000, 2], ['2027-01-01', 800_000, 2]]);
  assert.equal(summarizeIncome([], '2027-03-05').total.net, 0);
});

test('TAXI: cada mes suma exactamente lo suyo y el año $10.000.000', () => {
  const taxi = buildTaxiYear();
  assert.equal(taxi.length, 365);
  TAXI_MONTHS.forEach((amount, m) => assert.equal(summarizeMonth(taxi, new Map(), m).planned, amount));
  assert.equal(TAXI_GOAL, 10_000_000);
  assert.equal(taxi.at(-1).plannedCum, 10_000_000);
  assert.ok(taxi.every((d) => d.quota === 27_000 || d.quota === 28_000));
  assert.ok(taxi.every((d) => !d.strong));
});

test('TAXI: el avance va contra su propia meta', () => {
  const s = summarizeYear(buildTaxiYear(), entriesOf([['2027-01-01', { amount: 1_000_000, done: true }]]), '2027-01-01', TAXI_GOAL);
  assert.equal(s.progress, 0.1);
  assert.equal(s.remaining, 9_000_000);
});

test('splitMonth reparte en miles cerrados y los primeros días llevan el sobrante', () => {
  assert.deepEqual(splitMonth(10_000, 4), [3_000, 3_000, 2_000, 2_000]);
});

test('Gastos: hoy, el mes, en qué se va y los días', () => {
  const items = [
    { id: 'a', day: '2027-02-28', amount: -9_000, category: 'Comida' },
    { id: 'b', day: '2027-03-01', amount: 500_000, category: 'Trabajo' },
    { id: 'c', day: '2027-03-02', amount: -30_000, category: 'Comida' },
    { id: 'd', day: '2027-03-02', amount: -10_000, category: 'Transporte' },
  ];
  const s = summarizeWallet(items, '2027-03-02', '2027-03-01');
  assert.deepEqual(s.today, { in: 0, out: 40_000, net: -40_000 });
  assert.deepEqual(s.month, { in: 500_000, out: 40_000, net: 460_000 });
  assert.deepEqual(s.categories.map((c) => [c.name, c.share]), [['Comida', 0.75], ['Transporte', 0.25]]);
  assert.deepEqual(s.days.map((d) => [d.iso, d.items.length]), [['2027-03-02', 2], ['2027-03-01', 1]]);
  assert.deepEqual(summarizeWallet([], '2027-03-02', '2027-03-01').categories, []);
});

test('shiftMonth cruza el año', () => {
  assert.equal(shiftMonth('2026-12-01', 1), '2027-01-01');
  assert.equal(shiftMonth('2027-01-01', -1), '2026-12-01');
});

test('addMonths conserva el día y se acomoda a los meses cortos', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2027-01-31', 2), '2027-03-31');
  assert.equal(addMonths('2026-12-05', 1), '2027-01-05');
});

test('Pagos: lo vencido, lo de esta semana, los 30 días y lo pagado', () => {
  const bills = [
    { id: 'luz', name: 'Luz', amount: 100_000, due: '2027-01-10', monthly: true, total: null },
    { id: 'moto', name: 'Moto', amount: 200_000, due: '2027-01-20', monthly: true, total: 3 },
    { id: 'multa', name: 'Multa', amount: 50_000, due: '2027-06-01', monthly: false, total: null },
  ];
  const payments = [{ billId: 'luz', due: '2027-01-10', day: '2027-03-01', amount: 95_000 }];
  const s = summarizeBills(bills, payments, '2027-03-08');
  assert.deepEqual(s.pending.map((p) => [p.bill.id, p.due, p.number]), [
    ['moto', '2027-01-20', 1], ['luz', '2027-02-10', 2], ['moto', '2027-02-20', 2],
    ['luz', '2027-03-10', 3], ['moto', '2027-03-20', 3], ['multa', '2027-06-01', 1],
  ]);
  assert.deepEqual(s.late, { count: 3, total: 500_000 });
  assert.deepEqual(s.soon, { count: 1, total: 100_000 });
  assert.deepEqual(s.next30, { count: 2, total: 300_000 });
  assert.deepEqual(s.paidThisMonth, { count: 1, total: 95_000 });
});

test('Pagos: lo que vence hoy no está vencido, y una cuenta terminada no pide más', () => {
  const bill = { id: 'a', amount: 10, due: '2027-03-08', monthly: false, total: null };
  assert.equal(summarizeBills([bill], [], '2027-03-08').late.count, 0);
  assert.equal(summarizeBills([bill], [], '2027-03-08').soon.count, 1);
  assert.deepEqual(summarizeBills([bill], [{ billId: 'a', due: '2027-03-08', day: '2027-03-08', amount: 10 }], '2027-03-08').pending, []);
});

test('Recordatorio del ahorro: los días sin marcar, el de hoy y el primero del año', () => {
  const days = buildYear();
  const entries = entriesOf([['2027-01-01', { amount: 160_000, done: true }]]);
  const s = savingsReminder(days, entries, '2027-01-03');
  assert.deepEqual(s.late, { count: 1, total: 160_000 });
  assert.deepEqual(s.next, { iso: '2027-01-03', days: 0, amount: 120_000 });
  assert.equal(savingsReminder(days, new Map(), '2026-12-30').next.days, 2);
  assert.equal(savingsReminder(days, new Map(), '2026-12-01').next, null);
  assert.equal(savingsReminder(days, entries, '2027-01-01').next, null);
});

test('Me deben: va aparte de lo que debo, llega por partes y cuenta las cuotas lejanas', () => {
  const bills = [
    { id: 'luz', amount: 100_000, due: '2027-03-10', monthly: false, total: null },
    { id: 'carlos', amount: 200_000, due: '2027-03-05', monthly: false, total: null, owed: true },
    { id: 'ana', amount: 50_000, due: '2027-03-20', monthly: true, total: 6, owed: true },
  ];
  const payments = [{ billId: 'carlos', due: '2027-03-05', day: '2027-03-06', amount: 80_000 }];
  const s = summarizeBills(bills, payments, '2027-03-08');
  assert.deepEqual(s.pending.map((p) => p.bill.id), ['luz']);
  assert.deepEqual(s.owed.pending.map((p) => [p.bill.id, p.amount]), [['carlos', 120_000], ['ana', 50_000]]);
  assert.deepEqual([s.owed.count, s.owed.total], [2, 420_000]);
  assert.deepEqual(s.owed.late, { count: 1, total: 120_000 });
  assert.deepEqual(s.paidThisMonth, { count: 0, total: 0 });
  const done = summarizeBills(bills, [...payments, { billId: 'carlos', due: '2027-03-05', day: '2027-03-08', amount: 120_000 }], '2027-03-08');
  assert.deepEqual([done.owed.count, done.owed.total], [1, 300_000]);
});
