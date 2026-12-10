-- Applied to Supabase project einvslvxojprdaowdvqs as cadence_pulse_limit_and_reminders

alter table public.habits
  add column if not exists reminder_time text;

create or replace function private.guard_peer_nudge_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_count integer;
begin
  if exists (
    select 1 from public.daily_presence dp
    where dp.user_id = new.recipient_id
      and dp.date_iso = new.target_date
      and dp.is_rest_day = true
  ) then
    raise exception 'Partner is resting today — pulses are paused';
  end if;

  select count(*) into recent_count
  from public.peer_nudges n
  where n.sender_id = new.sender_id
    and n.recipient_id = new.recipient_id
    and n.created_at > now() - interval '2 minutes';

  if recent_count >= 10 then
    raise exception '10 pulses sent — take a short 2-minute breather';
  end if;

  return new;
end;
$$;

revoke execute on function private.guard_peer_nudge_insert() from PUBLIC, anon, authenticated;
