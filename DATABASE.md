# Database

The Budget Tracker keeps its data in **Supabase** (Postgres), in the project `budget-tracker` (region Frankfurt, free plan).
The app reads the project URL and publishable key from `.env.local` (never committed; see `.env.example`).

The SQL that builds everything lives in this repo:

| File | What it sets up |
|---|---|
| [`supabase/schema.sql`](supabase/schema.sql) | `categories`, `expenses`, `settings`, the starting data, live updates |
| [`supabase/admin.sql`](supabase/admin.sql) | `admins`, sign-in helpers, the password standard, admin-only categories |
| [`supabase/accounts.sql`](supabase/accounts.sql) | accounts for everyone (`sign_up`), `expenses.user_id`, `budgets` (replaces `settings`), own-rows-only security, the private `receipts` bucket |
| [`supabase/functions/upload-receipt`](supabase/functions/upload-receipt/index.ts) | Edge Function, the only way to upload a receipt: checks the real file is a JPG or PNG of at most 5 MB |
| [`supabase/functions/read-receipt`](supabase/functions/read-receipt/index.ts) | Edge Function that reads a receipt photo and suggests the amount, shop, category and date |

Run `schema.sql`, then `admin.sql`, then `accounts.sql` (Supabase Dashboard → SQL Editor).

**You need an account to use the website.** Anyone can create one (username + password that meets the standard below).
Each person sees only their own expenses, budget and receipts. Categories are shared, and only the admin can change them.
**Profile pictures:** each user can add a JPG or PNG (up to 5 MB) on the Profile page. It goes through the `upload-avatar` edge function (same byte checks as receipts) into the private `avatars` bucket, under the user's own folder, and `profiles.avatar_path` points at the current one. Users see only their own picture; admins see everyone's. "Remove" only clears `avatar_path`: the file stays in the bucket, and nobody can upload to or delete from the bucket directly.

**Expenses are locked once added for users:** they see their own expenses but can't edit or delete them. **Admins have full authority:** the Admin page lists everyone's expenses (with usernames, via `user_names()`) with Edit and Delete, and admins can see every receipt photo. Deleting an expense never deletes its photo file from the bucket. Renaming a category still updates its expenses, and deleting one moves them to "Other" (the database does both itself).

The artifact version (kept out of this repo, because it holds the project id and a demo login) can't contact supabase.co itself.
It reads and saves through the viewer's own **Supabase connector** in Claude (tool `execute_sql`), so it shows the same data for someone who has that connector, which means only the owner.
The connector has full database access, so every query the artifact sends is limited to the first admin's rows (`user_id` of the oldest `admins` row): it shows the admin's expenses and budget, never other users'.
Anyone else gets the browser-only copy with the demo login.

## Tables

### `expenses` — one row per thing you spent money on

| Column | Type | Notes |
|---|---|---|
| `id` | text, primary key | Unique id for the row |
| `user_id` | uuid | Whose expense it is. Links to the Supabase Auth user; filled in automatically with the signed-in user, and deleted with them. |
| `description` | text | What it was, 1–200 characters |
| `fils` | integer | The amount in fils (1 KD = 1000 fils), always more than 0. Stored as a whole number so totals are exact. `3.500 KD` is stored as `3500`. |
| `category` | text | Links to `categories.name`. Renaming a category updates its expenses automatically. |
| `date` | date | The day you spent it |
| `created_at` | bigint | When the row was added, in milliseconds since 1970 (JavaScript time) |
| `sample` | boolean | `true` for the example rows `schema.sql` adds, `false` for real ones |
| `payment_method` | text, optional | How it was paid: `Cash`, `K-Net`, `Credit card` or `Apple Pay`. The database refuses anything else. Empty means not recorded. |
| `receipt_path` | text, optional | Path of the receipt photo in the `receipts` bucket, e.g. `<user id>/<random id>.jpg`. Empty when there's no receipt. |

Indexes: `expenses_date_idx` on `date`, and `expenses_user_date_idx` on `(user_id, date)` for loading one person's list.

#### Receipts (Supabase Storage)

Receipt photos live in the Storage bucket **`receipts`**:

