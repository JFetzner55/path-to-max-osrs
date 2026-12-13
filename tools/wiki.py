"""Small OSRS Wiki / Jagex API client with a polite rate limit and a disk cache."""
import hashlib, json, os, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "cache")
UA = "PathToMaxOSRS/1.0 (account planner; local cache)"
WIKI = "https://oldschool.runescape.wiki"
_last = [0.0]
FRESH = False  # set True to ignore cache (re-pull)
MAX_AGE = 7 * 86400


def _get(url, max_age=MAX_AGE, binary=False):
    os.makedirs(CACHE, exist_ok=True)
    key = hashlib.sha1(url.encode()).hexdigest()
    path = os.path.join(CACHE, key + (".bin" if binary else ".txt"))
    if not FRESH and os.path.exists(path) and time.time() - os.path.getmtime(path) < max_age:
        with open(path, "rb") as f:
            data = f.read()
        return data if binary else data.decode("utf-8")
    wait = 1.0 - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
            break
        except Exception as e:  # noqa
            _last[0] = time.time()
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))
    _last[0] = time.time()
    with open(path, "wb") as f:
        f.write(data)
    with open(os.path.join(CACHE, "index.tsv"), "a", encoding="utf-8") as f:
        f.write(f"{key}\t{url}\n")
    return data if binary else data.decode("utf-8")


def raw(title, max_age=MAX_AGE):
    return _get(f"{WIKI}/w/{urllib.parse.quote(title.replace(' ', '_'))}?action=raw", max_age)


def api(params, max_age=MAX_AGE):
    p = dict(params, format="json", formatversion="2")
    return json.loads(_get(f"{WIKI}/api.php?" + urllib.parse.urlencode(p), max_age))


def bucket(name, fields, where=None, max_age=MAX_AGE):
    """Fetch every row of a wiki Bucket, paging 500 at a time."""
    rows, offset = [], 0
    sel = ",".join(f"'{f}'" for f in fields)
    while True:
        q = f"bucket('{name}').select({sel})"
        if where:
            q += f".where({where})"
        q += f".limit(500).offset({offset}).run()"
        res = api({"action": "bucket", "query": q}, max_age)
        if "error" in res:
            raise RuntimeError(res["error"])
        batch = res.get("bucket", [])
        rows += batch
        if len(batch) < 500:
            return rows
        offset += 500


def resolve_titles(titles):
    out = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        r = api({"action": "query", "titles": "|".join(chunk), "redirects": 1})["query"]
        m = {t: t for t in chunk}
        for n in r.get("normalized", []):
            m = {k: (n["to"] if v == n["from"] else v) for k, v in m.items()}
        for n in r.get("redirects", []):
            m = {k: (n["to"] if v == n["from"] else v) for k, v in m.items()}
        missing = {p["title"] for p in r["pages"] if p.get("missing")}
        for k, v in m.items():
            out[k] = None if v in missing else v
    return out


def ge_latest(names, max_age=3600):
    """Latest GE prices from the wiki's price API (api.weirdgloop.org), 100 per call."""
    out = {}
    names = sorted(set(names))
    for i in range(0, len(names), 100):
        chunk = names[i:i + 100]
        url = "https://api.weirdgloop.org/exchange/history/rs/latest?name=" + urllib.parse.quote("|".join(chunk), safe="")
        try:
            out.update(json.loads(_get(url, max_age)))
        except Exception as e:
            print("  ! price lookup failed:", e)
    return out
