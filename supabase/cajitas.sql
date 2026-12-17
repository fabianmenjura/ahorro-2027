-- Cajitas de ahorro: dónde está guardada la plata y cuánto rinde.
-- Se corre UNA vez en Supabase › SQL Editor, después de schema.sql.
-- Volver a correrlo no rompe nada.

-- Una cajita = una cuenta que paga intereses (por ejemplo, una cajita de Nu).
create table if not exists public.savings_boxes (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  name       text        not null,
  rate_ea    numeric(6, 3) not null,                  -- % efectivo anual: 8.25 = 8,25 % E.A.
  created_at timestamptz not null default now(),
  constraint savings_boxes_name_ok check (char_length(btrim(name)) between 1 and 40),
  constraint savings_boxes_rate_ok check (rate_ea >= 0 and rate_ea <= 50)
);

-- Lo que entra (positivo) o sale (negativo) de una cajita, con su fecha.
-- Los intereses NO se guardan: se calculan desde aquí.
create table if not exists public.box_movements (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  box_id     uuid        not null references public.savings_boxes (id) on delete cascade,
  day        date        not null,
  amount     bigint      not null,                     -- pesos enteros
  note       text        not null default '',
  created_at timestamptz not null default now(),
  constraint box_movements_day_ok    check (day between date '2020-01-01' and date '2035-12-31'),
  constraint box_movements_amount_ok check (amount <> 0 and abs(amount) <= 1000000000),
  constraint box_movements_note_ok   check (char_length(note) <= 100)
);

create index if not exists box_movements_box_idx on public.box_movements (box_id, day);
create index if not exists savings_boxes_user_idx on public.savings_boxes (user_id);
create index if not exists box_movements_user_idx on public.box_movements (user_id);

revoke all on public.savings_boxes, public.box_movements from anon;
grant select, insert, update, delete on public.savings_boxes, public.box_movements to authenticated;

alter table public.savings_boxes enable row level security;
alter table public.box_movements enable row level security;

drop policy if exists "leer lo propio"    on public.savings_boxes;
drop policy if exists "crear lo propio"   on public.savings_boxes;
drop policy if exists "cambiar lo propio" on public.savings_boxes;
drop policy if exists "borrar lo propio"  on public.savings_boxes;

create policy "leer lo propio" on public.savings_boxes
  for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.savings_boxes
  for insert to authenticated with check (user_id = auth.uid());
create policy "cambiar lo propio" on public.savings_boxes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar lo propio" on public.savings_boxes
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "leer lo propio"    on public.box_movements;
drop policy if exists "crear lo propio"   on public.box_movements;
drop policy if exists "cambiar lo propio" on public.box_movements;
drop policy if exists "borrar lo propio"  on public.box_movements;

-- Un movimiento solo puede ir a una cajita propia.
create policy "leer lo propio" on public.box_movements
  for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.box_movements
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.savings_boxes b where b.id = box_id and b.user_id = auth.uid())
  );
create policy "cambiar lo propio" on public.box_movements
  for update to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid()
    and exists (select 1 from public.savings_boxes b where b.id = box_id and b.user_id = auth.uid())
  );
create policy "borrar lo propio" on public.box_movements
  for delete to authenticated using (user_id = auth.uid());
