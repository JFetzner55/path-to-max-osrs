"""Server for Path to Max OSRS.

    python server.py            then open http://localhost:8766

Serves the web app and proxies the RuneScape APIs (which block direct browser calls).
"""
import gzip, json, os, re, subprocess, sys, threading, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "tools"))
PORT = int(os.environ.get("PORT", "8766"))
HOST = os.environ.get("HOST", "127.0.0.1")
# PUBLIC=1 when hosted online: no full wiki re-pull from the web page, GE price refresh at most every 6 hours.
PUBLIC = os.environ.get("PUBLIC") == "1"
LAST_PRICES = [0.0]
UA = "PathToMaxOSRS/1.0 (account planner)"
CACHE = {}
TTL = 300
JOB = {"running": False, "log": "", "kind": None}


def fetch(url, ttl=TTL):
    hit = CACHE.get(url)
    if hit and time.time() - hit[0] < ttl:
        return hit[1], hit[2]
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            status, body = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, body = e.code, e.read()
    except Exception as e:  # timeout or connection reset: report it, don't crash the request
        status, body = 599, str(e).encode()
    if status < 500:  # don't keep a server error; the next try may work
        CACHE[url] = (time.time(), status, body)
    return status, body


def fetch_retry(url, tries=3):
    """The OSRS hiscores answer 502 now and then; try a few times before giving up."""
    st, body = fetch(url)
    for _ in range(tries - 1):
        if st < 500:
            break
        time.sleep(1.2)
        st, body = fetch(url)
    return st, body


def player(rsn, force=False):
    name = urllib.parse.quote(rsn.strip())
    if force:
        for k in list(CACHE):
            if name in k:
                CACHE.pop(k)
    out = {"rsn": rsn, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sources": {}}
    # Ask the hiscores and WikiSync for everything at once (the code below then reads the cache), so loading
    # an account takes as long as the slowest call instead of all of them added together.
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(lambda a: fetch_retry(*a), [
            (f"https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?player={name}", 4),
            (f"https://secure.runescape.com/m=hiscore_oldschool_ultimate/index_lite.json?player={name}", 3),
            (f"https://secure.runescape.com/m=hiscore_oldschool_hardcore_ironman/index_lite.json?player={name}", 3),
            (f"https://secure.runescape.com/m=hiscore_oldschool_ironman/index_lite.json?player={name}", 3),
            (f"https://sync.runescape.wiki/runelite/player/{name}/STANDARD", 2)]))
    st, body = fetch_retry(f"https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?player={name}", 4)
    if st == 200:
        try:
            out["hiscores"] = json.loads(body)
            out["sources"]["hiscores"] = "ok"
        except ValueError:
            out["sources"]["hiscores"] = "bad response"
    else:
        out["sources"]["hiscores"] = f"HTTP {st}" + (" (player not found)" if st == 404 else "")
    # Account type: OSRS keeps separate hiscore tables. Ultimate and hardcore ironmen are also listed on the
    # ironman table, so check those first. Group ironmen have no per-player table: they show as standard.
    out["account_type"] = "standard" if st == 200 else None
    if st == 200:
        for table, label in (("hiscore_oldschool_ultimate", "ultimate"), ("hiscore_oldschool_hardcore_ironman", "hardcore"),
                             ("hiscore_oldschool_ironman", "ironman")):
            s2, _ = fetch_retry(f"https://secure.runescape.com/m={table}/index_lite.json?player={name}")
            if s2 == 200:
                out["account_type"] = label
                break
            if s2 != 404:  # couldn't tell; keep whatever the site knew before
                out["account_type"] = None
                break
    # WikiSync: quests, diaries and more, for players who run the WikiSync plugin in RuneLite.
    s3, body = fetch_retry(f"https://sync.runescape.wiki/runelite/player/{name}/STANDARD", 2)
    if s3 == 200:
        try:
            ws = json.loads(body)
            out["wikisync"] = {k: ws.get(k) for k in ("timestamp", "quests", "achievement_diaries", "levels", "collectionLogItemCount")}
            out["wikisync"]["combat_achievements"] = len(ws.get("combat_achievements") or [])
            out["wikisync"]["ca_ids"] = ws.get("combat_achievements") or []
            out["sources"]["wikisync"] = "ok"
        except ValueError:
            out["sources"]["wikisync"] = "bad response"
    else:
        out["sources"]["wikisync"] = "not used" if s3 in (400, 404) else f"HTTP {s3}"
    return out


ITEMS = {"at": 0, "data": None}
GROUPIRON = os.environ.get("GROUPIRON_URL", "https://groupiron.men").rstrip("/")  # or a self-hosted copy


