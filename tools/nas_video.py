import os
import re
import secrets
import time
from pathlib import Path
from urllib.request import Request
from urllib.request import build_opener
from archive_tiktok import NoRedirect

origin = "https://fcialdella.blog"
root = Path(os.environ["NAS_MOUNT"]) / "cialdella-tiktok"
tickets = {}


def authorized(token):
    if not token:
        return False
    url = "https://cialdella-api.andygarcia.dev/api/collections/posts/records?perPage=1&fields=id"
    try:
        with build_opener(NoRedirect).open(Request(url, headers={"Authorization": token}), timeout=6) as response:
            return response.status == 200 and response.headers.get_content_type() == "application/json"
    except OSError:
        return False


def stream(path, start, length):
    with path.open("rb") as source:
        source.seek(start)
        while length:
            chunk = source.read(min(length, 131072))
            if not chunk:
                break
            yield chunk
            length -= len(chunk)


def application(env, respond):
    headers = [
        ("Access-Control-Allow-Origin", origin),
        ("Access-Control-Allow-Headers", "Authorization, Range"),
        ("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS"),
        ("Cache-Control", "private, no-store")
    ]

    def finish(status, data=b""):
        respond(status, headers)
        return [data]

    if env["REQUEST_METHOD"] == "OPTIONS":
        return finish("204 No Content")
    if env["REQUEST_METHOD"] not in ("GET", "HEAD"):
        return finish("405 Method Not Allowed")
    now = time.monotonic()
    for key, entry in list(tickets.items()):
        if entry[0] <= now:
            tickets.pop(key, None)
    match = re.fullmatch(r"/api/tiktok/([a-zA-Z0-9_-]{1,80})", env["PATH_INFO"])
    if match:
        if not authorized(env.get("HTTP_AUTHORIZATION")):
            return finish("403 Forbidden")
        marker = root / (match[1] + ".id")
        video = marker.read_text().strip() if marker.is_file() else match[1]
        if not re.fullmatch("[0-9]{15,21}", video):
            return finish("404 Not Found")
        path = root / (video + ".mp4")
        if not path.is_file() or path.is_symlink():
            return finish("404 Not Found")
        ticket = secrets.token_urlsafe(32)
        tickets[ticket] = (now + 3600, path)
        return finish("200 OK", ticket.encode())
    match = re.fullmatch(r"/api/tiktok/play/([\w-]+)", env["PATH_INFO"])
    if not match or match[1] not in tickets:
        return finish("403 Forbidden")
    path = tickets[match[1]][1]
    size = path.stat().st_size
    start = 0
    end = size - 1
    status = "200 OK"
    if env.get("HTTP_RANGE"):
        bounds = re.fullmatch(r"bytes=([0-9]{0,16})-([0-9]{0,16})", env["HTTP_RANGE"])
        if not bounds or not any(bounds.groups()):
            return finish("416 Range Not Satisfiable")
        left, right = bounds.groups()
        start = int(left) if left else max(0, size - int(right))
        if left and right:
            end = min(end, int(right))
        if start > end:
            headers.append(("Content-Range", f"bytes */{size}"))
            return finish("416 Range Not Satisfiable")
        status = "206 Partial Content"
        headers.append(("Content-Range", f"bytes {start}-{end}/{size}"))
    length = end - start + 1
    headers.extend([("Accept-Ranges", "bytes"), ("Content-Type", "video/mp4"), ("Content-Length", str(length))])
    respond(status, headers)
    return [] if env["REQUEST_METHOD"] == "HEAD" else stream(path, start, length)
