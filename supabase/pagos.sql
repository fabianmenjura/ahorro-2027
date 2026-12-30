-- Pagos: facturas, cuotas y lo que haya que pagar, y lo que ya se pagó.
-- Se corre UNA vez en Supabase › SQL Editor, DESPUÉS de gastos.sql. Volver a
-- correrlo no rompe nada. Si la base ya tenía estas tablas sin «owed» ni «part»,
-- corre además me-deben.sql.

create table if not exists public.bills (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  name       text        not null,
  kind       text        not null,
  amount     bigint      not null,                     -- pesos enteros
  due        date        not null,                     -- el primer vencimiento
  monthly    boolean     not null default false,
  total      integer,                                  -- cuántas cuotas; null = sin fin (o una sola vez)
  owed       boolean     not null default false,       -- true = me lo deben a mí
  created_at timestamptz not null default now(),
  constraint bills_name_ok   check (char_length(name) between 1 and 60),
  constraint bills_kind_ok   check (char_length(kind) between 1 and 30),
  constraint bills_amount_ok check (amount between 1 and 1000000000),
  constraint bills_due_ok    check (due between date '2020-01-01' and date '2035-12-31'),
  constraint bills_total_ok  check (total is null or (monthly and total between 1 and 600))
);

create table if not exists public.bill_payments (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  bill_id    uuid        not null references public.bills (id) on delete cascade,
  due        date        not null,                     -- cuál vencimiento se pagó
  day        date        not null,                     -- cuándo
  amount     bigint      not null,
  wallet_id  uuid        references public.wallet_entries (id) on delete set null, -- su gasto, si se sumó
  part       smallint    not null default 0,           -- lo que me deben puede llegar por partes: 0, 1, 2…
  created_at timestamptz not null default now(),
  constraint bill_payments_once      unique (bill_id, due, part), -- lo que debo no se paga dos veces
  constraint bill_payments_day_ok    check (day between date '2020-01-01' and date '2035-12-31'),
  constraint bill_payments_amount_ok check (amount between 1 and 1000000000)
);

create index if not exists bills_user_idx on public.bills (user_id);
create index if not exists bill_payments_user_idx on public.bill_payments (user_id, day);

revoke all on public.bills, public.bill_payments from anon;
grant select, insert, update, delete on public.bills, public.bill_payments to authenticated;

alter table public.bills enable row level security;
alter table public.bill_payments enable row level security;

drop policy if exists "leer lo propio"    on public.bills;
drop policy if exists "crear lo propio"   on public.bills;
drop policy if exists "cambiar lo propio" on public.bills;
drop policy if exists "borrar lo propio"  on public.bills;

create policy "leer lo propio" on public.bills
  for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.bills
  for insert to authenticated with check (user_id = auth.uid());
create policy "cambiar lo propio" on public.bills
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar lo propio" on public.bills
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "leer lo propio"    on public.bill_payments;
drop policy if exists "crear lo propio"   on public.bill_payments;
drop policy if exists "cambiar lo propio" on public.bill_payments;
drop policy if exists "borrar lo propio"  on public.bill_payments;

-- Un pago solo puede ir a una cuenta propia.
create policy "leer lo propio" on public.bill_payments
  for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.bill_payments
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.bills b where b.id = bill_id and b.user_id = auth.uid())
  );
create policy "cambiar lo propio" on public.bill_payments
  for update to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and exists (select 1 from public.bills b where b.id = bill_id and b.user_id = auth.uid())
  );
create policy "borrar lo propio" on public.bill_payments
  for delete to authenticated using (user_id = auth.uid());
