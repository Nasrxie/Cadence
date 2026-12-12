-- Add profile picture URL support + public avatars Storage bucket with owner-scoped RLS

alter table public.profiles
  add column if not exists avatar_url text not null default '';

-- Populate Google / OAuth avatar on brand-new user creation when available
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fallback_name text;
  initial_avatar text;
begin
  fallback_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Cadence Member'
  );

  initial_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data->>'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data->>'picture'), ''),
    ''
  );

  insert into public.profiles (id, display_name, invite_code, avatar_url)
  values (new.id, fallback_name, private.generate_invite_code(), initial_avatar)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from PUBLIC, anon, authenticated;

-- Include avatar_url in invite code lookup preview
drop function if exists public.lookup_invite_code(text);
create function public.lookup_invite_code(code text)
returns table (
  id uuid,
  display_name text,
  invite_code text,
  avatar_hue text,
  avatar_url text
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
  select p.id, p.display_name, p.invite_code, p.avatar_hue, p.avatar_url
  from public.profiles p
  where upper(p.invite_code) = normalized
  limit 1;
end;
$$;

revoke execute on function public.lookup_invite_code(text) from PUBLIC, anon;
grant execute on function public.lookup_invite_code(text) to authenticated;

-- Create public 'avatars' Storage bucket (2MB limit, JPEG/PNG/WebP)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Owner-scoped upload/upsert/delete + public read on avatars bucket
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read" on storage.objects
  for select to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Enable realtime profile updates so partners see updated avatars immediately
alter table public.profiles replica identity full;
do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception
  when duplicate_object then null;
end $$;
