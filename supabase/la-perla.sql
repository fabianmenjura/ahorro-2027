-- La Perla: la plata que entra y sale de ese negocio. Va aparte de la
-- planilla: no suma al ahorro ni a las cajitas.
-- Se corre UNA vez en Supabase › SQL Editor. Volver a correrlo no rompe nada.

create table if not exists public.business_income (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  day        date        not null,
  amount     bigint      not null,                     -- pesos enteros: + entró, − salió
  note       text        not null default '',
  created_at timestamptz not null default now(),
  constraint business_income_day_ok    check (day between date '2020-01-01' and date '2035-12-31'),
  constraint business_income_amount_ok check (amount <> 0 and abs(amount) <= 1000000000),
  constraint business_income_note_ok   check (char_length(note) <= 100)
);

-- Las salidas (montos negativos) llegaron después: en una base que ya tenía
-- la tabla, se cambia la regla del monto.
alter table public.business_income drop constraint if exists business_income_amount_ok;
alter table public.business_income add constraint business_income_amount_ok
  check (amount <> 0 and abs(amount) <= 1000000000);

create index if not exists business_income_user_idx on public.business_income (user_id, day);

revoke all on public.business_income from anon;
grant select, insert, update, delete on public.business_income to authenticated;

alter table public.business_income enable row level security;

drop policy if exists "leer lo propio"    on public.business_income;
drop policy if exists "crear lo propio"   on public.business_income;
drop policy if exists "cambiar lo propio" on public.business_income;
drop policy if exists "borrar lo propio"  on public.business_income;

create policy "leer lo propio" on public.business_income
  for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.business_income
  for insert to authenticated with check (user_id = auth.uid());
create policy "cambiar lo propio" on public.business_income
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar lo propio" on public.business_income
  for delete to authenticated using (user_id = auth.uid());
