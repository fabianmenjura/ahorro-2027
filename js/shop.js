// «Mi negocio»: vender, inventario, compras, clientes e informes. Une sus datos
// (shop-api), sus cálculos (shop-calc) y su pantalla (shop-ui). Con el resto de
// la página solo comparte lo que recibe en createShop.
import { MONTH_NAMES, formatMoney, groupThousands, parseMoney } from './calc.js';
import {
  LOW_STOCK, MAX_QTY, groupingsOf, parseQty, periodOf, previousPeriod, reportOf, shiftPeriod, summarizeCustomers, summarizeStock, totalsOf,
} from './shop-calc.js';
import {
  plain, renderBuyKpis, renderCart, renderCartTotals, renderCustomer, renderCustomerPicks, renderCustomers, renderEntries, renderMargin, renderProductPicks, renderProducts, renderReport, renderSales, renderSellKpis, renderStockKpis, renderTiles,
} from './shop-ui.js';
import { $, dayLabel, shortDay, toast } from './ui.js';

export const SHOP_VIEWS = ['vender', 'inventario', 'compras', 'clientes', 'informes'];
const SALES_PAGE = 30;
const AGAINST = { semana: 'la semana pasada', mes: 'el mes pasado', ano: 'el año pasado', rango: 'el período anterior' };

/**
 * api: shop-api.js o shop-api-demo.js. today: "2027-01-05". onChange: avisa que
 * cambió una cifra del menú o de Inicio. goTo(vista, { customer }): navega.
 */
