# TikTok archive

Run archive_tiktok.py every 5 minutes on the NAS or a home host with a dedicated mounted NAS share. Requires Linux, Python 3 and an updated yt-dlp. Use only for posts with permission to archive their linked videos. Do not run on Oracle.

Set NAS_MOUNT to the absolute mount point. Create an empty .cialdella-nas marker on that share after verifying the mount. Set PB_TOKEN_FILE to an absolute path outside the repository containing a valid ordinary PocketBase user token with post access, mode 0600. Rotate before expiry. Never use a superuser token. Use a dedicated unprivileged process with write access only to the archive. Keep the share private.

The job writes private MP4s and short-code .id mappings. Run from tools on the NAS with the same NAS_MOUNT and read-only access to the archive using gunicorn --workers 1 --threads 4 --bind 127.0.0.1:8787 nas_video:application. Keep one worker for in-memory playback tickets. Use a private tunnel to the existing API reverse proxy. Route /api/tiktok/* before the PocketBase handler, preserving path, Authorization and Range. Disable access logging for playback tickets. Never expose the archive directory. No proxy disk caching. Verify unauthenticated denial, authenticated ticket issuance and HTTP 206 seeking. If no tunnel is configured the blog retains the original link.