- **Private.** There are no public links. The website shows each picture through a signed link made for its owner that expires after an hour.
- **One folder per person**, named after their user id. You can only see pictures in your own folder. Any signed-in user can add pictures, but only through the `upload-receipt` function. **For now nobody can delete pictures** from the website or the API: there is no delete policy, and **Remove** on the form only takes an unsaved photo off the form; the file stays in the bucket. Once an expense is saved with a photo, the website can't make that photo disappear: the expense can't be deleted (it shows 🔒 Kept instead of Delete, and "Delete all expenses" skips it), and its photo can't be removed or swapped. The database enforces both (the `expenses_own_delete` policy and the `keep_receipt_photo` trigger). Only the project owner can delete files, in the Supabase dashboard.
- **JPG and PNG only, at most 5 MB.** The website checks the file's name, type, size and first bytes (so a renamed file is caught) and politely says no to anything else, without uploading it. The server checks again (see *Rules for images and passwords*).
- The picked file is uploaded as it is. Its path is saved in the expense's `receipt_path`, and the picture shows in the form and as a small thumbnail next to the expense; tapping it opens it full size.

**Automatic fill-in.** When you add a receipt photo on the Tracker page, the app uploads it and calls the Edge Function `read-receipt`. A thinking face 🤔 shows while it waits, and you can keep typing:

1. It checks you're signed in and that the photo is in your own folder.
2. It downloads the photo as you (so storage rules still apply) and sends it to an AI model through **OpenRouter** (default model `anthropic/claude-haiku-5.5`, set `OPENROUTER_MODEL` to change it).
3. It returns the total (in fils), the shop name, a category from your list and the date, each checked before it's used (e.g. no future dates, unknown categories become **Other**).
   Receipts in another currency (e.g. $19.65) are converted to KD at today's rate from open.er-api.com (free, no key), and the form says so: *The total was $19.65 (US Dollar), converted to KD at today's rate (1 USD = 0.314 KD).*
4. The form fills in every field that was read, but never overwrites a field you already typed in. Fields that couldn't be read (shop, amount, category, date or paid with) get a red outline and a red note until you fill them in, so a failed read never leaves you guessing which parts to check. You check it and press **Add expense**. Nothing is saved without you.

If the AI fails (no key, no credit, unreadable photo, OpenRouter down), the photo stays attached and the website says so kindly: you pick the category and write the description yourself.

The OpenRouter key is a Supabase secret named `BTKey` (Dashboard → Edge Functions → Secrets; the name `OPENROUTER_API_KEY` also works). It is never in this repo or in the browser.
Without it, receipts still upload and you fill in the amount yourself.

### `categories` — the list you can filter by

| Column | Type | Notes |
|---|---|---|
| `name` | text, primary key | 1–40 characters |
| `position` | integer | Order shown in the app |

Starting categories: Food, Transport, Bills, Shopping, Health, Fun, Other.
Deleting a category moves its expenses to **Other** first.

### `budgets` — one row per person

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid, primary key | Whose budget it is. Links to the Supabase Auth user; deleted with them. |
| `monthly_budget` | integer | Monthly budget in fils. `0` means no budget. Default `300000` (300.000 KD). |

`sign_up` creates the row with each new account. This replaced the old single-row `settings` table (dropped 15 Dec 2026).

### `admins` — who can manage categories

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid, primary key | Links to the Supabase Auth user; deleted with it |
| `username` | text, unique | 3–32 letters, numbers, `.`, `-` or `_` |
| `created_at` | timestamptz | When the admin was created |

An admin signs in with their username; behind the scenes it maps to the email `<username>@budget-tracker.local`.
Passwords are stored only as bcrypt hashes by Supabase Auth.

## How the tables link

Every expense points to a category, and every expense and budget belongs to a user:

```
expenses.category  ──►  categories.name
expenses.user_id   ──►  auth.users.id  ◄──  budgets.user_id
                                         ◄──  admins.user_id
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
| `sign_up(username, password)` | anyone | Creates a normal account and its budget row. Refuses a bad username, a password that breaks the standard, or a username that's taken. |
| `password_problem(password)` | database only | Returns the first broken password rule, or nothing when the password is fine |

### Password standard

Every account the app creates must have a password with:

- at least 8 characters (at most 72; accented letters count as 2 or more, because passwords are stored with bcrypt, which only uses the first 72 bytes)
- an uppercase letter (A–Z)
- a lowercase letter (a–z)
- a number (0–9)
- a special character, like `! @ # $ %`
- no spaces

The create-account form shows these as a live checklist, and the database checks them again so they can't be skipped.

## Rules for images and passwords

Every rule is checked twice: in the website, so you get a friendly message straight away, and on the server, so nobody can skip it by going around the website.

