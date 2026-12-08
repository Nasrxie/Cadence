-- Applied to Supabase project einvslvxojprdaowdvqs as: peer_accountability

-- 1. Extend daily_presence with privacy-safe settled/total counts
alter table public.daily_presence
  add column if not exists settled_count integer not null default 0,
  add column if not exists total_count integer not null default 0;

-- 2. Peer links table (requests & accepted accountability partnerships)
create table if not exists public.peer_links (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint peer_links_no_self check (requester_id <> recipient_id)
);

create unique index if not exists peer_links_pair_unique_idx
  on public.peer_links (least(requester_id, recipient_id), greatest(requester_id, recipient_id));

create index if not exists peer_links_requester_status_idx
  on public.peer_links (requester_id, status);

create index if not exists peer_links_recipient_status_idx
  on public.peer_links (recipient_id, status);

drop trigger if exists set_peer_links_updated_at on public.peer_links;
create trigger set_peer_links_updated_at
  before update on public.peer_links
  for each row execute function private.set_updated_at();

alter table public.peer_links enable row level security;

create policy "peer_links_select_own" on public.peer_links
  for select to authenticated
  using ((select auth.uid()) = requester_id or (select auth.uid()) = recipient_id);

create policy "peer_links_insert_own" on public.peer_links
  for insert to authenticated
  with check (
    (select auth.uid()) = requester_id
    and requester_id <> recipient_id
    and status = 'pending'
  );

create policy "peer_links_update_recipient" on public.peer_links
  for update to authenticated
  using ((select auth.uid()) = recipient_id and status = 'pending')
  with check ((select auth.uid()) = recipient_id and status = 'accepted' and requester_id <> recipient_id);

create policy "peer_links_delete_participant" on public.peer_links
  for delete to authenticated
  using ((select auth.uid()) = requester_id or (select auth.uid()) = recipient_id);

grant select, insert, delete on public.peer_links to authenticated;
revoke update on public.peer_links from authenticated;
grant update (status) on public.peer_links to authenticated;
revoke all on public.peer_links from anon;

-- 3. Peer nudges table (calm check-ins & encouragement signals)
create table if not exists public.peer_nudges (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('ping', 'celebrate', 'checkin')),
  note text not null default '' check (char_length(note) <= 140),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint peer_nudges_no_self check (sender_id <> recipient_id)
);

create index if not exists peer_nudges_recipient_created_idx
  on public.peer_nudges (recipient_id, created_at desc);

create index if not exists peer_nudges_sender_created_idx
  on public.peer_nudges (sender_id, created_at desc);

alter table public.peer_nudges enable row level security;

create policy "peer_nudges_select_participant" on public.peer_nudges
  for select to authenticated
  using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);

create policy "peer_nudges_insert_accepted_peer" on public.peer_nudges
  for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and sender_id <> recipient_id
    and exists (
      select 1 from public.peer_links pl
      where pl.status = 'accepted'
        and (
          (pl.requester_id = (select auth.uid()) and pl.recipient_id = peer_nudges.recipient_id)
          or (pl.recipient_id = (select auth.uid()) and pl.requester_id = peer_nudges.recipient_id)
        )
    )
  );

create policy "peer_nudges_update_recipient" on public.peer_nudges
  for update to authenticated
  using ((select auth.uid()) = recipient_id)
  with check ((select auth.uid()) = recipient_id);

create policy "peer_nudges_delete_participant" on public.peer_nudges
  for delete to authenticated
  using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);

grant select, insert, delete on public.peer_nudges to authenticated;
revoke update on public.peer_nudges from authenticated;
grant update (read_at) on public.peer_nudges to authenticated;
revoke all on public.peer_nudges from anon;

-- 4. Allow connected peers to read each other's profile and accepted peers to read daily_presence
create policy "profiles_select_peers" on public.profiles
  for select to authenticated
  using (
    exists (
      select 1 from public.peer_links pl
      where (pl.requester_id = (select auth.uid()) and pl.recipient_id = profiles.id)
         or (pl.recipient_id = (select auth.uid()) and pl.requester_id = profiles.id)
    )
  );

create policy "daily_presence_select_accepted_peers" on public.daily_presence
  for select to authenticated
  using (
    exists (
      select 1 from public.peer_links pl
      where pl.status = 'accepted'
        and (
          (pl.requester_id = (select auth.uid()) and pl.recipient_id = daily_presence.user_id)
          or (pl.recipient_id = (select auth.uid()) and pl.requester_id = daily_presence.user_id)
        )
    )
  );

-- 5. Narrow SECURITY DEFINER RPC to invite a peer by invite_code without exposing all profiles
create or replace function public.connect_peer_by_code(invite_code_input text)
returns public.peer_links
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  normalized_code text;
  target_id uuid;
  existing_link public.peer_links;
  created_link public.peer_links;
begin
  if caller_id is null then
    raise exception 'Authentication required';
  end if;

  normalized_code := upper(trim(coalesce(invite_code_input, '')));
  if normalized_code = '' then
    raise exception 'Enter a valid invite code';
  end if;

  select p.id into target_id
  from public.profiles p
  where upper(p.invite_code) = normalized_code
  limit 1;

  if target_id is null then
    raise exception 'No member found for that invite code';
  end if;

  if target_id = caller_id then
    raise exception 'You cannot connect with your own invite code';
  end if;

  select * into existing_link
  from public.peer_links pl
  where least(pl.requester_id, pl.recipient_id) = least(caller_id, target_id)
    and greatest(pl.requester_id, pl.recipient_id) = greatest(caller_id, target_id)
  limit 1;

  if found then
    if existing_link.status = 'pending' and existing_link.recipient_id = caller_id then
      update public.peer_links
      set status = 'accepted'
      where id = existing_link.id
      returning * into existing_link;
    end if;
    return existing_link;
  end if;

  insert into public.peer_links (requester_id, recipient_id, status)
  values (caller_id, target_id, 'pending')
  returning * into created_link;

  return created_link;
end;
$$;

revoke all on function public.connect_peer_by_code(text) from PUBLIC, anon;
grant execute on function public.connect_peer_by_code(text) to authenticated;
