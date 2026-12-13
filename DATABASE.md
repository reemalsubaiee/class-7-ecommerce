# Database

The Budget Tracker keeps its data in **Supabase** (Postgres), in the project `budget-tracker` (region Frankfurt, free plan).
The app reads the project URL and publishable key from `.env.local` (never committed; see `.env.example`).

The SQL that builds everything lives in this repo:

| File | What it sets up |
|---|---|
| [`supabase/schema.sql`](supabase/schema.sql) | `categories`, `expenses`, `settings`, the starting data, live updates |
| [`supabase/admin.sql`](supabase/admin.sql) | `admins`, sign-in helpers, the password standard, admin-only categories |

Run `schema.sql` first, then `admin.sql` (Supabase Dashboard → SQL Editor).

The artifact version ([`artifact/index.html`](artifact/index.html)) can't contact supabase.co itself.
It reads and saves through the viewer's own **Supabase connector** in Claude (tool `execute_sql`), so it shows the same data for someone who has that connector, which means only the owner.
Anyone else gets the browser-only copy with the demo login.

## Tables

### `expenses` — one row per thing you spent money on

| Column | Type | Notes |
|---|---|---|
| `id` | text, primary key | Unique id for the row |
| `description` | text | What it was, 1–200 characters |
| `fils` | integer | The amount in fils (1 KD = 1000 fils), always more than 0. Stored as a whole number so totals are exact. `3.500 KD` is stored as `3500`. |
| `category` | text | Links to `categories.name`. Renaming a category updates its expenses automatically. |
| `date` | date | The day you spent it |
| `created_at` | bigint | When the row was added, in milliseconds since 1970 (JavaScript time) |
| `sample` | boolean | `true` for the example rows `schema.sql` adds, `false` for real ones |
| `payment_method` | text, optional | How it was paid: `Cash`, `K-Net`, `Credit card` or `Apple Pay`. The database refuses anything else. Empty means not recorded. |
| `receipt_path` | text, optional | Where the receipt photo or PDF for this expense is kept (see below). Empty for now. |

Index: `expenses_date_idx` on `date` (newest first), used by the list and the monthly totals.

#### Planned file: a receipt

The file a budget tracker wants to keep with each expense is the **receipt**: a photo of the paper slip or a PDF from an app like Talabat.
It lets you check an amount later or prove a purchase for a return.

`receipt_path` is ready for it: an empty, optional text column, so existing rows and the app keep working without one.
The plan is to store the file itself in Supabase Storage (a private `receipts` bucket) and keep only its path here, for example `receipts/<expense id>.jpg`.
Nothing uploads files yet.

### `categories` — the list you can filter by

| Column | Type | Notes |
|---|---|---|
| `name` | text, primary key | 1–40 characters |
| `position` | integer | Order shown in the app |

Starting categories: Food, Transport, Bills, Shopping, Health, Fun, Other.
Deleting a category moves its expenses to **Other** first.

### `settings` — a single row

| Column | Type | Notes |
|---|---|---|
| `id` | integer, primary key | Always `1` |
| `monthly_budget` | integer | Monthly budget in fils. `0` means no budget. Default `300000` (300.000 KD). |

### `admins` — who can manage categories

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid, primary key | Links to the Supabase Auth user; deleted with it |
| `username` | text, unique | 3–32 letters, numbers, `.`, `-` or `_` |
| `created_at` | timestamptz | When the admin was created |

An admin signs in with their username; behind the scenes it maps to the email `<username>@budget-tracker.local`.
Passwords are stored only as bcrypt hashes by Supabase Auth.

## How the tables link

Every expense points to a category:

```
expenses.category  ──►  categories.name
```

This is a foreign key (`expenses_category_fkey`), so the database refuses an expense whose category doesn't exist.
Renaming a category updates its expenses automatically (`on update cascade`).
Check that nothing is unlinked (should return 0):

```sql
select count(*) from public.expenses e
left join public.categories c on c.name = e.category
where c.name is null;
```

## Functions

| Function | Who can call it | What it does |
|---|---|---|
| `is_admin()` | anyone | `true` when the signed-in user is an admin |
| `admin_exists()` | anyone | `true` once the first admin has been created (the app then hides the setup form) |
| `create_first_admin(username, password)` | anyone, **once** | Creates the first admin account. Refused after any admin exists. |
| `password_problem(password)` | database only | Returns the first broken password rule, or nothing when the password is fine |

### Password standard

Every account the app creates must have a password with:

- at least 8 characters (at most 72)
- an uppercase letter (A–Z)
- a lowercase letter (a–z)
- a number (0–9)
- a special character, like `! @ # $ %`
- no spaces

The setup form shows these as a live checklist, and the database checks them again so they can't be skipped.

## Who can do what (Row Level Security)

| Table | Read | Add / change / delete |
|---|---|---|
| `expenses` | everyone | everyone |
| `settings` | everyone | everyone |
| `categories` | everyone | **admins only** |
| `admins` | an admin can see their own row | nobody directly (only `create_first_admin`) |

Expenses and the budget are open on purpose for this class demo: anyone with the app can add or edit them.
Don't store private money data this way.

