// Todo lo que habla con Supabase vive aquí. El resto de la app no sabe que
// existe Supabase: si mañana cambia la base, solo cambia este archivo.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { YEAR } from './calc.js';

// Los dos ahorros por días: el de la planilla y el TAXI.
const TABLES = { dias: 'savings_entries', taxi: 'taxi_entries' };

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/** La conexión, con la sesión de quien entró. Fuera de aquí solo la usa shop-api.js. */
export const client = isConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

/** Un error de Supabase con un mensaje que se le puede mostrar a la persona. */
export function fail(error, fallback) {
  console.error(error);
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  throw new Error(offline ? 'Sin internet: no se pudo guardar.' : fallback);
}

export async function currentUser() {
  const { data } = await client.auth.getSession();
  return data.session?.user ?? null;
}

/**
 * Avisa cuando entra o sale alguien. supabase-js corre este aviso con su
 * candado de sesión tomado y espera a que termine: si desde aquí se le pide
 * algo a la base (que necesita ese mismo candado), los dos se esperan para
 * siempre y la página queda en «Cargando…». Por eso el aviso sale después,
 * con setTimeout, ya con el candado suelto.
 */
export function onAuthChange(callback) {
  client.auth.onAuthStateChange((_event, session) => {
    const user = session?.user ?? null;
    setTimeout(() => callback(user), 0);
  });
}

/** Entra con correo y contraseña. */
export async function signInWithPassword(email, password) {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) fail(error, error.status === 400
    ? 'El correo o la contraseña no coinciden. Si aún no le has puesto contraseña, entra con el enlace al correo y créala.'
    : error.status === 429 ? 'Demasiados intentos. Espera unos minutos.' : 'No se pudo entrar. Intenta de nuevo.');
}

/** Manda un enlace de entrada al correo (la primera vez, o si se olvidó la contraseña). */
export async function sendLoginLink(email) {
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + window.location.pathname },
  });
  if (error) fail(error, error.status === 429
    ? 'Ya se mandaron varios enlaces. Espera unos minutos.'
    : 'No se pudo mandar el enlace. Revisa el correo.');
}

/** Lo escrito en el año en un ahorro ('dias' o 'taxi'), como Map("2027-01-01" → { amount, note, done }). */
export async function loadEntries(plan) {
  const { data, error } = await client
    .from(TABLES[plan])
    .select('day, amount, note, done')
    .gte('day', `${YEAR}-01-01`)
    .lte('day', `${YEAR}-12-31`);
  if (error) fail(error, 'No se pudieron cargar tus datos.');
  return new Map(data.map((row) => [row.day, { amount: Number(row.amount), note: row.note, done: row.done }]));
}

/** Guarda uno o varios días (crea o reemplaza el renglón de cada fecha). */
export async function saveEntries(plan, userId, list) {
  const rows = list.map(({ iso, amount, note, done }) => ({ user_id: userId, day: iso, amount, note, done }));
  const { error } = await client.from(TABLES[plan]).upsert(rows, { onConflict: 'user_id,day' });
  if (error) fail(error, 'No se pudo guardar. Intenta de nuevo.');
}

// ── Cajitas ──

const toBox = (row) => ({ id: row.id, name: row.name, rate: Number(row.rate_ea) });
const toMove = (row) => ({ id: row.id, boxId: row.box_id, day: row.day, amount: Number(row.amount), note: row.note });

/** Las cajitas y todo lo que ha entrado y salido de ellas. */
export async function loadBoxes() {
  const [boxes, moves] = await Promise.all([
    client.from('savings_boxes').select('id, name, rate_ea').order('created_at'),
    client.from('box_movements').select('id, box_id, day, amount, note').order('day').order('created_at'),
  ]);
  if (boxes.error || moves.error) fail(boxes.error ?? moves.error, 'No se pudieron cargar tus cajitas.');
  return { boxes: boxes.data.map(toBox), movements: moves.data.map(toMove) };
}

export async function createBox({ name, rate }) {
  const { data, error } = await client.from('savings_boxes').insert({ name, rate_ea: rate }).select('id, name, rate_ea').single();
  if (error) fail(error, 'No se pudo crear la cajita.');
  return toBox(data);
}

export async function updateBox(id, { name, rate }) {
  const { error } = await client.from('savings_boxes').update({ name, rate_ea: rate }).eq('id', id);
  if (error) fail(error, 'No se pudo guardar la cajita.');
}

