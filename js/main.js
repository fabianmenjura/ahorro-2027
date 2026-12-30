// Arranque y eventos: une los datos (api), los cálculos (calc) y la pantalla (ui).
import {
  MONTH_NAMES, TAXI_GOAL, YEAR, buildTaxiYear, buildYear, entryOf, parseMoney, parseRate, realInterest, shiftMonth, summarizeBoxes, summarizeDays, summarizeIncome, summarizeWallet, summarizeYear, groupThousands,
} from './calc.js';
import {
  $, dayRow, renderBoxes, renderCumulative, renderIncome, renderKpis, renderMenuFigures, renderMonthHead, renderMonthTabs, renderQuarters, renderTaxi, renderWallet, renderWalletCategories, toast,
} from './ui.js';

const params = new URLSearchParams(window.location.search);
const api = params.has('demo') ? await import('./api-demo.js') : await import('./api.js');

const RATE_KEY = 'ahorro-2027-rate';
const VIEWS = ['dias', 'cajitas', 'perla', 'taxi', 'gastos', 'resumen'];
const MENU_TEXTS = {
  dias: ['Días', 'Marcar lo que ahorras cada día'],
  taxi: ['TAXI', 'El otro ahorro del año'],
  cajitas: ['Cajitas', 'Dónde está la plata y qué rinde'],
  perla: ['La Perla', 'Lo que entra y sale del negocio'],
  gastos: ['Gastos', 'En qué se va y qué te entra'],
  resumen: ['Resumen', 'Cómo va todo el año'],
};
const FILTERS = {
  all: () => true,
  pending: (_day, entry) => !entry.done,
  done: (_day, entry) => entry.done,
  strong: (day) => day.strong,
};

const state = {
  user: null,
  // Los dos ahorros por días. Comparten pantalla, pero cada uno tiene su plan y sus datos.
  plans: {
    dias: { key: 'dias', days: buildYear(), entries: new Map() },
    taxi: { key: 'taxi', days: buildTaxiYear(), entries: new Map() },
  },
  todayIso: localIso(new Date()),
  month: 0,
  view: 'dias',
  filter: 'all',
  rate: Number(localStorage.getItem(RATE_KEY) ?? 9),
  boxes: [],
  movements: [],
  incomes: [],
  wallet: [],
  walletMonth: `${localIso(new Date()).slice(0, 7)}-01`,
};

/** El ahorro que se está mirando en la lista de días. */
function currentPlan() {
  return state.plans[state.view === 'taxi' ? 'taxi' : 'dias'];
}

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
  const view = p.get('vista');
  // Las direcciones de antes (?vista=trimestres, ?cajitas=1, ?perla=1) siguen sirviendo.
  state.view = VIEWS.includes(view) ? view
    : view === 'trimestres' ? 'resumen'
      : p.get('cajitas') === '1' ? 'cajitas'
        : p.get('perla') === '1' ? 'perla' : 'dias';
  state.filter = p.get('filtro') in FILTERS ? p.get('filtro') : 'all';
}

function writeUrl() {
  const p = new URLSearchParams({ mes: String(state.month + 1) });
  if (state.view !== 'dias') p.set('vista', state.view);
  if (state.filter !== 'all') p.set('filtro', state.filter);
  const demo = params.has('demo') ? 'demo&' : '';
  window.history.pushState(null, '', `?${demo}${p}`);
}

// ── Pintar ──

function renderSummary() {
  const { dias, taxi } = state.plans;
  renderKpis(
    summarizeYear(dias.days, dias.entries, state.todayIso),
    realInterest(dias.days, dias.entries, state.rate / 100, state.todayIso),
  );
  renderTaxi(summarizeYear(taxi.days, taxi.entries, state.todayIso, TAXI_GOAL));
  const { days, entries } = currentPlan();
  renderMonthHead(days, entries, state.month);
  renderCumulative(days, entries);
  if (state.view === 'resumen') renderQuarters(dias.days, dias.entries);
  renderMenu();
}

function renderTable() {
  const { days, entries } = currentPlan();
  const keep = FILTERS[state.filter];
  const rows = days
    .filter((day) => day.month === state.month)
    .filter((day) => keep(day, entryOf(entries, day.iso)))
    .map((day) => dayRow(day, entryOf(entries, day.iso), state.todayIso));
  $('#days-body').replaceChildren(...rows);
  $('#days-empty').hidden = rows.length > 0;
}