Supabase's own email sign-up is still switched on. Accounts made that way are not admins and can't change categories.
To turn it off: Dashboard → Authentication → Sign In / Providers → "Allow new users to sign up".

## Security check (Supabase advisor, 13 Dec 2026)

Supabase's security advisor gave 3 warnings and no errors. In plain words:

1. **People who aren't signed in can run three special functions.**
   `is_admin()`, `admin_exists()` and `create_first_admin()` run with extra database powers, and anyone with the app's public key can call them.
   *Is this OK?* Yes, on purpose. The Admin page needs them before anyone signs in: to know whether to show the setup form, and to create the first admin.
   They're safe because `is_admin()` and `admin_exists()` only answer true or false, and `create_first_admin()` refuses as soon as one admin exists.
   *Could be tighter:* now that the admin exists, `create_first_admin()` could be removed or locked so nobody can call it at all.

2. **Signed-in users can run the same three functions.**
   Same functions as warning 1, but for people who are signed in. Same reasons, same answer: it's intended, and each function protects itself.

3. **Leaked-password protection is off.**
   Supabase can refuse passwords that have already shown up in data breaches (it checks them against HaveIBeenPwned). That check is switched off.
   Our own password rules still apply to the admin account, but a strong-looking password can still be one that has leaked.
   *Fix:* Dashboard → Authentication → Passwords → turn on leaked-password protection (this may need a paid Supabase plan).

The advisor doesn't warn about it, but remember that `expenses` and `settings` are open to anyone with the app by design (see *Who can do what* above).

## Live updates

`expenses`, `categories` and `settings` are in the `supabase_realtime` publication, so every open tab refreshes within a second when the data changes.

## Current data (13 Dec 2026)

On 13 Dec 2026 the `expenses` table was emptied and rebuilt with 10 realistic rows from the past week (none are samples):

| Date | Description | Amount | Category | Paid with |
|---|---|---|---|---|
| Sun 6 Dec | Groceries at the co-op | 14.200 KD | Shopping | K-Net |
| Mon 7 Dec | Phone bill | 8.000 KD | Bills | Credit card |
| Tue 8 Dec | Karak and sandwich at work | 1.250 KD | Food | Cash |
| Wed 9 Dec | Petrol fill-up | 5.000 KD | Transport | K-Net |
| Wed 9 Dec | Pharmacy: vitamins | 6.750 KD | Health | Apple Pay |
| Thu 10 Dec | Cinema tickets | 7.000 KD | Fun | Apple Pay |
| Fri 11 Dec | Electricity and water bill | 3.600 KD | Bills | K-Net |
| Sat 12 Dec | Talabat dinner | 4.750 KD | Food | Credit card |
| Sun 13 Dec | Lunch at a café | 3.500 KD | Food | Apple Pay |
| Sun 13 Dec | Uber | 2.000 KD | Transport | Credit card |

Total: 56.050 KD. Monthly budget: 300.000 KD. One admin account.

## Questions the data answers

**How much did I spend today?**

```sql
select sum(fils) / 1000.0 as kd_today
from public.expenses
where date = current_date;
```

On 13 Dec 2026: **5.500 KD** (lunch and an Uber).

**What was my biggest spend this month?**

```sql
select description, fils / 1000.0 as kd, category
from public.expenses
where date_trunc('month', date) = date_trunc('month', current_date)
order by fils desc
limit 1;
```

On 13 Dec 2026: **Groceries at the co-op, 14.200 KD (Shopping)**.

**How much did I spend in each category this month, including the ones I spent nothing on?** *(needs both tables)*

`expenses` alone can't show a category with no spending, because there's no row for it.
Starting from `categories` and joining `expenses` lists every category, even the empty ones.

```sql
select c.name as category,
       count(e.id) as expenses,
       coalesce(sum(e.fils), 0) / 1000.0 as kd
from public.categories c
left join public.expenses e
  on e.category = c.name
 and date_trunc('month', e.date) = date_trunc('month', current_date)
group by c.name, c.position
order by c.position;
```

On 13 Dec 2026:

| Category | Expenses | Spent |
|---|---|---|
| Food | 3 | 9.500 KD |
| Transport | 2 | 7.000 KD |
| Bills | 2 | 11.600 KD |
| Shopping | 1 | 14.200 KD |
| Health | 1 | 6.750 KD |
| Fun | 1 | 7.000 KD |
| Other | 0 | 0.000 KD |

Answer: nothing went on **Other** this month; **Shopping** was the biggest category.

**How do I pay most often, and how much goes through each method?** *(uses `payment_method`)*

```sql
select coalesce(payment_method, 'Not recorded') as paid_with,
       count(*) as expenses,
       sum(fils) / 1000.0 as kd
from public.expenses
group by 1
order by sum(fils) desc;
```

On 13 Dec 2026:

| Paid with | Expenses | Total |
|---|---|---|
| K-Net | 3 | 22.800 KD |
| Apple Pay | 3 | 17.250 KD |
| Credit card | 3 | 14.750 KD |
| Cash | 1 | 1.250 KD |

Answer: K-Net carries the most money (the big bills and groceries); cash is almost never used.
