-- Integration fixture. Run only against a disposable migrated Supabase database.
begin;
insert into auth.users(id) values ('7aaaaaaa-aaaa-4000-8000-000000000001'), ('7bbbbbbb-bbbb-4000-8000-000000000002');
set local role authenticated;
set local search_path=digivoice,pg_catalog;
select set_config('request.jwt.claim.sub','7aaaaaaa-aaaa-4000-8000-000000000001',true);
insert into digivoice_workspace(revision,snapshot) values(1,'{}');
insert into deliveries(order_id) values ('fixture-order');
insert into digivoice_mail(invoice,recipient) values('fixture-invoice','test@example.test');
select set_config('request.jwt.claim.sub','7bbbbbbb-bbbb-4000-8000-000000000002',true);
do $$begin
 if exists(select 1 from digivoice_workspace) or exists(select 1 from deliveries) or exists(select 1 from digivoice_mail) then
   raise exception 'cross-owner read'; end if;
 update deliveries set order_id='changed' where order_id='fixture-order';
 if found then raise exception 'cross-owner update'; end if;
 begin
   insert into digivoice_workspace(owner_id,revision,snapshot) values('7aaaaaaa-aaaa-4000-8000-000000000001',2,'{}');
   raise exception 'cross-owner insert';
 exception when insufficient_privilege then null; end;
end$$;
insert into digivoice_workspace(revision,snapshot) values(1,'{}');
insert into deliveries(order_id) values ('fixture-order');
select set_config('request.jwt.claim.sub','7aaaaaaa-aaaa-4000-8000-000000000001',true);
do $$begin
 if (select count(*) from deliveries) <> 1 or not exists(select 1 from digivoice_mail) then raise exception 'own data missing'; end if;
end$$;
rollback;
