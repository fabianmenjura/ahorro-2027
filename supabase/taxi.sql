-- TAXI: otro ahorro de 2027 ($10.000.000), con sus propios días. Va aparte de
-- la planilla: no suma a los $40.000.000 ni a la cuenta.
-- Se corre UNA vez en Supabase › SQL Editor, después de schema.sql (usa su
-- función touch_updated_at). Volver a correrlo no rompe nada.

create table if not exists public.taxi_entries (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  day        date        not null,
  amount     bigint      not null default 0,          -- pesos enteros, sin decimales
  note       text        not null default '',
  done       boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, day),
  constraint taxi_entries_day_2027   check (day between date '2027-01-01' and date '2027-12-31'),
  constraint taxi_entries_amount_ok  check (amount between 0 and 100000000),
  constraint taxi_entries_note_short check (char_length(note) <= 200)
);

create or replace trigger taxi_entries_touch
  before update on public.taxi_entries
  for each row execute function public.touch_updated_at();

revoke all on public.taxi_entries from anon;
grant select, insert, update, delete on public.taxi_entries to authenticated;

alter table public.taxi_entries enable row level security;

drop policy if exists "leer lo propio"    on public.taxi_entries;
drop policy if exists "crear lo propio"   on public.taxi_entries;
drop policy if exists "cambiar lo propio" on public.taxi_entries;
drop policy if exists "borrar lo propio"  on public.taxi_entries;

create policy "leer lo propio" on public.taxi_entries
  for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.taxi_entries
  for insert to authenticated with check (user_id = auth.uid());
create policy "cambiar lo propio" on public.taxi_entries
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar lo propio" on public.taxi_entries
  for delete to authenticated using (user_id = auth.uid());
