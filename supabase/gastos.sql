-- Gastos: lo que se gasta y lo que entra cada día. Va aparte de los ahorros.
-- Se corre UNA vez en Supabase › SQL Editor. Volver a correrlo no rompe nada.

create table if not exists public.wallet_entries (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  day        date        not null,
  amount     bigint      not null,                     -- pesos enteros: + entró, − salió
  category   text        not null,
  note       text        not null default '',
  created_at timestamptz not null default now(),
  constraint wallet_entries_day_ok    check (day between date '2020-01-01' and date '2035-12-31'),
  constraint wallet_entries_amount_ok check (amount <> 0 and abs(amount) <= 1000000000),
  constraint wallet_entries_category_ok check (char_length(category) between 1 and 30),
  constraint wallet_entries_note_ok   check (char_length(note) <= 100)
);

create index if not exists wallet_entries_user_idx on public.wallet_entries (user_id, day);

revoke all on public.wallet_entries from anon;
grant select, insert, update, delete on public.wallet_entries to authenticated;

alter table public.wallet_entries enable row level security;

drop policy if exists "leer lo propio"    on public.wallet_entries;
drop policy if exists "crear lo propio"   on public.wallet_entries;
drop policy if exists "cambiar lo propio" on public.wallet_entries;
drop policy if exists "borrar lo propio"  on public.wallet_entries;

create policy "leer lo propio" on public.wallet_entries
  for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.wallet_entries
  for insert to authenticated with check (user_id = auth.uid());
create policy "cambiar lo propio" on public.wallet_entries
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar lo propio" on public.wallet_entries
  for delete to authenticated using (user_id = auth.uid());
