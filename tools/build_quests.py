"""Quests from the OSRS Wiki.

* Module:Questreq/data   prerequisite quests and skill requirements (with the wiki's ironman / boostable flags)
* Bucket "quest"          every quest and miniquest page, official difficulty and length
* each quest page         infobox: members, quest points, quest or miniquest
* Optimal quest guide     (and its Ironman version) the route order, the XP each step gives as the guide
                          uses it, its "train X to N" rows, and its notes
* Template:Optimal quest guide/Recommended Quests   the guide's "notable quest unlocks" (QoL tags)
"""
import re
import wiki

SKILLS = ["Attack", "Hitpoints", "Mining", "Strength", "Agility", "Smithing", "Defence", "Herblore", "Fishing",
          "Ranged", "Thieving", "Cooking", "Prayer", "Crafting", "Firemaking", "Magic", "Fletching", "Woodcutting",
          "Runecraft", "Slayer", "Farming", "Construction", "Hunter", "Sailing"]
SKMAP = {s.lower(): s for s in SKILLS}
SKMAP.update({"runecrafting": "Runecraft", "hp": "Hitpoints"})
BASE = "https://oldschool.runescape.wiki/w/"


def url(t):
    return BASE + t.replace(" ", "_")


def unlua(s):
    return s.replace("\\'", "'").replace('\\"', '"')


def parse_questreq():
    t = wiki.raw("Module:Questreq/data")
    t = t[t.index("local questReqs"):]
    out = {}
    # each top-level entry starts with 4 spaces + ['Name'] = {
    starts = [m for m in re.finditer(r"^ {4}\[(['\"])(.+?)\1\]\s*=\s*\{", t, re.M)]
    for i, m in enumerate(starts):
        body = t[m.end(): starts[i + 1].start() if i + 1 < len(starts) else len(t)]
        name = unlua(m.group(2))
        qs, sk = [], []
        qm = re.search(r"\['quests'\]\s*=\s*\{(.*?)\}", body, re.S)
        if qm:
            qs = [unlua(x[1]) for x in re.findall(r"(['\"])((?:\\.|(?!\1).)*)\1", qm.group(1))]
        sm = re.search(r"\['skills'\]\s*=\s*\{(.*)\}", body, re.S)
        if sm:
            for e in re.findall(r"\{([^{}]*)\}", sm.group(1)):
                parts = [p.strip().strip("'\"") for p in e.split(",") if p.strip()]
                if len(parts) >= 2 and parts[1].isdigit():
                    sk.append({"skill": parts[0], "level": int(parts[1]), "ironman": "ironman" in parts[2:],
                               "boostable": "boostable" in parts[2:]})
        out[name] = {"quests": qs, "skills": sk}
    return out


TEMPLATE_RE = re.compile(r"\{\{Optimal quest\|([^}]*)\}\}")
TRAIN_RE = re.compile(r"\{\{Optimal quest/train\|([a-zA-Z]+)\|(\d+)\}\}\s*(.*)")
QP_RE = re.compile(r"\{\{Optimal quest/qp\|(\d+)\}\}")


def clean(t):
    t = re.sub(r"<!--.*?-->", "", t, flags=re.S)
    t = re.sub(r"\{\{(?:SCP|Skill clickpic)\|([^|}]+)(?:\|(\d+))?[^}]*\}\}", lambda m: (m.group(2) + " " if m.group(2) else "") + m.group(1), t)
    t = re.sub(r"\{\{plink\|([^|}]+)(?:\|txt=([^}]+))?[^}]*\}\}", lambda m: m.group(2) or m.group(1), t)
    t = re.sub(r"\{\{Checklist\|", "", t)
    t = re.sub(r"\{\{FloorNumber\|(?:uk=)?(\d)[^}]*\}\}", lambda m: (["ground", "first", "second", "third", "fourth", "fifth"][int(m.group(1))] if int(m.group(1)) < 6 else m.group(1)) + " floor", t)
    t = re.sub(r"\{\{[Cc]oins\|([\d,]+)[^}]*\}\}", lambda m: m.group(1) + " coins", t)
    t = re.sub(r"\{\{Boostable[^}]*\}\}", "(boostable)", t)
    t = re.sub(r"\{\{[^{}]*\}\}", "", t)
    t = re.sub(r"\[\[(?:File|Image):[^\]]*\]\]", "", t)
    t = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]+)\]\]", r"\1", t)
    t = re.sub(r"<br\s*/?>", " ", t)
    t = re.sub(r"<[^>]+>", "", t)
    t = re.sub(r"'{2,}", "", t).replace("}}", "")
    t = re.sub(r"^\*+", "• ", t, flags=re.M)
    return re.sub(r"[ \t]+", " ", t).strip()