export function createShop({ api, today, onChange, goTo }) {
  const data = { products: [], customers: [], entries: [], sales: [] };
  const screen = {
    message: 'Cargando…', // null cuando ya se leyó todo
    customer: null, // el cliente abierto
    cart: [], // [{ product, qty, price, cost, stock }]
    allTiles: false,
    salesShown: SALES_PAGE,
    filter: 'all', // inventario: all | low | archived
    report: { mode: 'mes', anchor: today, from: `${today.slice(0, 7)}-01`, to: today, by: null },
  };
  // Lo que sale de `data`. Se recalcula al cambiar un dato, no en cada pintada.
  let stock = new Map();
  let bought = new Map();
  let productById = new Map();
  let customerById = new Map();

  function recompute() {
    stock = summarizeStock(data.products, data.entries, data.sales);
    bought = summarizeCustomers(data.sales);
    productById = new Map(data.products.map((p) => [p.id, p]));
    customerById = new Map(data.customers.map((c) => [c.id, c]));
    // La venta a medio armar sigue a las existencias: si llegó o se quitó producto, se nota.
    screen.cart = screen.cart
      .map((line) => ({ ...line, stock: stock.get(line.product.id)?.stock ?? 0, cost: stock.get(line.product.id)?.cost ?? 0 }))
      .map((line) => ({ ...line, qty: Math.min(line.qty, line.stock) }))
      .filter((line) => line.qty > 0);
  }

  const byName = (a, b) => a.name.localeCompare(b.name, 'es');
  const byDay = (a, b) => a.day.localeCompare(b.day);
  const active = (list) => list.filter((x) => !x.archived);
  const named = (list, name) => active(list).find((x) => plain(x.name) === plain(name)) ?? null;
  const isLow = (p) => stock.get(p.id).stock <= p.minStock;
  const salesIn = (from, to) => data.sales.filter((s) => s.day >= from && s.day <= to);
  const salesTotals = (list) => ({ ...totalsOf(list.flatMap((s) => s.items)), count: list.length });
  const thisMonth = () => periodOf('mes', today);

  /** Guarda algo con el botón apagado y vuelve a pintar; si falla, lo dice. */
  async function save(form, work) {
    const button = form?.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      await work();
      return true;
    } catch (error) {
      // Con un diálogo abierto, el aviso de abajo queda tapado: va adentro.
      const inside = form?.closest('dialog')?.querySelector('[data-error]');
      if (inside) inside.textContent = error.message;
      else toast(error.message, 'error');
      return false;
    } finally {
      if (button) button.disabled = false;
      // También si falló a mitad de camino: lo que sí alcanzó a guardarse se ve.
      recompute();
      render();
      onChange();
    }
  }

  // ── Vender ──

  function renderSell() {
    renderSellKpis(salesTotals(salesIn(today, today)), salesTotals(salesIn(thisMonth().from, thisMonth().to)));
    renderProductTiles();
    renderCart(screen.cart);
    renderCustomerField();
    const shown = data.sales.slice(-screen.salesShown);
    renderSales('#sales-list', shown, { products: productById, customers: customerById, todayIso: today, none: 'Cuando registres la primera venta, aquí queda el historial.' });
    $('#sales-more').hidden = data.sales.length <= shown.length;
  }

  /** Los que más se venden, primero; los agotados, al final. */
  function renderProductTiles() {
    const query = $('#sell-search').value;
    const found = active(data.products)
      .filter((p) => plain(p.name).includes(plain(query)))
      .map((product) => ({ product, ...stock.get(product.id), inCart: screen.cart.find((l) => l.product.id === product.id)?.qty ?? 0 }))
      .sort((a, b) => (b.stock > 0) - (a.stock > 0) || b.sold - a.sold || byName(a.product, b.product));
    const limit = screen.allTiles || query.trim() ? Infinity : window.matchMedia('(max-width: 640px)').matches ? 6 : 12;
    renderTiles({ products: found.slice(0, limit), hidden: Math.max(found.length - limit, 0), query: query.trim(), any: active(data.products).length > 0 });
  }

  function renderCustomerField() {
    const typed = $('#sell-form').elements.customer.value.trim();
    const chosen = named(data.customers, typed);
    const recent = active(data.customers)
      .filter((c) => c !== chosen && plain(c.name).includes(plain(typed)))
      .sort((a, b) => (bought.get(b.id)?.last ?? '').localeCompare(bought.get(a.id)?.last ?? '') || byName(a, b));
    renderCustomerPicks(chosen ? [] : recent.slice(0, 5), typed, chosen);
  }

  function addToCart(id) {
    const product = productById.get(id);
    const { stock: left, cost } = stock.get(id);
    const line = screen.cart.find((l) => l.product.id === id);
    if (left <= (line?.qty ?? 0)) {
      toast(left > 0 ? `Solo hay ${left} de ${product.name}.` : `No queda ${product.name}. Anota la compra y ya lo puedes vender.`, 'error');
      return;
    }
    if (line) line.qty += 1;
    else screen.cart.push({ product, qty: 1, price: product.price, cost: cost ?? 0, stock: left });
    renderCart(screen.cart);
    renderProductTiles();
  }

  function dropFromCart(id) {
    screen.cart = screen.cart.filter((l) => l.product.id !== id);
    renderCart(screen.cart);
    renderProductTiles();
  }

  function setQty(line, qty) {
    if (qty < 1) {
      dropFromCart(line.product.id);
      return;
    }
    if (qty > line.stock) toast(`Solo hay ${line.stock} de ${line.product.name}.`, 'error');
    line.qty = Math.min(qty, line.stock);
    $(`[data-qty="${line.product.id}"]`).value = String(line.qty);
    renderCartTotals(screen.cart);
    renderProductTiles();
  }

  function onCartClick(event) {
    const { drop, step } = event.target.closest('button')?.dataset ?? {};
    if (drop) dropFromCart(drop);
    if (!step) return;
    const line = screen.cart.find((l) => l.product.id === event.target.closest('[data-line]').dataset.line);
    setQty(line, line.qty + Number(step));
  }

  function onCartInput(event) {
    const { price } = event.target.dataset;
    if (!price) return;
    screen.cart.find((l) => l.product.id === price).price = parseMoney(event.target.value) ?? 0;
    renderCartTotals(screen.cart);
  }

  /** La cantidad escrita a mano vale al salir del campo: a medio escribir no dice nada. */
  function onCartChange(event) {
    const { qty } = event.target.dataset;
    if (!qty) return;
    const line = screen.cart.find((l) => l.product.id === qty);
    setQty(line, parseQty(event.target.value) ?? line.qty);
  }

  async function onSell(event) {
    event.preventDefault();
    const form = event.target;
    const { customer: customerInput, note, day } = form.elements;
    if (screen.cart.length === 0) return;
    const free = screen.cart.find((l) => l.price === 0);
    if (free && !window.confirm(`«${free.product.name}» va en $0. ¿Lo estás regalando?`)) return;
    const name = customerInput.value.trim();
    const { total } = totalsOf(screen.cart);
    const done = await save(form, async () => {
      let customer = name ? named(data.customers, name) : null;
      if (name && !customer) {
        customer = await api.createCustomer({ name, phone: '', note: '', archived: false });
        data.customers.push(customer);
      }
      data.sales.push(await api.addSale({
        day: day.value,
        customerId: customer?.id ?? null,
        note: note.value.trim(),
        items: screen.cart.map(({ product, qty, price, cost }) => ({ productId: product.id, qty, price, cost })),
      }));
      data.sales.sort(byDay);
      screen.cart = [];
      form.reset();
      day.value = today;
      $('#sell-search').value = '';
    });
    if (done) toast(`Vendido: ${formatMoney(total)}${name ? ` a ${name}` : ''}.`);
  }

  async function removeSale(id) {
    const sale = data.sales.find((s) => s.id === id);
    if (!window.confirm(`¿Borrar esta venta de ${formatMoney(totalsOf(sale.items).total)}? Los productos vuelven al inventario.`)) return;
    if (await save(null, async () => {
      await api.deleteSale(id);
      data.sales = data.sales.filter((s) => s.id !== id);
    })) toast('Venta borrada: los productos volvieron al inventario.');
  }

  // ── Inventario ──

  function renderInventory() {
    const products = active(data.products);
    const low = products.filter(isLow).length;
    const total = { value: 0, units: 0, selling: 0, low };
    for (const p of products) {
      const { stock: left, value } = stock.get(p.id);
      total.value += value;
      total.units += Math.max(left, 0);
      total.selling += Math.max(left, 0) * p.price;
    }
    renderStockKpis(total);

    const archived = data.products.filter((p) => p.archived);
    if (screen.filter === 'archived' && archived.length === 0) screen.filter = 'all';
    const counts = { all: products.length, low, archived: archived.length };
    for (const chip of document.querySelectorAll('[data-stock-filter]')) {
      const key = chip.dataset.stockFilter;
      chip.setAttribute('aria-pressed', String(key === screen.filter));
      chip.querySelector('span').textContent = counts[key];
      chip.hidden = key === 'archived' && archived.length === 0;
    }
    const query = plain($('#product-search').value);
    const rows = (screen.filter === 'archived' ? archived : products.filter((p) => screen.filter === 'all' || isLow(p)))
      .filter((p) => plain(p.name).includes(query))
      .sort(byName)
      .map((product) => ({ product, ...stock.get(product.id) }));
    renderProducts(rows, query ? 'Ningún producto se llama así.' : screen.filter === 'low' ? 'Nada está por acabarse.' : 'Crea tu primer producto con el botón de arriba.');
  }

  let editing = null; // el producto o el cliente abierto en su diálogo; null = uno nuevo

  function openDialog(id, title) {
    const dialog = $(id);
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('[data-error]').textContent = '';
    dialog.showModal();
  }

  function openProduct(id = null) {
    editing = id ? productById.get(id) : null;
    const form = $('#product-form');
    form.reset();
    const { name, price, stock: qty, min } = form.elements;
    min.value = String(editing?.minStock ?? LOW_STOCK);
    if (editing) {
      name.value = editing.name;
      price.value = groupThousands(editing.price);
      qty.value = String(stock.get(id).stock);
    }
    $('#product-stock-ask').textContent = editing ? '¿Cuántas hay?' : '¿Cuántas tienes ya?';
    $('#product-stock-hint').textContent = editing ? 'Cambia la cantidad solo si contaste y no cuadra. Lo que compres va en Compras.' : 'Si todavía no tienes, déjalo vacío y anota la compra después.';
    const history = editing && data.sales.some((s) => s.items.some((i) => i.productId === id));
    const remove = $('#product-remove');
    remove.hidden = !editing;
    remove.textContent = editing?.archived ? 'Volver a venderlo' : history ? 'Archivar: ya no lo vendo' : 'Borrar producto';
    remove.dataset.how = editing?.archived ? 'restore' : history ? 'archive' : 'delete';
    onProductInput();
    openDialog('#product-dialog', editing ? 'Editar producto' : 'Nuevo producto');
  }

  /** El margen en vivo, y el costo solo cuando hay algo que costear. */
  function onProductInput() {
    const { price, stock: qty, cost } = $('#product-form').elements;
    const starting = !editing && parseQty(qty.value) !== null;
    $('#product-cost').hidden = !starting;
    cost.required = starting;
    renderMargin('#product-margin', editing ? stock.get(editing.id).cost : starting ? parseMoney(cost.value) : null, parseMoney(price.value));
  }

  async function onProductSave(event) {
    event.preventDefault();
    const form = event.target;
    const field = form.elements;
    const wrong = (text) => { form.querySelector('[data-error]').textContent = text; };
    const price = parseMoney(field.price.value);
    const minStock = field.min.value.trim() === '' ? 0 : parseQty(field.min.value, 0);
    const count = field.stock.value.trim() === '' ? 0 : parseQty(field.stock.value, 0);
    const cost = parseMoney(field.cost.value);
    if (!price) return wrong('Escribe a cuánto lo vendes, por ejemplo 4.000.');
    const before = editing ? stock.get(editing.id).stock : 0;
    const same = editing && field.stock.value.trim() === String(before);
    if (minStock === null || (count === null && !same)) return wrong(`Las cantidades van en número entero, hasta ${groupThousands(MAX_QTY)}.`);
    if (!editing && count > 0 && cost === null) return wrong('Escribe cuánto te costó cada una, por ejemplo 2.500.');
    const product = { name: field.name.value.trim(), price, minStock, archived: editing?.archived ?? false };
    const isNew = !editing;
    const done = await save(form, async () => {
      if (isNew) {
        const { id } = await api.createProduct(product);
        data.products.push({ ...product, id });
        if (count > 0) {
          data.entries.push(await api.addEntry({ productId: id, day: today, kind: 'initial', qty: count, cost, note: '' }).catch(() => {
            throw new Error(`${product.name} quedó creado, pero no se guardó cuántas tienes. Anótalas en Compras.`);
          }));
        }
      } else {
        await api.updateProduct(editing.id, product);
        Object.assign(editing, product);
        if (!same && count !== before) data.entries.push(await api.addEntry({ productId: editing.id, day: today, kind: 'adjust', qty: count - before, cost: null, note: '' }));
      }
      data.entries.sort(byDay);
    });
    if (!done) return undefined;
    $('#product-dialog').close();
    return toast(isNew ? `Creado: ${product.name}.` : `Guardado: ${product.name}.`);
  }

  async function onProductRemove(event) {
    const { how } = event.target.dataset;
    const { id, name } = editing;
    if (how === 'delete' && !window.confirm(`¿Borrar «${name}» y sus compras? No se puede deshacer.`)) return;
    const done = await save($('#product-form'), async () => {
      if (how === 'delete') {
        await api.deleteProduct(id);
        data.products = data.products.filter((p) => p.id !== id);
        data.entries = data.entries.filter((e) => e.productId !== id);
      } else {
        const product = { ...editing, archived: how === 'archive' };
        await api.updateProduct(id, product);
        editing.archived = product.archived;
      }
      screen.cart = screen.cart.filter((l) => l.product.id !== id);
    });
    if (!done) return;
    $('#product-dialog').close();
    toast({ delete: `Borrado: ${name}.`, archive: `${name} ya no sale para vender. Su historia se queda.`, restore: `${name} vuelve a salir para vender.` }[how]);
  }

  // ── Compras ──

  function renderPurchases() {
    const { from, to } = thisMonth();
    const month = data.entries.filter((e) => e.kind === 'purchase' && e.day >= from && e.day <= to);
    renderBuyKpis({
      month: month.reduce((sum, e) => sum + e.qty * e.cost, 0),
      units: month.reduce((sum, e) => sum + e.qty, 0),
      count: month.length,
      value: active(data.products).reduce((sum, p) => sum + stock.get(p.id).value, 0),
    });
    renderBuyForm();
    renderEntries(data.entries, productById, today);
  }

  /** Lo escrito en el formulario de compra: qué producto es, cuántas y a cómo salió cada una. */
  function readBuy() {
    const { product, qty, cost, mode, price } = $('#buy-form').elements;
    const name = product.value.trim();
    const units = parseQty(qty.value);
    const paid = parseMoney(cost.value);
    const each = paid === null || (mode.value === 'all' && !units) ? null : mode.value === 'all' ? Math.round(paid / units) : paid;
    return { name, product: named(data.products, name), units, cost: each, price: parseMoney(price.value) };
  }

  function renderBuyForm() {
    const buy = readBuy();
    const found = active(data.products)
      .filter((p) => p !== buy.product && plain(p.name).includes(plain(buy.name)))
      .sort((a, b) => isLow(b) - isLow(a) || stock.get(b.id).sold - stock.get(a.id).sold || byName(a, b)); // lo que se acaba, primero
    renderProductPicks(buy.product ? [] : found.slice(0, 6), buy.name, buy.product);
    const { profit, total } = totalsOf([{ qty: buy.units ?? 0, price: buy.price ?? 0, cost: buy.cost ?? 0 }]);
    renderMargin('#buy-margin', buy.cost, buy.price, buy.units > 1 ? `Si vendes las ${buy.units}: ${formatMoney(total)}, y ${profit < 0 ? 'pierdes' : 'ganas'} ${formatMoney(Math.abs(profit))}.` : '');
  }

  function pickProduct(id) {
    const product = productById.get(id);
    const { product: input, qty, price } = $('#buy-form').elements;
    input.value = product.name;
    price.value = groupThousands(product.price);
    renderBuyForm();
    qty.focus();
  }

  function onBuyInput(event) {
    // Al completar el nombre de uno que ya existe, su precio de venta se llena solo.
    if (event.target.name === 'product') {
      const { product } = readBuy();
      if (product) $('#buy-form').elements.price.value = groupThousands(product.price);
    }
    renderBuyForm();
  }

  async function onBuy(event) {
    event.preventDefault();
    const form = event.target;
    const { name, units, cost, price, product: known } = readBuy();
    if (!units) return toast('Escribe cuántas compraste, por ejemplo 24.', 'error');
    if (cost === null) return toast('Escribe cuánto costó, por ejemplo 2.500.', 'error');
    if (!price) return toast('Escribe a cuánto lo vendes.', 'error');
    const { note, day } = form.elements;
    const done = await save(form, async () => {
      let product = known;
      if (!product) {
        product = await api.createProduct({ name, price, minStock: LOW_STOCK, archived: false });
        data.products.push(product);
      }
      data.entries.push(await api.addEntry({ productId: product.id, day: day.value, kind: 'purchase', qty: units, cost, note: note.value.trim() }));
      data.entries.sort(byDay);
      if (product.price !== price) {
        await api.updateProduct(product.id, { ...product, price });
        product.price = price;
      }
      form.reset();
      day.value = today;
    });
    if (done) toast(`Comprado: ${units} × ${known?.name ?? name}.`);
    return undefined;
  }

  async function removeEntry(id) {
    const entry = data.entries.find((e) => e.id === id);
    const product = productById.get(entry.productId);
    const left = stock.get(product.id).stock;
    if (left < entry.qty) {
      toast(`Ya vendiste de esas ${entry.qty}: solo quedan ${left}. Si el conteo no cuadra, corrígelo en Inventario.`, 'error');
      return;
    }
    if (!window.confirm(`¿Borrar esta entrada de ${product.name}? Sale del inventario.`)) return;
    if (await save(null, async () => {
      await api.deleteEntry(id);
      data.entries = data.entries.filter((e) => e.id !== id);
    })) toast('Borrado.');
  }

  // ── Clientes ──

  function renderCustomerView() {
    const customer = customerById.get(screen.customer) ?? null;
    $('#customers-index').hidden = Boolean(customer);
    $('#customer-page').hidden = !customer;
    if (customer) {
      const theirs = data.sales.filter((s) => s.customerId === customer.id);
      const report = theirs.length ? reportOf(theirs, theirs[0].day, theirs.at(-1).day, 'mes') : null;
      renderCustomer(customer, bought.get(customer.id) ?? { total: 0, count: 0, units: 0, profit: 0, last: '' }, (report?.products ?? []).slice(0, 3).map((p) => ({
        name: productById.get(p.id)?.name ?? 'Producto', value: String(p.units), share: p.units / report.products[0].units, detail: formatMoney(p.total),
      })));
      renderSales('#customer-sales', theirs, { products: productById, todayIso: today, none: 'Todavía no te ha comprado. Véndele y aquí queda su historial.' });
      return;
    }
    const query = plain($('#customer-search').value);
    const rows = data.customers
      .filter((c) => (query ? plain(`${c.name} ${c.phone}`).includes(query) : !c.archived))
      .map((c) => ({ customer: c, count: 0, total: 0, last: '', ...bought.get(c.id) }))
      .sort((a, b) => b.total - a.total || byName(a.customer, b.customer));
    renderCustomers(rows, query ? 'Ningún cliente con ese nombre o celular.' : 'Registra tu primer cliente con el botón de arriba, o escríbelo al hacer una venta.');
  }

  function openCustomerForm(id = null) {
    editing = id ? customerById.get(id) : null;
    const form = $('#customer-form');
    form.reset();
    if (editing) for (const key of ['name', 'phone', 'note']) form.elements.namedItem(key).value = editing[key];
    const remove = $('#customer-remove');
    remove.hidden = !editing;
    remove.dataset.how = editing?.archived ? 'restore' : bought.has(id) ? 'archive' : 'delete';
    remove.textContent = { restore: 'Volver a mostrarlo', archive: 'Archivar cliente', delete: 'Borrar cliente' }[remove.dataset.how];
    openDialog('#customer-dialog', editing ? 'Editar cliente' : 'Nuevo cliente');
  }

  async function onCustomerSave(event) {
    event.preventDefault();
    const form = event.target;
    const value = (key) => form.elements.namedItem(key).value.trim();
    const customer = { name: value('name'), phone: value('phone'), note: value('note'), archived: editing?.archived ?? false };
    const isNew = !editing;
    if (!await save(form, async () => {
      if (isNew) data.customers.push(await api.createCustomer(customer));
      else {
        await api.updateCustomer(editing.id, customer);
        Object.assign(editing, customer);
      }
    })) return;
    $('#customer-dialog').close();
    toast(isNew ? `Registrado: ${customer.name}.` : `Guardado: ${customer.name}.`);
  }

  async function onCustomerRemove(event) {
    const { how } = event.target.dataset;
    const { id, name } = editing;
    if (how === 'delete' && !window.confirm(`¿Borrar a ${name}?`)) return;
    if (!await save($('#customer-form'), async () => {
      if (how === 'delete') {
        await api.deleteCustomer(id);
        data.customers = data.customers.filter((c) => c.id !== id);
      } else {
        const customer = { ...editing, archived: how === 'archive' };
        await api.updateCustomer(id, customer);
        editing.archived = customer.archived;
      }
    })) return;
    $('#customer-dialog').close();
    if (how !== 'restore') goTo('clientes');
    toast({ delete: `Borrado: ${name}.`, archive: `${name} ya no sale en la lista. Su historial se queda y lo encuentras buscándolo.`, restore: `${name} vuelve a salir en la lista.` }[how]);
  }

  function sellTo(id) {
    $('#sell-form').elements.customer.value = customerById.get(id).name;
    goTo('vender');
  }

  // ── Informes ──

  function renderReports() {
    const r = screen.report;
    const period = r.mode === 'rango' ? { from: r.from, to: r.to } : periodOf(r.mode, r.anchor);
    const groupings = groupingsOf(period.from, period.to);
    const by = groupings.includes(r.by) ? r.by : groupings[0];
    const before = previousPeriod(r.mode, period, today);
    const month = MONTH_NAMES[Number(period.from.slice(5, 7)) - 1];
    const title = { semana: `${shortDay(period.from)} al ${shortDay(period.to).toLowerCase()}`, mes: `${month} ${period.from.slice(0, 4)}`, ano: period.from.slice(0, 4), rango: `${dayLabel(period.from)} al ${dayLabel(period.to).toLowerCase()}` }[r.mode];
    $('#report-mode').querySelector(`[value="${r.mode}"]`).checked = true;
    $('#report-range').hidden = r.mode !== 'rango';
    for (const arrow of document.querySelectorAll('[data-report-step]')) arrow.hidden = r.mode === 'rango';
    $('#report-from').value = r.from;
    $('#report-to').value = r.to;
    const current = today >= period.from && today <= period.to;
    const against = current || r.mode === 'rango' ? AGAINST[r.mode] : { semana: 'la semana anterior', mes: 'el mes anterior', ano: 'el año anterior' }[r.mode];
    renderReport({
      report: reportOf(data.sales, period.from, period.to, by),
      previous: salesTotals(salesIn(before.from, before.to)),
      against: before.partial ? `${against} a esta altura` : against,
      title,
      groupings,
      by,
      names: { product: (id) => productById.get(id)?.name ?? 'Producto', customer: (id) => customerById.get(id)?.name ?? 'Cliente' },
    });
  }

  function onReportRange() {
    const [from, to] = [$('#report-from').value, $('#report-to').value];
    if (!from || !to) return; // borrando la fecha: se espera a que la termine
    Object.assign(screen.report, from <= to ? { from, to } : { from: to, to: from });
    renderReports();
  }

  // ── Pintar, navegar y eventos ──

  const painters = { vender: renderSell, inventario: renderInventory, compras: renderPurchases, clientes: renderCustomerView, informes: renderReports };
  let view = null;

  function render(next = view) {
    view = next;
    if (!painters[view]) return;
    $('#shop-message').hidden = screen.message === null;
    $('#shop-message').textContent = screen.message ?? '';
    for (const panel of document.querySelectorAll('[data-shop]')) panel.hidden = panel.dataset.shop !== view || screen.message !== null;
    if (screen.message === null) painters[view]();
  }

  function bind() {
    const on = (selector, event, handler) => $(selector).addEventListener(event, handler);
    for (const id of ['#sell-form', '#buy-form']) $(id).elements.day.value = today;
    on('#sell-search', 'input', renderProductTiles);
    on('#sell-more', 'click', () => { screen.allTiles = true; renderProductTiles(); });
    on('#sell-products', 'click', (e) => { const id = e.target.closest('[data-sell]')?.dataset.sell; if (id) addToCart(id); });
    on('#cart', 'click', onCartClick);
    on('#cart', 'input', onCartInput);
    on('#cart', 'change', onCartChange);
    on('#sell-form', 'submit', onSell);
    $('#sell-form').elements.customer.addEventListener('input', renderCustomerField);
    on('#sell-customers', 'click', (e) => {
      const id = e.target.closest('[data-pick-customer]')?.dataset.pickCustomer;
      if (!id) return;
      $('#sell-form').elements.customer.value = customerById.get(id).name;
      renderCustomerField();
    });
    on('#sales-more', 'click', () => { screen.salesShown += SALES_PAGE; renderSell(); });

    on('#product-search', 'input', renderInventory);
    on('#stock-filters', 'click', (e) => {
      const filter = e.target.closest('[data-stock-filter]')?.dataset.stockFilter;
      if (filter) { screen.filter = filter; renderInventory(); }
    });
    on('#products', 'click', (e) => { const id = e.target.closest('tr[data-product]')?.dataset.product; if (id) openProduct(id); });
    on('#product-form', 'input', onProductInput);
    on('#product-form', 'submit', onProductSave);
    on('#product-remove', 'click', onProductRemove);

    on('#buy-form', 'input', onBuyInput);
    on('#buy-form', 'submit', onBuy);
    on('#buy-products', 'click', (e) => { const id = e.target.closest('[data-pick-product]')?.dataset.pickProduct; if (id) pickProduct(id); });

    on('#customer-search', 'input', renderCustomerView);
    on('#customer-form', 'submit', onCustomerSave);
    on('#customer-remove', 'click', onCustomerRemove);
    on('#customer-edit', 'click', () => openCustomerForm(screen.customer));
    on('#customer-sell', 'click', () => sellTo(screen.customer));

    on('#report-mode', 'change', (e) => { screen.report.mode = e.target.value; screen.report.by = null; renderReports(); });
    on('#report-range', 'change', onReportRange);
    on('#report-by', 'click', (e) => { const by = e.target.closest('[data-by]')?.dataset.by; if (by) { screen.report.by = by; renderReports(); } });
    for (const arrow of document.querySelectorAll('[data-report-step]')) {
      arrow.addEventListener('click', () => {
        screen.report.anchor = shiftPeriod(screen.report.mode, screen.report.anchor, Number(arrow.dataset.reportStep));
        renderReports();
      });
    }

    on('#shop', 'click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      const { customer, deleteSale, deleteEntry, shopNew } = button.dataset;
      if (customer) goTo('clientes', { customer });
      else if (deleteSale) removeSale(deleteSale);
      else if (deleteEntry) removeEntry(deleteEntry);
      else if (shopNew === 'producto') openProduct();
      else if (shopNew === 'cliente') openCustomerForm();
    });
    for (const button of document.querySelectorAll('[data-close-dialog]')) button.addEventListener('click', () => button.closest('dialog').close());
  }

  return {
    bind,
    render,
    /** El cliente abierto, para que la dirección lo recuerde y «atrás» vuelva a la lista. */
    get customer() { return screen.customer; },
    set customer(id) { screen.customer = id; },

    async load(read) {
      try {
        Object.assign(data, await read(api.loadShop()));
        recompute();
        screen.message = null;
      } catch (error) {
        screen.message = `${error.message} Recarga la página para intentarlo otra vez.`;
      }
      render();
      onChange();
    },

    /** Lo del mes para Inicio y el menú; null mientras no se haya leído. */
    summary() {
      if (screen.message !== null) return null;
      const { from, to } = thisMonth();
      return { ...salesTotals(salesIn(from, to)), low: active(data.products).filter(isLow).length };
    },

    /** Los «+» del menú: la sección ya está abierta, falta dejarla lista para escribir. */
    quick(what) {
      if (screen.message !== null) return;
      if (what === 'producto') openProduct();
      else if (what === 'cliente') openCustomerForm();
      else if (what === 'compra') $('#buy-form').elements.product.focus();
      else $('#sell-search').focus();
    },
  };
}
