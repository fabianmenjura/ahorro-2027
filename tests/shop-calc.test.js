// Pruebas de los cálculos de «Mi negocio»: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  axisTicks, bucketsOf, groupingsOf, marginOf, parseQty, periodOf, previousPeriod, reportOf,
  shiftPeriod, summarizeCustomers, summarizeStock, totalsOf, weekStart,
} from '../js/shop-calc.js';

const buy = (day, qty, cost, productId = 'a') => ({ productId, day, kind: 'purchase', qty, cost });
const sale = (day, qty, price, cost, more = {}) => ({ day, customerId: null, items: [{ productId: 'a', qty, price, cost }], ...more });

test('El margen es la parte del precio de venta que queda', () => {
  assert.deepEqual(marginOf(6_000, 8_000), { profit: 2_000, ratio: 0.25 });
  assert.equal(marginOf(9_000, 8_000).profit, -1_000);
  assert.equal(marginOf(100, 0).ratio, 0);
});

test('Existencias: compras menos ventas, con el costo promedio de lo que hay', () => {
  const entries = [buy('2027-01-01', 10, 1_000), buy('2027-01-05', 10, 2_000)];
  const sales = [sale('2027-01-03', 5, 3_000, 1_000)];
  const a = summarizeStock([{ id: 'a' }], entries, sales).get('a');
  // Quedaban 5 a 1.000 cuando entraron 10 a 2.000: (5.000 + 20.000) / 15.
  assert.deepEqual([a.stock, a.cost, a.sold, a.revenue, a.profit], [15, 1_667, 5, 15_000, 10_000]);
});

test('Lo comprado y vendido el mismo día cuenta primero la compra', () => {
  const a = summarizeStock([{ id: 'a' }], [buy('2027-01-01', 4, 500)], [sale('2027-01-01', 4, 900, 500)]).get('a');
  assert.deepEqual([a.stock, a.cost, a.value], [0, 500, 0]);
});

test('Agotado, el costo pasa a ser el de la compra nueva; una corrección no lo cambia', () => {
  const entries = [buy('2027-01-01', 2, 1_000), buy('2027-01-03', 5, 3_000), { productId: 'a', day: '2027-01-04', kind: 'adjust', qty: -1, cost: null }];
  const a = summarizeStock([{ id: 'a' }], entries, [sale('2027-01-02', 2, 2_000, 1_000)]).get('a');
  assert.deepEqual([a.stock, a.cost, a.value], [4, 3_000, 12_000]);
});

test('Un producto sin compras no tiene costo', () => {
  assert.equal(summarizeStock([{ id: 'a' }], [], []).get('a').cost, null);
});

test('Una venta de varios productos suma total, utilidad y unidades', () => {
  assert.deepEqual(totalsOf([{ qty: 2, price: 5_000, cost: 3_000 }, { qty: 1, price: 1_000, cost: 1_500 }]), { total: 11_000, profit: 3_500, units: 3 });
});

test('Clientes: cuántas veces, cuánto y cuándo fue la última', () => {
  const list = [sale('2027-01-09', 1, 100, 60, { customerId: 'ana' }), sale('2027-01-02', 2, 100, 60, { customerId: 'ana' }), sale('2027-01-03', 1, 100, 60)];
  assert.deepEqual([...summarizeCustomers(list)], [['ana', { count: 2, total: 300, profit: 120, units: 3, last: '2027-01-09' }]]);
});

test('Períodos: la semana va de lunes a domingo y cruza el año', () => {
  assert.equal(weekStart('2027-01-03'), '2026-12-28'); // domingo
  assert.deepEqual(periodOf('semana', '2026-12-30'), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(periodOf('mes', '2027-02-10'), { from: '2027-02-01', to: '2027-02-28' });
  assert.deepEqual(periodOf('ano', '2027-02-10'), { from: '2027-01-01', to: '2027-12-31' });
  assert.equal(shiftPeriod('mes', '2027-01-31', -1), '2026-12-01');
  assert.equal(shiftPeriod('ano', '2027-05-31', 1), '2028-05-01');
});

test('Un período a medias se compara con los mismos días del anterior', () => {
  assert.deepEqual(previousPeriod('mes', periodOf('mes', '2027-03-10'), '2027-03-10'), { from: '2027-02-01', to: '2027-02-10', partial: true });
  assert.deepEqual(previousPeriod('mes', periodOf('mes', '2027-03-10'), '2027-03-30'), { from: '2027-02-01', to: '2027-02-28', partial: true });
  assert.deepEqual(previousPeriod('mes', periodOf('mes', '2027-03-10'), '2027-06-01'), { from: '2027-02-01', to: '2027-02-28', partial: false });
  assert.deepEqual(previousPeriod('rango', { from: '2027-03-11', to: '2027-03-20' }, '2027-06-01'), { from: '2027-03-01', to: '2027-03-10', partial: false });
});

test('Las barras cubren el período entero, sin huecos ni días repetidos', () => {
  assert.equal(bucketsOf('2027-03-01', '2027-03-31', 'dia').length, 31);
  assert.deepEqual(bucketsOf('2027-03-01', '2027-03-31', 'semana').map((b) => [b.from, b.to]).at(-1), ['2027-03-29', '2027-03-31']);
  assert.deepEqual(bucketsOf('2027-01-01', '2027-12-31', 'mes').map((b) => b.label).slice(0, 2), ['ene', 'feb']);
  assert.deepEqual(groupingsOf('2027-01-01', '2027-12-31'), ['mes', 'semana']);
  assert.deepEqual(groupingsOf('2027-01-01', '2027-01-07'), ['dia']);
});

test('El informe suma solo lo del período y cada venta cae en una barra', () => {
  const list = [sale('2027-02-28', 9, 100, 50), sale('2027-03-01', 2, 100, 60, { customerId: 'ana' }), sale('2027-03-31', 1, 100, 150)];
  const r = reportOf(list, '2027-03-01', '2027-03-31', 'semana');
  assert.deepEqual([r.total, r.profit, r.units, r.count], [300, 30, 3, 2]);
  assert.equal(r.buckets.reduce((sum, b) => sum + b.total, 0), 300);
  assert.equal(r.buckets.at(-1).profit, -50);
  assert.deepEqual(r.products.map((p) => [p.id, p.units]), [['a', 3]]);
  assert.deepEqual(r.customers.map((c) => c.id), ['ana']);
});

test('El eje usa números redondos e incluye el cero, también con pérdidas', () => {
  assert.deepEqual(axisTicks(0, 180_000), [0, 50_000, 100_000, 150_000, 200_000]);
  assert.ok(axisTicks(-20_000, 100_000).includes(0));
  assert.ok(axisTicks(-20_000, 100_000)[0] <= -20_000);
});

test('Las cantidades son enteros positivos', () => {
  assert.deepEqual(['12', ' 1.200 ', '0', '-3', '1,5', '', '9999999'].map((t) => parseQty(t)), [12, 1200, null, null, null, null, null]);
  assert.equal(parseQty('0', 0), 0);
});
