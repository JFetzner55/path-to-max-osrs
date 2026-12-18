"""Build all Path to Max OSRS data from the Old School RuneScape Wiki.

Usage:  python build_data.py            (uses cached wiki responses up to 7 days old)
        python build_data.py --fresh    (re-pull everything from the wiki)
        python build_data.py --prices   (only refresh GE prices)
"""
import datetime, json, os, re, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import wiki  # noqa: E402

DATA = os.path.join(ROOT, "data")
ICONS = os.path.join(ROOT, "web", "icons")
SAFE = lambda n: re.sub(r"[^\w.\-]", "_", n)


def save(name, obj):
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def load(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as f:
        return json.load(f)


def gear_items(gear):
    return sorted({i for tiers in gear.values() for _, wp, ar in tiers for i in wp + ar})


def build_prices(items):
    print(f"Prices: GE prices for {len(items)} items (OSRS Wiki real-time prices)")
    mapping = json.loads(wiki._get("https://prices.runescape.wiki/api/v1/osrs/mapping", 86400))
    latest = json.loads(wiki._get("https://prices.runescape.wiki/api/v1/osrs/latest", 3 * 3600))["data"]
    by = {m["name"].lower(): m for m in mapping}
    out = {}
    for i in items:
        m = by.get(i.lower())
        p = latest.get(str(m["id"])) if m else None
        price = None
        if p:
            hi, lo = p.get("high"), p.get("low")
            price = round((hi + lo) / 2) if hi and lo else hi or lo
        out[i] = {"tradeable": bool(m), "price": price, "limit": m.get("limit") if m else None,
                  "id": m.get("id") if m else None, "icon": m.get("icon") if m else None}
    return out


def fetch_icons(names):
    os.makedirs(ICONS, exist_ok=True)
    names = sorted(set(n for n in names if n))
    have = set(os.listdir(ICONS))
    want = [n for n in names if SAFE(n) not in have]
    print(f"Icons: {len(names)} total, {len(want)} to download")
    urls = {}
    for i in range(0, len(want), 50):
        chunk = want[i:i + 50]
        r = wiki.api({"action": "query", "prop": "imageinfo", "iiprop": "url", "titles": "|".join("File:" + n for n in chunk)})
        norm = {n["to"]: n["from"] for n in r["query"].get("normalized", [])}
        for p in r["query"]["pages"]:
            if p.get("imageinfo"):
                urls[norm.get(p["title"], p["title"])[5:]] = p["imageinfo"][0]["url"]
    for n, u in urls.items():
        try:
            data = wiki._get(u, 30 * 86400, binary=True)
            with open(os.path.join(ICONS, SAFE(n)), "wb") as f:
                f.write(data)
        except Exception as e:
            print("  ! icon", n, e)


def check_static(quests):
    """Every quest, skill and item named in tools/osrs_static.py must exist (catches typos and renames)."""
    from osrs_static import GOALS, GEAR, KC_PROVES_QUEST
    from build_quests import SKILLS
    bad = []
    for g in GOALS:
        for r in g["requires"]:
            if r["type"] == "quest" and r["name"] not in quests: bad.append(r["name"])
            if r["type"] == "skill" and r["skill"] not in SKILLS: bad.append(r["skill"])
        if g.get("infer_quest") and g["infer_quest"] not in quests: bad.append(g["infer_quest"])
    bad += [q for q in KC_PROVES_QUEST.values() if q not in quests]
    items = gear_items(GEAR)
    res = wiki.resolve_titles(items)
    bad += [i for i in items if not res.get(i)]
    if bad:
        raise SystemExit("Unknown names in tools/osrs_static.py: " + ", ".join(sorted(set(bad))))


def main():
    args = sys.argv[1:]
    wiki.FRESH = "--fresh" in args
    from osrs_static import GOALS, GEAR, PHASES, KC_PROVES_QUEST
    if "--prices" in args:
        save("prices.json", build_prices(gear_items(GEAR)))
        meta = load("meta.json")
        meta["prices_at"] = datetime.datetime.now().isoformat(timespec="minutes")
        save("meta.json", meta)
        print("Done (prices only).")
        return
    import build_quests, build_guides
    quests, route = build_quests.build()
    check_static(quests)
    print("Training: each skill's wiki training guide")
    guides = build_guides.build(build_quests.SKILLS)
    import build_achievements
    print("Achievement diaries and Combat Achievements")
    diaries, cas = build_achievements.build()
    combat = {"gear": {s: [{"level": l, "weapons": wp, "armour": ar} for l, wp, ar in t] for s, t in GEAR.items()}}
    prices = build_prices(gear_items(GEAR))
    skills = build_quests.SKILLS
    icons = [f"{s} icon.png" for s in skills] + ["Quest point icon.png", "Ironman chat badge.png",
             "Hardcore ironman chat badge.png", "Ultimate ironman chat badge.png", "Group ironman chat badge.png",
             "Max cape.png", "Quest start icon.png", "Antique lamp.png", "Quest point cape.png", "Achievement diary cape.png", "Combat icon.png", "Collection log.png"]
    icons += [p["icon"] if p.get("icon") else f"{n}.png" for n, p in prices.items()]
    fetch_icons(icons)
    save("quests.json", {"quests": quests, "route": route})
    save("goals.json", {"goals": GOALS, "phases": PHASES, "kc_proves_quest": KC_PROVES_QUEST})
    save("guides.json", guides)
    save("combat.json", combat)
    save("diaries.json", diaries)
    save("ca.json", cas)
    save("prices.json", prices)
    now = datetime.datetime.now().isoformat(timespec="minutes")
    save("meta.json", {"built_at": now, "prices_at": now, "skills": skills,
                       "attribution": "Data and images from the Old School RuneScape Wiki (oldschool.runescape.wiki), CC BY-NC-SA 3.0."})
    print(f"Done. {len(quests)} quests, {len(GOALS)} goals, {len(prices)} priced items. Data in {DATA}")


if __name__ == "__main__":
    main()
