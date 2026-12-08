-- Applied to Supabase project einvslvxojprdaowdvqs as: peer_policy_cleanup

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_select_peers" on public.profiles;

create policy "profiles_select_self_or_peers" on public.profiles
  for select to authenticated
  using (
    (select auth.uid()) = id
    or exists (
      select 1 from public.peer_links pl
      where (pl.requester_id = (select auth.uid()) and pl.recipient_id = profiles.id)
         or (pl.recipient_id = (select auth.uid()) and pl.requester_id = profiles.id)
    )
  );

drop policy if exists "daily_presence_select_own" on public.daily_presence;
drop policy if exists "daily_presence_select_accepted_peers" on public.daily_presence;

create policy "daily_presence_select_self_or_accepted_peers" on public.daily_presence
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.peer_links pl
      where pl.status = 'accepted'
        and (
          (pl.requester_id = (select auth.uid()) and pl.recipient_id = daily_presence.user_id)
          or (pl.recipient_id = (select auth.uid()) and pl.requester_id = daily_presence.user_id)
        )
    )
  );
