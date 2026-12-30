-- Lo que me deben a mí, en las mismas tablas de pagos.sql. Solo hace falta si
-- pagos.sql se corrió antes de que existieran «owed» y «part». Volver a correrlo
-- no rompe nada y no borra datos.

alter table public.bills add column if not exists owed boolean not null default false;
alter table public.bill_payments add column if not exists part smallint not null default 0;

-- Lo que me deben puede llegar por partes; lo que debo sigue sin poderse pagar dos veces.
alter table public.bill_payments drop constraint if exists bill_payments_once;
alter table public.bill_payments add constraint bill_payments_once unique (bill_id, due, part);
