create table public.memoria_friends (
 sender uuid not null references public.profiles(id) on delete cascade,
 recipient uuid not null references public.profiles(id) on delete cascade,
 accepted boolean not null default false,
 primary key(sender,recipient), check(sender<>recipient)
);
create unique index memoria_pair on public.memoria_friends(least(sender,recipient),greatest(sender,recipient));
create index memoria_recipient on public.memoria_friends(recipient);
create table public.memoria_totals (
 id uuid primary key references public.profiles(id) on delete cascade,
 learned integer not null check(learned between 0 and 100000),
 learning integer not null check(learning between 0 and 100000),
 books smallint not null check(books between 0 and 67),
 updated timestamptz not null default now()
);
alter table public.memoria_friends enable row level security;
alter table public.memoria_totals enable row level security;
revoke all on public.memoria_friends, public.memoria_totals from public,anon,authenticated;
grant select,insert(sender,recipient),update(accepted),delete on public.memoria_friends to authenticated;
grant select,insert,update on public.memoria_totals to authenticated;
create policy participants on public.memoria_friends for select to authenticated using ((select auth.uid()) in (sender,recipient));
create policy invite on public.memoria_friends for insert to authenticated with check(sender=(select auth.uid()) and not accepted);
create policy accept_invite on public.memoria_friends for update to authenticated using(recipient=(select auth.uid()) and not accepted) with check(accepted and recipient=(select auth.uid()));
create policy disconnect on public.memoria_friends for delete to authenticated using ((select auth.uid()) in (sender,recipient));
create policy own_insert on public.memoria_totals for insert to authenticated with check(id=(select auth.uid()));
create policy own_update on public.memoria_totals for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy compare on public.memoria_totals for select to authenticated using (
 id=(select auth.uid()) or exists (
 select 1 from public.memoria_friends f where f.accepted and
 ((f.sender=(select auth.uid()) and f.recipient=memoria_totals.id)
 or (f.recipient=(select auth.uid()) and f.sender=memoria_totals.id))
 ));
