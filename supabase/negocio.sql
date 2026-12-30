-- Mi negocio: productos, clientes, compras y ventas. Aparte de los ahorros.
-- Se corre UNA vez en Supabase › SQL Editor.
--
-- Las existencias y el costo promedio NO se guardan: salen de lo que entró menos
-- lo que se vendió (js/shop-calc.js). Así no hay dos verdades que se separen.

create table public.products (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  name       text        not null,
  price      bigint      not null,                     -- precio de venta, en pesos enteros
  min_stock  integer     not null default 3,           -- avisar cuando queden estas o menos
  archived   boolean     not null default false,       -- ya no se vende, pero tiene historia
  created_at timestamptz not null default now(),
  constraint products_name_ok  check (char_length(btrim(name)) between 1 and 60),
  constraint products_price_ok check (price between 1 and 1000000000),
  constraint products_min_ok   check (min_stock between 0 and 100000)
);

create table public.customers (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  name       text        not null,
  phone      text        not null default '',
  note       text        not null default '',
  archived   boolean     not null default false,
  created_at timestamptz not null default now(),
  constraint customers_name_ok  check (char_length(btrim(name)) between 1 and 60),
  constraint customers_phone_ok check (char_length(phone) <= 20),
  constraint customers_note_ok  check (char_length(note) <= 100)
);

-- Lo que entra: con lo que se empezó, compras, y correcciones de un conteo (+ o −).
create table public.stock_entries (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid        not null references public.products (id) on delete cascade,
  day        date        not null,
  kind       text        not null default 'purchase',
  qty        integer     not null,
  cost       bigint,                                   -- lo que costó cada una; una corrección no tiene
  note       text        not null default '',
  created_at timestamptz not null default now(),
  constraint stock_entries_day_ok  check (day between date '2020-01-01' and date '2035-12-31'),
  constraint stock_entries_kind_ok check (kind in ('initial', 'purchase', 'adjust')),
  constraint stock_entries_qty_ok  check (abs(qty) between 1 and 100000 and (qty > 0 or kind = 'adjust')),
  constraint stock_entries_cost_ok check ((kind = 'adjust') = (cost is null) and coalesce(cost, 0) between 0 and 1000000000),
  constraint stock_entries_note_ok check (char_length(note) <= 100)
);

create table public.sales (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  customer_id uuid        references public.customers (id), -- vacío = sin cliente
  day         date        not null,
  note        text        not null default '',
  created_at  timestamptz not null default now(),
  constraint sales_day_ok  check (day between date '2020-01-01' and date '2035-12-31'),
  constraint sales_note_ok check (char_length(note) <= 100)
);

-- El precio y el costo se copian al vender: cambiar un precio no cambia la historia.
create table public.sale_items (
  id         uuid   primary key default gen_random_uuid(),
  user_id    uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  sale_id    uuid   not null references public.sales (id) on delete cascade,
  product_id uuid   not null references public.products (id), -- con ventas no se borra: se archiva
  qty        integer not null,
  price      bigint not null,
  cost       bigint not null,
  constraint sale_items_once     unique (sale_id, product_id),
  constraint sale_items_qty_ok   check (qty between 1 and 100000),
  constraint sale_items_price_ok check (price between 0 and 1000000000),
  constraint sale_items_cost_ok  check (cost between 0 and 1000000000)
);

-- Un nombre por persona, sin importar mayúsculas. Uno archivado suelta el suyo.
create unique index products_name_idx  on public.products  (user_id, lower(btrim(name))) where not archived;
create unique index customers_name_idx on public.customers (user_id, lower(btrim(name))) where not archived;
create index stock_entries_user_idx    on public.stock_entries (user_id, day);
create index stock_entries_product_idx on public.stock_entries (product_id);
create index sales_user_idx            on public.sales (user_id, day);
create index sales_customer_idx        on public.sales (customer_id);
create index sale_items_user_idx       on public.sale_items (user_id);
create index sale_items_product_idx    on public.sale_items (product_id);

-- ── Seguridad: cada quien ve y toca solo lo suyo ──

revoke all on public.products, public.customers, public.stock_entries, public.sales, public.sale_items from anon;
grant select, insert, update, delete
  on public.products, public.customers, public.stock_entries, public.sales, public.sale_items to authenticated;

alter table public.products      enable row level security;
alter table public.customers     enable row level security;
alter table public.stock_entries enable row level security;
alter table public.sales         enable row level security;
alter table public.sale_items    enable row level security;

create policy "todo lo propio" on public.products
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "todo lo propio" on public.customers
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Lo que cuelga de otra fila (un producto, un cliente, una venta) cuelga de una propia.
create policy "todo lo propio" on public.stock_entries
  for all to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and exists (select 1 from public.products p where p.id = product_id and p.user_id = auth.uid())
  );
create policy "todo lo propio" on public.sales
  for all to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and (customer_id is null or exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()))
  );
create policy "todo lo propio" on public.sale_items
  for all to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and exists (select 1 from public.sales s where s.id = sale_id and s.user_id = auth.uid())
    and exists (select 1 from public.products p where p.id = product_id and p.user_id = auth.uid())
  );

-- ── Vender: la venta y sus productos entran juntos o no entra nada ──
-- p_items: [{ "product_id": "…", "qty": 2, "price": 4000, "cost": 2500 }]
-- Corre con los permisos de quien vende (security invoker): las políticas de arriba mandan.

create function public.register_sale(p_day date, p_customer uuid, p_note text, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sale uuid;
  v_item record;
  v_left bigint;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_sale';
  end if;

  insert into public.sales (day, customer_id, note)
  values (p_day, p_customer, coalesce(p_note, ''))
  returning id into v_sale;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(product_id uuid, qty integer, price bigint, cost bigint)
    order by product_id
  loop
    -- El producto queda tomado hasta terminar: dos ventas a la vez no se llevan la misma unidad.
    perform 1 from public.products where id = v_item.product_id for update;
    select coalesce((select sum(e.qty) from public.stock_entries e where e.product_id = v_item.product_id), 0)
         - coalesce((select sum(i.qty) from public.sale_items i where i.product_id = v_item.product_id), 0)
      into v_left;
    if v_left < v_item.qty then
      raise exception 'no_stock';
    end if;
    insert into public.sale_items (sale_id, product_id, qty, price, cost)
    values (v_sale, v_item.product_id, v_item.qty, v_item.price, v_item.cost);
  end loop;

  return v_sale;
end;
$$;

revoke all on function public.register_sale(date, uuid, text, jsonb) from public, anon;
grant execute on function public.register_sale(date, uuid, text, jsonb) to authenticated;
