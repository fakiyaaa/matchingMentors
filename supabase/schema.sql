-- Mentor Match database. Paste into Supabase: SQL Editor -> New query -> Run.
-- Safe to run again; it only creates what is missing and replaces policies.
--
-- Who sees what (enforced here, not in the browser):
--   a mentee or mentor sees their own answers and, once matched, the person
--   they are matched with; a coordinator sees and changes everything.
-- Coordinators are listed by email in public.coordinators. Add one with:
--   insert into public.coordinators (email) values ('you@example.edu');

create table if not exists public.profiles (
  id         text primary key default gen_random_uuid()::text,
  user_id    uuid unique references auth.users (id) on delete cascade,
  role       text not null check (role in ('mentee', 'mentor')),
  data       jsonb not null default '{}',
  imported   boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.matches (
  id         uuid primary key default gen_random_uuid(),
  mentee_id  text not null unique references public.profiles (id) on delete cascade,
  mentor_id  text not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.coordinators (
  email text primary key
);

alter table public.profiles enable row level security;
alter table public.matches enable row level security;
alter table public.coordinators enable row level security;

create or replace function public.is_coordinator() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from coordinators where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

create or replace function public.my_profile_id() returns text
language sql stable security definer set search_path = public as $$
  select id from profiles where user_id = auth.uid();
$$;

create or replace function public.is_my_match(profile_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matches
    where (mentee_id = profile_id and mentor_id = my_profile_id())
       or (mentor_id = profile_id and mentee_id = my_profile_id())
  );
$$;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (user_id = auth.uid() or public.is_coordinator() or public.is_my_match(id));

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  with check (user_id = auth.uid() or (user_id is null and public.is_coordinator()));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (user_id = auth.uid() or public.is_coordinator())
  with check (user_id = auth.uid() or public.is_coordinator());

drop policy if exists matches_read on public.matches;
create policy matches_read on public.matches for select
  using (public.is_coordinator() or mentee_id = public.my_profile_id() or mentor_id = public.my_profile_id());

drop policy if exists matches_write on public.matches;
create policy matches_write on public.matches for all
  using (public.is_coordinator()) with check (public.is_coordinator());

drop policy if exists coordinators_read on public.coordinators;
create policy coordinators_read on public.coordinators for select
  using (public.is_coordinator());

grant execute on function public.is_coordinator() to anon, authenticated;
