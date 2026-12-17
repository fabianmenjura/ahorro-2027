// Pruebas de los cálculos con el runner que trae Node (sin instalar nada):
//   node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYear, dueDays, formatMoney, longestStreak, parseMoney,
  projectInterest, summarizeMonth, summarizeYear, toCSV,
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

test('el interés es cero al 0 % y positivo con tasa', () => {
  const none = projectInterest(days, new Map(), 0);
  assert.equal(none.deposits, 40_200_000);
  assert.ok(Math.abs(none.interest) < 1e-6);
  const nine = projectInterest(days, new Map(), 0.09);
  assert.ok(nine.interest > 1_500_000 && nine.interest < 2_000_000, `interés: ${nine.interest}`);
});

test('el CSV trae encabezado, 365 filas y escapa comillas de la nota', () => {
  const csv = toCSV(days, entriesOf([['2027-01-01', { amount: 5, note: 'dijo "hola"' }]]));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 366);
  assert.ok(lines[1].endsWith('"dijo ""hola"""'));
});
