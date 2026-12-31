# Cialdella on PocketBase — design and migration map

Status: **production since 2026-12-29.** `backend.js` points at
`https://cialdella-api.andygarcia.dev`; Caddy routes only `/api/*` on that
host to PocketBase on the homelab Oracle server (admin UI `/_/` answers
404, admin stays via SSH tunnel to loopback). The Supabase
auth/rest/storage routes on the same host remain as rollback with writes
frozen at Caddy (503), so stale clients cannot dual-write. Rollback =
revert the frontend to the Supabase build AND remove the Caddy write
freeze, only if nothing was written to PocketBase after cutover;
otherwise reconcile those writes first via `legacy_id`. Supabase
(homelab + Cloud) is never deleted/paused without Andy's express
confirmation.

The frontend uses the official `pocketbase` JS SDK (pinned in
`package.json`). All PocketBase calls live in `backend.js`; `app.js` only
holds Vue state/UI and consumes plain view models shaped like the old rows
(`created_at`, `media[].url`, `likes[].person`, …), so `App.vue` and
`styles.css` needed no design changes.

## Collections

PocketBase ids are 15-character strings, not UUIDs. Every migrated record
keeps its Supabase UUID in `legacy_id` (see "UUID map" below). `created` /
`updated` are explicit `autodate` fields (PocketBase ≥ 0.23 does not add
them implicitly): `created` on-create, `updated` on-create + on-update.

### `users` (auth collection)

| Field | Type | Notes |
| --- | --- | --- |
| `email`, `password`, `verified`, `emailVisibility`, `tokenKey` | system | `emailVisibility=false`; password min length 8 |
| `person_key` | select `andy`/`fiona`, required, unique index | Replaces the `likes.person` string and identifies the gate user |
| `name` | text | Display name |
| `legacy_id` | text, partial-unique index | Supabase `auth.users.id` UUID |
| `created`, `updated` | autodate | |

Auth options: password auth enabled with identity field `email` only;
OAuth2, OTP and MFA disabled; `authRule = verified = true`;
`manageRule = null` (locked). Token durations: auth 30 days (validated and refreshed on
every return visit), password-reset 1 hour, file token 1 hour. The default
`users` create rule is public sign-up — it **must** be locked (below),
otherwise anyone could register and pass every "authenticated" rule.

### `posts` (base)

| Field | Type | Notes |
| --- | --- | --- |
| `title` | text, required | |
| `body` | text, required, no max | HTML from the editor; `text`, not `editor`, so PocketBase never rewrites the markup |
| `status` | select `draft`/`published`, required | |
| `owner` | relation → `users`, single, optional, no cascade | Optional because legacy rows may have a null owner |
| `media_files` | file, multiple (max 100), protected, max 50 MiB | The actual binaries |
| `media` | json (max ~2 MB) | Ordered metadata: `[{file, type, caption, legacy_path, external_url}]`; `file` is a filename in `media_files`, or empty with `external_url` set for external media |
| `legacy_id` | text, partial-unique index | Supabase `posts.id` UUID |
| `created`, `updated` | autodate | |

### `likes` (base)

| Field | Type | Notes |
| --- | --- | --- |
| `title`, `description` | text, required | `description` is editor HTML, stored verbatim |
| `person` | relation → `users`, single, required, no cascade | Whose like it is; the UI filters via `person.person_key` and expands it |
| `image` | file, single, protected, max 50 MiB | |
| `external_image_url` | text | Set instead of `image` when the legacy `image_url` was an external URL |
| `legacy_image_path` | text | Original Supabase Storage path, for traceability/rollback |
| `legacy_id` | text, partial-unique index | Supabase `likes.id` UUID |
| `created`, `updated` | autodate | |

### `restaurants` (base)

`name` (text, required), `place` (text), `description` (text, required),
`score` (number, 0–5), `visit_date` (date, optional), `photo_files`
(file, multiple max 100, protected, max 50 MiB), `photos` (json metadata,
same shape as `posts.media`), `legacy_id` (partial-unique), `created`,
`updated` (autodate).

### `orphaned_media` (base, locked)

