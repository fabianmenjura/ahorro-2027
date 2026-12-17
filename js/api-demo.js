// Modo demo (?demo en la URL): la misma interfaz que api.js pero guardando en
// este navegador. Sirve para mirar la planilla antes de conectar Supabase.
const KEY = 'ahorro-2027-demo';
const DEMO_USER = { id: 'demo', email: 'demo (solo en este navegador)' };

export const isConfigured = true;
export const isDemo = true;

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export async function currentUser() {
  return DEMO_USER;
}

export function onAuthChange() {}

export async function sendLoginLink() {}

export async function signOut() {
  localStorage.removeItem(KEY);
  window.location.search = '';
}

export async function loadEntries() {
  return new Map(Object.entries(read()));
}

export async function saveEntries(_userId, list) {
  const all = read();
  for (const { iso, amount, note, done } of list) all[iso] = { amount, note, done };
  localStorage.setItem(KEY, JSON.stringify(all));
}
