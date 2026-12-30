// Modo demo (?demo en la URL): la misma interfaz que api.js pero guardando en
// este navegador. Sirve para mirar la planilla antes de conectar Supabase.
const KEYS = { dias: 'ahorro-2027-demo', taxi: 'ahorro-2027-demo-taxi' };
const DEMO_USER = { id: 'demo', email: 'demo (solo en este navegador)' };

export const isConfigured = true;
export const isDemo = true;

function read(plan) {
  try {
    return JSON.parse(localStorage.getItem(KEYS[plan])) ?? {};
  } catch {
    return {};
  }
}

export async function currentUser() {
  return DEMO_USER;
}

export function onAuthChange() {}

export async function sendLoginLink() {}
export async function signInWithPassword() {}

export async function loadEntries(plan) {
  return new Map(Object.entries(read(plan)));
}

export async function saveEntries(plan, _userId, list) {
  const all = read(plan);
  for (const { iso, amount, note, done } of list) all[iso] = { amount, note, done };
  localStorage.setItem(KEYS[plan], JSON.stringify(all));
}

// ── Cajitas (en este navegador) ──

const BOX_KEY = 'ahorro-2027-demo-cajitas';

function readBoxes() {
  try {
    return JSON.parse(localStorage.getItem(BOX_KEY)) ?? { boxes: [], movements: [] };
  } catch {
    return { boxes: [], movements: [] };
  }
}

function writeBoxes(data) {
  localStorage.setItem(BOX_KEY, JSON.stringify(data));
}

export async function loadBoxes() {
  return readBoxes();
}

export async function createBox({ name, rate }) {
  const data = readBoxes();
  const box = { id: crypto.randomUUID(), name, rate };
  data.boxes.push(box);
  writeBoxes(data);
  return box;
}

export async function updateBox(id, { name, rate }) {
  const data = readBoxes();
  Object.assign(data.boxes.find((b) => b.id === id), { name, rate });
  writeBoxes(data);
}

export async function deleteBox(id) {
  const data = readBoxes();
  data.boxes = data.boxes.filter((b) => b.id !== id);
  data.movements = data.movements.filter((m) => m.boxId !== id);
  writeBoxes(data);
}

export async function addMovement(move) {
  const data = readBoxes();
  const saved = { id: crypto.randomUUID(), ...move };
  data.movements.push(saved);
  data.movements.sort((a, b) => a.day.localeCompare(b.day));
  writeBoxes(data);
  return saved;
}

export async function deleteMovement(id) {
  const data = readBoxes();
  data.movements = data.movements.filter((m) => m.id !== id);
  writeBoxes(data);
}

// ── La Perla (en este navegador) ──

const INCOME_KEY = 'ahorro-2027-demo-perla';

function readIncome() {
  try {
    return JSON.parse(localStorage.getItem(INCOME_KEY)) ?? [];
  } catch {
    return [];
  }
}

export async function loadIncome() {
  return readIncome();
}

export async function addIncome(income) {
  const list = readIncome();
  const saved = { id: crypto.randomUUID(), ...income };
  list.push(saved);
  list.sort((a, b) => a.day.localeCompare(b.day));
  localStorage.setItem(INCOME_KEY, JSON.stringify(list));
  return saved;
}

export async function deleteIncome(id) {
  localStorage.setItem(INCOME_KEY, JSON.stringify(readIncome().filter((i) => i.id !== id)));
}

// ── Gastos (en este navegador) ──

const WALLET_KEY = 'ahorro-2027-demo-gastos';

export async function loadWallet() {
  try {
    return JSON.parse(localStorage.getItem(WALLET_KEY)) ?? [];
  } catch {
    return [];
  }
}

export async function addWallet(item) {
  const saved = { id: crypto.randomUUID(), ...item };
  const list = [...await loadWallet(), saved].sort((a, b) => a.day.localeCompare(b.day));
  localStorage.setItem(WALLET_KEY, JSON.stringify(list));
  return saved;
}

export async function deleteWallet(id) {
  localStorage.setItem(WALLET_KEY, JSON.stringify((await loadWallet()).filter((i) => i.id !== id)));
}

// ── Pagos (en este navegador) ──

const BILLS_KEY = 'ahorro-2027-demo-pagos';

function readBills() {
  try {
    return JSON.parse(localStorage.getItem(BILLS_KEY)) ?? { bills: [], payments: [] };
  } catch {
    return { bills: [], payments: [] };
  }
}

function changeBills(change) {
  const data = readBills();
  change(data);
  localStorage.setItem(BILLS_KEY, JSON.stringify(data));
}

export async function loadBills() {
  return readBills();
}

export async function addBill(bill) {
  const saved = { id: crypto.randomUUID(), ...bill };
  changeBills((data) => data.bills.push(saved));
  return saved;
}

export async function updateBill(id, { amount }) {
  changeBills((data) => { data.bills.find((b) => b.id === id).amount = amount; });
}

export async function deleteBill(id) {
  changeBills((data) => {
    data.bills = data.bills.filter((b) => b.id !== id);
    data.payments = data.payments.filter((p) => p.billId !== id);
  });
}

export async function addPayment(payment) {
  const saved = { id: crypto.randomUUID(), ...payment };
  changeBills((data) => data.payments.push(saved));
  return saved;
}

export async function deletePayment(id) {
  changeBills((data) => { data.payments = data.payments.filter((p) => p.id !== id); });
}
