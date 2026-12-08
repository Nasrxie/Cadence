-- Applied to Supabase project einvslvxojprdaowdvqs as:
--   1. cadence_core_tables
--   2. cadence_triggers
--   3. cadence_rls_and_grants

create schema if not exists private;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  invite_code text not null unique,
  avatar_hue text not null default 'terracotta',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.habits (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  cue text not null default '',
  archetype text not null check (archetype in ('ritual', 'quantified', 'timed', 'restraint')),
  circadian_window text not null check (circadian_window in ('Morning', 'Midday', 'Evening', 'Anytime')),
  target double precision not null default 1,
  step double precision,
  unit text not null default '',
  base_momentum double precision not null default 62.0,
  best_velocity double precision not null default 62.0,
  grace_per_week integer not null default 1,
  archived boolean not null default false,
  created_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists habits_user_id_idx on public.habits (user_id);

create table if not exists public.habit_logs (
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  date_iso date not null,
  value double precision not null default 0,
  completed boolean not null default false,
  rest boolean not null default false,
  intact boolean,
  slipped boolean not null default false,
  trigger text check (trigger is null or trigger in ('Stress', 'Social', 'Fatigue', 'Autopilot')),
  friction text check (friction is null or friction in ('Flow', 'Steady', 'Heavy')),
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, habit_id, date_iso)
);

create index if not exists habit_logs_user_date_idx on public.habit_logs (user_id, date_iso);
create index if not exists habit_logs_habit_id_idx on public.habit_logs (habit_id);

create table if not exists public.journal_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  date_iso date not null,
  title text not null default '',
  mood text not null check (mood in ('Grounded', 'Clear', 'Quiet', 'Restless', 'Tired')),
  energy smallint check (energy is null or (energy >= 1 and energy <= 5)),
  prompt text,
  body text not null default '',
  carry_forward text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists journal_entries_user_date_idx on public.journal_entries (user_id, date_iso);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'alabaster' check (theme in ('alabaster', 'linen', 'parchment', 'obsidian', 'slate', 'manor')),
  manor_vocab boolean not null default true,
  phase_filter text not null default 'All' check (phase_filter in ('All', 'Morning', 'Midday', 'Evening', 'Anytime')),
  hide_settled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.daily_presence (
  user_id uuid not null references auth.users(id) on delete cascade,
  date_iso date not null,
  composite_score double precision not null default 0,
  composite_delta double precision not null default 0,
  is_rest_day boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, date_iso)
);

create index if not exists daily_presence_user_date_idx on public.daily_presence (user_id, date_iso);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function private.generate_invite_code()
returns text
language plpgsql
set search_path = ''
as $$
declare
  chars constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  code text;
  i integer;
  idx integer;
begin
  loop
    code := 'CAD-';
    for i in 1..4 loop
      idx := 1 + floor(random() * length(chars))::integer;
      code := code || substr(chars, idx, 1);
    end loop;
    exit when not exists (
      select 1 from public.profiles p where p.invite_code = code
    );
  end loop;
  return code;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

drop trigger if exists set_habits_updated_at on public.habits;
create trigger set_habits_updated_at
  before update on public.habits
  for each row execute function private.set_updated_at();

drop trigger if exists set_habit_logs_updated_at on public.habit_logs;
create trigger set_habit_logs_updated_at
  before update on public.habit_logs
  for each row execute function private.set_updated_at();

drop trigger if exists set_journal_entries_updated_at on public.journal_entries;
create trigger set_journal_entries_updated_at
  before update on public.journal_entries
  for each row execute function private.set_updated_at();

drop trigger if exists set_user_settings_updated_at on public.user_settings;
create trigger set_user_settings_updated_at
  before update on public.user_settings
  for each row execute function private.set_updated_at();

drop trigger if exists set_daily_presence_updated_at on public.daily_presence;
create trigger set_daily_presence_updated_at
  before update on public.daily_presence
  for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fallback_name text;
begin
  fallback_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Cadence Member'
  );

  insert into public.profiles (id, display_name, invite_code)
  values (new.id, fallback_name, private.generate_invite_code())
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function private.set_updated_at() from PUBLIC, anon, authenticated;
revoke execute on function private.generate_invite_code() from PUBLIC, anon, authenticated;
revoke execute on function private.handle_new_user() from PUBLIC, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

alter table public.profiles enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.journal_entries enable row level security;
alter table public.user_settings enable row level security;
alter table public.daily_presence enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "habits_select_own" on public.habits
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "habits_insert_own" on public.habits
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "habits_update_own" on public.habits
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "habits_delete_own" on public.habits
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "habit_logs_select_own" on public.habit_logs
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "habit_logs_insert_own" on public.habit_logs
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "habit_logs_update_own" on public.habit_logs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "habit_logs_delete_own" on public.habit_logs
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "journal_entries_select_own" on public.journal_entries
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "journal_entries_insert_own" on public.journal_entries
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "journal_entries_update_own" on public.journal_entries
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "journal_entries_delete_own" on public.journal_entries
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_settings_select_own" on public.user_settings
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_settings_insert_own" on public.user_settings
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "user_settings_update_own" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "daily_presence_select_own" on public.daily_presence
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "daily_presence_insert_own" on public.daily_presence
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "daily_presence_update_own" on public.daily_presence
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.habits, public.habit_logs, public.journal_entries, public.user_settings, public.daily_presence to authenticated;
revoke all on public.profiles, public.habits, public.habit_logs, public.journal_entries, public.user_settings, public.daily_presence from anon;
