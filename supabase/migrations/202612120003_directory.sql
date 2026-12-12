create schema if not exists memoria;
revoke all on schema memoria from public,anon,authenticated;
create function memoria.add_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,nickname,visible) values (new.id,'Читатель '||left(new.id::text,6),true) on conflict do nothing;
 return new;
end;
$$;
revoke all on function memoria.add_profile() from public,anon,authenticated;
create trigger new_reader after insert on auth.users for each row execute function memoria.add_profile();
insert into public.profiles(id,nickname,visible)
 select id,'Читатель '||left(id::text,6),true from auth.users on conflict do nothing;
alter policy directory on public.profiles using ((select auth.uid()) is not null);
revoke insert(id,nickname,visible),update(visible) on public.profiles from authenticated;
