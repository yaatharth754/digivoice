begin;
create schema if not exists digivoice;
grant usage on schema digivoice to authenticated;
create table if not exists digivoice.digivoice_workspace (
 owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 id integer not null default 1 check(id=1), revision integer not null check(revision>0), snapshot jsonb not null
);
create table if not exists digivoice.digivoice_mail (
 owner_id uuid not null default auth.uid() references digivoice.digivoice_workspace(owner_id) on delete cascade,
 invoice text not null, recipient text not null, provider_id text, created_at timestamptz not null default now(),
 primary key(owner_id,invoice,recipient)
);
create table if not exists digivoice.deliveries (
 owner_id uuid not null default auth.uid() references digivoice.digivoice_workspace(owner_id) on delete cascade,
 tracking uuid primary key default gen_random_uuid(), order_id text not null,
 history jsonb not null default jsonb_build_array(jsonb_build_object('status','Placed','at',now())),
 unique(owner_id,order_id), check(jsonb_typeof(history)='array' and jsonb_array_length(history)>0)
);
do $$ declare t text; begin
 foreach t in array array['digivoice_workspace','digivoice_mail','deliveries'] loop
 execute format('alter table digivoice.%I enable row level security',t);
 execute format('drop policy if exists own_shop on digivoice.%I',t);
 execute format('create policy own_shop on digivoice.%I to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',t);
 execute format('grant select, insert, update on digivoice.%I to authenticated',t);
 end loop;
end $$;
grant delete on digivoice.digivoice_mail to authenticated;
commit;
