// «Mi negocio» en Supabase: productos, clientes, lo que entra y lo que se vende.
import { client, fail } from './api.js';

const PAGE = 1000; // Supabase no devuelve más filas de una sola vez

const toProduct = (row) => ({ id: row.id, name: row.name, price: Number(row.price), minStock: row.min_stock, archived: row.archived });
const toCustomer = (row) => ({ id: row.id, name: row.name, phone: row.phone, note: row.note, archived: row.archived });
const toEntry = (row) => ({ id: row.id, productId: row.product_id, day: row.day, kind: row.kind, qty: row.qty, cost: row.cost === null ? null : Number(row.cost), note: row.note });
const toSale = (row) => ({
  id: row.id,
  day: row.day,
  customerId: row.customer_id,
  note: row.note,
  items: row.sale_items.map((i) => ({ productId: i.product_id, qty: i.qty, price: Number(i.price), cost: Number(i.cost) })),
});

const PRODUCT = 'id, name, price, min_stock, archived';
const CUSTOMER = 'id, name, phone, note, archived';
const ENTRY = 'id, product_id, day, kind, qty, cost, note';
const SALE = 'id, day, customer_id, note, sale_items (product_id, qty, price, cost)';

/** Todas las filas, de a página: con más de mil ventas, una sola consulta traería solo mil. */
async function readAll(table, columns, order) {
  const rows = [];
  for (;;) {
    let query = client.from(table).select(columns);
    for (const column of order) query = query.order(column);
    const { data, error } = await query.range(rows.length, rows.length + PAGE - 1);
    if (error) fail(error, 'No se pudo cargar tu negocio.');
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

export async function loadShop() {
  const [products, customers, entries, sales] = await Promise.all([
    readAll('products', PRODUCT, ['name', 'id']),
    readAll('customers', CUSTOMER, ['name', 'id']),
    readAll('stock_entries', ENTRY, ['day', 'created_at', 'id']),
    readAll('sales', SALE, ['day', 'created_at', 'id']),
  ]);
  return { products: products.map(toProduct), customers: customers.map(toCustomer), entries: entries.map(toEntry), sales: sales.map(toSale) };
}

const DUPLICATE = '23505';

const productRow = ({ name, price, minStock, archived }) => ({ name, price, min_stock: minStock, archived });

export async function createProduct(product) {
  const { data, error } = await client.from('products').insert(productRow(product)).select(PRODUCT).single();
  if (error) fail(error, error.code === DUPLICATE ? 'Ya tienes un producto con ese nombre.' : 'No se pudo crear el producto.');
  return toProduct(data);
}

export async function updateProduct(id, product) {
  const { error } = await client.from('products').update(productRow(product)).eq('id', id);
  if (error) fail(error, error.code === DUPLICATE ? 'Ya tienes un producto con ese nombre.' : 'No se pudo guardar el producto.');
}

export async function deleteProduct(id) {
  const { error } = await client.from('products').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar el producto.');
}

export async function createCustomer(customer) {
  const { data, error } = await client.from('customers').insert(customer).select(CUSTOMER).single();
  if (error) fail(error, error.code === DUPLICATE ? 'Ya tienes un cliente con ese nombre.' : 'No se pudo crear el cliente.');
  return toCustomer(data);
}

export async function updateCustomer(id, { name, phone, note, archived }) {
  const { error } = await client.from('customers').update({ name, phone, note, archived }).eq('id', id);
  if (error) fail(error, error.code === DUPLICATE ? 'Ya tienes un cliente con ese nombre.' : 'No se pudo guardar el cliente.');
}

export async function deleteCustomer(id) {
  const { error } = await client.from('customers').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar el cliente.');
}

export async function addEntry({ productId, day, kind, qty, cost, note }) {
  const { data, error } = await client.from('stock_entries')
    .insert({ product_id: productId, day, kind, qty, cost, note }).select(ENTRY).single();
  if (error) fail(error, 'No se pudo guardar.');
  return toEntry(data);
}

export async function deleteEntry(id) {
  const { error } = await client.from('stock_entries').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar.');
}

/** La venta y sus productos se guardan juntos o no se guarda nada (register_sale). */
export async function addSale({ day, customerId, note, items }) {
  const { data, error } = await client.rpc('register_sale', {
    p_day: day,
    p_customer: customerId,
    p_note: note,
    p_items: items.map((i) => ({ product_id: i.productId, qty: i.qty, price: i.price, cost: i.cost })),
  });
  if (error) fail(error, error.message === 'no_stock' ? 'Ya no hay suficiente de algún producto. Recarga la página para ver cuánto queda.' : 'No se pudo guardar la venta.');
  return { id: data, day, customerId, note, items };
}

export async function deleteSale(id) {
  const { error } = await client.from('sales').delete().eq('id', id);
  if (error) fail(error, 'No se pudo borrar la venta.');
}
