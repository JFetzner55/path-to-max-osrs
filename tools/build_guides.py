"""Each skill's wiki training guide, read as the wiki renders it: its sections (tabs), the level-range steps
inside them, the guide's own words, and its tables (with the numbers the wiki computed, e.g. XP/hour and GE prices)."""
import re
from html.parser import HTMLParser
import wiki

SKIP_H2 = re.compile(r"^contents$|useful|equipment|quests? for|money|see also|references|trivia|changes|boosts|outfit|navigation|gallery|update|history|notes", re.I)
AFK_RE = re.compile(r"\bafk\b|low[- ]intensity|low[- ]effort|semi-afk", re.I)
LVL_RE = [re.compile(r"[Ll]evels?\s*(\d+)\s*(?:[–\-—]|to)\s*(\d+)"), re.compile(r"[Ll]evels?\s*(\d+)\s*\+?"),
          re.compile(r"\((\d+)\s*[–\-]\s*(\d+)\)"), re.compile(r"\((\d+)\+\)"), re.compile(r"\b(\d{1,3})\s*[–\-]\s*(\d{1,3})\+?\b")]


def levels(title):
    m = re.search(r"\b(?:to|until|up to)\s+levels?\s*(\d+)", title, re.I)
    if m and 1 < int(m.group(1)) <= 99:
        return 1, int(m.group(1))
    for rx in LVL_RE:
        m = rx.search(title)
        if m:
            a = int(m.group(1)); b = int(m.group(2)) if m.lastindex and m.lastindex >= 2 and m.group(2) else None
            if 0 < a <= 120 and (b is None or a < b <= 120):
                return a, b
    return None, None


