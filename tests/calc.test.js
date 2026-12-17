// Pruebas de los cálculos con el runner que trae Node (sin instalar nada):
//   node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYear, daysBetween, dueDays, formatMoney, longestStreak, parseMoney,
  realInterest, summarizeMonth, summarizeYear, toCSV,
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

test('el CSV trae encabezado, 365 filas y escapa comillas de la nota', () => {
  const csv = toCSV(days, entriesOf([['2027-01-01', { amount: 5, note: 'dijo "hola"' }]]));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 366);
  assert.ok(lines[1].endsWith('"dijo ""hola"""'));
});
