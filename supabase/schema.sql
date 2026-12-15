-- Budget Tracker schema.
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run again: it only creates what is missing.
--
-- Data model: one shared list of expenses. See DATABASE.md for the full picture.
-- The policies below let anyone with the project's publishable/anon key read and write.
-- That is fine for a class demo, but don't store real private money data this way.
--
-- Run admin.sql after this file. It adds real admin accounts (Supabase Auth),
-- the password standard, and replaces the open policy on categories so only
-- admins can add, rename or delete them.
-- Then run accounts.sql. It gives every expense an owner, replaces settings with
-- per-user budgets, closes the open policies (sign-in required) and adds the
-- private receipts bucket.

-- Categories ---------------------------------------------------------------
create table if not exists public.categories (
  name text primary key check (char_length(name) between 1 and 40),
  position integer not null default 0
);

-- Expenses -----------------------------------------------------------------
-- Amounts are in fils (1 KD = 1000 fils) so sums are exact.
create table if not exists public.expenses (
  id text primary key,
  description text not null check (char_length(description) between 1 and 200),
  fils integer not null check (fils > 0),
  category text not null references public.categories (name) on update cascade,
  date date not null,
  created_at bigint not null,
  sample boolean not null default false
);

create index if not exists expenses_date_idx on public.expenses (date desc);

-- How each expense was paid. Optional, so older rows and quick entries still work.
alter table public.expenses add column if not exists payment_method text
  check (payment_method is null or payment_method in ('Cash', 'K-Net', 'Credit card', 'Apple Pay'));

-- Optional receipt for each expense: a path to a photo/PDF in Supabase Storage. Empty for now.
alter table public.expenses add column if not exists receipt_path text
  check (receipt_path is null or char_length(receipt_path) between 1 and 500);

-- Settings (a single row) ---------------------------------------------------
create table if not exists public.settings (
  id integer primary key default 1 check (id = 1),
  monthly_budget integer not null default 300000 check (monthly_budget >= 0)
);

-- Starting data -------------------------------------------------------------
insert into public.settings (id, monthly_budget) values (1, 300000)
on conflict (id) do nothing;

insert into public.categories (name, position) values
  ('Food', 0), ('Transport', 1), ('Bills', 2), ('Shopping', 3),
  ('Health', 4), ('Fun', 5), ('Other', 6)
on conflict (name) do nothing;

-- The three example expenses, dated the day you run this.
insert into public.expenses (id, description, fils, category, date, created_at, sample)
values
  ('s1', 'Lunch at a café', 3500, 'Food', current_date, (extract(epoch from now()) * 1000)::bigint - 3, true),
  ('s2', 'Uber', 2000, 'Transport', current_date, (extract(epoch from now()) * 1000)::bigint - 2, true),
  ('s3', 'Phone bill', 8000, 'Bills', current_date, (extract(epoch from now()) * 1000)::bigint - 1, true)
on conflict (id) do nothing;

-- Row Level Security: open read/write for the demo -------------------------
-- (admin.sql later drops demo_open_access on categories and makes it admin-only.)
alter table public.categories enable row level security;
alter table public.expenses enable row level security;
alter table public.settings enable row level security;

do $$
declare t text;
begin
  foreach t in array array['categories', 'expenses', 'settings'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'demo_open_access') then
      execute format(
        'create policy demo_open_access on public.%I for all to anon, authenticated using (true) with check (true)', t);
    end if;
  end loop;
end $$;

-- Live updates: other open tabs refresh when data changes -------------------
do $$
declare t text;
begin
  foreach t in array array['categories', 'expenses', 'settings'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
