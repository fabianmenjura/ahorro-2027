// Arranque y eventos: une los datos (api), los cálculos (calc) y la pantalla (ui).
import {
  MONTH_NAMES, YEAR, buildYear, entryOf, parseMoney, realInterest, summarizeYear, toCSV,
} from './calc.js';
import {
  $, dayRow, renderCumulative, renderKpis, renderMonthHead, renderMonthTabs, renderQuarters, toast,
} from './ui.js';

const params = new URLSearchParams(window.location.search);
const api = params.has('demo') ? await import('./api-demo.js') : await import('./api.js');

const RATE_KEY = 'ahorro-2027-rate';
const FILTERS = {
  all: () => true,
  pending: (_day, entry) => !entry.done,
  done: (_day, entry) => entry.done,
  strong: (day) => day.weekday === 5 || day.weekday === 6,
};

const state = {
  user: null,
  days: buildYear(),
  entries: new Map(),
  todayIso: localIso(new Date()),
  month: 0,
  view: 'daily',
  filter: 'all',
  rate: Number(localStorage.getItem(RATE_KEY) ?? 9),
};

function localIso(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function show(id) {
  for (const section of ['loading', 'setup', 'login', 'planner']) $(`#${section}`).hidden = section !== id;
}

// ── La URL guarda dónde estás: mes, vista y filtro se pueden recargar y compartir ──

function readUrl() {
  const p = new URLSearchParams(window.location.search);
  const month = Number(p.get('mes'));
  const thisYear = state.todayIso.startsWith(String(YEAR));
  state.month = month >= 1 && month <= 12 ? month - 1 : thisYear ? Number(state.todayIso.slice(5, 7)) - 1 : 0;
  state.view = p.get('vista') === 'trimestres' ? 'quarters' : 'daily';
  state.filter = p.get('filtro') in FILTERS ? p.get('filtro') : 'all';
}

function writeUrl() {
  const p = new URLSearchParams({ mes: String(state.month + 1) });
  if (state.view === 'quarters') p.set('vista', 'trimestres');
  if (state.filter !== 'all') p.set('filtro', state.filter);
  const demo = params.has('demo') ? 'demo&' : '';
  window.history.pushState(null, '', `?${demo}${p}`);
}

// ── Pintar ──

function renderSummary() {
  renderKpis(
    summarizeYear(state.days, state.entries, state.todayIso),
    realInterest(state.days, state.entries, state.rate / 100, state.todayIso),
  );
  renderMonthHead(state.days, state.entries, state.month);
  renderCumulative(state.days, state.entries);
  if (state.view === 'quarters') renderQuarters(state.days, state.entries);
}

function renderTable() {
  const keep = FILTERS[state.filter];
  const rows = state.days
    .filter((day) => day.month === state.month)
    .filter((day) => keep(day, entryOf(state.entries, day.iso)))
    .map((day) => dayRow(day, entryOf(state.entries, day.iso), state.todayIso));
  $('#days-body').replaceChildren(...rows);
  $('#days-empty').hidden = rows.length > 0;
}

function renderAll() {
  renderMonthTabs(state.month);
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.setAttribute('aria-current', tab.dataset.view === state.view ? 'page' : 'false');
  }
  for (const chip of document.querySelectorAll('[data-filter]')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.filter === state.filter));
  }
  $('#view-daily').hidden = state.view !== 'daily';
  $('#view-quarters').hidden = state.view !== 'quarters';
  renderTable();
  renderSummary();
}

// ── Guardar: se pinta al instante y, si la base falla, se deshace y se avisa ──

async function save(changes) {
  const before = changes.map(({ iso }) => [iso, state.entries.get(iso)]);
  for (const { iso, ...entry } of changes) state.entries.set(iso, entry);
  renderSummary();
  try {
    await api.saveEntries(state.user.id, changes);
    return true;
  } catch (error) {
    for (const [iso, entry] of before) {
      if (entry) state.entries.set(iso, entry);
      else state.entries.delete(iso);
    }
    renderTable();
    renderSummary();
    toast(error.message, 'error');
    return false;
  }
}

function onDayChange(event) {
  const input = event.target;
  const { iso, field } = input.dataset;
  if (!iso) return;
  const day = state.days.find((d) => d.iso === iso);
  const next = { iso, ...entryOf(state.entries, iso) };

  if (field === 'amount') {
    const amount = input.value.trim() === '' ? 0 : parseMoney(input.value);
    if (amount === null) {
      toast('Escribe solo el número, por ejemplo 150.000', 'error');
      input.value = next.amount ? next.amount.toLocaleString('es-CO') : '';
      return;
    }
    next.amount = amount;
    input.value = amount ? amount.toLocaleString('es-CO') : '';
  } else if (field === 'note') {
    next.note = input.value.trim().slice(0, 200);
  } else if (field === 'done') {
    next.done = input.checked;
    const amountInput = input.closest('tr').querySelector('[data-field="amount"]');
    if (next.done && next.amount === 0) {
      next.amount = day.quota; // marcar listo un día vacío = ahorré la cuota
      amountInput.value = day.quota.toLocaleString('es-CO');
    } else if (!next.done) {
      next.amount = 0; // quitar «Listo» = ese día no se ahorró
      amountInput.value = '';
    }
    input.closest('tr').classList.toggle('is-done', next.done);
  }
  save([next]);
}

