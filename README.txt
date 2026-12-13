PATH TO MAX OSRS - Old School RuneScape max cape planner
=========================================================

The Old School sister site of Path to Max (RS3). Type an Old School name and the site loads
levels, boss kills and clues from the official hiscores, then lays out:

* Quest route   the OSRS Wiki's Optimal quest guide (or its Ironman version), row by row, with its
                "train X to N" steps, split into four phases with goals placed along the way.
* Training      each skill's OSRS Wiki training guide, with the step for your level highlighted.
* Combat        a gear ladder per style, live GE prices, and your boss kill counts.
* Max cape      XP left in all 24 skills, plus the quest and diary capes.
* Goals         milestones (Barrows gloves, Piety, Prifddinas, Infernal cape...) and a diary grid.

Quests are not on the OSRS hiscores. If a player uses the WikiSync plugin in RuneLite, quests and
achievement diaries fill in from sync.runescape.wiki. Otherwise players tick quests themselves;
some quests are ticked from boss kill counts (Vorkath means Dragon Slayer II, and so on).
Ironman, Hardcore and Ultimate accounts are detected from the hiscores. Group ironmen can't be,
so there's a "This is a group ironman" switch per account.

Run it on Windows
-----------------
1. Install Python 3.10+ (tick "Add python.exe to PATH"). No other packages are needed.
2. Double-click start.bat. Your browser opens http://localhost:8766

Rebuild the data
----------------
  python build_data.py            (wiki responses are cached for 7 days in cache\)
  python build_data.py --fresh    (re-pull everything)
  python build_data.py --prices   (GE prices only)

Goals, boss-to-quest rules and the gear ladder live in tools/osrs_static.py. The build checks every
quest and item name in it against the wiki and stops if one is wrong.

Hosting
-------
render.yaml deploys it as a free Render web service (PUBLIC=1 turns off the full wiki re-pull
from the web page; prices can be refreshed at most once an hour).

Data and images: Old School RuneScape Wiki (CC BY-NC-SA 3.0). Old School RuneScape is a trademark
of Jagex Ltd. This site is not affiliated with Jagex or the wiki.