export async function deleteBox(id) {
  const { error } = await client.from('savings_boxes').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar la cajita.');
}

export async function addMovement({ boxId, day, amount, note }) {
  const { data, error } = await client.from('box_movements')
    .insert({ box_id: boxId, day, amount, note }).select('id, box_id, day, amount, note').single();
  if (error) fail(error, 'No se pudo guardar el movimiento.');
  return toMove(data);
}

export async function deleteMovement(id) {
  const { error } = await client.from('box_movements').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar el movimiento.');
}

// ── La Perla ──

const toIncome = (row) => ({ id: row.id, day: row.day, amount: Number(row.amount), note: row.note });

export async function loadIncome() {
  const { data, error } = await client.from('business_income')
    .select('id, day, amount, note').order('day').order('created_at');
  if (error) fail(error, 'No se pudo cargar lo de La Perla.');
  return data.map(toIncome);
}

export async function addIncome({ day, amount, note }) {
  const { data, error } = await client.from('business_income')
    .insert({ day, amount, note }).select('id, day, amount, note').single();
  if (error) fail(error, 'No se pudo guardar.');
  return toIncome(data);
}

export async function deleteIncome(id) {
  const { error } = await client.from('business_income').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar.');
}

// ── Gastos ──

const toWallet = (row) => ({ id: row.id, day: row.day, amount: Number(row.amount), category: row.category, note: row.note });
const WALLET_COLUMNS = 'id, day, amount, category, note';

export async function loadWallet() {
  const { data, error } = await client.from('wallet_entries').select(WALLET_COLUMNS).order('day').order('created_at');
  if (error) fail(error, 'No se pudieron cargar tus gastos.');
  return data.map(toWallet);
}

export async function addWallet({ day, amount, category, note }) {
  const { data, error } = await client.from('wallet_entries')
    .insert({ day, amount, category, note }).select(WALLET_COLUMNS).single();
  if (error) fail(error, 'No se pudo guardar.');
  return toWallet(data);
}

export async function deleteWallet(id) {
  const { error } = await client.from('wallet_entries').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar.');
}

// ── Pagos: cuentas por pagar y lo que ya se pagó ──

const toBill = (row) => ({ id: row.id, name: row.name, kind: row.kind, amount: Number(row.amount), due: row.due, monthly: row.monthly, total: row.total, owed: row.owed });
const toPayment = (row) => ({ id: row.id, billId: row.bill_id, due: row.due, day: row.day, amount: Number(row.amount), walletId: row.wallet_id, part: row.part });
const BILL_COLUMNS = 'id, name, kind, amount, due, monthly, total, owed';
const PAYMENT_COLUMNS = 'id, bill_id, due, day, amount, wallet_id, part';

export async function loadBills() {
  const [bills, payments] = await Promise.all([
    client.from('bills').select(BILL_COLUMNS).order('created_at'),
    client.from('bill_payments').select(PAYMENT_COLUMNS).order('day').order('created_at'),
  ]);
  const error = bills.error ?? payments.error;
  if (error) fail(error, 'No se pudieron cargar tus pagos.');
  return { bills: bills.data.map(toBill), payments: payments.data.map(toPayment) };
}

export async function addBill({ name, kind, amount, due, monthly, total, owed }) {
  const { data, error } = await client.from('bills')
    .insert({ name, kind, amount, due, monthly, total, owed }).select(BILL_COLUMNS).single();
  if (error) fail(error, 'No se pudo guardar.');
  return toBill(data);
}

export async function updateBill(id, { amount }) {
  const { error } = await client.from('bills').update({ amount }).eq('id', id);
  if (error) fail(error, 'No se pudo cambiar el valor.');
}

export async function deleteBill(id) {
  const { error } = await client.from('bills').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar.');
}

export async function addPayment({ billId, due, day, amount, walletId, part }) {
  const { data, error } = await client.from('bill_payments')
    .insert({ bill_id: billId, due, day, amount, wallet_id: walletId, part }).select(PAYMENT_COLUMNS).single();
  if (error) fail(error, 'No se pudo guardar el pago.');
  return toPayment(data);
}

export async function deletePayment(id) {
  const { error } = await client.from('bill_payments').delete().eq('id', id);
  if (error) fail(error, 'No se pudo deshacer el pago.');
}