function renderAll() {
  // El TAXI pide casi lo mismo todos los días: «Vie y sáb» no le dice nada.
  if (state.view === 'taxi' && state.filter === 'strong') state.filter = 'all';
  $('[data-filter="strong"]').hidden = state.view === 'taxi';
  renderMonthTabs(state.month);
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.setAttribute('aria-current', tab.dataset.view === state.view ? 'page' : 'false');
  }
  for (const chip of document.querySelectorAll('[data-filter]')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.filter === state.filter));
  }
  for (const panel of document.querySelectorAll('[data-view-panel]')) panel.hidden = !panel.dataset.viewPanel.split(' ').includes(state.view);
  for (const card of document.querySelectorAll('[data-show]')) card.hidden = !card.dataset.show.split(' ').includes(state.view);
  document.body.dataset.view = state.view;
  if (state.view === 'cajitas') renderBoxesPanel();
  renderIncomePanel();
  if (state.view === 'gastos') renderWalletPanel();
  renderTable();
  renderSummary();
  // El mes activo, a la vista en la tira de meses (en el celular no caben todos).
  $('#months [aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/** Al abrir el mes de hoy, lleva la lista a hoy: es el día que se viene a marcar. */
function scrollToToday() {
  if (state.view !== 'dias' && state.view !== 'taxi') return;
  const row = $(`#days-body tr[data-iso="${state.todayIso}"]`);
  row?.scrollIntoView({ block: 'center' });
}

function renderIncomePanel() {
  renderIncome(summarizeIncome(state.incomes, state.todayIso), state.incomes, state.view === 'perla');
  renderMenu();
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
    const out = form.elements.kind.value === 'out';
    const saved = await api.addIncome({ day: form.day.value, amount: out ? -amount : amount, note: form.note.value.trim() });
    state.incomes.push(saved);
    state.incomes.sort((a, b) => a.day.localeCompare(b.day));
    renderIncomePanel();
    form.amount.value = '';
    form.note.value = '';
    toast(`La Perla: ${out ? 'salieron' : 'entraron'} ${amount.toLocaleString('es-CO')}.`);
    form.elements.kind.value = 'in';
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

// ── Gastos ──

function renderWalletPanel() {
  renderWallet(summarizeWallet(state.wallet, state.todayIso, state.walletMonth), state.walletMonth, state.todayIso);
  renderMenu();
}

async function onWalletCreate(event) {
  event.preventDefault();
  const form = event.target;
  const { amount: amountInput, kind, category, note, day } = form.elements;
  const amount = parseMoney(amountInput.value);
  if (!amount) {
    toast('Escribe el monto, por ejemplo 25.000', 'error');
    return;
  }
  const spent = kind.value === 'out';
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const saved = await api.addWallet({
      day: day.value, amount: spent ? -amount : amount, category: category.value, note: note.value.trim(),
    });
    state.wallet.push(saved);
    state.wallet.sort((a, b) => a.day.localeCompare(b.day));
    state.walletMonth = `${saved.day.slice(0, 7)}-01`; // que se vea lo que se acaba de anotar
    renderWalletPanel();
    amountInput.value = '';
    note.value = '';
    toast(`${spent ? 'Gastaste' : 'Te entraron'} ${amount.toLocaleString('es-CO')} · ${saved.category}`);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

async function onWalletClick(event) {
  const button = event.target.closest('[data-delete-wallet]');
  if (!button || !window.confirm('¿Borrar este movimiento?')) return;
  const id = button.dataset.deleteWallet;
  try {
    await api.deleteWallet(id);
    state.wallet = state.wallet.filter((i) => i.id !== id);
    renderWalletPanel();
    toast('Borrado.');
  } catch (error) {
    toast(error.message, 'error');
  }
}

function renderBoxesPanel() {
  renderBoxes(summarizeBoxes(state.boxes, state.movements, state.todayIso), state.movements);
  renderMenu();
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
  const { key, entries } = currentPlan(); // el que se tocó, aunque se cambie de sección mientras guarda
  const before = changes.map(({ iso }) => [iso, entries.get(iso)]);
  for (const { iso, ...entry } of changes) entries.set(iso, entry);
  renderSummary();
  try {
    await api.saveEntries(key, state.user.id, changes);
    return true;
  } catch (error) {
    for (const [iso, entry] of before) {
      if (entry) entries.set(iso, entry);
      else entries.delete(iso);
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
  const { days, entries } = currentPlan();
  const day = days.find((d) => d.iso === iso);
  const next = { iso, ...entryOf(entries, iso) };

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
  const { days, entries } = currentPlan();
  const pending = days.filter((d) => d.month === state.month && !entryOf(entries, d.iso).done);
  if (pending.length === 0) {
    toast('Este mes ya tiene todos los días listos.');
    return;
  }
  const name = MONTH_NAMES[state.month];
  const ok = window.confirm(`¿Marcar como listos los ${pending.length} días pendientes de ${name}? `
    + 'Los días vacíos quedan con su cuota; los que ya tienen un monto lo conservan.');
  if (!ok) return;
  const changes = pending.map((day) => {
    const entry = entryOf(entries, day.iso);
    return { iso: day.iso, note: entry.note, done: true, amount: entry.amount || day.quota };
  });
  if (await save(changes)) {
    renderTable();
    renderSummary();
    toast(`${name}: ${changes.length} días listos.`);
  }
}

/**
 * Pone los puntos de miles mientras se escribe un monto, sin mover el cursor
 * de donde estaba (cuenta los dígitos que quedan a su izquierda).
 */
function onMoneyInput(event) {
  const input = event.target;
  if (!input.matches?.('input.money, input[data-money]')) return;
  const caret = input.selectionStart ?? input.value.length;
  const digitsBefore = input.value.slice(0, caret).replace(/\D/g, '').length;
  const formatted = groupThousands(input.value);
  if (formatted === input.value) return;
  input.value = formatted;
  let pos = 0;
  for (let seen = 0; pos < formatted.length && seen < digitsBefore; pos += 1) {
    if (/\d/.test(formatted[pos])) seen += 1;
  }
  input.setSelectionRange(pos, pos);
}

function onRate(value) {
  state.rate = Number(value);
  localStorage.setItem(RATE_KEY, String(state.rate));
  $('#rate-out').textContent = `${state.rate.toLocaleString('es-CO')} % E.A.`;
  renderSummary();
}

// ── El menú al costado (fijo en el computador; en pantallas angostas se abre y se cierra) ──

/** Lo que lleva cada sección, al lado de su nombre. Gastos dice lo que queda del mes de hoy. */
function renderMenu() {
  const { dias, taxi } = state.plans;
  const month = `${state.todayIso.slice(0, 7)}-01`;
  const [title, sub] = MENU_TEXTS[state.view];
  $('#menu-title').textContent = title;
  $('#menu-sub').textContent = sub;
  const today = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })
    .replace(',', '').replace(' de ', ' '); // «miércoles 30 dic»: cabe en un renglón
  $('#menu-today').textContent = today[0].toUpperCase() + today.slice(1);
  renderMenuFigures({
    dias: summarizeDays(dias.days, dias.entries).saved,
    taxi: summarizeDays(taxi.days, taxi.entries).saved,
    cajitas: summarizeBoxes(state.boxes, state.movements, state.todayIso).total.balance,
    perla: summarizeIncome(state.incomes, state.todayIso).total.net,
    gastos: summarizeWallet(state.wallet, state.todayIso, month).month.net,
  });
}

function setMenu(open) {
  const button = $('#menu-open');
  if ((button.getAttribute('aria-expanded') === 'true') === open) return;
  document.body.classList.toggle('menu-is-open', open);
  button.setAttribute('aria-expanded', String(open));
  // Con el menú abierto, lo de atrás no recibe ni toques ni el teclado.
  for (const node of [$('.top'), ...$('#planner').children]) {
    if (node.id !== 'menu' && node.id !== 'menu-shade') node.inert = open;
  }
  (open ? $('#menu [aria-current="page"]') : button).focus({ preventScroll: true });
}

function goTo(view) {
  setMenu(false);
  if (state.view === view) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  state.view = view;
  writeUrl();
  renderAll();
  window.scrollTo({ top: 0 });
  scrollToToday();
}

/** Lo que se anota a diario, a un toque: abre la sección con el campo listo para escribir. */
function quickEntry(what) {
  const plan = { hoy: 'dias', taxi: 'taxi' }[what];
  if (plan) {
    if (state.todayIso.startsWith(String(YEAR))) state.month = Number(state.todayIso.slice(5, 7)) - 1;
    state.filter = 'all'; // con un filtro puesto, el día de hoy podría no estar en la lista
    goTo(plan);
    renderAll();
    scrollToToday();
    return;
  }
  goTo({ gaste: 'gastos', entro: 'gastos', perla: 'perla', cajita: 'cajitas' }[what]);
  let field;
  if (what === 'gaste' || what === 'entro') {
    const { kind, amount } = $('#wallet-form').elements;
    kind.value = what === 'gaste' ? 'out' : 'in';
    renderWalletCategories(kind.value);
    field = amount;
  } else if (what === 'perla') {
    field = $('#income-form').elements.amount;
  } else {
    // Sin cajitas todavía, lo primero es crear una.
    field = state.boxes.length ? $('#move-form').elements.amount : $('#box-form').elements.name;
  }
  field.focus();
}

// ── Eventos (una sola vez) ──

function bindEvents() {
  $('#days-body').addEventListener('change', onDayChange);
  $('#btn-fill-month').addEventListener('click', fillMonth);
  document.addEventListener('input', onMoneyInput);
  $('#rate').addEventListener('input', (e) => onRate(e.target.value));

  $('#income-form').addEventListener('submit', onIncomeCreate);
  $('#income-form').day.value = state.todayIso;
  $('#income-list').addEventListener('click', onIncomeListClick);
  $('#wallet-form').addEventListener('submit', onWalletCreate);
  $('#wallet-form').elements.day.value = state.todayIso;
  $('#wallet-kind').addEventListener('change', (e) => renderWalletCategories(e.target.value));
  renderWalletCategories('out');
  $('#wallet-days').addEventListener('click', onWalletClick);
  for (const arrow of document.querySelectorAll('[data-wallet-step]')) {
    arrow.addEventListener('click', () => {
      state.walletMonth = shiftMonth(state.walletMonth, Number(arrow.dataset.walletStep));
      renderWalletPanel();
    });
  }
  $('#box-form').addEventListener('submit', onBoxCreate);
  $('#move-form').addEventListener('submit', onMoveCreate);
  $('#move-form').day.value = state.todayIso;
  $('#boxes-list').addEventListener('change', onBoxRate);
  $('#boxes-list').addEventListener('click', onBoxListClick);
  $('#box-moves').addEventListener('click', onMoveListClick);

  $('#months').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-month]');
    if (!tab) return;
    e.preventDefault();
    state.month = Number(tab.dataset.month);
    writeUrl();
    renderAll();
  });
  for (const button of document.querySelectorAll('[data-quick]')) {
    button.addEventListener('click', () => quickEntry(button.dataset.quick));
  }
  $('#menu-open').addEventListener('click', () => setMenu(true));
  $('#menu-close').addEventListener('click', () => setMenu(false));
  $('#menu-shade').addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  window.matchMedia('(max-width: 999px)').addEventListener('change', () => setMenu(false));
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      goTo(tab.dataset.view);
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
    setMenu(false);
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
    // Los dos ahorros, antes de abrir: marcar un día sin haber leído lo suyo lo pisaría.
    const [dias, taxi] = await withTimeout(
      Promise.all([api.loadEntries('dias'), api.loadEntries('taxi')]), LOAD_TIMEOUT_MS, 'Tus datos no cargaron a tiempo.');
    state.plans.dias.entries = dias;
    state.plans.taxi.entries = taxi;
  } catch (error) {
    enteredAs = undefined; // que un nuevo intento sí cargue
    showLoadError(error.message);
    return;
  }
  readUrl();
  show('planner');
  renderAll();
  scrollToToday();
  // Las cajitas cargan aparte: si fallan, la planilla igual queda abierta.
  try {
    const [{ boxes, movements }, incomes, wallet] = await withTimeout(
      Promise.all([api.loadBoxes(), api.loadIncome(), api.loadWallet()]), LOAD_TIMEOUT_MS, 'Tus cajitas no cargaron a tiempo.');
    state.boxes = boxes;
    state.movements = movements;
    state.incomes = incomes;
    state.wallet = wallet;
    if (state.view === 'gastos') renderWalletPanel();
    if (state.view === 'cajitas') renderBoxesPanel();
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
