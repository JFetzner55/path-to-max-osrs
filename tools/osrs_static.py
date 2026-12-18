"""Goals and the gear ladder for Path to Max OSRS.

These lists are this site's choice of milestones and common upgrades. Every quest, skill level and item
in them is checked against the OSRS Wiki when the data is built (unknown names stop the build), and each
links to its wiki page. Requirement types:
  quest / skill / qp / all_quests / max_skills : checked from hiscores, WikiSync or your ticks
  kc     : checked from the boss or activity count on the OSRS hiscores
  diary  : checked from WikiSync (RuneLite plugin), otherwise ticked by hand
  manual : the player ticks it
"""

W = "https://oldschool.runescape.wiki/w/"


def w(page):
    return W + page.replace(" ", "_")


def Q(n):
    return {"type": "quest", "name": n}


def S(skill, level, boostable=False):
    return {"type": "skill", "skill": skill, "level": level, "boostable": boostable}


def M(text, page=None):
    r = {"type": "manual", "text": text}
    if page:
        r["wiki"] = w(page)
    return r


def KC(activity, text):
    return {"type": "kc", "activity": activity, "text": text}


def DI(area, tier):
    return {"type": "diary", "area": area, "tier": tier, "text": f"{tier} {area} Diary", "wiki": w(f"{area} Diary")}


PHASES = {1: "Early game", 2: "Mid game", 3: "Late game", 4: "Max cape and beyond"}

