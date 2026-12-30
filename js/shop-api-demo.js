// «Mi negocio» en modo demo (?demo): lo mismo que shop-api.js, en este navegador.
const KEY = 'ahorro-2027-demo-negocio';
const EMPTY = { products: [], customers: [], entries: [], sales: [] };

function read() {
  try {
    return { ...structuredClone(EMPTY), ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return structuredClone(EMPTY);
  }
}

function change(edit) {
  const data = read();
  const result = edit(data);
  localStorage.setItem(KEY, JSON.stringify(data));
  return result;
}

const add = (list, item) => change((data) => {
  const saved = { ...item, id: crypto.randomUUID() };
  data[list].push(saved);
  return saved;
});
const update = (list, id, fields) => change((data) => { Object.assign(data[list].find((x) => x.id === id), fields); });
const remove = (list, id) => change((data) => { data[list] = data[list].filter((x) => x.id !== id); });

/** El mismo freno que pone la base: un nombre no se repite. */
function assertNewName(list, name, message, id = null) {
  const same = (x) => !x.archived && x.id !== id && x.name.trim().toLowerCase() === name.trim().toLowerCase();
  if (read()[list].some(same)) throw new Error(message);
}

export const loadShop = async () => read();

export async function createProduct(product) {
  assertNewName('products', product.name, 'Ya tienes un producto con ese nombre.');
  return add('products', product);
}

export async function updateProduct(id, { name, price, minStock, archived }) {
  if (!archived) assertNewName('products', name, 'Ya tienes un producto con ese nombre.', id);
  update('products', id, { name, price, minStock, archived });
}

export async function deleteProduct(id) {
  change((data) => {
    data.products = data.products.filter((p) => p.id !== id);
    data.entries = data.entries.filter((e) => e.productId !== id);
  });
}

export async function createCustomer(customer) {
  assertNewName('customers', customer.name, 'Ya tienes un cliente con ese nombre.');
  return add('customers', customer);
}

export async function updateCustomer(id, { name, phone, note, archived }) {
  if (!archived) assertNewName('customers', name, 'Ya tienes un cliente con ese nombre.', id);
  update('customers', id, { name, phone, note, archived });
}

export const deleteCustomer = async (id) => remove('customers', id);
export const addEntry = async (entry) => add('entries', entry);
export const deleteEntry = async (id) => remove('entries', id);
export const addSale = async (sale) => add('sales', sale);
export const deleteSale = async (id) => remove('sales', id);
