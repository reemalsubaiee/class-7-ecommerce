-- Accounts, per-user data and private receipts.
-- Run this third, after schema.sql and admin.sql. It is the migration "user_accounts_and_receipts"
-- applied on 15 Dec 2026, plus "image_and_password_rules" (same day). It is safe to run again.
-- After it: you must sign in to see anything, and each person only sees their own expenses,
-- budget and receipt photos. Categories stay shared (only the admin can change them).

-- 1. Every expense belongs to one user. Existing rows go to the first admin.
alter table public.expenses add column if not exists user_id uuid references auth.users (id) on delete cascade default auth.uid();
update public.expenses set user_id = (select user_id from public.admins order by created_at limit 1) where user_id is null;
alter table public.expenses alter column user_id set not null;
create index if not exists expenses_user_date_idx on public.expenses (user_id, date desc);

-- 2. Each user has their own monthly budget (replaces the single shared settings row).
create table if not exists public.budgets (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  monthly_budget integer not null default 300000 check (monthly_budget >= 0)
);
alter table public.budgets enable row level security;
do $$ begin
  if to_regclass('public.settings') is not null then
    insert into public.budgets (user_id, monthly_budget)
    select a.user_id, coalesce((select monthly_budget from public.settings where id = 1), 300000)
    from public.admins a on conflict (user_id) do nothing;
  else
    insert into public.budgets (user_id) select user_id from public.admins on conflict (user_id) do nothing;
  end if;
end $$;
drop table if exists public.settings;

-- 3. Row Level Security: you only see and change your own rows. Signed-out visitors see nothing.
drop policy if exists demo_open_access on public.expenses;
drop policy if exists expenses_own_select on public.expenses;
drop policy if exists expenses_own_insert on public.expenses;
drop policy if exists expenses_own_update on public.expenses;
drop policy if exists expenses_own_delete on public.expenses;
create policy expenses_own_select on public.expenses for select to authenticated using (user_id = (select auth.uid()));
create policy expenses_own_insert on public.expenses for insert to authenticated with check (user_id = (select auth.uid()));
-- No update policy: expenses are locked once added (see section 8).
-- Expenses with a receipt photo can't be deleted, for now (see section 7).
create policy expenses_own_delete on public.expenses for delete to authenticated
  using (user_id = (select auth.uid()) and receipt_path is null);

drop policy if exists budgets_own_select on public.budgets;
drop policy if exists budgets_own_insert on public.budgets;
drop policy if exists budgets_own_update on public.budgets;
create policy budgets_own_select on public.budgets for select to authenticated using (user_id = (select auth.uid()));
create policy budgets_own_insert on public.budgets for insert to authenticated with check (user_id = (select auth.uid()));
create policy budgets_own_update on public.budgets for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'budgets') then
    alter publication supabase_realtime add table public.budgets;
  end if;
end $$;

-- 4. Sign-up for anyone, with the same password standard as the admin.
create or replace function public.sign_up(p_username text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := gen_random_uuid();
  em text := lower(p_username) || '@budget-tracker.local';
  problem text;
begin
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
  insert into public.budgets (user_id) values (uid);
end $$;
revoke all on function public.sign_up(text, text) from public;
grant execute on function public.sign_up(text, text) to anon, authenticated;

-- 5. Private receipts bucket. Each user's files live in a folder named after their user id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists receipts_own_select on storage.objects;
drop policy if exists receipts_own_insert on storage.objects;
drop policy if exists receipts_own_update on storage.objects;
drop policy if exists receipts_own_delete on storage.objects;
create policy receipts_own_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- No insert or update policy on purpose: users can't write to the bucket directly.
-- Uploads go through the upload-receipt Edge Function, which checks the real file bytes
-- (JPG or PNG, at most 5 MB) and then saves the file with the server key.
-- No delete policy either, for now: nobody can delete pictures from the website or the API.
-- (Only the project owner can, in the Supabase dashboard.)

-- 6. An expense may only point to a receipt in its owner's own folder, named like the function names files.
alter table public.expenses drop constraint if exists expenses_receipt_path_check;
alter table public.expenses add constraint expenses_receipt_path_check check (
  receipt_path is null
  or receipt_path ~ ('^' || user_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$')
);

-- 7. For now nobody can make a receipt photo disappear from the website: expenses that have a photo
--    can't be deleted (policy above), and a saved photo can't be removed or swapped by users.
--    The project owner can still do both in the Supabase dashboard.
create or replace function public.keep_receipt_photo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.receipt_path is not null
     and new.receipt_path is distinct from old.receipt_path
     and coalesce(auth.role(), '') in ('authenticated', 'anon') then
    raise exception 'Receipt photos can''t be removed from an expense.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists keep_receipt_photo on public.expenses;
create trigger keep_receipt_photo before update of receipt_path on public.expenses
  for each row execute function public.keep_receipt_photo();

-- 8. Expenses are locked once added: users can't change them (no update policy above).
--    Category changes still reach them through the database itself: renaming a category
--    cascades, and deleting one moves its expenses to "Other".
insert into public.categories (name, position)
values ('Other', coalesce((select max(position) + 1 from public.categories), 0))
on conflict (name) do nothing;
alter table public.expenses alter column category set default 'Other';
alter table public.expenses drop constraint if exists expenses_category_fkey;
alter table public.expenses add constraint expenses_category_fkey
  foreign key (category) references public.categories (name) on update cascade on delete set default;

-- 9. Admins have full authority; users only see and add their own expenses.
--    (Replaces the select/delete rules above and the photo trigger from section 7.)
drop policy if exists expenses_own_select on public.expenses;
create policy expenses_own_select on public.expenses for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists expenses_own_delete on public.expenses;
drop policy if exists expenses_admin_delete on public.expenses;
create policy expenses_admin_delete on public.expenses for delete to authenticated
  using ((select public.is_admin()));
drop policy if exists expenses_admin_update on public.expenses;
create policy expenses_admin_update on public.expenses for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.keep_receipt_photo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.receipt_path is not null
     and new.receipt_path is distinct from old.receipt_path
     and coalesce(auth.role(), '') in ('authenticated', 'anon')
     and not public.is_admin() then
    raise exception 'Receipt photos can''t be removed from an expense.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Admins can see every receipt photo; still nobody can delete photo files from the website.
drop policy if exists receipts_admin_select on storage.objects;
create policy receipts_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (select public.is_admin()));

-- Usernames for the admin's "Everyone's expenses" list. Returns nothing for non-admins.
create or replace function public.user_names()
returns table (user_id uuid, username text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, split_part(u.email, '@', 1)
  from auth.users u
  where public.is_admin();
$$;
revoke all on function public.user_names() from public, anon;
grant execute on function public.user_names() to authenticated;

-- 10. Profile pictures: a private "avatars" bucket and public.profiles (each user's current picture).
--     Pictures are uploaded only through the upload-avatar edge function, which checks the file's bytes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- See your own picture; admins see everyone's. No insert, update or delete for website users.
drop policy if exists avatars_own_select on storage.objects;
create policy avatars_own_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  avatar_path text check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png)$'),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

drop policy if exists profiles_own_select on public.profiles;
create policy profiles_own_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- A user may only clear their own picture (the file stays in the bucket). Setting one goes through upload-avatar.
drop policy if exists profiles_own_clear on public.profiles;
create policy profiles_own_clear on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and avatar_path is null);

revoke all on public.profiles from anon;
grant select, update (avatar_path, updated_at) on public.profiles to authenticated;
