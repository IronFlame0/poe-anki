create table public.profiles (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nickname text not null check (char_length(trim(nickname)) between 1 and 36),
  visible boolean not null default false
);
create table public.card_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card_id text not null check(char_length(card_id) between 1 and 256),
  word text not null check(char_length(word) between 1 and 128),
  reason text not null check(reason in ('Перевод','Пример','Произношение','Дубликат','Другое')),
  note text not null default '' check(char_length(note)<=500),
  created_at timestamptz not null default now()
);
create index card_reports_owner on public.card_reports(user_id);
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subscription jsonb not null check (jsonb_typeof(subscription)='object' and octet_length(subscription::text)<4096
    and subscription ? 'endpoint' and subscription ? 'keys'),
  at_time time not null,
  zone text not null check(char_length(zone) between 1 and 80),
  sent_on date
);
create index reminders_owner on public.reminders(user_id);
alter table public.profiles enable row level security;
alter table public.card_reports enable row level security;
alter table public.reminders enable row level security;
revoke all on public.profiles,public.card_reports,public.reminders from public,anon,authenticated;
grant select,insert(nickname,visible,id),update(nickname,visible) on public.profiles to authenticated;
grant insert(card_id,word,reason,note) on public.card_reports to authenticated;
grant select,insert(id,subscription,at_time,zone),update(subscription,at_time,zone),delete on public.reminders to authenticated;
grant all on public.profiles,public.card_reports,public.reminders to service_role;
create policy directory on public.profiles for select to authenticated using (visible or id=(select auth.uid()));
create policy create_profile on public.profiles for insert to authenticated with check(id=(select auth.uid()));
create policy edit_profile on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy report on public.card_reports for insert to authenticated with check(user_id=(select auth.uid()));
create policy device on public.reminders for all to authenticated using (user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
