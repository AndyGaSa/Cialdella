# TikTok archive

Run archive_tiktok.py every 5 minutes on the NAS or a home host with a dedicated mounted NAS share. Requires Linux, Python 3 and an updated yt-dlp. Use only for posts with permission to archive their linked videos. Do not run on Oracle.

Set NAS_MOUNT to the absolute mount point. Create an empty .cialdella-nas marker on that share after verifying the mount. Set PB_TOKEN_FILE to an absolute path outside the repository containing a valid ordinary PocketBase user token with post access, mode 0600. Rotate before expiry. Never use a superuser token. Use a dedicated unprivileged process with write access only to the archive. Keep the share private.

The job scans published entries including older posts, records completed IDs in saved.txt and keeps temporary data and MP4s under cialdella-tiktok. Monitor exit codes and free space. A failed or unsupported download can be retried on the next run. Deleting a post does not delete the archive. No media server is exposed. The blog uses TikTok playback independently.
