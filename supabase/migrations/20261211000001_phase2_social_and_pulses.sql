-- Applied to Supabase project einvslvxojprdaowdvqs as cadence_phase2_unify_peers_and_realtime
-- Canonical social tables: public.peer_links, public.peer_nudges, public.daily_presence

alter table public.daily_presence
  add column if not exists settled_count integer not null default 0,
  add column if not exists total_count integer not null default 0;

alter table public.peer_nudges
  add column if not exists target_date date not null default current_date;

create index if not exists peer_nudges_recipient_unread_idx
  on public.peer_nudges (recipient_id, created_at desc)
  where read_at is null;

create index if not exists peer_nudges_sender_recipient_recent_idx
  on public.peer_nudges (sender_id, recipient_id, created_at desc);

create or replace function private.guard_peer_nudge_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.daily_presence dp
    where dp.user_id = new.recipient_id
      and dp.date_iso = new.target_date
      and dp.is_rest_day = true
  ) then
    raise exception 'Partner is resting today — pulses are paused';
  end if;

  if exists (
    select 1 from public.peer_nudges n
    where n.sender_id = new.sender_id
      and n.recipient_id = new.recipient_id
      and n.created_at > now() - interval '2 minutes'
  ) then
    raise exception 'Pulse sent gently — wait a couple minutes before sending another';
  end if;

  return new;
end;
$$;

revoke execute on function private.guard_peer_nudge_insert() from PUBLIC, anon, authenticated;

drop trigger if exists check_peer_nudge_before_insert on public.peer_nudges;
create trigger check_peer_nudge_before_insert
  before insert on public.peer_nudges
  for each row execute function private.guard_peer_nudge_insert();

create or replace function public.lookup_invite_code(code text)
returns table (
  id uuid,
  display_name text,
  invite_code text,
  avatar_hue text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized text;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;

  normalized := upper(trim(coalesce(code, '')));
  if normalized = '' then
    return;
  end if;

  return query
  select p.id, p.display_name, p.invite_code, p.avatar_hue
  from public.profiles p
  where upper(p.invite_code) = normalized
  limit 1;
end;
$$;

revoke execute on function public.lookup_invite_code(text) from PUBLIC, anon;
grant execute on function public.lookup_invite_code(text) to authenticated;

alter table public.peer_links replica identity full;
alter table public.peer_nudges replica identity full;
alter table public.daily_presence replica identity full;

alter publication supabase_realtime add table public.peer_links, public.peer_nudges, public.daily_presence;
