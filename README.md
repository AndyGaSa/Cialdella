# CIALDELLA

Cute minimal blog with Supabase backend.

## Publish on GitHub Pages

GitHub Pages is currently configured to serve the root of main. Keep CNAME at the root. Edit source.html, App.vue, app.js and styles.css, then run `bun run snapshot` and commit the generated index.html and assets/source-* files with your changes. The workflow verifies an identical Vite build before publishing _site. This keeps both publication paths consistent.

## Supabase setup (once)
Run these in the Supabase SQL editor:

```sql
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  media jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz
);

alter table public.posts enable row level security;

create policy "posts read" on public.posts
for select
to anon, authenticated
using (true);

create policy "posts insert" on public.posts
for insert
to anon, authenticated
with check (true);

create policy "posts update" on public.posts
for update
to anon, authenticated
using (true)
with check (true);

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  place text,
  description text not null,
  score numeric(2,1) not null default 3.0,
  photos jsonb default '[]'::jsonb,
  visit_date date,
  created_at timestamptz default now(),
  updated_at timestamptz
);

alter table public.restaurants enable row level security;

create policy "restaurants read" on public.restaurants
for select
to anon, authenticated
using (true);

create policy "restaurants insert" on public.restaurants
for insert
to anon, authenticated
with check (true);

create policy "restaurants update" on public.restaurants
for update
to anon, authenticated
using (true)
with check (true);

create policy "restaurants delete" on public.restaurants
for delete
to anon, authenticated
using (true);
```

Create a public storage bucket named `media`, then run:

```sql
create policy "media read" on storage.objects
for select
to anon, authenticated
using (bucket_id = 'media');

create policy "media write" on storage.objects
for insert
to anon, authenticated
with check (bucket_id = 'media');

create policy "media update" on storage.objects
for update
to anon, authenticated
using (bucket_id = 'media')
with check (bucket_id = 'media');
```

## Secret code
The edit code is set in `app.js`:

```js
const EDIT_CODE = "tengo1bigote";
```

## Development

Use Bun 1.5.0 and Node 24. Install with `bun install --frozen-lockfile`, start with `bun run dev`, and run `bun run check` before publishing. The check runs Oxlint, Oxfmt verification, Bun tests and the Vite build. Use `bun run fmt` to format JS and CSS. Edit the Vue template in App.vue and its options in app.js. See [measurements](BENCHMARK.md).

## Backend endpoint / migration compatibility

`SUPABASE_URL` and the publishable key at the top of `app.js` are the single
cutover point. Stored media values may be bucket-relative paths or
public/signed/authenticated/render URLs from either the legacy Supabase Cloud
host or `api.fcialdella.blog`; `toStoragePath` normalises all of them and
`hydrate*` always re-signs against the current endpoint (blanking the URL if
signing fails, never serving the previous host). New uploads persist only the
relative path. The `localStorage` cache is namespaced by endpoint host
(`cialdella:v2:<host>:...`) and legacy/other-endpoint entries are purged on
load, so signed URLs from the previous backend are not served after a move.
Changing the endpoint invalidates the saved Supabase session (its storage key
is derived from the project), so both users must sign in again once; password
recovery redirects to `window.location.origin`, which must be allowlisted on
the new backend. Never put a `service_role`/secret key in the frontend.
