"""Achievement diary tasks (per area and tier, in the same order WikiSync reports them) and
Combat Achievement tasks and reward tiers, all from the OSRS Wiki."""
import re
import wiki
from build_quests import clean, SKMAP

AREAS = ["Ardougne", "Desert", "Falador", "Fremennik", "Kandarin", "Karamja", "Kourend & Kebos",
         "Lumbridge & Draynor", "Morytania", "Varrock", "Western Provinces", "Wilderness"]
TIERS = ["Easy", "Medium", "Hard", "Elite"]
SCP_RE = re.compile(r"\{\{SCP\|([A-Za-z]+)\|(\d+)[^}]*\}\}")
QUEST_RE = re.compile(r"\{\{SCP\|Quest\}\}\s*(Completion of|Started|Partial completion of|Partial)\s*\[\[([^\]|#]+)")


def split_rows(table):
    rows = re.split(r"\n\|-\s*\n", table)
    out = []
    for r in rows[1:]:
        r = r.strip()
        if not r.startswith("|"):
            continue
        # cells start at line beginnings with "|"
        cells = re.split(r"\n\|(?!\})", "\n" + r)[1:]
        if len(cells) >= 2:
            out.append(cells)
    return out


def first_line(t):
    t = re.split(r"\n|''Note", t, maxsplit=1)[0]
    return clean(t)


def reward_list(sec):
    items = []
    for line in sec.splitlines():
        m = re.match(r"^\*(?!\*)\s*(.+)", line)
        if m:
            txt = re.sub(r"\{\{[A-Za-z]+\|", "", clean(m.group(1))).rstrip(":")
            # drop clauses built from price maths the plain text can't show (e.g. "worth an average of *120 coins")
            items.append(", ".join(p for p in txt.split(", ") if not re.search(r"\*\d", p)))
    return items


def diary(area):
    title = f"{area} Diary"
    t = wiki.raw(title)
    out = {}
    for tier in TIERS:
        m = re.search(r'data-diary-tier="%s"[^\n]*\n(.*?)\n\|\}' % tier, t, re.S)
        if not m:
            continue
        tasks = []
        for cells in split_rows(m.group(1)):
            task = re.sub(r"^\d+\.\s*", "", first_line(cells[0]))
            req = cells[1]
            skills = [{"skill": SKMAP.get(s.lower(), s), "level": int(l), "boostable": "boost" in req[mm.end():mm.end() + 40].lower()}
                      for mm in SCP_RE.finditer(req) for s, l in [mm.groups()] if s.lower() in SKMAP]
            quests = [{"name": q.strip(), "started": not k.startswith("Completion")} for k, q in QUEST_RE.findall(req)]
            tasks.append({"task": task, "skills": skills, "quests": quests})
        # rewards: the "===Rewards===" block after this tier's table
        rest = t[m.end():]
        rm = re.search(r"===\s*Rewards\s*===(.*?)(?:\n==[^=]|\Z)", rest, re.S)
        out[tier] = {"tasks": tasks, "rewards": reward_list(rm.group(1)) if rm else []}
    return {"wiki": f"https://oldschool.runescape.wiki/w/{title.replace(' ', '_')}", "tiers": out}


def combat_achievements():
    rows = wiki.bucket("combat_achievement", ["id", "name", "monster", "task", "tier", "type"])
    tasks = {}
    for r in rows:
        try:
            i = int(r.get("id"))
        except (TypeError, ValueError):
            continue
        tasks[i] = {"name": r.get("name", ""), "monster": r.get("monster", ""), "task": clean(r.get("task", "")),
                    "tier": (r.get("tier") or "").strip().title(), "type": r.get("type", "")}
    names = ["easy", "medium", "hard", "elite", "master", "gm"]
    txt = "|".join(f"{{{{Globals|ca {n} points}}}}" for n in names)
    vals = wiki.api({"action": "expandtemplates", "text": txt, "prop": "wikitext"})["expandtemplates"]["wikitext"].split("|")
    thresholds = dict(zip(["Easy", "Medium", "Hard", "Elite", "Master", "Grandmaster"], [int(v.replace(",", "")) for v in vals]))
    page = wiki.raw("Combat Achievements")
    rewards = {}
    for tier in thresholds:
        key = "gm" if tier == "Grandmaster" else tier.lower()
        m = re.search(r"\{\{Globals\|ca %s points\}\}[^\n]*\n\|\s*\n(.*?)\n\|-" % key, page, re.S)
        rewards[tier] = reward_list(m.group(1)) if m else []
    return {"tasks": tasks, "thresholds": thresholds, "rewards": rewards,
            "points": {"Easy": 1, "Medium": 2, "Hard": 3, "Elite": 4, "Master": 5, "Grandmaster": 6}}


def build():
    return {a: diary(a) for a in AREAS}, combat_achievements()


if __name__ == "__main__":
    d, c = build()
    for a, v in d.items():
        print(a, {t: len(x["tasks"]) for t, x in v["tiers"].items()}, v["tiers"].get("Easy", {}).get("rewards", [])[:2])
    print(len(c["tasks"]), c["thresholds"], {k: len(v) for k, v in c["rewards"].items()})
    print(d["Ardougne"]["tiers"]["Medium"]["tasks"][:3])
