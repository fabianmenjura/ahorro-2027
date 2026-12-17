// Arranque y eventos: une los datos (api), los cálculos (calc) y la pantalla (ui).
import {
  MONTH_NAMES, YEAR, buildYear, entryOf, parseMoney, parseRate, realInterest, summarizeBoxes, summarizeIncome, summarizeYear, toCSV,
} from './calc.js';
import {
  $, dayRow, renderBoxes, renderCumulative, renderIncome, renderKpis, renderMonthHead, renderMonthTabs, renderQuarters, toast,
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
  boxes: [],
  movements: [],
  boxesOpen: false,
  incomes: [],
  perlaOpen: false,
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
  state.boxesOpen = p.get('cajitas') === '1';
  state.perlaOpen = p.get('perla') === '1';
}

function writeUrl() {
  const p = new URLSearchParams({ mes: String(state.month + 1) });
  if (state.view === 'quarters') p.set('vista', 'trimestres');
  if (state.filter !== 'all') p.set('filtro', state.filter);
  if (state.boxesOpen) p.set('cajitas', '1');
  if (state.perlaOpen) p.set('perla', '1');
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
  $('#btn-boxes').setAttribute('aria-expanded', String(state.boxesOpen));
  $('#boxes').hidden = !state.boxesOpen;
  if (state.boxesOpen) renderBoxesPanel();
  $('#btn-perla').setAttribute('aria-expanded', String(state.perlaOpen));
  $('#perla').hidden = !state.perlaOpen;
  renderIncomePanel();
  $('#view-daily').hidden = state.view !== 'daily';
  $('#view-quarters').hidden = state.view !== 'quarters';
  renderTable();
  renderSummary();
}

function renderIncomePanel() {
  renderIncome(summarizeIncome(state.incomes, state.todayIso), state.incomes, state.perlaOpen);
}

