-- Planilla de ahorro 2027 — esquema de la base (Supabase / Postgres).
-- Se corre UNA vez en Supabase › SQL Editor › New query › Run.
-- Volver a correrlo no rompe nada: todo va con "if not exists" / "or replace".

-- Un renglón por persona y por día. Lo que no está escrito, no existe:
-- un día sin fila es un día pendiente con ahorro $0.
create table if not exists public.savings_entries (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  day        date        not null,
  amount     bigint      not null default 0,          -- pesos enteros, sin decimales
  note       text        not null default '',
  done       boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, day),
  constraint savings_entries_day_2027   check (day between date '2027-01-01' and date '2027-12-31'),
  constraint savings_entries_amount_ok  check (amount between 0 and 100000000),
  constraint savings_entries_note_short check (char_length(note) <= 200)
);

-- updated_at lo pone la base, no el navegador.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists savings_entries_touch on public.savings_entries;
create trigger savings_entries_touch
  before update on public.savings_entries
  for each row execute function public.touch_updated_at();

-- La API (supabase-js) solo ve las tablas a las que se les da acceso, y solo a
-- quien entró: el visitante sin sesión (anon) no puede ni preguntar.
revoke all on public.savings_entries from anon;
grant select, insert, update, delete on public.savings_entries to authenticated;

-- Seguridad por fila: cada persona ve y cambia SOLO lo suyo.
-- La llave pública que va en el código no sirve para leer lo de otro.
alter table public.savings_entries enable row level security;

drop policy if exists "leer lo propio"      on public.savings_entries;
drop policy if exists "crear lo propio"     on public.savings_entries;
drop policy if exists "cambiar lo propio"   on public.savings_entries;
drop policy if exists "borrar lo propio"    on public.savings_entries;

create policy "leer lo propio" on public.savings_entries
  for select to authenticated using (user_id = auth.uid());

create policy "crear lo propio" on public.savings_entries
  for insert to authenticated with check (user_id = auth.uid());

create policy "cambiar lo propio" on public.savings_entries
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "borrar lo propio" on public.savings_entries
  for delete to authenticated using (user_id = auth.uid());
