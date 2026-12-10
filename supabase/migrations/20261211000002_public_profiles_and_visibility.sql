-- Applied to Supabase project einvslvxojprdaowdvqs as cadence_phase2_public_profiles

alter table public.habits
  add column if not exists is_public boolean not null default false;

alter table public.habit_logs
  add column if not exists note_public boolean not null default false;

alter table public.journal_entries
  add column if not exists is_public boolean not null default false;

create index if not exists habits_user_public_idx
  on public.habits (user_id)
  where is_public = true and archived = false;

create index if not exists journal_entries_user_public_idx
  on public.journal_entries (user_id, date_iso desc)
  where is_public = true;

drop policy if exists "habits_select_own" on public.habits;
create policy "habits_select_own_or_public_peer" on public.habits
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (
      is_public = true
      and archived = false
      and exists (
        select 1 from public.peer_links pl
        where pl.status = 'accepted'
          and (
            (pl.requester_id = (select auth.uid()) and pl.recipient_id = habits.user_id)
            or (pl.recipient_id = (select auth.uid()) and pl.requester_id = habits.user_id)
          )
      )
    )
  );

drop policy if exists "journal_entries_select_own" on public.journal_entries;
create policy "journal_entries_select_own_or_public_peer" on public.journal_entries
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (
      is_public = true
      and exists (
        select 1 from public.peer_links pl
        where pl.status = 'accepted'
          and (
            (pl.requester_id = (select auth.uid()) and pl.recipient_id = journal_entries.user_id)
            or (pl.recipient_id = (select auth.uid()) and pl.requester_id = journal_entries.user_id)
          )
      )
    )
  );

create or replace function public.get_partner_public_feed(
  partner_id uuid,
  target_date date default current_date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  is_accepted boolean;
  habits_json jsonb;
  notes_json jsonb;
begin
  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  if partner_id is null or partner_id = caller_id then
    raise exception 'Invalid partner';
  end if;

  select exists (
    select 1 from public.peer_links pl
    where pl.status = 'accepted'
      and (
        (pl.requester_id = caller_id and pl.recipient_id = partner_id)
        or (pl.recipient_id = caller_id and pl.requester_id = partner_id)
      )
  ) into is_accepted;

  if not is_accepted then
    raise exception 'Not connected with this partner';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', h.id,
        'name', h.name,
        'cue', h.cue,
        'archetype', h.archetype,
        'window', h.circadian_window,
        'target', h.target,
        'unit', h.unit,
        'value', coalesce(hl.value, 0),
        'completed', coalesce(hl.completed, false),
        'rest', coalesce(hl.rest, false),
        'intact', hl.intact,
        'slipped', coalesce(hl.slipped, false),
        'friction', hl.friction,
        'note', case when coalesce(hl.note_public, false) then coalesce(hl.note, '') else '' end,
        'updatedAt', coalesce(hl.updated_at, h.updated_at)
      )
      order by
        case h.circadian_window
          when 'Morning' then 1
          when 'Midday' then 2
          when 'Evening' then 3
          else 4
        end,
        h.created_at asc
    ),
    '[]'::jsonb
  )
  into habits_json
  from public.habits h
  left join public.habit_logs hl
    on hl.habit_id = h.id
    and hl.user_id = partner_id
    and hl.date_iso = target_date
  where h.user_id = partner_id
    and h.archived = false
    and h.is_public = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', j.id,
        'date', j.date_iso,
        'title', j.title,
        'mood', j.mood,
        'body', j.body,
        'updatedAt', j.updated_at
      )
      order by j.date_iso desc, j.updated_at desc
    ),
    '[]'::jsonb
  )
  into notes_json
  from (
    select id, date_iso, title, mood, body, updated_at
    from public.journal_entries
    where user_id = partner_id
      and is_public = true
      and (trim(title) <> '' or trim(body) <> '')
    order by date_iso desc, updated_at desc
    limit 12
  ) j;

  return jsonb_build_object(
    'habits', habits_json,
    'notes', notes_json
  );
end;
$$;

revoke execute on function public.get_partner_public_feed(uuid, date) from PUBLIC, anon;
grant execute on function public.get_partner_public_feed(uuid, date) to authenticated;

alter table public.habits replica identity full;
alter table public.journal_entries replica identity full;
alter publication supabase_realtime add table public.habits, public.journal_entries;