async function onIncomeCreate(event) {
  event.preventDefault();
  const form = event.target;
  const amount = parseMoney(form.amount.value);
  if (!amount) {
    toast('Escribe el monto, por ejemplo 1.500.000', 'error');
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const saved = await api.addIncome({ day: form.day.value, amount, note: form.note.value.trim() });
    state.incomes.push(saved);
    state.incomes.sort((a, b) => a.day.localeCompare(b.day));
    renderIncomePanel();
    form.amount.value = '';
    form.note.value = '';
    toast(`La Perla: anotados ${amount.toLocaleString('es-CO')}.`);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

async function onIncomeListClick(event) {
  const button = event.target.closest('[data-delete-income]');
  if (!button || !window.confirm('¿Borrar esta entrada de La Perla?')) return;
  const id = button.dataset.deleteIncome;
  try {
    await api.deleteIncome(id);
    state.incomes = state.incomes.filter((i) => i.id !== id);
    renderIncomePanel();
    toast('Borrado.');
  } catch (error) {
    toast(error.message, 'error');
  }
}

function renderBoxesPanel() {
  renderBoxes(summarizeBoxes(state.boxes, state.movements, state.todayIso), state.movements);
}

// ── Cajitas: cada cambio va a la base y, si sale bien, se vuelve a pintar ──

async function boxAction(work, okMessage) {
  try {
    await work();
    renderBoxesPanel();
    if (okMessage) toast(okMessage);
    return true;
  } catch (error) {
    toast(error.message, 'error');
    return false;
  }
}

async function onBoxCreate(event) {
  event.preventDefault();
  const form = event.target;
  const name = form.elements.name.value.trim();
  const rate = parseRate(form.rate.value);
  if (!name) return;
  if (rate === null) {
    toast('Escribe la tasa como 8,25 (porcentaje efectivo anual).', 'error');
    return;
  }
  const button = form.querySelector('button');
  button.disabled = true;
  const ok = await boxAction(async () => {
    const box = await api.createBox({ name, rate });
    state.boxes.push(box);
    $('#move-box').value = box.id;
  }, `Cajita «${name}» creada.`);
  button.disabled = false;
  if (ok) {
    form.reset();
    renderBoxesPanel();
    $('#move-box').value = state.boxes.at(-1).id;
  }
}

async function onMoveCreate(event) {
  event.preventDefault();
  const form = event.target;
  const amount = parseMoney(form.amount.value);
  if (!amount) {
    toast('Escribe el monto, por ejemplo 500.000', 'error');
    return;
  }
  const sign = form.kind.value === 'out' ? -1 : 1;
  const move = { boxId: form.box.value, day: form.day.value, amount: sign * amount, note: form.note.value.trim() };
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  const ok = await boxAction(async () => {
    const saved = await api.addMovement(move);
    state.movements.push(saved);
    state.movements.sort((a, b) => a.day.localeCompare(b.day));
  }, sign > 0 ? `Anotado: metiste ${amount.toLocaleString('es-CO')}.` : `Anotado: sacaste ${amount.toLocaleString('es-CO')}.`);
  button.disabled = false;
  if (ok) {
    form.amount.value = '';
    form.note.value = '';
  }
}

async function onBoxRate(event) {
  const input = event.target.closest('[data-rate-box]');
  if (!input) return;
  const box = state.boxes.find((b) => b.id === input.dataset.rateBox);
  const rate = parseRate(input.value);
  if (rate === null) {
    toast('Escribe la tasa como 8,25 (porcentaje efectivo anual).', 'error');
    input.value = box.rate.toLocaleString('es-CO');
    return;
  }
  if (rate === box.rate) return;
  await boxAction(async () => {
    await api.updateBox(box.id, { name: box.name, rate });
    box.rate = rate;
  }, `${box.name}: tasa ${rate.toLocaleString('es-CO')} % E.A.`);
}

async function onBoxListClick(event) {
  const button = event.target.closest('[data-delete-box]');
  if (!button) return;
  const box = state.boxes.find((b) => b.id === button.dataset.deleteBox);
  const count = state.movements.filter((m) => m.boxId === box.id).length;
  const ok = window.confirm(count
    ? `¿Borrar «${box.name}» y sus ${count} movimientos? No se puede deshacer.`
    : `¿Borrar «${box.name}»?`);
  if (!ok) return;
  await boxAction(async () => {
    await api.deleteBox(box.id);
    state.boxes = state.boxes.filter((b) => b.id !== box.id);
    state.movements = state.movements.filter((m) => m.boxId !== box.id);
  }, `«${box.name}» borrada.`);
}

async function onMoveListClick(event) {
  const button = event.target.closest('[data-delete-move]');
  if (!button) return;
  if (!window.confirm('¿Borrar este movimiento?')) return;
  const id = button.dataset.deleteMove;
  await boxAction(async () => {
    await api.deleteMovement(id);
    state.movements = state.movements.filter((m) => m.id !== id);
  }, 'Movimiento borrado.');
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

  $('#btn-boxes').addEventListener('click', () => {
    state.boxesOpen = !state.boxesOpen;
    writeUrl();
    renderAll();
    if (state.boxesOpen) $('#boxes').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#btn-perla').addEventListener('click', () => {
    state.perlaOpen = !state.perlaOpen;
    writeUrl();
    renderAll();
    if (state.perlaOpen) $('#perla').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#income-form').addEventListener('submit', onIncomeCreate);
  $('#income-form').day.value = state.todayIso;
  $('#income-list').addEventListener('click', onIncomeListClick);
  $('#box-form').addEventListener('submit', onBoxCreate);
  $('#move-form').addEventListener('submit', onMoveCreate);
  $('#move-form').day.value = state.todayIso;
  $('#boxes-list').addEventListener('change', onBoxRate);
  $('#boxes-list').addEventListener('click', onBoxListClick);
  $('#box-moves').addEventListener('click', onMoveListClick);

  const dialog = $('#password-dialog');
  $('#btn-password').addEventListener('click', () => {
    $('#password-form').reset();
    $('#password-form').username.value = state.user?.email ?? '';
    $('#password-msg').textContent = '';
    dialog.showModal();
  });
  $('#btn-password-cancel').addEventListener('click', () => dialog.close());
  $('#password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.password.value !== form.password2.value) {
      $('#password-msg').textContent = 'Las dos contraseñas no son iguales.';
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api.setPassword(form.password.value);
      dialog.close();
      toast('Contraseña guardada: la próxima vez entras con ella.');
    } catch (error) {
      $('#password-msg').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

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
    const form = e.target;
    const button = form.querySelector('button');
    button.disabled = true;
    $('#login-msg').textContent = '';
    try {
      await api.signInWithPassword(form.email.value.trim(), form.password.value);
      // Entrar lo avisa Supabase (onAuthChange) y la planilla se abre sola.
    } catch (error) {
      $('#login-msg').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  $('#btn-login-link').addEventListener('click', async (e) => {
    const field = $('#login-email');
    const email = field.value.trim();
    if (!email || !field.checkValidity()) {
      $('#login-msg').textContent = 'Escribe primero tu correo.';
      field.focus();
      return;
    }
    e.target.disabled = true;
    try {
      await api.sendLoginLink(email);
      $('#login-msg').textContent = `Listo: revisa ${email} y abre el enlace en este mismo navegador.`;
    } catch (error) {
      $('#login-msg').textContent = error.message;
    } finally {
      e.target.disabled = false;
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
  // Las cajitas cargan aparte: si fallan, la planilla igual queda abierta.
  try {
    const [{ boxes, movements }, incomes] = await withTimeout(
      Promise.all([api.loadBoxes(), api.loadIncome()]), LOAD_TIMEOUT_MS, 'Tus cajitas no cargaron a tiempo.');
    state.boxes = boxes;
    state.movements = movements;
    state.incomes = incomes;
    if (state.boxesOpen) renderBoxesPanel();
    renderIncomePanel();
  } catch (error) {
    toast(error.message, 'error');
  }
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