Storage objects not referenced by any post/like/restaurant are preserved
here instead of being dropped: `legacy_path` (text, required, unique),
`file` (file, single, protected, max 50 MiB), `legacy_metadata` (json:
size, MIME type, original timestamps), `created`, `updated`. All API rules
locked (`null`); only the superuser/importer can touch it.

File fields: `protected=true`, `maxSize=52428800` (50 MiB, matching the
current Storage limit; the largest existing object is ~45 MiB),
`thumbs=[]` for now. `mimeTypes` should list the image/audio/video types
the UI accepts — but the importer must first inventory the real MIME types
of the 209 existing objects and widen the list if legacy files use
something unexpected, or the import will reject them.

Indexes: a partial unique index per `legacy_id`
(`CREATE UNIQUE INDEX … ON posts (legacy_id) WHERE legacy_id <> ''` —
partial, because records created natively in PocketBase have an empty
`legacy_id` and must not collide), plus `likes (person, created)`,
`posts (created)` and `restaurants (visit_date, created)` for the list
sorts. Data volume is tiny; these are for correctness, not speed.

## API rules (permissions)

`null` = locked (superuser only), `""` = anyone, otherwise a filter
expression. `AUTH` below means `@request.auth.id != ""`. This is a
two-person private blog. Posts preserve the real Supabase RLS found at
migration time: published posts are visible to both authenticated users,
drafts and post update/delete are owner-only. Likes/restaurants are
authenticated CRUD for both. Anonymous access gets nothing.

| Collection | list | view | create | update | delete |
| --- | --- | --- | --- | --- | --- |
| `users` | AUTH | AUTH | `null` | `null` | `null` |
| `posts` | AUTH + (published or owner=self) | AUTH + (published or owner=self) | AUTH + owner=self + no `legacy_id` | owner=self + no `legacy_id` change + owner unchanged | owner=self |
| `likes` | AUTH | AUTH | AUTH + no `legacy_id` | AUTH + no `legacy_id` change | AUTH |
| `restaurants` | AUTH | AUTH | AUTH + no `legacy_id` | AUTH + no `legacy_id` change | AUTH |
| `orphaned_media` | `null` | `null` | `null` | `null` | `null` |

Exact expressions:

```text
users.list/view:        @request.auth.id != ""
posts.list/view:        @request.auth.id != "" && (status = 'published' || owner = @request.auth.id)
posts.create:           @request.auth.id != "" && @request.body.owner = @request.auth.id && @request.body.legacy_id:isset = false
posts.update:           owner = @request.auth.id && @request.body.legacy_id:isset = false && (@request.body.owner:isset = false || @request.body.owner = owner)
posts.delete:           owner = @request.auth.id
likes/restaurants.create: @request.auth.id != "" && @request.body.legacy_id:isset = false
likes/restaurants.update: @request.auth.id != "" && @request.body.legacy_id:isset = false
likes/restaurants.list/view/delete: @request.auth.id != ""
```

Notes:

- `users` list/view for authenticated users exists only so the frontend
  can resolve `person_key → user id` when saving a like for the other
  person. With `emailVisibility=false` the other user's email is not
  exposed; only `id`, `person_key`, `name`, `legacy_id`, `verified`.
- Protected files are served only when the request carries a file token
  **and** satisfies the collection view rule, so file privacy follows the
  table above. The frontend shares an in-memory file token per authenticated user for up to five minutes
  (`pb.files.getToken()`) and builds URLs with `pb.files.getURL(...)` only for views that use media.
- The superuser (PocketBase admin) bypasses all rules; it is a separate
  account, never used by the frontend, and the admin UI (`/_/`) must not
  be exposed publicly (Tailscale/Authelia or blocked at Caddy; only
  `/api/*` is public). No API key exists in the frontend at all.
- These rules were diffed against the real `pg_policies` at migration
  time (2026-12-29): posts drafts/write were owner-only in RLS and are
  preserved above. Known intentional tightening vs. the old Cloud
  behaviour observed on 2026-12-22: `likes`/`restaurants` were readable
  by anon there; here they are not (the UI was already behind the login
  gate, so no UX change).

## Auth, session and password recovery

- Login: `pb.collection("users").authWithPassword(email, password)`; the
  gate still selects Andy/Fiona and maps to the account email in `app.js`
  (`GATE_EMAILS`, preserved verbatim — verify against `auth.users` which
  email belongs to which person before assigning `person_key` values).
