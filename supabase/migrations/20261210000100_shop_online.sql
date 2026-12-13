-- DigiVoice shared shop schema for Supabase.
--
-- This is the consolidated version of the earlier shop migration. It creates
-- the schema, tables, indexes, row-level security and grants needed by the
-- current app. Every statement is safe to run again, so it can be applied to a
-- fresh project or re-applied to one that already has these objects.
--
-- Run it in the Supabase SQL Editor, or with `supabase db push` after linking
-- the project. The app connects through DATABASE_URL, then switches to the
-- unprivileged `authenticated` role for each signed-in request.

begin;

create schema if not exists digivoice;
grant usage on schema digivoice to authenticated;

-- One workspace row per authenticated owner. `owner_id` defaults to the
-- signed-in user, so the app can insert only (id, revision, snapshot).
create table if not exists digivoice.digivoice_workspace (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  id integer not null default 1 check (id = 1),
  revision integer not null check (revision > 0),
  snapshot jsonb not null
);

-- SMTP delivery receipts. The app only reads these; the mail worker writes the
-- provider id after a message is accepted.
create table if not exists digivoice.digivoice_mail (
  owner_id uuid not null default auth.uid() references digivoice.digivoice_workspace(owner_id) on delete cascade,
  invoice text not null,
  recipient text not null,
  provider_id text,
  created_at timestamptz not null default now(),
  primary key (owner_id, invoice, recipient)
);

-- Delivery tracking. The history is an append-only array of status events.
create table if not exists digivoice.deliveries (
  owner_id uuid not null default auth.uid() references digivoice.digivoice_workspace(owner_id) on delete cascade,
  tracking uuid primary key default gen_random_uuid(),
  order_id text not null,
  history jsonb not null default jsonb_build_array(jsonb_build_object('status', 'Placed', 'at', now())),
  unique (owner_id, order_id),
  constraint deliveries_history_check
    check (jsonb_typeof(history) = 'array' and jsonb_array_length(history) > 0)
);

-- Repair an older/partial mail table that predates the receipt timestamp.
alter table digivoice.digivoice_mail
  add column if not exists created_at timestamptz not null default now();

-- The workspace GET reads receipts oldest first.
create index if not exists digivoice_mail_owner_created_idx
  on digivoice.digivoice_mail (owner_id, created_at);

-- Row-level security: a signed-in owner can only see and write their own rows.
do $$
declare
  t text;
begin
  foreach t in array array['digivoice_workspace', 'digivoice_mail', 'deliveries'] loop
    execute format('alter table digivoice.%I enable row level security', t);
    execute format('drop policy if exists own_shop on digivoice.%I', t);
    execute format(
      'create policy own_shop on digivoice.%I to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',
      t
    );
    execute format('grant select, insert, update on digivoice.%I to authenticated', t);
  end loop;
end $$;

-- Receipts can be cleaned up by the owner; workspace and deliveries stay
-- append-only from the app's point of view.
grant delete on digivoice.digivoice_mail to authenticated;

-- Defense in depth: anonymous visitors never touch shop tables.
revoke all on schema digivoice from anon;
revoke all on all tables in schema digivoice from anon;

commit;

-- Ask Supabase's API layer to pick up the schema immediately.
notify pgrst, 'reload schema';

-- Optional legacy import. If an earlier single-shop version stored its
-- workspace in the public schema, replace the UUID below with the auth.users id
-- that should own those records, then run this block once:
--
-- insert into digivoice.digivoice_workspace (owner_id, id, revision, snapshot)
-- select '<OWNER-UUID>'::uuid, 1, revision, snapshot
-- from public.digivoice_workspace
-- where id = 1
-- on conflict (owner_id) do nothing;

-- Quick verification:
--   select tablename, rowsecurity
--   from pg_tables
--   where schemaname = 'digivoice'
--   order by tablename;
