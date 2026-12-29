# CIALDELLA - AI PROJECT BRIEF (CODEX / CHATGPT)

## What this project is
Cialdella is a small, static blog with an admin-style dashboard. It lets you list, create, and edit blog posts, manage a "likes" view that stores shared likes between Andy and Fiona, and keep a shared restaurants/memories section. Data is stored in PocketBase (collections + protected file fields). See POCKETBASE.md.

## How it works
- Vite precompiles App.vue and bundles Vue and the official PocketBase JS SDK.
- PocketBase is used for (all calls in backend.js):
  - users auth collection (Andy/Fiona, person_key andy/fiona)
  - posts collection (blog posts, media_files + media metadata json)
  - likes collection (shared likes, person relation to users, image file)
  - restaurants collection (shared places with score, memory, photo_files + photos metadata json)
- External assets:
  - Google Fonts (Fraunces + Space Grotesk)
  - Local `assets/` images (foto, icons)
- The UI has views for:
  - list (all posts)
  - detail (single post)
  - editor (create/edit post)
  - likes (list of likes filtered by person)
  - likes-detail (single like detail)
  - restaurants (shared restaurant list)
  - restaurants-detail (single restaurant memory)
  - restaurants-editor (create/edit restaurant memory)
- Post body and likes description support rich text (bold, underline, highlight colors).
- Highlight removal is done via the clear button (slashed circle) in the subrayar group.
- Image lightbox with download/share is available on post/like images.

## PocketBase data model (detail in POCKETBASE.md)
Posts collection:
- fields: id, legacy_id (Supabase UUID), title, body, status, owner (relation to users), media_files (protected files), media (json metadata), created, updated
  - body stores HTML produced by the editor

Likes collection:
- fields: id, legacy_id, title, description, person (relation to users), image (protected file), external_image_url, legacy_image_path, created, updated
  - description stores HTML produced by the editor

Restaurants collection:
- fields: id, legacy_id, name, place, description, score, photo_files (protected files), photos (json metadata), visit_date, created, updated
  - description stores HTML produced by the editor

Files:
- protected file fields on the owning record, served with a short-lived file token
- CSS uses a local image (FONDO.jpg) as a background texture.

## Key files
- source.html: page shell, seasonal effects and module entry
- styles.css: all styling
- app.js: Vue options, views and UI state
- backend.js: all PocketBase SDK calls and record mapping
- README.md: setup instructions and SQL policies
- CNAME: GitHub Pages custom domain (if configured)

## Edit access
- The gate signs in to the PocketBase users collection (email per person in GATE_EMAILS in app.js).
- Sign-up is locked server-side; only the two existing users can authenticate.

## How to run
- Run bun install --frozen-lockfile and bun run dev. Use bun run check to test and build _site.
- POCKETBASE_URL in backend.js is the single backend endpoint (production: https://cialdella-api.andygarcia.dev, Caddy routes /api/* to PocketBase; Supabase routes on the same host are frozen rollback, writes blocked).

## Common tasks for AI
- Update UI/UX: edit App.vue, source.html and styles.css
- Change behavior or logic: edit app.js
- Change backend calls: edit backend.js
- Adjust PocketBase setup: update POCKETBASE.md (schema and API rules)
- Keep the likes feature intact: it is a core view of the site

## Notes / constraints
- Run bun run snapshot to refresh the root Pages files before checking the _site build.
- Do not remove the likes view or the Andy/Fiona pairing.
- Preserve the PocketBase structure in POCKETBASE.md unless asked to change it.
- Post list cards clamp the excerpt to 3 lines and preserve line breaks.
- Cards can show a wax seal image (Andy or Fiona) when the last non-empty line of the post body ends with A/F.
- The seal ignores trailing punctuation when checking the last letter.
- Seal images live in `assets/andyseal.png` and `assets/fionaseal.png` with a centered A/F letter overlay.
- Image media items render without the padded background container for cleaner mixed orientations.
- Perf: Vite emits hashed modules served by Pages.
- Perf: Posts/likes/restaurants are cached in `localStorage` (cialdella:v3:<host>:…) with a short TTL and cleared after saves.