def parse_guide(title):
    """Rows of the Optimal quest guide table, in order: quests/activities and 'train' steps."""
    t = wiki.raw(title)
    start = t.index('data-tableid="OQG')
    t = t[start:]
    steps, row = [], None

    def close():
        nonlocal row
        if row is None:
            return
        cells = row["cells"]
        if cells:
            first = cells[0]
            links = re.findall(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]", first)
            label = clean(first.split("|", 1)[1] if first.startswith("data-sort-value") else first)
            page = links[0].strip() if links else None
            xp = {}
            for c in cells:
                m = TEMPLATE_RE.search(c)
                if m:
                    for kv in m.group(1).split("|"):
                        if "=" in kv:
                            k, v = kv.split("=", 1)
                            if k.strip().lower() in SKMAP and v.strip().replace(",", "").isdigit():
                                xp[SKMAP[k.strip().lower()]] = int(v.strip().replace(",", ""))
                    break
            qp = next((int(QP_RE.search(c).group(1)) for c in cells if QP_RE.search(c)), 0)
            # columns: name, QG, xp, qp, [total qp], info, location
            info = ""
            texty = [c for c in cells[3:] if not QP_RE.search(c)]
            if len(texty) >= 2:
                info = clean(texty[-2])
            loc = clean(texty[-1]) if texty else ""
            steps.append({"type": "row", "id": row["id"], "label": label, "page": page, "xp": xp, "qp": qp,
                          "note": info[:4000], "location": loc[:80],
                          "partial": bool(re.search(r"^(partial|partially|start)", label, re.I))})
        row = None

    for line in t.split("\n"):
        s = line.strip()
        if s.startswith("|}"):
            close()
            break
        m = TRAIN_RE.search(s)
        if m and s.startswith("{{Optimal quest/train"):
            close()
            sk = SKMAP.get(m.group(1).lower())
            if sk:
                steps.append({"type": "train", "skill": sk, "level": int(m.group(2)), "why": clean(m.group(3))})
            continue
        if s.startswith("|-"):
            close()
            rid = re.search(r'data-rowid="([^"]*)"', s)
            row = {"id": rid.group(1) if rid else None, "cells": []} if rid else None
            continue
        if s.startswith("!") and "colspan" in s:
            close()
            txt = clean(s.split("|", 1)[-1])
            m2 = re.search(r"Train (\w+) .*?to (\d+)", txt)
            if m2 and "Quest point cape" not in txt:
                steps.append({"type": "note", "text": txt})
            continue
        if row is None:
            continue
        if s.startswith("|") and not s.startswith("|+"):
            row["cells"].append(s[1:].strip())
        elif row["cells"]:
            row["cells"][-1] += "\n" + line
    return steps


def parse_unlocks():
    t = wiki.raw("Template:Optimal quest guide/Recommended Quests")
    out, group = {}, ""
    for line in t.split("\n"):
        h = re.match(r"^=+\s*(.*?)\s*=+$", line.strip())
        if h:
            group = clean(h.group(1))
            continue
        if not line.startswith("*"):
            continue
        links = re.findall(r"\[\[([^\]|#]+)", line)
        if not links:
            continue
        q = links[0].strip()
        text = clean(line.lstrip("*").split("—", 1)[-1] if "—" in line else line.lstrip("*"))
        starting = bool(re.match(r"\*\s*Starting", line))
        out.setdefault(q, []).append({"text": ("Starting it: " if starting else "") + text, "group": group, "qol": True})
    return out


def infobox(title):
    try:
        t = wiki.raw(title)
    except Exception:
        return {}
    def f(k):
        m = re.search(r"^\|\s*" + k + r"\s*=\s*(.*)$", t, re.M)
        return m.group(1).strip() if m else ""
    qp = f("qp")
    return {"members": f("members").lower().startswith("yes"), "qp": int(qp) if qp.isdigit() else None,
            "miniquest": "{{Infobox Miniquest" in t, "series": clean(f("series")),
            "has_infobox": "{{Infobox Quest" in t or "{{Infobox Miniquest" in t,
            "future": "{{Future Content" in t,
            "removed": bool(re.search(r"\{\{Removed|\|\s*removal\s*=", t))}