def item_table():
    """Item id -> [name, GE price, icon] for every item, from the OSRS Wiki real-time prices API. Kept for 6 hours."""
    if ITEMS["data"] and time.time() - ITEMS["at"] < 6 * 3600:
        return ITEMS["data"]
    st, body = fetch("https://prices.runescape.wiki/api/v1/osrs/mapping", 6 * 3600)
    st2, body2 = fetch("https://prices.runescape.wiki/api/v1/osrs/latest", 3600)
    if st != 200:
        return ITEMS["data"] or {}
    latest = json.loads(body2).get("data", {}) if st2 == 200 else {}
    out = {}
    for it in json.loads(body):
        p = latest.get(str(it["id"])) or {}
        hi, lo = p.get("high"), p.get("low")
        price = (hi + lo) // 2 if hi and lo else hi or lo
        out[str(it["id"])] = [it["name"], price, it.get("icon")]
    ITEMS.update(at=time.time(), data=out)
    return out


def pairs(arr):
    """groupiron.men sends items as a flat list [id, qty, id, qty, ...]; keep the ones with a quantity."""
    arr = arr or []
    return [[arr[i], arr[i + 1]] for i in range(0, len(arr) - 1, 2) if arr[i] > 0 and arr[i + 1] > 0]


def groupiron(group, token):
    """Latest data for every member of a groupiron.men group (Group Ironmen Tracker plugin).
    The token is sent only to groupiron.men and never stored or logged here."""
    url = f"{GROUPIRON}/api/group/{urllib.parse.quote(group.strip())}/get-group-data?from_time=1970-01-01T00:00:00.000Z"
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Authorization": token.strip()})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            members = json.loads(r.read())
    except urllib.error.HTTPError as e:
        if e.code in (401, 404):
            return {"error": "groupiron.men says that group name and token don't match. Both must be exactly as in the Group Ironmen "
                             "Tracker plugin settings, including capital letters and spaces."}
        detail = e.read()[:200].decode("utf-8", "replace").strip()
        return {"error": f"groupiron.men refused the site's server (HTTP {e.code}{': ' + detail if detail and '<' not in detail else ''})."}
    except Exception as e:
        return {"error": f"Couldn't reach groupiron.men ({e.__class__.__name__}). Try again in a minute."}
    out = {"members": [], "shared": []}
    for m in members:
        if m.get("name") == "@SHARED":
            out["shared"] = pairs(m.get("shared_bank"))
            continue
        out["members"].append({"name": m.get("name"), "updated": m.get("last_updated"), "bank": pairs(m.get("bank")),
                               "inventory": pairs(m.get("inventory")), "equipment": pairs(m.get("equipment")),
                               "seed_vault": pairs(m.get("seed_vault")), "rune_pouch": pairs(m.get("rune_pouch"))})
        if m.get("shared_bank"):
            out["shared"] = pairs(m.get("shared_bank"))
    return out


def run_job(kind):
    if JOB["running"]:
        return False
    args = [sys.executable, os.path.join(ROOT, "build_data.py")] + (["--prices"] if kind == "prices" else ["--fresh"] if kind == "fresh" else [])

    def go():
        JOB.update(running=True, log="", kind=kind)
        p = subprocess.Popen(args, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                             encoding="utf-8", errors="replace", env=dict(os.environ, PYTHONIOENCODING="utf-8"))
        for line in p.stdout:
            JOB["log"] += line
        p.wait()
        JOB["running"] = False
        JOB["log"] += f"\n[exit {p.returncode}]"
    threading.Thread(target=go, daemon=True).start()
    return True


def custom_goal(page):
    """A goal for any OSRS Wiki page: a quest becomes a quest requirement, anything else a tick-yourself step."""
    import wiki
    title = wiki.resolve_titles([page]).get(page)
    if not title:
        return {"error": f"No OSRS Wiki page called '{page}'"}
    quests = json.load(open(os.path.join(ROOT, "data", "quests.json"), encoding="utf-8"))["quests"]
    link = "https://oldschool.runescape.wiki/w/" + title.replace(" ", "_")
    req = [{"type": "quest", "name": title}] if title in quests else [{"type": "manual", "text": "Get " + title, "wiki": link}]
    return {"id": "custom_" + re.sub(r"\W+", "_", title.lower()), "title": title, "custom": True, "wiki": link, "requires": req}


STATIC = {}


def static_entry(path):
    """(mtime, etag, raw bytes, gzipped bytes or None), re-read when the file changes."""
    m = os.path.getmtime(path)
    e = STATIC.get(path)
    if e and e[0] == m:
        return e
    raw = open(path, "rb").read()
    gz = gzip.compress(raw, 6) if len(raw) > 1400 and not path.endswith((".png", ".gif", ".jpg", ".webp")) else None
    e = (m, '"%x-%x"' % (int(m * 1000), len(raw)), raw, gz)
    STATIC[path] = e
    return e