class P(HTMLParser):
    """Collects headings, paragraphs, lists and wikitables from the top level of the rendered page."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []          # (kind, payload)
        self.skip = 0          # inside something we ignore (toc, navbox, editsection, sup refs, style)
        self.stack = []
        self.cur = None        # current text capture: dict(kind, text)
        self.table = None; self.row = None; self.cell = None; self.tdepth = 0

    def handle_starttag(self, tag, a):
        a = dict(a); cls = a.get("class", "") or ""
        if self.skip:
            if tag not in ("br", "img", "hr", "input", "meta", "link", "wbr"):
                self.skip += 1
            return
        if tag in ("style", "script", "sup") or "mw-editsection" in cls or "toc" == a.get("id") or re.search(r"\b(toc|navbox|infobox|reference|mw-references|thumb|noprint|messagebox|hatnote)\b", cls):
            if tag not in ("br", "img", "hr", "input", "wbr"):
                self.skip = 1
            return
        if tag == "table":
            self.tdepth += 1
            if self.tdepth == 1 and "wikitable" in cls:
                self.table = {"head": [], "rows": []}; self.spans = {}
            return
        if self.table is not None and self.tdepth == 1:
            if tag == "tr": self.row = []; self.fill()
            elif tag in ("td", "th") and self.row is not None:
                d = lambda k: int(a.get(k)) if (a.get(k) or "").isdigit() else 1
                self.cell = {"t": "", "h": tag == "th", "span": d("colspan"), "rs": d("rowspan")}
            elif tag == "br" and self.cell is not None: self.cell["t"] += " "
            return
        if tag in ("h2", "h3", "h4"):
            self.cur = {"kind": tag, "text": "", "id": a.get("id", "")}
        elif tag == "p" and self.cur is None and self.table is None:
            self.cur = {"kind": "p", "text": ""}
        elif tag == "li" and self.cur is None and self.table is None:
            self.cur = {"kind": "li", "text": ""}
        elif tag == "br" and self.cur is not None:
            self.cur["text"] += " "

    def fill(self):
        """Copy cells that a rowspan above carries down into this row."""
        while self.row is not None and len(self.row) in getattr(self, "spans", {}):
            sp = self.spans[len(self.row)]; self.row.append({"t": sp[1], "h": sp[2]}); sp[0] -= 1
            if sp[0] <= 0: del self.spans[len(self.row) - 1]

    def handle_endtag(self, tag):
        if self.skip:
            self.skip -= 1
            return
        if tag == "table":
            if self.tdepth == 1 and self.table is not None:
                if self.table["rows"] or self.table["head"]:
                    self.out.append(("table", self.table))
                self.table = None
            self.tdepth = max(0, self.tdepth - 1)
            return
        if self.table is not None and self.tdepth == 1:
            if tag in ("td", "th") and self.cell is not None and self.row is not None:
                t = re.sub(r"\s+", " ", self.cell["t"]).strip()
                for k in range(self.cell["span"]):
                    if self.cell["rs"] > 1: self.spans[len(self.row)] = [self.cell["rs"] - 1, t, self.cell["h"]]
                    self.row.append({"t": t if k == 0 else "", "h": self.cell["h"]})
                self.cell = None; self.fill()
            elif tag == "tr" and self.row is not None:
                if self.row and all(c["h"] for c in self.row) and not self.table["rows"]:
                    self.table["head"] = [c["t"] for c in self.row]
                elif self.row:
                    self.table["rows"].append([c["t"] for c in self.row])
                self.row = None
            return
        if self.cur is not None and tag == self.cur["kind"]:
            t = re.sub(r"\s+", " ", self.cur["text"]).strip()
            if t:
                self.out.append((self.cur["kind"], {"text": t, "id": self.cur.get("id", "")}))
            self.cur = None

    def handle_data(self, d):
        if self.skip:
            return
        if self.cell is not None:
            self.cell["t"] += d
        elif self.cur is not None:
            self.cur["text"] += d


def parse_guide(title):
    r = wiki.api({"action": "parse", "page": title, "prop": "text", "redirects": 1, "format": "json", "formatversion": 2})
    html = r["parse"]["text"]
    p = P(); p.feed(html)
    url = "https://oldschool.runescape.wiki/w/" + r["parse"]["title"].replace(" ", "_")
    cats, intro, cat, step = [], [], None, None

    def new_step(t, anchor):
        f, to = levels(t)
        return {"title": t, "anchor": anchor, "from": f, "to": to, "text": [], "tables": [], "afk": bool(AFK_RE.search(t))}

    for kind, x in p.out:
        if kind == "h2":
            cat = {"name": x["text"], "anchor": x["id"], "steps": [], "skip": bool(SKIP_H2.search(x["text"]))}
            cats.append(cat); step = None
        elif kind == "h3" and cat is not None:
            step = new_step(x["text"], x["id"]); cat["steps"].append(step)
        elif kind == "h4" and step is not None:
            step["text"].append("▸ " + x["text"])
        elif cat is None:
            if kind == "p" and len(intro) < 2: intro.append(x["text"][:500])
        else:
            if step is None:  # content straight under the h2: one step named after the section
                step = new_step(cat["name"], cat["anchor"]); step["whole"] = True; cat["steps"].append(step)
            if kind == "table":
                if len(step["tables"]) < 3:
                    tb = x; tb["rows"] = [r for r in tb["rows"] if any(c for c in r)][:40]
                    tb["head"] = tb["head"][:12]; tb["rows"] = [r[:12] for r in tb["rows"]]
                    step["tables"].append(tb)
            elif kind in ("p", "li"):
                if sum(len(s) for s in step["text"]) < 1400:
                    step["text"].append(("• " if kind == "li" else "") + x["text"][:600])
                if AFK_RE.search(x["text"]): step["afk"] = True
    cats = [c for c in cats if not c["skip"] and c["steps"]]
    for c in cats: c.pop("skip", None)
    return {"guide": title, "url": url, "intro": intro, "cats": cats}


GUIDE_PAGES = {}  # skill -> wiki page, filled by build()


def guide_titles(skills):
    cands = {}
    for s in skills:
        k = "Melee" if s in ("Attack", "Strength", "Defence") else s
        cands[s] = [f"Pay-to-play {k} training", f"{k} training"]
    res = wiki.resolve_titles([t for v in cands.values() for t in v])
    return {s: next((res[t] for t in v if res.get(t)), None) for s, v in cands.items()}


def build(skills):
    titles = guide_titles(skills)
    out, seen = {}, {}
    for sk in skills:
        g = titles.get(sk)
        if not g:
            out[sk] = {"guide": None, "url": None, "intro": [], "cats": []}
            continue
        if g not in seen:
            print("  guide:", g)
            try:
                seen[g] = parse_guide(g)
            except Exception as e:  # keep going; the page shows a plain link instead
                print("guide failed", g, e); seen[g] = {"guide": g, "url": "https://oldschool.runescape.wiki/w/" + g.replace(" ", "_"), "intro": [], "cats": [], "error": str(e)}
        out[sk] = seen[g]
    return out


if __name__ == "__main__":
    import json, os
    from build_quests import SKILLS
    here = os.path.dirname(os.path.abspath(__file__))
    g = build(SKILLS)
    json.dump(g, open("/tmp/guides.json", "w"), ensure_ascii=False, separators=(",", ":"))
    for sk, v in g.items():
        print(sk, "|", " / ".join(f'{c["name"]}({len(c["steps"])}:{sum(1 for s in c["steps"] if s["from"])})' for c in v["cats"]))
