# CIALDELLA

Cute minimal blog with a PocketBase backend.

> Production status (2026-12-29): PocketBase on the homelab Oracle server
> is the live backend. `backend.js` points at
> `https://cialdella-api.andygarcia.dev`, where Caddy routes only `/api/*`
> to PocketBase; the Supabase routes on the same host stay frozen
> (writes blocked) as rollback. See [POCKETBASE.md](POCKETBASE.md) for
> the schema, API rules, UUID/relation map, recovery flow and rollback.

## Publish on GitHub Pages

GitHub Pages is currently configured to serve the root of main. Keep CNAME at the root. Edit source.html, App.vue, app.js, backend.js and styles.css, then run `bun run snapshot` and commit the generated index.html and assets/source-* files with your changes. The workflow verifies an identical Vite build before publishing _site. This keeps both publication paths consistent.

## Backend

All backend access goes through `backend.js`, which uses the official
`pocketbase` JS SDK against the `users`, `posts`, `likes`, `restaurants`
(and locked `orphaned_media`) collections. Files are protected file fields
on the owning record, served with a short-lived file token. There is no
API key in the frontend; access is controlled by the collection API rules
documented in [POCKETBASE.md](POCKETBASE.md). Never put a PocketBase
superuser credential in the frontend.

`POCKETBASE_URL` at the top of `backend.js` is the single backend endpoint.
Changing it invalidates the saved session, so both users sign in again
once; the `localStorage` cache is namespaced by backend host
(`cialdella:v3:<host>:...`) and previous-backend entries are purged on
load. Password recovery links to `https://fcialdella.blog/#reset_token=...`
(the PocketBase reset email template must be configured accordingly).

## Development

Use Bun 1.5.0 and Node 24. Install with `bun install --frozen-lockfile`, start with `bun run dev`, and run `bun run check` before publishing. The check runs Oxlint, Oxfmt verification, Bun tests and the Vite build. Use `bun run fmt` to format JS and CSS. Edit the Vue template in App.vue, its options in app.js and all backend calls in backend.js. See [measurements](BENCHMARK.md).