- Session: the SDK persists the token in `localStorage`
  (`pocketbase_auth`). On load the frontend calls `authRefresh()`; a
  401/403 clears the session, a network error keeps it and lets the data
  loads report connectivity. There is no refresh-token rotation like
  Supabase; the 30-day auth token is renewed by the refresh on each visit.
- Recovery: `requestPasswordReset(email)` (same response whether or not
  the account exists). The reset email template in PocketBase settings
  must link to the blog, not the admin UI: set the app URL to
  `https://fcialdella.blog` and the reset template action URL to
  `{APP_URL}/#reset_token={TOKEN}` (fragment, so the token never reaches
  the static host's logs). SMTP must be configured in PocketBase settings
  and a real recovery email tested end-to-end before cutover.
- The frontend parses `reset_token` from the fragment, removes it from
  the URL immediately, and calls
  `confirmPasswordReset(token, password, password)`. PocketBase does not
  sign the user in after a reset, so the UI returns to the gate with a
  "ya puedes entrar" message (small UX change vs. Supabase). New
  passwords need ≥ 8 characters (was 6); existing passwords keep working.
- Password hashes: Supabase/GoTrue and PocketBase both use bcrypt, so
  users keep their current passwords. Hashes cannot be set through the
  public API; the importer must run server-side (a `pb_hooks` console
  command or Go) and use `record.setRaw("password", "<bcrypt hash>")`.
  Rehearse this with a throwaway user/hash and a real login before
  touching the two real accounts. Sessions do not transfer: both users
  sign in once after cutover.

## UUID and relation map

| Supabase | PocketBase |
| --- | --- |
| `auth.users.id` (UUID) | `users.id` (new 15-char) + `users.legacy_id` = UUID |
| `posts.id` / `likes.id` / `restaurants.id` | new `id` + `legacy_id` = UUID |
| `posts.owner` (auth UUID, nullable) | `posts.owner` relation → mapped `users.id`, empty if null/unmapped (report, don't guess) |
| `likes.person` (`"andy"`/`"fiona"`) | `likes.person` relation → the user with that `person_key` |
| `posts.media` jsonb `[{type,url,path,caption}]` | `posts.media` json `[{file,type,caption,legacy_path,external_url}]` + binaries in `media_files` |
| `restaurants.photos` jsonb | `restaurants.photos` json + binaries in `photo_files` |
| `likes.image_url` (storage path or external URL) | `likes.image` file + `legacy_image_path`, or `external_image_url` |
| `created_at` / `updated_at` | `created` / `updated` autodate (see below) |
| `visit_date` (date) | `visit_date` (date; frontend sends midnight UTC, displays the date part) |
| Storage bucket `media`, path `{postId}/{uuid}.ext` etc. | File field on the owning record; PocketBase renames files with a random suffix, original path kept in `legacy_path` |

Importer order: users → posts → likes → restaurants → orphaned objects,
building a UUID→PocketBase-id map as it goes. It must be idempotent
(look up by `legacy_id` before creating) and verify per record: row
counts, file count/size/SHA-256 against the Storage manifest, and that
every referenced object was found (missing references are reported, never
silently dropped; external URLs stay external).

Timestamps: autodate fields cannot be set through the HTTP API. Import
with temporary `legacy_created`/`legacy_updated` date fields, then either
transfer them into `created`/`updated` with a server-side hook/SQL update
while PocketBase is stopped and drop the temporary fields, or keep the
legacy fields and sort by them. The first option keeps the final schema
clean; rehearse it and verify list ordering matches the old site.

## Frontend behaviour notes

- The post index requests only its text and date fields and does not request a file token.
  Returning sessions refresh authentication and prefetch the post index concurrently; the index is not rendered until the session check returns. Likes and restaurants are fetched on navigation.
  Lists use `getFullList` with server sort (`-created`;
  restaurants `-visit_date,-created` plus a client-side pass so undated
  restaurants sort last). Likes filter server-side with
  `pb.filter("person.person_key = {:person}", …)` and `expand: "person"`.
- Saving a post/restaurant is two-step like before: scalar record first,
  then `media_files+`/`photo_files+` uploads, metadata update and
  `media_files-`/`photo_files-` removals. It is not atomic; a failure
  mid-save surfaces an error and the record already exists (same as the
  Supabase flow). PocketBase's batch API could make the scalar+metadata
  part transactional later; file uploads still would not be.
- Deleting a record deletes its files. Removing a photo from the editor
  deletes that file on save (previously the Storage object was orphaned).
- The `localStorage` cache moved to `cialdella:v4:<backend-host>:<user-id>:…`
  (5-minute TTL, same as before); Supabase-era `v2`, unscoped `v3` entries and legacy
  keys are purged on load, the PocketBase session key is preserved.
  Cached URLs carry a file token valid for 1 hour, comfortably above the
  cache TTL.
- SDK auto-cancellation is disabled: the app fires independent loads in
  parallel and a cancelled duplicate would look like a load error.
- No realtime, RPC, Edge Functions or Storage transforms were used
  before, and none are used now. Video/audio are plain protected files
  (range requests work through the file endpoint; verify in QA).

## Cutover checklist (done 2026-12-29; kept as the record)

1. PocketBase on Oracle (pinned version, persistent `pb_data` volume,
   resource limits, restic backups of DB + storage with a tested
   restore), Caddy HTTPS for the API origin, admin UI not public,
   rate limits on auth endpoints, CORS verified from
   `https://fcialdella.blog`, request body limit ≥ 60 MiB for uploads.
2. Collections/rules/auth options exactly as above, applied via
   migrations (`pb_migrations`) so they are reproducible, not clicked
   together by hand.
3. Import rehearsal on an isolated copy: counts (71 posts / 4 likes /
   2 restaurants / 2 users / 209 objects at last inventory — recount at
   cutover), hashes, ordering, draft visibility, both logins with
   current passwords, recovery email, protected-file access denied for
   anon, upload/edit/delete of test content, mobile + desktop QA.
4. Brief maintenance window, final sync from Supabase, re-verify, then
   change `POCKETBASE_URL` in `backend.js`, `bun run snapshot`,
   `bun run check`, commit and push (Pages deploys). Both users sign in
   again once.
5. Rollback is reverting the frontend to the Supabase build — but only
   blindly if nothing was written to PocketBase after cutover; otherwise
   reconcile those writes back first using `legacy_id`. Supabase (Cloud
   and homelab) stays intact until Andy expressly approves removing it.

## Wishlist de restaurantes (aditiva)

La pestaña Wishlist requiere la colección independiente `restaurant_wishlist`
definida en `pb_migrations/1798729200_restaurant_wishlist.js`. Los restaurantes
visitados no se modifican. Ambos perfiles pueden ver los sitios pendientes; solo
el perfil que añadió un sitio puede quitarlo o convertirlo en una visita. El
servidor verifica el propietario contra el identificador autenticado y bloquea
la edición del propietario. No se crean datos ficticios en producción.

**Despliegue Muse (PocketBase 0.44, Oracle)**: comprobar la versión y la ruta real
de `pb_migrations` del proceso. Verificar el backup Restic actual y restauración
en una copia aislada; copiar la migración al directorio configurado y ejecutar
el comando de migración de PocketBase con el mismo `--dir` y `--migrationsDir`
del servicio, tras verificar la migración en una instancia desechable.
Si la colección ya existe, revisar sus campos y reglas, sin sobrescribirla.
Comprobar el resultado desde el acceso local de administración; no publicar
credenciales ni abrir el panel a Internet. Antes de activar la función,
probar en una instancia desechable: anónimo no puede listar/crear, ambos
usuarios autenticados listan las dos entradas ficticias, crear con otro owner
es rechazado, actualizar está bloqueado, borrar otro usuario es rechazado,
borrar propio funciona; comparar cantidades y hashes de restaurantes
anteriores antes/después. En producción comprobar solo schema/reglas y
HTTP no autenticado, sin crear registros ni modificar usuarios reales.
La vista web identifica un 404 de colección no instalada y muestra
explícitamente que el almacenamiento está pendiente; los visitados siguen
funcionando. Si se revierte el frontend, se mantiene intacta la colección.
No ejecutar una eliminación de la colección ni rollback de la base completa
sin solicitud expresa.