GOALS = [
    # ---- Phase 1 ----
    {"id": "herblore", "title": "Unlock Herblore", "phase": 1, "wiki": w("Herblore"), "requires": [Q("Druidic Ritual")]},
    {"id": "fairy_rings", "title": "Fairy rings", "phase": 1, "wiki": w("Fairy ring"), "qol": True,
     "requires": [Q("Fairytale I - Growing Pains"), M("Start Fairytale II - Cure a Queen far enough to use the rings (or finish it)", "Fairytale II - Cure a Queen")],
     "infer_quest": "Fairytale II - Cure a Queen"},
    {"id": "graceful", "title": "Full Graceful outfit", "phase": 1, "wiki": w("Graceful outfit"), "qol": True,
     "requires": [M("260 marks of grace from rooftop agility courses", "Graceful outfit")]},
    {"id": "bird_houses", "title": "Fossil Island and bird houses", "phase": 1, "wiki": w("Bird house trapping"),
     "requires": [Q("Bone Voyage")]},
    {"id": "ava", "title": "Ava's accumulator", "phase": 1, "wiki": w("Ava's accumulator"),
     "requires": [Q("Animal Magnetism"), S("Ranged", 50)]},
    {"id": "barrows_gloves", "title": "Barrows gloves", "phase": 2, "wiki": w("Barrows gloves"), "priority": True,
     "requires": [Q("Recipe for Disaster")]},
    {"id": "fire_cape", "title": "Fire cape", "phase": 1, "wiki": w("Fire cape"), "challenge": True,
     "requires": [KC("TzTok-Jad", "Beat the TzHaar Fight Cave (TzTok-Jad)")]},
    # ---- Phase 2 ----
    {"id": "dragon_defender", "title": "Dragon defender", "phase": 2, "wiki": w("Dragon defender"),
     "requires": [S("Defence", 60), M("Get it from the cyclopes in the Warriors' Guild basement (Attack + Strength 130, or 99 in one)", "Dragon defender")]},
    {"id": "piety", "title": "Piety prayer", "phase": 2, "wiki": w("Piety"), "priority": True,
     "requires": [Q("King's Ransom"), S("Prayer", 70), S("Defence", 70), M("Knight Waves Training Grounds miniquest", "Knight Waves Training Grounds")]},
    {"id": "ancients", "title": "Ancient Magicks", "phase": 2, "wiki": w("Ancient Magicks"), "requires": [Q("Desert Treasure I")]},
    {"id": "lunars", "title": "Lunar spellbook", "phase": 2, "wiki": w("Lunar spellbook"), "requires": [Q("Lunar Diplomacy")]},
    {"id": "kingdom", "title": "Managing Miscellania", "phase": 2, "wiki": w("Managing Miscellania"), "qol": True,
     "requires": [Q("Throne of Miscellania")]},
    {"id": "barrows", "title": "First Barrows run", "phase": 2, "wiki": w("Barrows"),
     "requires": [Q("Priest in Peril"), KC("Barrows Chests", "Loot a Barrows chest")]},
    {"id": "slayer_helm", "title": "Slayer helmet", "phase": 2, "wiki": w("Slayer helmet"),
     "requires": [S("Crafting", 55), M("Unlock 'Malevolent masquerade' for 400 Slayer points", "Slayer helmet")]},
    {"id": "god_cape", "title": "Imbued god cape (Mage Arena II)", "phase": 2, "wiki": w("Mage Arena II"),
     "requires": [S("Magic", 75), Q("Mage Arena I"), Q("Mage Arena II")]},
    {"id": "hard_diaries", "title": "Key hard diaries", "phase": 2, "wiki": w("Achievement Diary"),
     "requires": [DI("Ardougne", "Hard"), DI("Varrock", "Hard"), DI("Morytania", "Hard"), DI("Lumbridge & Draynor", "Hard")]},
    # ---- Phase 3 ----
    {"id": "prif", "title": "Prifddinas", "phase": 3, "wiki": w("Prifddinas"), "priority": True, "requires": [Q("Song of the Elves")]},
    {"id": "ds2", "title": "Dragon Slayer II (Vorkath)", "phase": 3, "wiki": w("Vorkath"), "requires": [Q("Dragon Slayer II")]},
    {"id": "dt2", "title": "Desert Treasure II", "phase": 3, "wiki": w("Desert Treasure II - The Fallen Empire"),
     "requires": [Q("Desert Treasure II - The Fallen Empire")]},
    {"id": "cox", "title": "First Chambers of Xeric", "phase": 3, "wiki": w("Chambers of Xeric"), "challenge": True,
     "requires": [KC("Chambers of Xeric", "Finish a Chambers of Xeric raid")]},
    {"id": "toa", "title": "First Tombs of Amascut", "phase": 3, "wiki": w("Tombs of Amascut"), "challenge": True,
     "requires": [KC("Tombs of Amascut", "Finish a Tombs of Amascut raid")]},
    {"id": "tob", "title": "First Theatre of Blood", "phase": 3, "wiki": w("Theatre of Blood"), "challenge": True,
     "requires": [KC("Theatre of Blood", "Finish a Theatre of Blood raid")]},
    {"id": "quest_cape", "title": "Quest point cape", "phase": 3, "wiki": w("Quest point cape"), "requires": [{"type": "all_quests"}]},
    {"id": "easy_diaries", "title": "All Easy diaries", "phase": 1, "wiki": w("Achievement Diary"), "qol": True,
     "requires": [DI(a, "Easy") for a in ["Ardougne", "Desert", "Falador", "Fremennik", "Kandarin", "Karamja", "Kourend & Kebos", "Lumbridge & Draynor", "Morytania", "Varrock", "Western Provinces", "Wilderness"]]},
    {"id": "medium_diaries", "title": "All Medium diaries", "phase": 2, "wiki": w("Achievement Diary"), "qol": True,
     "requires": [DI(a, "Medium") for a in ["Ardougne", "Desert", "Falador", "Fremennik", "Kandarin", "Karamja", "Kourend & Kebos", "Lumbridge & Draynor", "Morytania", "Varrock", "Western Provinces", "Wilderness"]]},
    {"id": "all_hard_diaries", "title": "All Hard diaries", "phase": 3, "wiki": w("Achievement Diary"), "qol": True,
     "requires": [DI(a, "Hard") for a in ["Ardougne", "Desert", "Falador", "Fremennik", "Kandarin", "Karamja", "Kourend & Kebos", "Lumbridge & Draynor", "Morytania", "Varrock", "Western Provinces", "Wilderness"]]},
    {"id": "elite_diaries", "title": "Achievement Diary cape", "phase": 4, "wiki": w("Achievement diary cape"),
     "requires": [DI(a, "Elite") for a in ["Ardougne", "Desert", "Falador", "Fremennik", "Kandarin", "Karamja", "Kourend & Kebos",
                                            "Lumbridge & Draynor", "Morytania", "Varrock", "Western Provinces", "Wilderness"]]},
    # ---- Phase 4 ----
    {"id": "infernal", "title": "Infernal cape", "phase": 4, "wiki": w("Infernal cape"), "challenge": True,
     "requires": [KC("TzKal-Zuk", "Beat the Inferno (TzKal-Zuk)")]},
    {"id": "max_cape", "title": "Max cape", "phase": 4, "wiki": w("Max cape"), "requires": [{"type": "max_skills"}]},
]

