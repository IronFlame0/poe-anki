create or replace function public.memoria_save_preferences(owner_id uuid,changed_ms bigint, preferences jsonb) returns void
language sql security invoker set search_path='' as $$
 insert into public.memoria_preferences(user_id,changed,payload) values(owner_id,changed_ms,preferences)
 on conflict(user_id) do update set changed=excluded.changed,payload=excluded.payload
 where public.memoria_preferences.changed < excluded.changed
$$;
revoke all on function public.memoria_save_preferences(uuid,bigint,jsonb) from public,anon;
grant execute on function public.memoria_save_preferences(uuid,bigint,jsonb) to authenticated;
revoke execute on function public.memoria_save_preferences(bigint,jsonb) from authenticated;