def order_hint(n):
    return 1 if "Culinaromancer" in n else 0


def build():
    print("Quests: requirements (Module:Questreq/data)")
    req = parse_questreq()
    print("Quests: quest list (Bucket quest)")
    rows = wiki.bucket("quest", ["page_name", "official_difficulty", "official_length"])
    names = {r["page_name"]: r for r in rows}
    for n in req:
        names.setdefault(n, {"page_name": n})
    print("Quests: Optimal quest guide (regular + Ironman)")
    guide = parse_guide("Optimal quest guide")
    iron = parse_guide("Optimal quest guide/Ironman")
    unlocks = parse_unlocks()
    gxp = {}
    for st in guide + iron:
        if st["type"] == "row" and st["page"] in names and not st["partial"]:
            gxp.setdefault(st["page"], st)
    quests = {}
    print(f"Quests: reading {len(names)} quest pages (infobox)")
    for i, n in enumerate(sorted(names)):
        if n.endswith("/Full guide"):
            continue
        ib = infobox(n)
        if ib.get("future") or (not ib.get("has_infobox") and n not in gxp):
            continue
        r = req.get(n, {"quests": [], "skills": []})
        skills, qp_req, combat_req, other = [], None, None, []
        for s in r["skills"]:
            k = s["skill"].lower()
            if k in SKMAP:
                skills.append({"skill": SKMAP[k], "level": s["level"], "boostable": s["boostable"], "ironman": s["ironman"]})
            elif k.startswith("quest point"):
                qp_req = s["level"]
            elif k == "combat":
                combat_req = s["level"]
            else:
                other.append(f'{s["level"]} {s["skill"]}')
        g = gxp.get(n)
        typ = "miniquest" if ib.get("miniquest") else "quest"
        qp = ib.get("qp")
        if qp is None:
            qp = g["qp"] if g else 0
        quests[n] = {"name": n, "type": typ, "qp": qp, "members": ib.get("members", True),
                     "difficulty": (names[n].get("official_difficulty") or "").strip(),
                     "length": (names[n].get("official_length") or "").strip(),
                     "series": ib.get("series", ""), "removed": ib.get("removed", False),
                     "prereq_quests": [q for q in r["quests"] if q != n and not q.startswith("Started:")],
                     "partial_prereqs": [q.split(":", 1)[1] for q in r["quests"] if q.startswith("Started:")],
                     "skill_reqs": skills,
                     "qp_req": qp_req, "combat_req": combat_req, "other_reqs": other,
                     "xp": g["xp"] if g else {}, "guide_note": g["note"] if g else "",
                     "unlocks": unlocks.get(n, []), "wiki": url(n), "quick_guide": url(n + "/Quick guide")}
        if i % 40 == 0:
            print(f"  {i}/{len(names)}")
    # prerequisites that aren't quests themselves (e.g. Barbarian Firemaking) become "other" requirements
    for q in quests.values():
        extra = [p for p in q["prereq_quests"] + q["partial_prereqs"] if p not in quests]
        q["other_reqs"] += extra
        q["prereq_quests"] = [p for p in q["prereq_quests"] if p in quests]
        q["partial_prereqs"] = [p for p in q["partial_prereqs"] if p in quests]
    # Recipe for Disaster: the subquests carry the quest points; the whole quest is done when all of them are
    subs = [n for n in quests if n.startswith("Recipe for Disaster/")]
    if "Recipe for Disaster" in quests and subs:
        rfd = quests["Recipe for Disaster"]
        rfd["qp"] = 0
        rfd["prereq_quests"] = sorted(set(rfd["prereq_quests"]) | set(subs), key=lambda x: (order_hint(x)))
        for n in subs:
            quests[n]["type"] = "subquest"
    order = {}
    for i, st in enumerate(guide):
        if st["type"] == "row" and st["page"] in quests and st["page"] not in order and not st["partial"]:
            order[st["page"]] = i
    for n, q in quests.items():
        q["order"] = order.get(n)
    return quests, {"regular": guide, "ironman": iron}


if __name__ == "__main__":
    import json
    q, g = build()
    print(len(q), "quests;", len(g["regular"]), "regular steps;", len(g["ironman"]), "ironman steps")
    print(json.dumps(q["Dragon Slayer II"], indent=1)[:1500])
    print([s for s in g["regular"] if s["type"] != "row"][:5])
    print([s for s in g["ironman"] if s["type"] == "note"])