When a receipt is refused, the message starts with the rule that was broken (**Wrong file type**, **File too large**, **Empty file**), then names the file, e.g. *Wrong file type. “bill.pdf” is a PDF file. Only JPG and PNG photos are allowed.*
The website writes every message itself. From the server it only reads the status code (413 too large, 415 wrong type, 400 empty, 401 not signed in), so no Supabase or OpenRouter detail ever reaches the user. Those details go to the Edge Function logs instead.

| Rule | Website (front end) | Server (back end) |
|---|---|---|
| **Receipt is JPG or PNG** | file name, the type the browser reports, and the first bytes ([`receipts.ts`](src/lib/receipts.ts) `receiptProblem`) | `upload-receipt` reads the real bytes: JPG must start `FF D8 FF` and end `FF D9`; PNG needs its signature, an `IHDR` chunk first and `IEND` last. The bucket also allows only `image/jpeg` and `image/png`. |
| **Receipt is at most 5 MB** and not empty | file size before uploading | `upload-receipt` counts the bytes it actually receives (ignoring what the request claims). The bucket's own limit is also 5 MB. |
| **Receipt is in your own folder** | the website never picks the path | `upload-receipt` names the file `<your user id>/<random id>.jpg\|png`. Users have no insert or update policy on the bucket, so direct uploads are refused. |
| **An expense only points to your own receipt** | — | check constraint `expenses_receipt_path_check`: `receipt_path` must be empty or `<the row's user_id>/<uuid>.jpg\|png` |
| **Password standard** (list above) | live checklist and `passwordProblem` in [`auth.ts`](src/lib/auth.ts) | `password_problem()`, called by `sign_up()` and `create_first_admin()` |
| **Password at most 72 bytes** | counts bytes with `TextEncoder` | `octet_length` in `password_problem()` |
| **Username** 3–32 letters, numbers, `.` `-` `_`, not taken | before sending | `sign_up()` / `create_first_admin()` |

Tested on 15 Dec 2026 by calling the server directly with a valid sign-in, bypassing the website. A text file labelled PNG, a WebP, a cut-off PNG, an empty file, a 5 MB + 1 byte file, an upload without signing in, and a direct upload to the bucket were all refused. A real PNG and a real JPG were accepted. The table refused a receipt path in someone else's folder, a WebP path, a `..` path trick and a web link.

**One gap only you can close:** Supabase's own sign-up and change-password endpoints don't call `password_problem()`. Close it in the Supabase Dashboard:
1. Authentication → Sign In / Providers → turn off **Allow new users to sign up** (the website's `sign_up()` keeps working: it doesn't use that switch).
2. Authentication → Passwords → minimum length **8**, and require **lowercase, uppercase, digits and symbols**.

## Who can do what (Row Level Security)

| Table | Read | Add / change / delete |
|---|---|---|
| `expenses` | **only your own rows**; admins: **everyone's** | add: **only your own rows**; change and delete: **admins only** (any row, with or without a photo) |
| `budgets` | **only your own row** | **only your own row** (no delete) |
| `categories` | everyone | **admins only** |
| `admins` | an admin can see their own row | nobody directly (only `create_first_admin`) |
| `receipts` bucket | **only files in your own folder** | upload: **any signed-in user, only through `upload-receipt`** (no direct uploads); delete: **nobody, for now** |

Signed-out visitors see nothing. Tested on 15 Dec 2026 by acting as each role: signed out saw 0 expenses, the admin saw all 10, and another user saw 0 and couldn't change any of the admin's rows. Listing the bucket with only the public key returned nothing.

Supabase's own email sign-up is still switched on. It skips our password standard, so it's best turned off (the app uses `sign_up` instead).
To turn it off: Dashboard → Authentication → Sign In / Providers → "Allow new users to sign up".

## Security check (Supabase advisor, 13 Dec 2026)

Supabase's security advisor gave 3 warnings and no errors. In plain words:

*Re-checked on 15 Dec 2026 after adding accounts: the same 3 warnings. The first two now also list `sign_up()`, which must be callable before signing in (that's how you create an account); it checks every input itself.*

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

Since 15 Dec 2026, `expenses` and `budgets` are no longer open: you must sign in, and you only reach your own rows (see *Who can do what* above).

## Live updates

`expenses`, `categories` and `budgets` are in the `supabase_realtime` publication, so every open tab refreshes within a second when the data changes.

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

Total: 56.050 KD. Monthly budget: 300.000 KD. One admin account, which owns all 10 rows.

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
