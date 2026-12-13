create table public.memoria_songs (
 id text primary key check(id ~ '^[a-z0-9-]+$'),
 title text not null check(length(trim(title)) between 1 and 160),
 position integer not null,
 thematic boolean not null default false,
 cards jsonb not null check(jsonb_typeof(cards)='array' and jsonb_array_length(cards)>0)
);
alter table public.memoria_songs enable row level security;
revoke all on public.memoria_songs from public, anon, authenticated;
grant select on public.memoria_songs to anon, authenticated;
grant all on public.memoria_songs to service_role;
create policy read_catalog on public.memoria_songs for select to anon,authenticated using (true);
