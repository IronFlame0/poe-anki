-- Keep the legacy profile projection until all installed clients use explicit columns.
revoke select on public.profiles, public.reminders, public.memoria_totals, public.memoria_events, public.memoria_preferences, public.memoria_friends from authenticated;
grant select (id,nickname,visible) on public.profiles to authenticated;
grant select (id,at_time,zone) on public.reminders to authenticated;
grant select (id,learning,learned,books,updated) on public.memoria_totals to authenticated;
grant select (user_id,event_id,payload) on public.memoria_events to authenticated;
grant select (user_id,changed,payload) on public.memoria_preferences to authenticated;
grant select (sender,recipient,accepted) on public.memoria_friends to authenticated;

-- Restrictive policies remain in force if another permissive policy is added.
create policy private_history on public.memoria_events as restrictive for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy private_settings on public.memoria_preferences as restrictive for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy private_reminders on public.reminders as restrictive for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy private_connections on public.memoria_friends as restrictive for all to authenticated
  using ((select auth.uid()) in (sender,recipient)) with check ((select auth.uid()) in (sender,recipient));
create policy confirmed_comparisons on public.memoria_totals as restrictive for select to authenticated
  using (id=(select auth.uid()) or exists (
    select 1 from public.memoria_friends f where f.accepted and
      ((f.sender=(select auth.uid()) and f.recipient=memoria_totals.id)
      or (f.recipient=(select auth.uid()) and f.sender=memoria_totals.id))
  ));