class H(SimpleHTTPRequestHandler):
    # Windows can map .js/.css oddly in the registry, so pin the types.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".css": "text/css",
                      ".json": "application/json", ".png": "image/png", ".gif": "image/gif", ".svg": "image/svg+xml"}
    def __init__(self, *a, **k):
        super().__init__(*a, directory=os.path.join(ROOT, "web"), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        # Always revalidate the site's own files so a new deploy shows up on the next load.
        if not getattr(self, "_cc", False) and not self.path.startswith(("/api/", "/data/")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_static(self, path):
        """Serve a file gzipped (when the browser allows) with an ETag, so repeat visits get a tiny
        "304 Not Modified" instead of downloading the data again."""
        e = static_entry(path)
        self._cc = True  # this method sets its own Cache-Control
        if self.headers.get("If-None-Match") == e[1]:
            self.send_response(304)
            self.send_header("ETag", e[1])
            self.end_headers()
            return
        ctype = self.guess_type(path)
        if ctype.startswith("text/") or ctype.endswith(("json", "javascript", "svg+xml")):
            ctype += "; charset=utf-8" if "charset" not in ctype else ""
        body = e[3] if e[3] is not None and "gzip" in (self.headers.get("Accept-Encoding") or "") else e[2]
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", e[1])
        # Icons never change; everything else is re-checked on each visit (cheap, thanks to the ETag).
        self.send_header("Cache-Control", "public, max-age=604800" if "/icons/" in path.replace(os.sep, "/") else "no-cache")
        if body is e[3]:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_index(self):
        web = os.path.join(ROOT, "web")
        ver = str(int(max(os.path.getmtime(os.path.join(web, f)) for f in ("app.js", "style.css", "index.html"))))
        b = open(os.path.join(web, "index.html"), encoding="utf-8").read()
        b = b.replace('href="style.css"', f'href="style.css?v={ver}"').replace('src="app.js"', f'src="app.js?v={ver}"').encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def send_json(self, obj, status=200):
        b = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        if u.path.startswith("/data/"):
            f = os.path.join(ROOT, "data", os.path.basename(u.path))
            if os.path.exists(f):
                self.send_static(f)
            else:
                self.send_json({"error": "data not built yet - run build_data.py"}, 404)
            return
        if u.path == "/api/player":
            rsn = (q.get("rsn") or [""])[0].strip()
            if not rsn:
                return self.send_json({"error": "no name given"}, 400)
            return self.send_json(player(rsn, force=q.get("refresh") == ["1"]))
        if u.path == "/api/items":
            return self.send_json(item_table())
        if u.path == "/api/job":
            return self.send_json(JOB)
        if u.path == "/api/goal":
            try:
                return self.send_json(custom_goal((q.get("page") or [""])[0]))
            except Exception as e:
                return self.send_json({"error": str(e)}, 500)
        if u.path in ("/", "/index.html"):
            return self.send_index()
        f = self.translate_path(self.path)
        if os.path.isfile(f):
            return self.send_static(f)
        return super().do_GET()

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == "/api/groupiron":
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(min(n, 10000)) or b"{}")
            except ValueError:
                return self.send_json({"error": "bad request"}, 400)
            if not body.get("group") or not body.get("token"):
                return self.send_json({"error": "Enter your groupiron.men group name and token."}, 400)
            return self.send_json(groupiron(str(body["group"]), str(body["token"])))
        if u.path in ("/api/refresh-prices", "/api/rebuild"):
            kind = "prices" if u.path.endswith("prices") else "fresh"
            if PUBLIC and kind == "fresh":
                return self.send_json({"started": False, "error": "The full wiki re-pull is turned off on the hosted copy. Prices can still be refreshed."}, 403)
            if PUBLIC and time.time() - LAST_PRICES[0] < 3600:
                return self.send_json({"started": False, "error": "Prices were refreshed in the last hour."}, 429)
            started = run_job(kind)
            if started and kind == "prices":
                LAST_PRICES[0] = time.time()
            return self.send_json({"started": started})
        self.send_json({"error": "unknown"}, 404)


if __name__ == "__main__":
    if not os.path.exists(os.path.join(ROOT, "data", "quests.json")):
        print("No data yet: building it from the wiki first (takes a few minutes)...")
        subprocess.call([sys.executable, os.path.join(ROOT, "build_data.py")], cwd=ROOT)
    srv = ThreadingHTTPServer((HOST, PORT), H)
    url = f"http://localhost:{PORT}"
    print(f"Path to Max OSRS running at {url}  (close this window or press Ctrl+C to stop)")
    if "--no-browser" not in sys.argv and not PUBLIC:
        import webbrowser
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    srv.serve_forever()
