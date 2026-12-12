create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create schema if not exists memoria;
revoke all on schema memoria from public, anon, authenticated;
create table memoria.config(
 singleton boolean primary key default true check(singleton),
 job_key text not null default gen_random_uuid()::text,
 vapid jsonb
);
insert into memoria.config default values;
create function public.memoria_public_key() returns text language sql security definer set search_path='' as $$
 select vapid->>'publicKey' from memoria.config;
$$;
revoke all on function public.memoria_public_key() from public,anon;
grant execute on function public.memoria_public_key() to authenticated;
create function public.memoria_dispatch(job text, initial_keys jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_keys jsonb; tasks jsonb;
begin
 if not exists(select 1 from memoria.config where job_key=job) then raise exception 'Invalid job'; end if;
 update memoria.config set vapid=initial_keys where vapid is null;
 select vapid into v_keys from memoria.config;
 with due as (
  select r.id, r.subscription, (now() at time zone z.name)::date as today
  from public.reminders r join pg_catalog.pg_timezone_names z on z.name=r.zone
  where (now() at time zone z.name)::time>=r.at_time
  and (now() at time zone z.name)::time-r.at_time<interval '5 minutes'
  and r.sent_on is distinct from (now() at time zone z.name)::date
  limit 50 for update of r skip locked
 ), claimed as (
  update public.reminders r set sent_on=due.today from due where r.id=due.id returning r.id,r.subscription
 )
 select coalesce(jsonb_agg(to_jsonb(claimed)), '[]'::jsonb) into tasks from claimed;
 return jsonb_build_object('keys',v_keys,'tasks',tasks);
end;
$$;
revoke all on function public.memoria_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function public.memoria_dispatch(text,jsonb) to service_role;
create function memoria.tick() returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from memoria.config where vapid is null) or exists(
  select 1 from public.reminders r join pg_catalog.pg_timezone_names z on z.name=r.zone
  where (now() at time zone z.name)::time>=r.at_time
  and (now() at time zone z.name)::time-r.at_time<interval '5 minutes'
  and r.sent_on is distinct from (now() at time zone z.name)::date
 ) then
  perform net.http_post(
   url:='https://axvuvajxyvitsojcttpn.supabase.co/functions/v1/memoria-reminders',
   headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='memoria_gateway_anon'),'Content-Type','application/json','x-memoria-job',(select job_key from memoria.config)),
   body:='{}'::jsonb, timeout_milliseconds:=25000);
 end if;
end;
$$;
revoke all on function memoria.tick() from public,anon,authenticated;
-- Provision the public anon JWT under memoria_gateway_anon in Supabase Vault before scheduling.
select cron.schedule('memoria-reminders','* * * * *','select memoria.tick()');
