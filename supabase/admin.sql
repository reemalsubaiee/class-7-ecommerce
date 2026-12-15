-- Budget Tracker: real admin accounts (Supabase Auth). Run after schema.sql.
-- Already applied to the "budget-tracker" project as migrations
-- "admin_accounts" and "password_standard".

-- Who is an admin -----------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[A-Za-z0-9_.-]{3,32}$'),
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
drop policy if exists admins_read_own on public.admins;
create policy admins_read_own on public.admins for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create or replace function public.admin_exists() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins);
$$;

-- Password standard for every account this app creates ----------------------
-- At least 8 characters (max 72), an uppercase letter, a lowercase letter,
-- a number, a special character, and no spaces. The app shows the same rules.
create or replace function public.password_problem(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p is null or length(p) < 8 then 'Password must be at least 8 characters.'
    -- bcrypt only uses the first 72 bytes, so count bytes (accented letters take 2 or more)
    when octet_length(p) > 72 then 'Password is too long: use at most 72 characters (fewer with accented letters).'
    when p !~ '[A-Z]' then 'Password needs an uppercase letter (A-Z).'
    when p !~ '[a-z]' then 'Password needs a lowercase letter (a-z).'
    when p !~ '[0-9]' then 'Password needs a number (0-9).'
    when p !~ '[^A-Za-z0-9[:space:]]' then 'Password needs a special character, like ! @ # $ %.'
    when p ~ '[[:space:]]' then 'Password can''t contain spaces.'
    else null
  end;
$$;

-- Creates the first admin. Refuses once any admin exists.
-- A username signs in with the hidden email <username>@budget-tracker.local.
create or replace function public.create_first_admin(p_username text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := gen_random_uuid();
  em text := lower(p_username) || '@budget-tracker.local';
  problem text;
begin
  lock table public.admins in exclusive mode;
  if exists (select 1 from public.admins) then
    raise exception 'An admin account already exists.';
  end if;
  if p_username is null or p_username !~ '^[A-Za-z0-9_.-]{3,32}$' then
    raise exception 'Username must be 3 to 32 letters, numbers, dots, dashes or underscores.';
  end if;
  problem := public.password_problem(p_password);
  if problem is not null then
    raise exception '%', problem;
  end if;
  if exists (select 1 from auth.users where email = em) then
    raise exception 'That username is already taken.';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('username', p_username), now(), now(),
    '', '', '', ''
  );
  insert into auth.identities (user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (uid, uid::text, 'email', jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), now(), now(), now());
  insert into public.admins (user_id, username) values (uid, p_username);
end $$;

revoke all on function public.is_admin() from public;
revoke all on function public.admin_exists() from public;
revoke all on function public.password_problem(text) from public;
revoke all on function public.create_first_admin(text, text) from public;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.admin_exists() to anon, authenticated;
grant execute on function public.create_first_admin(text, text) to anon, authenticated;

-- Categories: everyone can read, only admins can add, rename or delete ------
drop policy if exists demo_open_access on public.categories;
drop policy if exists categories_read on public.categories;
drop policy if exists categories_admin_insert on public.categories;
drop policy if exists categories_admin_update on public.categories;
drop policy if exists categories_admin_delete on public.categories;
create policy categories_read on public.categories for select to anon, authenticated using (true);
create policy categories_admin_insert on public.categories for insert to authenticated with check ((select public.is_admin()));
create policy categories_admin_update on public.categories for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy categories_admin_delete on public.categories for delete to authenticated using ((select public.is_admin()));