# A boss or activity on the hiscores that can only be done after a quest: a kill count proves the quest.
KC_PROVES_QUEST = {
    "The Gauntlet": "Song of the Elves", "The Corrupted Gauntlet": "Song of the Elves", "Zalcano": "Song of the Elves",
    "Vorkath": "Dragon Slayer II", "Zulrah": "Regicide",
    "Duke Sucellus": "Desert Treasure II - The Fallen Empire", "The Leviathan": "Desert Treasure II - The Fallen Empire",
    "The Whisperer": "Desert Treasure II - The Fallen Empire", "Vardorvis": "Desert Treasure II - The Fallen Empire",
    "Phantom Muspah": "Secrets of the North", "Rifts closed": "Temple of the Eye", "Deranged Archaeologist": "Bone Voyage",
    "Mad Angel": "Fallen From Grace",
    # Morytania is closed until Priest in Peril
    "Barrows Chests": "Priest in Peril", "Theatre of Blood": "Priest in Peril", "Nightmare": "Priest in Peril",
    "Phosani's Nightmare": "Priest in Peril", "Grotesque Guardians": "Priest in Peril", "Araxxor": "Priest in Peril",
}

# Gear ladder per style: (level of the style's skill, weapon(s), armour). Items are wiki page names.
GEAR = {
    "Melee": [
        (1, ["Iron scimitar"], ["Iron full helm", "Iron platebody", "Iron platelegs", "Iron kiteshield"]),
        (20, ["Mithril scimitar"], ["Mithril full helm", "Mithril platebody", "Mithril platelegs", "Mithril kiteshield"]),
        (30, ["Adamant scimitar"], ["Adamant full helm", "Adamant platebody", "Adamant platelegs", "Adamant kiteshield"]),
        (40, ["Rune scimitar"], ["Rune full helm", "Rune platebody", "Rune platelegs", "Rune kiteshield"]),
        (60, ["Dragon scimitar", "Dragon defender"], ["Helm of neitiznot", "Fighter torso", "Dragon platelegs", "Amulet of glory"]),
        (70, ["Abyssal whip", "Dragon defender"], ["Helm of neitiznot", "Fighter torso", "Obsidian platelegs", "Barrows gloves", "Dragon boots", "Fire cape"]),
        (75, ["Abyssal tentacle", "Dragon defender"], ["Neitiznot faceguard", "Bandos chestplate", "Bandos tassets", "Amulet of fury", "Berserker ring (i)"]),
        (80, ["Ghrazi rapier", "Avernic defender"], ["Torva full helm", "Torva platebody", "Torva platelegs", "Amulet of torture", "Ferocious gloves", "Primordial boots", "Infernal cape"]),
    ],
    "Ranged": [
        (1, ["Oak shortbow"], ["Leather body", "Leather chaps", "Leather vambraces"]),
        (30, ["Maple shortbow"], ["Studded body", "Studded chaps", "Leather vambraces"]),
        (40, ["Maple shortbow"], ["Green d'hide body", "Green d'hide chaps", "Green d'hide vambraces"]),
        (50, ["Magic shortbow"], ["Blue d'hide body", "Blue d'hide chaps", "Blue d'hide vambraces", "Ava's accumulator"]),
        (61, ["Rune crossbow"], ["Red d'hide body", "Red d'hide chaps", "Red d'hide vambraces", "Ava's accumulator"]),
        (70, ["Rune crossbow"], ["Black d'hide body", "Black d'hide chaps", "Black d'hide vambraces", "Archers ring", "Barrows gloves"]),
        (75, ["Toxic blowpipe"], ["Armadyl helmet", "Armadyl chestplate", "Armadyl chainskirt", "Necklace of anguish", "Ava's assembler"]),
        (80, ["Bow of faerdhinen"], ["Crystal helm", "Crystal body", "Crystal legs", "Pegasian boots", "Zaryte vambraces"]),
        (85, ["Twisted bow"], ["Masori mask (f)", "Masori body (f)", "Masori chaps (f)", "Dizana's quiver"]),
    ],
    "Magic": [
        (1, ["Staff of air"], ["Wizard hat", "Blue wizard robe", "Amulet of magic"]),
        (40, ["Mystic air staff"], ["Mystic hat", "Mystic robe top", "Mystic robe bottom"]),
        (50, ["Iban's staff"], ["Mystic hat", "Mystic robe top", "Mystic robe bottom", "Saradomin cape"]),
        (70, ["Iban's staff"], ["Ahrim's hood", "Ahrim's robetop", "Ahrim's robeskirt", "Occult necklace", "Imbued god cape"]),
        (75, ["Trident of the seas"], ["Ahrim's hood", "Ahrim's robetop", "Ahrim's robeskirt", "Occult necklace", "Tormented bracelet", "Eternal boots"]),
        (82, ["Sanguinesti staff"], ["Ancestral hat", "Ancestral robe top", "Ancestral robe bottom", "Magus ring"]),
        (85, ["Tumeken's shadow"], ["Ancestral hat", "Ancestral robe top", "Ancestral robe bottom", "Elidinis' ward (f)"]),
    ],
}