async function fillMonth() {
  const pending = state.days.filter((d) => d.month === state.month && !entryOf(state.entries, d.iso).done);
  if (pending.length === 0) {
    toast('Este mes ya tiene todos los días listos.');
    return;
  }
  const name = MONTH_NAMES[state.month];
  const ok = window.confirm(`¿Marcar como listos los ${pending.length} días pendientes de ${name}? `
    + 'Los días vacíos quedan con su cuota; los que ya tienen un monto lo conservan.');
  if (!ok) return;
  const changes = pending.map((day) => {
    const entry = entryOf(state.entries, day.iso);
    return { iso: day.iso, note: entry.note, done: true, amount: entry.amount || day.quota };
  });
  if (await save(changes)) {
    renderTable();
    renderCumulative(state.days, state.entries);
    toast(`${name}: ${changes.length} días listos.`);
  }
}

function downloadCsv() {
  const blob = new Blob(['﻿', toCSV(state.days, state.entries)], { type: 'text/csv;charset=utf-8' });
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: `ahorro-${YEAR}.csv`,
  });
  link.click();
  URL.revokeObjectURL(link.href);
}

function onRate(value) {
  state.rate = Number(value);
  localStorage.setItem(RATE_KEY, String(state.rate));
  $('#rate-out').textContent = `${state.rate.toLocaleString('es-CO')} % E.A.`;
  renderSummary();
}

// ── Eventos (una sola vez) ──

function bindEvents() {
  $('#days-body').addEventListener('change', onDayChange);
  $('#btn-fill-month').addEventListener('click', fillMonth);
  $('#btn-csv').addEventListener('click', downloadCsv);
  $('#btn-logout').addEventListener('click', () => api.signOut());
  $('#rate').addEventListener('input', (e) => onRate(e.target.value));

  $('#months').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-month]');
    if (!tab) return;
    e.preventDefault();
    state.month = Number(tab.dataset.month);
    writeUrl();
    renderAll();
  });
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      state.view = tab.dataset.view;
      writeUrl();
      renderAll();
    });
  }
  for (const chip of document.querySelectorAll('[data-filter]')) {
    chip.addEventListener('click', () => {
      state.filter = chip.dataset.filter;
      writeUrl();
      renderAll();
    });
  }
  window.addEventListener('popstate', () => {
    readUrl();
    renderAll();
  });

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = e.target.querySelector('button');
    const email = e.target.email.value.trim();
    button.disabled = true;
    try {
      await api.sendLoginLink(email);
      $('#login-msg').textContent = `Listo: revisa ${email} y abre el enlace en este mismo navegador.`;
    } catch (error) {
      $('#login-msg').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

// ── Arranque ──

const LOAD_TIMEOUT_MS = 15_000;

/** La promesa, o un error si no llega a tiempo: la pantalla nunca se queda esperando muda. */
function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function showLoadError(message) {
  const retry = Object.assign(document.createElement('button'), {
    type: 'button',
    className: 'btn btn--primary',
    textContent: 'Recargar',
  });
  retry.addEventListener('click', () => window.location.reload());
  $('#loading').replaceChildren(`${message} `, retry);
}

// La entrada llega por dos lados (el arranque y el aviso de Supabase): la
// segunda vez para la misma persona no hace nada.
let enteredAs;

async function enter(user) {
  const id = user?.id ?? null;
  if (enteredAs !== undefined && enteredAs === id) return;
  enteredAs = id;
  state.user = user;
  $('#user-bar').hidden = !user;
  if (!user) {
    show('login');
    return;
  }
  $('#user-email').textContent = user.email;
  $('#loading').textContent = 'Cargando…';
  show('loading');
  try {
    state.entries = await withTimeout(api.loadEntries(), LOAD_TIMEOUT_MS,
      'Tus datos no cargaron a tiempo.');
  } catch (error) {
    enteredAs = undefined; // que un nuevo intento sí cargue
    showLoadError(error.message);
    return;
  }
  readUrl();
  show('planner');
  renderAll();
}

async function boot() {
  // Desde aquí la app maneja sus propios errores; el vigilante de index.html
  // queda solo para lo que falle antes (un archivo que no bajó).
  $('#loading').dataset.busy = '1';
  $('#demo-band').hidden = !params.has('demo');
  bindEvents();
  $('#rate').value = String(state.rate);
  onRate(state.rate);
  if (!api.isConfigured) {
    show('setup');
    return;
  }
  api.onAuthChange((user) => enter(user));
  let user;
  try {
    user = await withTimeout(api.currentUser(), LOAD_TIMEOUT_MS, 'No se pudo revisar tu sesión.');
  } catch (error) {
    showLoadError(error.message);
    return;
  }
  await enter(user);
}

boot();
