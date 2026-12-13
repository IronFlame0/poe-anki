create table public.memoria_course (
 version integer primary key,
 payload jsonb not null
);
create table public.memoria_books (
 id text primary key,
 sequence integer not null unique,
 title text not null
);
create table public.memoria_cards (
 id text primary key,
 book_id text not null references public.memoria_books(id),
 position integer not null,
 card jsonb not null check (card->>'id'=id and card ? 'translation' and card ? 'word'),
 changed_at timestamptz not null default now(),
 unique(book_id,position)
);
create index memoria_card_changes on public.memoria_cards(changed_at);
create function memoria.touch_card() returns trigger language plpgsql set search_path='' as $$
begin new.changed_at=clock_timestamp(); return new; end;
$$;
create trigger card_revision before update on public.memoria_cards for each row execute function memoria.touch_card();
alter table public.memoria_course enable row level security;
alter table public.memoria_books enable row level security;
alter table public.memoria_cards enable row level security;
revoke all on public.memoria_course,public.memoria_books,public.memoria_cards from public,anon,authenticated;
grant select on public.memoria_course,public.memoria_books,public.memoria_cards to anon,authenticated;
create policy library on public.memoria_course for select to anon,authenticated using(true);
create policy library on public.memoria_books for select to anon,authenticated using(true);
create policy library on public.memoria_cards for select to anon,authenticated using(true);
create function public.memoria_library(since_time timestamptz default null) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('stamp',now(),'decks',coalesce(jsonb_agg(jsonb_build_object(
 'id',b.id,'order',b.sequence,'title',b.title,'version',5,'sample',b.sequence=1,'cards',c.items
 ) order by b.sequence),'[]'::jsonb))
 from public.memoria_books b join (
  select book_id,jsonb_agg(card order by position) items from public.memoria_cards
  where since_time is null or changed_at >= since_time - interval '1 minute' group by book_id
 ) c on c.book_id=b.id
$$;
revoke all on function public.memoria_library(timestamptz) from public;
grant execute on function public.memoria_library(timestamptz) to anon,authenticated;
create table public.memoria_events (
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 event_id text not null,
 payload jsonb not null check(payload->>'id'=event_id and payload->>'type' in ('review','undo','suspend','unsuspend') and length(payload::text)<4096),
 primary key(user_id,event_id)
);
create table public.memoria_preferences (
 user_id uuid primary key default auth.uid() references auth.users on delete cascade,
 changed bigint not null,
 payload jsonb not null check(length(payload::text)<65536)
);
alter table public.memoria_events enable row level security;
alter table public.memoria_preferences enable row level security;
revoke all on public.memoria_events,public.memoria_preferences from public,anon,authenticated;
grant select,insert on public.memoria_events to authenticated;
grant select,insert,update on public.memoria_preferences to authenticated;
create policy owner on public.memoria_events for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy owner on public.memoria_preferences for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create function public.memoria_save_preferences(changed_ms bigint, preferences jsonb) returns void
language sql security invoker set search_path='' as $$
 insert into public.memoria_preferences(user_id,changed,payload) values(auth.uid(),changed_ms,preferences)
 on conflict(user_id) do update set changed=excluded.changed,payload=excluded.payload
 where public.memoria_preferences.changed < excluded.changed
$$;
revoke all on function public.memoria_save_preferences(bigint,jsonb) from public,anon;
grant execute on function public.memoria_save_preferences(bigint,jsonb) to authenticated;
