// Todo lo que habla con Supabase vive aquí. El resto de la app no sabe que
// existe Supabase: si mañana cambia la base, solo cambia este archivo.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { YEAR } from './calc.js';

const TABLE = 'savings_entries';

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const client = isConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

/** Un error de Supabase con un mensaje que se le puede mostrar a la persona. */
function fail(error, fallback) {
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

/** Manda un enlace de entrada al correo (sin contraseña). */
export async function sendLoginLink(email) {
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + window.location.pathname },
  });
  if (error) fail(error, error.status === 429
    ? 'Ya se mandaron varios enlaces. Espera unos minutos.'
    : 'No se pudo mandar el enlace. Revisa el correo.');
}

export async function signOut() {
  await client.auth.signOut();
}

/** Lo escrito en el año, como Map("2027-01-01" → { amount, note, done }). */
export async function loadEntries() {
  const { data, error } = await client
    .from(TABLE)
    .select('day, amount, note, done')
    .gte('day', `${YEAR}-01-01`)
    .lte('day', `${YEAR}-12-31`);
  if (error) fail(error, 'No se pudieron cargar tus datos.');
  return new Map(data.map((row) => [row.day, { amount: Number(row.amount), note: row.note, done: row.done }]));
}

/** Guarda uno o varios días (crea o reemplaza el renglón de cada fecha). */
export async function saveEntries(userId, list) {
  const rows = list.map(({ iso, amount, note, done }) => ({ user_id: userId, day: iso, amount, note, done }));
  const { error } = await client.from(TABLE).upsert(rows, { onConflict: 'user_id,day' });
  if (error) fail(error, 'No se pudo guardar. Intenta de nuevo.');
}
