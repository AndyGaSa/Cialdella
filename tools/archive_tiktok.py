import fcntl
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler
from urllib.request import Request
from urllib.request import build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


pattern = re.compile(
    r"https://(?:(?:(?:www|m)\.)?tiktok\.com/@[\w.-]+/video/\d{15,21}(?![\w-])"
    r"|(?:(?:vm|vt)\.tiktok\.com/|(?:www\.)?tiktok\.com/t/)[\w-]+/?)",
    re.ASCII | re.I
)


def published_links(token):
    client = build_opener(NoRedirect)
    page = 1
    links = set()
    while True:
        params = urlencode(dict(page=page, perPage=50, fields="body", filter='status="published"', sort="id"))
        endpoint = "https://cialdella-api.andygarcia.dev/api/collections/posts/records?"
        request = Request(endpoint + params, headers={"Authorization": token})
        with client.open(request, timeout=30) as response:
            data = json.load(response)
        for item in data["items"]:
            links.update(pattern.findall(item["body"]))
        if page >= data["totalPages"]:
            return links
        page += 1


def main():
    os.umask(0o077)
    mount = Path(os.environ["NAS_MOUNT"]).resolve(strict=True)
    if mount == Path("/") or not mount.is_mount() or not (mount / ".cialdella-nas").is_file():
        sys.exit("NAS unavailable")
    os.chdir(mount)
    folder = Path("cialdella-tiktok")
    folder.mkdir(exist_ok=True)
    if folder.is_symlink():
        sys.exit("Invalid archive")
    os.chdir(folder)
    with open(".lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        token = Path(os.environ["PB_TOKEN_FILE"]).read_text().strip()
        links = published_links(token)
        failures = 0
        for link in sorted(links):
            command = [
                "yt-dlp", "--ignore-config", "--no-cache-dir", "--no-playlist",
                "--download-archive", "saved.txt", "--max-filesize", "300M",
                "--paths", "temp:.", "--output", "%(id)s.%(ext)s",
                "--format", "best[ext=mp4]", "--no-overwrites", "--", link
            ]
            try:
                subprocess.run(command, env=dict(PATH=os.environ["PATH"], HOME=os.getcwd(), TMPDIR=os.getcwd()),
                               timeout=300, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                failures += 1
        print(f"Links checked: {len(links)}. Errors: {failures}")
        return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())
