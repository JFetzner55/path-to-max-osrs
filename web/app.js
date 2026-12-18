/* Path to Max OSRS - all logic runs in the browser; data comes from /data/*.json (built from the Old School RuneScape Wiki). */
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => n == null || isNaN(n) ? "–" : Math.round(n).toLocaleString("en-US");
const gp = n => n == null || isNaN(n) ? "–" : (Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(2) + "B" : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + "M" : Math.abs(n) >= 1e4 ? Math.round(n / 1e3) + "k" : fmt(n)) + " gp";
const hrs = h => h == null || isNaN(h) ? "–" : h < 1 ? Math.max(1, Math.round(h * 60)) + " min" : (h < 10 ? h.toFixed(1) : Math.round(h)) + " h";
const IS_LOCAL = /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(location.hostname) || location.protocol === "file:";
const WIKI = "https://oldschool.runescape.wiki/w/";
const wurl = t => WIKI + encodeURIComponent(String(t).replace(/ /g, "_")).replace(/%2F/g, "/").replace(/%23/g, "#");
const iconFile = n => "icons/" + String(n).replace(/[^\w.\-]/g, "_");
const sIcon = s => `<img class="icon" src="${iconFile(s + " icon.png")}" alt="" onerror="this.style.display='none'">`;
const itemIcon = name => { const p = D.prices[name]; const f = p && p.icon ? p.icon : name + ".png"; return `<img class="icon" src="${iconFile(f)}" alt="" onerror="this.style.display='none'">`; };
const wikiLink = (title, text) => `<a href="${wurl(title)}" target="_blank" rel="noopener">${esc(text || title)}</a>`;

const STYLE_SKILLS = { Melee: ["Attack", "Strength"], Ranged: ["Ranged"], Magic: ["Magic"] };
const COMBAT_SKILLS = ["Attack", "Strength", "Defence", "Hitpoints", "Ranged", "Magic", "Prayer"];
const KEY = "osrsplanner.v1";
let D = {}, S = {}, XP = {}, ROUTE = null, QD = {}, GUIDES = {};

/* ---------------- state ---------------- */
function defaults() {
  return {
    rsn: "", players: {}, mainStyle: "Melee", imported: null, manualXp: {}, manualQuests: {}, actDone: {}, goalsDone: {}, reqDone: {},
    goalsDisabled: {}, goalPhase: {}, customGoals: [], openRows: {}, trainSkill: null, trainFrom: null, trainTo: null, gim: false, guideChoice: "auto",
    bank: null, groupiron: null
  };
}
function load() { try { S = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { S = defaults(); } }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
// Progress that belongs to one account; kept per name so several people (or alts) can use the same browser.
const PER_PLAYER = ["imported", "manualXp", "manualQuests", "actDone", "goalsDone", "reqDone", "mainStyle", "target", "gim", "guideChoice",
  "goalsDisabled", "goalPhase", "customGoals", "trainSkill", "trainFrom", "trainTo", "phaseOpen", "playMode", "baseline", "canStart", "snapshots", "bank"];
function switchPlayer(newRsn) {
  const old = (S.rsn || "").trim(), nu = (newRsn || "").trim();
  if (old.toLowerCase() === nu.toLowerCase()) { S.rsn = nu; return; }
  S.players = S.players || {};
  if (old) S.players[old.toLowerCase()] = Object.assign(Object.fromEntries(PER_PLAYER.map(k => [k, S[k]])), { _name: old, _used: Date.now() });
  const d = defaults(), saved = S.players[nu.toLowerCase()] || {};
  for (const k of PER_PLAYER) S[k] = saved[k] ?? d[k];
  S.rsn = nu;
}
function knownAccounts() {
  const out = Object.entries(S.players || {}).map(([k, v]) => ({ name: v._name || k, used: v._used || 0 }));
  if (S.rsn && !out.some(a => a.name.toLowerCase() === S.rsn.toLowerCase())) out.push({ name: S.rsn, used: Date.now() + 1 });
  return out.sort((a, b) => b.used - a.used);
}
function fillAccounts() { /* the saved-account menu is built when it opens (acctMenu) */ }
// Forget a saved account: its ticks, settings and history in this browser are removed.
function forgetAccount(name) {
  const k = name.toLowerCase();
  if (!confirm(`Remove "${name}" from this browser? Its ticks, settings and saved history here are deleted. Loading the name again starts it fresh.`)) return false;
  if (S.players) delete S.players[k];
  if ((S.rsn || "").toLowerCase() === k) {
    const d = defaults(); for (const kk of PER_PLAYER) S[kk] = d[kk]; S.rsn = "";
    const next = knownAccounts()[0]; save();
    if (next) { useAccount(next.name); } else { $("#rsn").value = ""; $("#rsn2") && ($("#rsn2").value = ""); refresh(); }
  } else save();
  toast(`Removed ${name}.`);
  return true;
}
// A dropdown of saved accounts under an account box, each with an × to forget it.
function acctMenu(input, pick) {
  const field = input.closest(".acct-field"); if (!field) return;
  field.style.position = "relative";
  const menu = document.createElement("div"); menu.className = "acct-menu"; menu.hidden = true; field.appendChild(menu);
  const draw = () => {
    const q = input.value.trim().toLowerCase(), all = knownAccounts();
    const list = all.filter(a => !q || a.name.toLowerCase().includes(q) || a.name.toLowerCase() === (S.rsn || "").toLowerCase() && q === a.name.toLowerCase());
    const shown = list.length ? list : all;
    if (!shown.length) { menu.hidden = true; return; }
    menu.innerHTML = `<div class="am-head">Saved in this browser</div>` + shown.map(a => `<div class="am-row${a.name.toLowerCase() === (S.rsn || "").toLowerCase() ? " cur" : ""}"><button type="button" class="am-pick" data-n="${esc(a.name)}">${esc(a.name)}${a.name.toLowerCase() === (S.rsn || "").toLowerCase() ? ` <span class="am-now">viewing</span>` : ""}</button><button type="button" class="am-x" data-n="${esc(a.name)}" title="Remove ${esc(a.name)} from this browser" aria-label="Remove ${esc(a.name)}">×</button></div>`).join("");
    menu.hidden = false;
  };
  input.addEventListener("focus", draw); input.addEventListener("click", draw); input.addEventListener("input", draw);
  input.addEventListener("keydown", e => { if (e.key === "Escape" || e.key === "Enter") menu.hidden = true; });
  menu.addEventListener("mousedown", e => e.preventDefault());
  menu.addEventListener("click", e => {
    const x = e.target.closest(".am-x"), pk = e.target.closest(".am-pick");
    if (x) { e.stopPropagation(); if (forgetAccount(x.dataset.n)) draw(); return; }
    if (pk) { menu.hidden = true; input.blur(); pick(pk.dataset.n); }
  });
  document.addEventListener("click", e => { if (!field.contains(e.target)) menu.hidden = true; });
  input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) menu.hidden = true; }, 150));
}
function useAccount(name) { $("#rsn").value = name; importPlayer(false); document.body.classList.remove("nav-open"); }

/* Account type: read from the OSRS hiscore tables (ironman, hardcore, ultimate). Group ironmen can't be looked up,
   so the player ticks "group ironman" for that account. Badges are the game's own chat badges via the wiki. */
const ACCOUNT_TYPES = { standard: ["Standard", ""], ironman: ["Ironman", "Ironman chat badge.png"], hardcore: ["Hardcore Ironman", "Hardcore ironman chat badge.png"],
  ultimate: ["Ultimate Ironman", "Ultimate ironman chat badge.png"], group: ["Group Ironman", "Group ironman chat badge.png"] };
function accountType() { const t = S.imported?.accountType || "standard"; return t === "standard" && S.gim ? "group" : t; }
const isIron = () => accountType() !== "standard";
function accountBadge(big) { const [label, icon] = ACCOUNT_TYPES[accountType()]; return icon ? `<img class="acct-badge${big ? " big" : ""}" src="${iconFile(icon)}" alt="${label}" title="${label}">` : ""; }

/* ---------------- xp helpers ---------------- */
const SKILLS = () => D.meta.skills;
const XPT = (() => { const t = [0, 0]; let p = 0; for (let l = 1; l < 127; l++) { p += Math.floor(l + 300 * Math.pow(2, l / 7)); t[l + 1] = Math.floor(p / 4); } return t; })();
function xpFor(s, lvl) { return XPT[Math.max(1, Math.min(126, lvl))]; }
function lvlFor(s, xp) { let l = 1; while (l < 99 && xp >= XPT[l + 1]) l++; return l; }
function realLevel(s) { return lvlFor(s, XP[s] || 0); }
function totalLevel() { return SKILLS().reduce((t, k) => t + realLevel(k), 0); }
function computeXP() {
  XP = {};
  const imp = S.imported?.xp || {};
  for (const s of SKILLS()) {
    let x = imp[s] ?? (s === "Hitpoints" ? xpFor(s, 10) : 0);
    const m = S.manualXp[s];
    if (m != null && m !== "") x = Number(m) <= 99 ? xpFor(s, Number(m)) : Number(m);
    XP[s] = x;
  }
}

/* ---------------- quests: what's done, and how we know ----------------
   OSRS has no official quest API. Sources, strongest first: your own tick (or untick), WikiSync (RuneLite plugin),
   a boss kill count that is only possible after a quest, and "a finished quest means its prerequisites are finished". */
const RFD_SYNC = { "Another Cook's Quest": "Another Cook's Quest", "Culinaromancer": "Defeating the Culinaromancer", "Evil Dave": "Freeing Evil Dave",
  "King Awowogei": "Freeing King Awowogei", "Lumbridge Guide": "Freeing the Lumbridge Guide", "Mountain Dwarf": "Freeing the Mountain Dwarf",
  "Pirate Pete": "Freeing Pirate Pete", "Sir Amik Varze": "Freeing Sir Amik Varze", "Skrach Uglogwee": "Freeing Skrach Uglogwee", "Wartface & Bentnoze": "Freeing the Goblin generals" };
function syncName(n) { const m = n.match(/^Recipe for Disaster - (.+)$/); return m ? "Recipe for Disaster/" + (RFD_SYNC[m[1]] || m[1]) : n; }
function computeQuests() {
  QD = {};
  const Q = D.quests.quests, set = (n, why) => { if (Q[n] && !QD[n]) QD[n] = why; };
  for (const [n, st] of Object.entries(S.imported?.syncQuests || {})) if (st === 2) set(syncName(n), "sync");
  for (const [act, q] of Object.entries(D.goals.kc_proves_quest || {})) if ((S.imported?.activities?.[act] || 0) > 0) set(q, "kc:" + act);
  for (const [n, v] of Object.entries(S.manualQuests)) if (v) QD[n] = "you";
  // a finished quest proves its prerequisites
  const stack = Object.keys(QD);
  while (stack.length) { const n = stack.pop(); for (const p of Q[n]?.prereq_quests || []) if (!QD[p] && S.manualQuests[p] !== false) { QD[p] = "prereq:" + n; stack.push(p); } }
  for (const [n, v] of Object.entries(S.manualQuests)) if (v === false) delete QD[n];
  // Recipe for Disaster is done when every part is
  const rfd = Q["Recipe for Disaster"];
  if (rfd && !QD["Recipe for Disaster"] && rfd.prereq_quests.filter(p => p.startsWith("Recipe for Disaster/")).every(p => QD[p])) QD["Recipe for Disaster"] = "parts";
}
const questDone = q => !!QD[q];
function syncKey(q) { const k = Object.keys(RFD_SYNC).find(k => q === "Recipe for Disaster/" + RFD_SYNC[k]); return k ? "Recipe for Disaster - " + k : q; }
const questStarted = q => !questDone(q) && (S.imported?.syncQuests || {})[syncKey(q)] === 1;
function whyDone(q) {
  const w = QD[q]; if (!w) return "";
  if (w === "sync") return `<span class="tag sync" title="From WikiSync (RuneLite plugin)">synced</span>`;
  if (w === "you") return `<span class="tag manual-done">ticked by you</span>`;
  if (w.startsWith("kc:")) return `<span class="tag auto" title="You have ${esc(w.slice(3))} kills on the hiscores, which needs this quest">auto · ${esc(w.slice(3))} KC</span>`;
  if (w.startsWith("prereq:")) return `<span class="tag auto" title="${esc(w.slice(7))} is done, and it needs this quest">auto · needed for ${esc(w.slice(7))}</span>`;
  return `<span class="tag auto">auto</span>`;
}
function qpNow() { let t = 0; for (const [n, q] of Object.entries(D.quests.quests)) if (questDone(n)) t += q.qp || 0; return t; }
const QUEST_LIST = () => Object.values(D.quests.quests).filter(q => q.type === "quest" && !q.removed);
const hasSync = () => !!S.imported?.syncQuests;
function diaryDone(area, tier) {
  const k = `diary:${area}:${tier}`;
  if (S.reqDone[k] != null) return S.reqDone[k];
  return !!S.imported?.diaries?.[area]?.[tier]?.complete;
}

/* ---------------- import ---------------- */
async function importPlayer(force) {
  const st = $("#import-status");
  const typed = $("#rsn").value.trim();
  if (!typed) { toast("Type an Old School name first, then press Enter or Load."); $("#rsn").focus(); return; }
  st.textContent = "Loading…"; busy(true);
  try {
    const r = await fetch(`/api/player?rsn=${encodeURIComponent(typed)}${force ? "&refresh=1" : ""}`).then(r => r.json());
    const xp = {}, unranked = [];
    for (const k of r.hiscores?.skills || []) {
      const s = SKILLS().find(x => x.toLowerCase() === k.name.toLowerCase()); if (!s) continue;
      if (k.xp >= 0) xp[s] = k.xp; else unranked.push(s);
    }
    const ws = r.wikisync, prev = (S.rsn || "").toLowerCase() === typed.toLowerCase() ? S.imported : (S.players || {})[typed.toLowerCase()]?.imported;
    const hsOk = r.sources?.hiscores === "ok";
    // hiscores down for a moment: keep the levels from last time, or use WikiSync's
    // skills too low to be ranked on the hiscores: WikiSync has the level
    if (!hsOk && prev?.xp && Object.keys(prev.xp).length) Object.assign(xp, prev.xp);
    if (ws?.levels) for (const s of SKILLS()) if (xp[s] == null) { const l = ws.levels[s]; if (l > 1) xp[s] = xpFor(s, l); }
    if (!Object.keys(xp).length && !ws) {
      $("#rsn").value = S.rsn || ""; $("#rsn2").value = S.rsn || ""; st.textContent = ""; busy(false);
      toast(`Couldn't find "${typed}" on the Old School hiscores. Check the spelling, or the account may be new.`, true);
      offerFresh(typed); return;
    }
    const firstTime = !(S.players || {})[typed.toLowerCase()] && (S.rsn || "").toLowerCase() !== typed.toLowerCase();
    switchPlayer(typed); $("#rsn2").value = typed;
    if (firstTime) S.mainStyle = guessStyle(xp);
    if ($("#fresh-offer")) $("#fresh-offer").className = "";
    if (!hsOk) toast("The OSRS hiscores didn't answer, so levels are from last time" + (ws ? " or WikiSync" : "") + ". Press Refresh stats to try again.", true);
    S.imported = { at: r.fetched_at, xp, unranked: hsOk ? unranked : (prev?.unranked || []), accountType: r.account_type || prev?.accountType || "standard",
      activities: hsOk ? Object.fromEntries((r.hiscores?.activities || []).filter(a => a.score > 0).map(a => [a.name, a.score])) : (prev?.activities || {}),
      syncQuests: ws?.quests || null, diaries: ws?.achievement_diaries || null, syncAt: ws?.timestamp || null,
      ca: ws?.combat_achievements ?? null, caIds: ws?.ca_ids || null, clog: ws?.collectionLogItemCount ?? null, sources: r.sources };
    save(); st.textContent = `Updated ${niceDate(r.fetched_at)}`; busy(false);
    if (hsOk) { const tot = SKILLS().reduce((a, k) => a + (xp[k] || 0), 0), now = Date.now(), sn = (S.snapshots || []).filter(p => p.xp <= tot);
      if (sn.length && now - sn[sn.length - 1].t < 36e5) sn.pop(); sn.push({ t: now, xp: tot });
      const day = 864e5, seen = new Set(); S.snapshots = sn.filter(p => { if (now - p.t < 14 * day) return true; const d = Math.floor(p.t / day); if (seen.has(d)) return false; seen.add(d); return now - p.t < 366 * day; }); }
    refresh(); if (!S.baseline) { S.baseline = snapshot(); save(); } if (hsOk) toast(`Loaded ${typed}${ws ? " (with WikiSync quests and diaries)" : ""}.`);
    if (S.groupiron?.group) syncGroupiron(true);
  } catch (e) { console.error(e); st.textContent = ""; busy(false); $("#rsn").value = S.rsn || ""; toast("Couldn't reach the hiscores right now. Try again in a minute.", true); }
}
function guessStyle(xp) {
  const v = { Melee: Math.max(xp.Attack || 0, xp.Strength || 0), Ranged: xp.Ranged || 0, Magic: xp.Magic || 0 };
  return Object.entries(v).sort((a, b) => b[1] - a[1])[0][0];
}
function offerFresh(name) {
  let t = $("#fresh-offer"); if (!t) { t = document.createElement("div"); t.id = "fresh-offer"; document.body.appendChild(t); }
  t.innerHTML = `<div><b>New account?</b> New accounts don't show on the hiscores until they've trained a bit. You can start <b>${esc(name)}</b> from level 1 with no quests done, and press Refresh stats once it shows up.</div>
    <div class="toolbar"><button class="btn gold" id="fresh-yes">Start ${esc(name)} as a new account</button><button class="btn" id="fresh-no">No, I mistyped it</button></div>`;
  t.className = "show";
  $("#fresh-no").onclick = () => { t.className = ""; $("#rsn").focus(); };
  $("#fresh-yes").onclick = () => {
    t.className = ""; switchPlayer(name); $("#rsn").value = name; $("#rsn2").value = name;
    S.imported = { at: new Date().toISOString(), xp: {}, unranked: SKILLS(), accountType: "standard", activities: {}, syncQuests: null, diaries: null, fresh: true, sources: {} };
    save(); refresh(); toast(`Tracking ${name} from level 1.`);
  };
}
function toast(msg, bad) {
  let t = $("#toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.className = bad ? "show bad" : "show"; clearTimeout(toast._t); toast._t = setTimeout(() => t.className = "", bad ? 7000 : 2800);
}
function busy(on) {
  for (const id of ["#btn-load", "#btn-import", "#btn-load2"]) { const b = $(id); if (b) b.disabled = on; }
  const l = $("#btn-load"); if (l) l.textContent = on ? "Loading…" : "Load";
}
function niceDate(v) {
  if (!v) return "";
  const d = new Date(/T|Z|\+/.test(v) ? v : v.replace(" ", "T") + "Z");
  if (isNaN(d)) return v;
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/* ---------------- goals ---------------- */
const PHASES = { 1: "Phase 1 · Early game", 2: "Phase 2 · Mid game", 3: "Phase 3 · Late game", 4: "Phase 4 · Max cape and beyond" };
function allGoals() {
  const fix = g => Object.assign({}, g, { phase: S.goalPhase[g.id] ?? g.phase ?? 2 });
  return D.goals.goals.map(fix).concat(S.customGoals.map(fix));
}
function activeGoals() { return allGoals().filter(g => !S.goalsDisabled[g.id]).sort((a, b) => a.phase - b.phase); }
const goalById = id => allGoals().find(g => g.id === id);
const AUTO_REQ_TYPES = ["quest", "skill", "qp", "all_quests", "max_skills"];
function isManualReq(r) { if (r.type === "diary") return !S.imported?.diaries; return !AUTO_REQ_TYPES.includes(r.type); }
function reqMet(g, r, i, lv = realLevel) {
  const k = g.id + ":" + i;
  switch (r.type) {
    case "quest": return questDone(r.name);
    case "skill": return lv(r.skill) >= r.level;
    case "qp": return qpNow() >= r.amount;
    case "all_quests": return QUEST_LIST().every(q => questDone(q.name));
    case "max_skills": return SKILLS().every(s => lv(s) >= 99);
    case "kc": return S.reqDone[k] ?? ((S.imported?.activities?.[r.activity] || 0) > 0);
    case "diary": return diaryDone(r.area, r.tier);
    default: return S.reqDone[k] ?? (g.infer_quest ? questDone(g.infer_quest) || questStarted(g.infer_quest) : false);
  }
}
// How a tick-yourself requirement was worked out, if it was.
function inferReq(g, r) {
  if (r.type === "kc" && (S.imported?.activities?.[r.activity] || 0) > 0) return `${fmt(S.imported.activities[r.activity])} ${r.activity} on the hiscores`;
  if (r.type === "diary" && S.imported?.diaries?.[r.area]?.[r.tier]?.complete) return "from WikiSync";
  if (r.type === "manual" && g.infer_quest && (questDone(g.infer_quest) || questStarted(g.infer_quest))) return `${g.infer_quest} ${questDone(g.infer_quest) ? "done" : "started"}`;
  return null;
}
function manualTodo(g) {
  return (g.requires || []).map((r, i) => ({ r, i, k: r.type === "diary" ? `diary:${r.area}:${r.tier}` : `${g.id}:${i}` }))
    .filter(x => isManualReq(x.r) && !reqMet(g, x.r, x.i));
}
function goalMet(g, lv = realLevel) { if (S.goalsDone[g.id]) return true; return (g.requires || []).every((r, i) => reqMet(g, r, i, lv)); }
function goalQuests(g) {
  let qs = [];
  for (const r of g.requires || []) {
    if (r.type === "quest") qs.push(r.name);
    if (r.type === "all_quests") qs = qs.concat(QUEST_LIST().map(q => q.name));
  }
  return qs;
}
function questClosure(name, out, seen) {
  const q = D.quests.quests[name]; if (!q || seen.has(name)) return; seen.add(name);
  const kids = [...q.prereq_quests, ...(q.partial_prereqs || [])].filter(k => D.quests.quests[k]).sort((a, b) => (D.quests.quests[a].order ?? 9999) - (D.quests.quests[b].order ?? 9999));
  for (const k of kids) questClosure(k, out, seen);
  out.push(name);
}
const goalSkillReqs = g => (g.requires || []).filter(r => r.type === "skill");

/* ---------------- route: the wiki's Optimal quest guide, row by row ---------------- */
function guideKey() { return S.guideChoice === "regular" || S.guideChoice === "ironman" ? S.guideChoice : isIron() ? "ironman" : "regular"; }
const DIARY_RE = /^(Easy|Medium|Hard|Elite) (.+) Diary$/;
function rowKey(r) { return "row:" + (r.id || r.label); }
let ASSUMED = {};
function activityDone(r) {
  const k = rowKey(r);
  if (S.actDone[k] != null) return S.actDone[k];
  if (ASSUMED[k]) return true;
  const m = (r.label || "").match(DIARY_RE); if (m) return diaryDone(m[2], m[1]);
  if (/^All Easy Achievement Diaries/i.test(r.label)) return ["Ardougne", "Desert", "Falador", "Fremennik", "Kandarin", "Karamja", "Kourend & Kebos", "Lumbridge & Draynor", "Morytania", "Varrock", "Western Provinces", "Wilderness"].every(a => diaryDone(a, "Easy"));
  if (r.page && D.quests.quests[r.page] && r.partial) return questDone(r.page) || questStarted(r.page);
  if (r.page && D.quests.quests[r.page]) return questDone(r.page);
  return false;
}
function activityWhy(r) {
  const k = rowKey(r);
  if (S.actDone[k] != null) return S.actDone[k] ? `<span class="tag manual-done">ticked by you</span>` : "";
  if (ASSUMED[k]) return `<span class="tag auto" title="Most of the quests that come after this in the guide are done, so this is assumed done. Untick it if not.">auto · later quests done</span>`;
  const m = (r.label || "").match(DIARY_RE); if (m && diaryDone(m[2], m[1])) return `<span class="tag sync">synced</span>`;
  if (r.page && D.quests.quests[r.page] && activityDone(r)) return `<span class="tag auto">auto · ${esc(r.page)} ${questDone(r.page) ? "done" : "started"}</span>`;
  return "";
}
// OSRS combat level from your real levels
function combatLevel() {
  const L = k => realLevel(k), base = 0.25 * (L("Defence") + L("Hitpoints") + Math.floor(L("Prayer") / 2));
  return Math.floor(base + Math.max(0.325 * (L("Attack") + L("Strength")), 0.325 * Math.floor(L("Ranged") * 1.5), 0.325 * Math.floor(L("Magic") * 1.5)));
}
function baseSteps() {
  const rows = D.quests.route[guideKey()] || [], Q = D.quests.quests;
  const out = []; let pending = [];
  for (const r of rows) {
    if (r.type === "train") { pending.push({ skill: r.skill, level: r.level, guide: true, why: r.why }); continue; }
    if (r.type === "note") { out.push({ kind: "info", text: r.text, guideTrain: pending }); pending = []; continue; }
    const isQ = r.page && Q[r.page] && !r.partial && Q[r.page].type !== "miniquest" || (r.page && Q[r.page]?.type === "miniquest" && !r.partial);
    out.push(isQ ? { kind: "quest", name: r.page, row: r, guideTrain: pending } : { kind: "act", row: r, key: rowKey(r), guideTrain: pending });
    pending = [];
  }
  // quests the guide doesn't list (rare): after the guide
  const listed = new Set(out.filter(s => s.kind === "quest").map(s => s.name));
  for (const q of QUEST_LIST()) if (!listed.has(q.name) && q.name !== "Recipe for Disaster") out.push({ kind: "quest", name: q.name, row: null, guideTrain: [], extra: true });
  if (pending.length) out.push({ kind: "info", text: "Finish the guide's training", guideTrain: pending });
  return out;
}
/* Phases: each phase ends at the guide row of the last quest its goals need (Barrows gloves → RFD, and so on).
   Every guide row up to there belongs to that phase. Each goal sits right after its own last quest, kept inside its
   phase; goals with no quests (Graceful, Fire cape) sit at the end of their phase. */
function routeBase() {
  const steps = baseSteps(), goals = activeGoals();
  // Steps nothing can see (unlocks, miniquests, diaries without WikiSync): if 8 of the next 10 quests in the
  // guide are finished, assume this one is too.
  ASSUMED = {};
  steps.forEach((st, i) => {
    if (st.kind !== "act") return;
    if (DIARY_RE.test(st.row.label) && S.imported?.diaries) return;
    if (st.row.page && D.quests.quests[st.row.page]) return;
    const later = steps.slice(i + 1).filter(x => x.kind === "quest" && !x.extra).slice(0, 10);
    if (later.length >= 5 && later.filter(x => questDone(x.name)).length >= Math.ceil(later.length * 0.8)) ASSUMED[st.key] = true;
  });
  const pos = {}; steps.forEach((st, i) => { if (st.kind === "quest" && pos[st.name] == null) pos[st.name] = i; });
  const gpos = g => { const order = [], seen = new Set(); for (const qn of goalQuests(g)) questClosure(qn, order, seen);
    const ps = order.map(q => pos[q]).filter(x => x != null); return ps.length ? Math.max(...ps) : null; };
  const at = {}; goals.forEach(g => at[g.id] = gpos(g));
  const end = { 0: -1 };
  for (const p of [1, 2, 3, 4]) { const ps = goals.filter(g => g.phase === p && at[g.id] != null).map(g => at[g.id]); end[p] = Math.max(end[p - 1], ...ps); }
  end[4] = Math.max(end[4], steps.length - 1);
  for (const g of goals) { const p = g.phase; at[g.id] = Math.min(Math.max(at[g.id] ?? end[p], end[p - 1]), end[p]); }
  const byAt = {}; goals.forEach((g, i) => (byAt[at[g.id]] = byAt[at[g.id]] || []).push(g));
  const base = [];
  const put = i => (byAt[i] || []).forEach(g => base.push({ kind: "goal", id: g.id, guideTrain: [], phase: g.phase }));
  put(-1);
  steps.forEach((st, i) => { st.phase = [1, 2, 3, 4].find(p => i <= end[p]) || 4; base.push(st); put(i); });
  return base;
}
function questReqs(q) { return (q.skill_reqs || []).filter(r => !r.ironman || isIron()); }
function buildRoute() {
  const sim = Object.assign({}, XP), base = routeBase(), steps = [];
  const lv = sk => lvlFor(sk, sim[sk]);
  let qp = qpNow();
  base.forEach((st, idx) => {
    st.idx = idx;
    const done = st.kind === "quest" ? questDone(st.name) : st.kind === "act" ? activityDone(st.row) : st.kind === "goal" ? goalMet(goalById(st.id)) : false;
    const own = st.kind === "quest" ? questReqs(D.quests.quests[st.name]) : st.kind === "goal" ? goalSkillReqs(goalById(st.id)) : [];
    const reqs = own.concat(st.guideTrain || []);
    const train = [];
    if (!done || st.kind === "info") for (const r of st.guideTrain || []) {
      const have = lv(r.skill);
      if (have < r.level) { train.push({ skill: r.skill, from: have, to: r.level, xp: xpFor(r.skill, r.level) - sim[r.skill], fromXp: sim[r.skill], guide: true, why: r.why }); sim[r.skill] = xpFor(r.skill, r.level); }
    }
    if (!done) for (const r of own) {
      const have = lv(r.skill);
      if (have < r.level) { train.push({ skill: r.skill, from: have, to: r.level, xp: xpFor(r.skill, r.level) - sim[r.skill], fromXp: sim[r.skill], boostable: r.boostable }); sim[r.skill] = xpFor(r.skill, r.level); }
    }
    const before = Object.fromEntries(SKILLS().map(k => [k, lv(k)]));
    st.reqs = reqs; st.train = train; st.qpBefore = qp;
    const rowXp = st.row?.xp || (st.kind === "quest" ? D.quests.quests[st.name].xp : {}) || {};
    st.questXp = done ? {} : rowXp;
    if (!done) for (const [k, x] of Object.entries(rowXp)) sim[k] = (sim[k] || 0) + x;
    if (st.kind === "quest" && !done) qp += D.quests.quests[st.name].qp || 0;
    st.after = SKILLS().filter(k => lv(k) !== before[k]).map(k => [k, lv(k)]);
    if (st.kind === "info") { const cm = /Combat to (\d+)/i.exec(st.text || ""); st.cbTarget = cm ? +cm[1] : null; st.status = train.length || (cm && combatLevel() < +cm[1]) ? "yellow" : "green"; }
    else if (done) st.status = "green";
    else if (st.kind === "quest") { const q = D.quests.quests[st.name]; st.status = q.prereq_quests.every(questDone) && questReqs(q).every(r => realLevel(r.skill) >= r.level) && (!q.qp_req || qpNow() >= q.qp_req) ? "yellow" : "red"; }
    else if (st.kind === "goal") { const g = goalById(st.id); st.status = goalSkillReqs(g).every(r => realLevel(r.skill) >= r.level) && goalQuests(g).every(questDone) ? "yellow" : "red"; }
    else st.status = "yellow";
    st.started = st.kind === "quest" && questStarted(st.name);
    steps.push(st);
  });
  return { steps, sim };
}

/* ---------------- training hints from the wiki guides ---------------- */
function guideSteps(sk) { const G = GUIDES[sk]; if (!G) return []; return G.cats.flatMap(c => c.steps.map(s => ({ ...s, cat: c.name }))); }
function stepFor(sk, L) {
  const G = GUIDES[sk]; if (!G) return null;
  const cats = [...G.cats].sort((a, b) => (/fastest|recommended|starting/i.test(b.name) ? 1 : 0) - (/fastest|recommended|starting/i.test(a.name) ? 1 : 0));
  for (const c of cats) { const s = c.steps.find(s => s.from != null && s.from <= L && (s.to == null || L < s.to)); if (s) return { ...s, cat: c.name }; }
  return null;
}
function trainHint(t) {
  const L = lvlFor(t.skill, t.fromXp ?? XP[t.skill]);
  const s = stepFor(t.skill, L);
  const G = GUIDES[t.skill];
  return { method: s ? s.title.replace(/^Levels?\s*[\d–\-+ ]+:\s*/i, "") : G?.guide ? "See the " + G.guide + " guide" : "See the wiki training guide", url: s && G ? G.url + "#" + (s.anchor || "") : G?.url };
}
function afkOption(sk, lvl) {
  const G = GUIDES[sk]; if (!G) return null;
  const s = guideSteps(sk).filter(s => s.afk && s.from != null && s.from <= lvl && (s.to == null || lvl < s.to)).sort((a, b) => b.from - a.from)[0];
  return s ? { method: s.title, wiki: G.url + "#" + (s.anchor || "") } : null;
}

/* ---------------- rendering ---------------- */
function chipSkill(skill, level, okLevel, extra = "") {
  return `<span class="chip ${okLevel >= level ? "ok" : "need"} ${extra}">${sIcon(skill)}${level} ${esc(skill)}</span>`;
}
function tip(e, html) { const t = $("#tooltip"); t.innerHTML = html; t.hidden = false; t.style.left = (e.clientX + 14) + "px"; t.style.top = (e.clientY + 14) + "px"; }
function renderSkills() {
  const el = $("#skills-grid");
  el.innerHTML = SKILLS().map(s => {
    const l = realLevel(s);
    const cls = S.manualXp[s] != null && S.manualXp[s] !== "" ? "manual" : S.imported?.unranked?.includes(s) && S.imported?.xp?.[s] == null ? "unranked" : "";
    return `<div class="skill ${cls}" data-skill="${s}">${sIcon(s)}<span class="lvl ${l >= 99 ? "max" : ""}">${l}</span></div>`;
  }).join("") + `<div class="skill total">Total ${totalLevel()} · Combat ${combatLevel()} · QP ${qpNow()}</div>`;
  const I = S.imported || {}, acts = I.activities || {};
  $(".infobox-head").innerHTML = "";
  const kc = Object.entries(acts).filter(([k]) => !/^(Clue|League|Deadman|Bounty|LMS|PvP|Soul Wars|Colosseum Glory|Grid|Collections)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const extra = [];
  if (I.ca != null) extra.push(["Combat achievements", I.ca]);
  if (acts["Collections Logged"] || I.clog) extra.push(["Collection log", acts["Collections Logged"] || I.clog]);
  if (acts["Clue Scrolls (all)"]) extra.push(["Clue scrolls", acts["Clue Scrolls (all)"]]);
  $(".infobox-extra").innerHTML = extra.length ? `<table class="small kc-table">${extra.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${fmt(v)}</td></tr>`).join("")}</table>` : "";
  $$(".skill[data-skill]", el).forEach(d => {
    d.onmousemove = e => { const s = d.dataset.skill, x = XP[s], l = realLevel(s);
      tip(e, `<b>${s}</b> ${l}<br>XP ${fmt(x)}<br>To ${Math.min(99, l + 1)}: ${fmt(Math.max(0, xpFor(s, Math.min(99, l + 1)) - x))}<br>To 99: ${fmt(Math.max(0, xpFor(s, 99) - x))}`); };
    d.onmouseleave = () => $("#tooltip").hidden = true;
    d.onclick = () => { S.trainSkill = d.dataset.skill; S.trainFrom = null; S.trainTo = Math.min(99, realLevel(d.dataset.skill) + 5); save(); showTab("training"); };
  });
}

/* ---- Quest route ---- */
function stepKey(s) { return s.kind === "quest" ? s.name : s.kind === "goal" ? s.id : s.kind === "act" ? s.key : "info:" + s.idx; }
function renderRoute() {
  ROUTE = buildRoute();
  const byPhase = {}; ROUTE.steps.forEach(s => (byPhase[s.phase] = byPhase[s.phase] || []).push(s));
  const phases = Object.keys(byPhase).map(Number).sort((a, b) => a - b);
  const firstOpen = String(phases.find(p => byPhase[p].some(s => s.status !== "green")) ?? phases[0]);
  const gk = guideKey();
  let html = `<div class="toolbar">
    <label title="Which version of the wiki's Optimal quest guide to follow">Guide <select id="guide-pick"><option value="auto" ${S.guideChoice === "auto" || !S.guideChoice ? "selected" : ""}>Match my account (${isIron() ? "Ironman" : "regular"})</option><option value="regular" ${S.guideChoice === "regular" ? "selected" : ""}>Optimal quest guide</option><option value="ironman" ${S.guideChoice === "ironman" ? "selected" : ""}>Optimal quest guide / Ironman</option></select></label>
    <a href="${wurl(gk === "ironman" ? "Optimal quest guide/Ironman" : "Optimal quest guide")}" target="_blank" rel="noopener" class="small">Open the guide on the wiki ↗</a>
    <label class="small" title="Only show steps you can do right now: every quest and level requirement met"><input type="checkbox" id="can-start" ${S.canStart ? "checked" : ""}> Can start now</label>
    <label class="small" title="Only show steps the site can't detect, so you tick them yourself"><input type="checkbox" id="tick-only" ${S.tickOnly ? "checked" : ""}> ✋ Tick off yourself</label>
    <a href="#" id="phases-all" class="small">Expand all</a> · <a href="#" id="phases-none" class="small">Collapse all</a>
    <span class="muted small">Red = can't start yet · Yellow = ready · Green = done. Click a name for details.</span></div>
    <div class="toolbar small tags-legend">Tags: <span class="tag sync">synced</span> from WikiSync · <span class="tag auto">auto</span> worked out from your data · <span class="tag manual-done">ticked by you</span> · <span class="tag manual">✋ tick yourself</span> the site can't see it · <span class="tag qol">QoL</span> notable unlock · <span class="tag prog">started</span> quest in progress · <img src="${iconFile("Antique lamp.png")}" class="lamp-i" alt=""> XP lamp tip</div>`;
  html += questChecklist();
  const nextStep = ROUTE.steps.find(x => x.status !== "green" && x.kind !== "info");
  if (nextStep) html += `<div class="next-bar"><span class="nb-text"><span class="eyebrow">Next step · phase ${nextStep.phase}</span><b>${esc(stepTitle(nextStep))}</b></span><a href="#" class="btn gold nb-go" id="next-go">Go ↓</a></div>`;
  for (const p of phases.map(String)) {
    const st = byPhase[p]; const real = st.filter(s => s.kind !== "info"), done = real.filter(s => s.status === "green").length;
    const isOpen = S.phaseOpen?.[p] ?? (p === firstOpen), cur = p === firstOpen;
    html += `<div class="banner tier-banner phase-toggle ${cur ? "current" : ""} ${done === real.length ? "complete" : ""}" data-p="${p}"><span class="caret">${isOpen ? "▾" : "▸"}</span>
      <span class="tier-num">${p}</span><div class="tier-title"><div class="eyebrow">${cur ? "You are here · " : ""}Phase ${p}</div><h2>${esc((PHASES[p] || "").split(" · ")[1] || "")}</h2></div>
      <div class="xpbar"><div style="width:${(100 * done / Math.max(1, real.length)).toFixed(1)}%"></div><span>${done} / ${real.length}</span></div></div>`;
    if (!isOpen) continue;
    const tr = {};
    st.forEach(s => { if (s.status === "green" && s.kind !== "info") return;
      for (const t of s.train) { const e = tr[t.skill] = tr[t.skill] || { skill: t.skill, from: realLevel(t.skill), first: t.from, firstXp: t.fromXp, to: t.to, xp: 0, quest: 0 }; e.xp += t.xp; e.to = Math.max(e.to, t.to); } });
    st.forEach(s => { for (const [k, x] of Object.entries(s.questXp || {})) if (tr[k]) tr[k].quest += x; });
    const trl = Object.values(tr);
    if (trl.length) html += `<details class="panel card train-panel" open><summary><h3 style="display:inline">Train yourself this phase</h3> <span class="small muted">(${trl.length} skills; quest XP is already counted)</span></summary>
      <table><tr><th>Skill</th><th>Now → needed</th><th class="num">From quests</th><th class="num">You train</th><th>Start with (wiki guide)</th></tr>` +
      trl.map(t => { const h = trainHint({ skill: t.skill, fromXp: t.firstXp });
        return `<tr><td>${sIcon(t.skill)}${t.skill}</td><td>${t.from} → ${t.to}</td><td class="num good">${fmt(t.quest)} xp</td><td class="num">${fmt(t.xp)} xp</td><td><a href="#" class="train-link" data-skill="${t.skill}" data-to="${t.to}" data-from="${t.first}">${esc(h.method)}</a></td></tr>`; }).join("") + `</table></details>`;
    const doneSt = st.filter(x => x.status === "green"), todoSt = st.filter(x => x.status !== "green");
    const head = `<div class="row row-head"><span>✓</span><span>Step</span><span>Notes (while you're here)</span><span>Levels after</span></div>`;
    const needsTick = x => (x.kind === "act" && !DIARY_RE.test(x.row.label)) || (x.kind === "goal" && manualTodo(goalById(x.id)).length > 0);
    let todoShown = S.canStart ? todoSt.filter(x => x.status === "yellow" && !x.train.length && x.kind !== "info") : todoSt;
    if (S.tickOnly) todoShown = todoShown.filter(needsTick);
    const nTodo = todoSt.length;
    html += todoSt.length ? `<details class="panel quest-table todo-group" data-p="${p}" ${S.todoClosed?.[p] ? "" : "open"}><summary>To do in this phase (${nTodo})${S.canStart || S.tickOnly ? ` <span class="small muted">· showing ${todoShown.length}${S.canStart ? " you can start now" : ""}${S.tickOnly ? " to tick yourself" : ""}</span>` : ""}</summary>${head}${todoShown.slice(0, S.routeAll?.[p] ? 1e9 : STEPS_SHOWN).map(x => trainRows(x) + rowHtml(x)).join("") + (todoShown.length > STEPS_SHOWN && !S.routeAll?.[p] ? `<button class="btn ip-more" data-p="${p}">Show the other ${todoShown.length - STEPS_SHOWN} steps in this phase</button>` : "") || `<div class="row"><span></span><div class="span2 muted">Nothing here matches the filters above. Untick them to see every step.</div></div>`}</details>` : `<div class="panel card good">Everything in this phase is done.</div>`;
    if (doneSt.length) html += `<details class="panel quest-table done-group" data-p="${p}" ${S.doneOpen?.[p] ? "open" : ""}><summary>✔ Completed in this phase (${doneSt.length}) <span class="small muted">click to show</span></summary>${head}${doneSt.map(x => rowHtml(x)).join("")}</details>`;
  }
  $("#view").innerHTML = html;
  bindRoute();
  const hereRow = nextStep && $(`.row[data-key="${CSS.escape(stepKey(nextStep))}"]`); if (hereRow) hereRow.classList.add("ihere");
  $$(".ip-more").forEach(b => b.onclick = () => { S.routeAll = S.routeAll || {}; S.routeAll[b.dataset.p] = true; save(); renderRoute(); });
  const go = $("#next-go"); if (go) go.onclick = e => { e.preventDefault(); const ph = String(nextStep.phase);
    S.phaseOpen = S.phaseOpen || {}; S.phaseOpen[ph] = true; if (S.todoClosed) S.todoClosed[ph] = false; save(); renderRoute();
    setTimeout(() => $(".row.ihere")?.scrollIntoView({ block: "center" }), 50); };
}
const STEPS_SHOWN = 25; // open steps listed per phase before "show more"
const stepTitle = x => x.kind === "quest" ? x.name : x.kind === "act" ? x.row.label : "★ " + (goalById(x.id)?.title || "");
function trainRows(s) {
  if (s.status === "green" && s.kind !== "info") return "";
  return s.train.map(t => {
    const h = trainHint(t), done = realLevel(t.skill) >= t.to;
    return `<div class="row train-row ${done ? "status-green" : ""}"><span class="tr-icon">⚒</span>
      <div class="train-line"><span class="train-what">Train ${sIcon(t.skill)}<b>${t.skill}</b> ${done ? `${t.to} ✔` : `${Math.max(t.from, realLevel(t.skill))} → ${t.to}`}</span> <span class="muted">(~${fmt(t.xp)} xp${t.boostable ? ", boostable" : ""}${t.guide ? ", the guide's step" : ""}${t.why ? " " + esc(t.why) : ""})</span>
        ${done ? "" : `<a href="#" class="train-link" data-skill="${t.skill}" data-to="${t.to}" data-from="${t.from}">How to train →</a> <span class="small muted">${esc(h.method)}</span>`}</div>
      <div class="after">${sIcon(t.skill)}${t.to}</div></div>`;
  }).join("");
}
function notesHtml(t) {
  if (!t) return `<div class="rnotes"></div>`;
  const lampLine = String(t).split(/\n+/).find(l => /\blamps?\b/i.test(l) && /\buse\b/i.test(l));
  const lamp = lampLine ? `<div class="lamp-tip"><img src="${iconFile("Antique lamp.png")}" class="lamp-i" alt="">This quest rewards XP lamps: ${esc(lampLine.replace(/^[•*]\s*/, "").replace(/\.$/, ""))}.</div>` : "";
  if (lamp && String(t).trim() === lampLine.trim()) return `<div class="rnotes">${lamp}</div>`;
  let html = "", inList = false;
  for (const l of String(t).split(/\n+/).map(x => x.trim()).filter(Boolean)) {
    const li = /^[•*]/.test(l);
    if (li && !inList) { html += "<ul>"; inList = true; }
    if (!li && inList) { html += "</ul>"; inList = false; }
    html += li ? `<li>${esc(l.replace(/^[•*]\s*/, ""))}</li>` : `<p>${esc(l)}</p>`;
  }
  html += inList ? "</ul>" : "";
  return String(t).length > 320 ? `<div class="rnotes long">${lamp}<div class="nb">${html}</div><a href="#" class="notes-more">Show all notes ▾</a></div>` : `<div class="rnotes">${lamp}${html}</div>`;
}
function afterHtml(s) { return s.after.map(([k, l]) => `<span class="after-i" title="${k} will be ${l} after this step">${sIcon(k)}${k} ${l}</span>`).join(" "); }
function rowHtml(s) {
  const key = stepKey(s), open = S.openRows[key] ? "open" : "";
  const upTo = `<a href="#" class="mark-upto" data-i="${s.idx}" title="Tick every quest and step above this one, and this one">✔ Done everything up to here</a>`;
  if (s.kind === "info") return `<div class="row info-row status-${s.status}"><span class="tr-icon">${s.status === "green" ? "✔" : "ℹ"}</span><div class="span2">${esc(s.text.replace(/Combat Combat/, "Combat"))}${s.cbTarget ? ` <span class="tag ${combatLevel() >= s.cbTarget ? "sync" : "manual"}" title="Worked out from your levels">your combat: ${combatLevel()}</span>` : ""}</div><div class="after"></div></div>`;
  if (s.kind === "quest") {
    const q = D.quests.quests[s.name], r = s.row || {};
    const chips = questReqs(q).map(x => chipSkill(x.skill, x.level, realLevel(x.skill), x.boostable ? "boost" : "") + (x.boostable ? `<span class="small muted">boostable</span>` : "")).join("") +
      (q.qp_req ? `<span class="chip ${s.qpBefore >= q.qp_req ? "ok" : "need"}"><img src="${iconFile("Quest point icon.png")}">${q.qp_req} QP</span>` : "") +
      (q.combat_req ? `<span class="chip">${sIcon("Combat")}${q.combat_req} Combat</span>` : "");
    const xp = Object.entries(r.xp || q.xp || {}).map(([k, x]) => `${sIcon(k)}${fmt(x)} ${k}`).join(", ");
    const qol = (q.unlocks || []).filter(u => u.qol);
    return `<div class="row status-${s.status} ${open}" data-key="${esc(key)}">
      <input type="checkbox" class="qdone" data-q="${esc(s.name)}" ${s.status === "green" ? "checked" : ""} title="Mark done">
      <div><img src="${iconFile("Quest start icon.png")}" class="qstart-i" alt="" title="Quest"><span class="qname toggle">${esc(s.name.replace(/^Recipe for Disaster\//, "RFD: "))}</span><a class="qlink" href="${q.quick_guide}" target="_blank" rel="noopener">Guide ↗</a><a class="qlink" href="${q.wiki}" target="_blank" rel="noopener">Wiki ↗</a>${whyDone(s.name)}${s.started ? `<span class="tag prog">started</span>` : ""}${qol.length ? `<span class="tag qol" title="${esc(qol.map(u => u.text).join(" · "))}">QoL</span>` : ""} <span class="small muted">${esc(q.difficulty || "")}${q.type !== "quest" ? " · " + q.type : ""}${s.extra ? " · not in the guide" : ""}</span>
        <img class="icon" src="${iconFile("Quest point icon.png")}" style="width:14px;height:14px;margin-left:6px">${q.qp}
        <div class="chips">${chips}</div></div>
      ${notesHtml(r.note)}
      <div class="after">${afterHtml(s)}</div>
      <div class="details">${q.prereq_quests.length ? "Needs: " + q.prereq_quests.map(n => `<span class="${questDone(n) ? "good" : "warn"}">${esc(n)}</span>`).join(", ") + "<br>" : ""}
        ${q.partial_prereqs?.length ? "Started: " + q.partial_prereqs.map(esc).join(", ") + "<br>" : ""}
        ${q.other_reqs.length ? "Also: " + esc(q.other_reqs.join("; ")) + "<br>" : ""}
        ${xp ? `<b>XP in this guide:</b> ${xp}<br>` : ""}
        ${qol.length ? `<div class="unlocks"><b>Notable unlocks:</b> ${qol.map(u => `<span class="qol-text">★ ${esc(u.text)}</span>`).join(" · ")}</div>` : ""}
        <a href="#" class="mark-tree" data-q="${esc(s.name)}">Mark this and all its prerequisites done</a> · ${upTo}</div></div>`;
  }
  if (s.kind === "act") {
    const r = s.row;
    return `<div class="row status-${s.status} ${open}" data-key="${esc(key)}">
      <input type="checkbox" class="actdone" data-k="${esc(s.key)}" ${s.status === "green" ? "checked" : ""} title="Tick when done">
      <div><span class="qname toggle">${esc(r.label.replace(/\n/g, " · "))}</span>${r.page ? `<a class="qlink" href="${wurl(r.page)}" target="_blank" rel="noopener">Wiki ↗</a>` : ""}${activityWhy(r)}${s.status !== "green" && !DIARY_RE.test(r.label) ? `<span class="tag manual" title="The site can't see this; tick it when done">✋ tick yourself</span>` : ""}
        <span class="small muted">${esc(r.location || "")}</span></div>
      ${notesHtml(r.note)}
      <div class="after">${afterHtml(s)}</div>
      <div class="details">${Object.keys(r.xp || {}).length ? `<b>XP in this guide:</b> ${Object.entries(r.xp).map(([k, x]) => `${sIcon(k)}${fmt(x)} ${k}`).join(", ")}<br>` : ""}${upTo}</div></div>`;
  }
  const g = goalById(s.id);
  const reqs = (g.requires || []).map((r, i) => {
    const met = reqMet(g, r, i);
    let txt;
    if (r.type === "quest") txt = `Quest: ${wikiLink(r.name)}`;
    else if (r.type === "skill") txt = `${sIcon(r.skill)}${r.level} ${r.skill}`;
    else if (r.type === "all_quests") { const all = QUEST_LIST(); txt = `All quests (${all.filter(q => questDone(q.name)).length}/${all.length})`; }
    else if (r.type === "max_skills") txt = `99 in all ${SKILLS().length} skills (${SKILLS().filter(k => realLevel(k) >= 99).length} done)`;
    else txt = esc(r.text) + (r.wiki ? ` <a href="${r.wiki}" target="_blank" rel="noopener">wiki</a>` : "");
    const manual = isManualReq(r), k = r.type === "diary" ? `diary:${r.area}:${r.tier}` : `${g.id}:${i}`, inf = manual ? inferReq(g, r) : null, ticked = S.reqDone[k] != null;
    const badge = !manual ? "" : ticked ? `<span class="tag manual-done">ticked by you</span>` : inf ? `<span class="tag auto">auto · ${esc(inf)}</span>` : `<span class="tag manual" title="The site can't see this, so tick it yourself">✋ tick yourself</span>`;
    return `<div>${manual ? `<input type="checkbox" class="reqdone" data-k="${k}" ${met ? "checked" : ""}>` : met ? "✔" : "✘"} ${txt} ${badge}</div>`;
  }).join("");
  const todo = manualTodo(g).length;
  return `<div class="row status-${s.status} ${open} ${g.challenge ? "challenge" : ""}" data-key="${esc(key)}">
    <input type="checkbox" class="gdone" data-g="${g.id}" ${s.status === "green" ? "checked" : ""} title="Mark goal done">
    <div><span class="qname toggle cinzel">★ ${esc(g.title)}</span>${g.priority ? `<span class="tag prio">priority</span>` : ""}${g.qol ? `<span class="tag qol">QoL</span>` : ""}${g.challenge ? `<span class="tag combat">combat challenge</span>` : ""}${s.status !== "green" && todo ? `<span class="tag manual">✋ ${todo} to tick</span>` : ""}
      <div class="details">${reqs}${g.wiki ? `<a href="${g.wiki}" target="_blank" rel="noopener">Wiki</a>` : ""}</div></div>
    <div class="rnotes"></div><div class="after">${afterHtml(s)}</div></div>`;
}
function questChecklist() {
  const all = Object.values(D.quests.quests).filter(q => !q.removed && q.name !== "Recipe for Disaster").sort((a, b) => a.name.localeCompare(b.name));
  const done = all.filter(q => questDone(q.name)).length;
  const src = hasSync() ? `Filled in from WikiSync (${niceDate(S.imported.syncAt)}), boss kills and your ticks.` : `No WikiSync data for this account, so tick quests yourself (boss kills fill in some). <a href="https://oldschool.runescape.wiki/w/RuneScape:WikiSync" target="_blank" rel="noopener">WikiSync</a> ticks them for you.`;
  return `<details class="panel card" id="qchecklist" ${S.checklistOpen ? "open" : ""}><summary>Quest checklist (${done}/${all.length} done). ${src}</summary>
    <div class="toolbar" style="margin-top:8px"><input id="qsearch" placeholder="Search quests…" style="width:260px" value="${esc(S.qsearch || "")}"><span id="qmsg" class="small good"></span><span class="small muted">"＋prereqs" ticks the quest and everything it needs. Your ticks win over everything else.</span></div>
    <div id="qlist" style="max-height:340px;overflow:auto;columns:2 300px">${all.map(q => `<div class="qitem" data-n="${esc(q.name.toLowerCase())}"><span class="cbrow"><input type="checkbox" class="qdone" data-q="${esc(q.name)}" ${questDone(q.name) ? "checked" : ""}> ${esc(q.name)}</span> <a href="#" class="mark-tree small" data-q="${esc(q.name)}">＋prereqs</a></div>`).join("")}</div></details>`;
}
function markTree(name) {
  const out = []; questClosure(name, out, new Set());
  const newly = out.filter(n => !questDone(n));
  out.forEach(n => S.manualQuests[n] = true); S.checklistOpen = true; save(); refresh();
  toast(newly.length ? `Marked ${newly.length} quest${newly.length > 1 ? "s" : ""} done.` : `${name} and its prerequisites were already done.`);
}
function markUpTo(i) {
  const steps = (ROUTE || buildRoute()).steps; let n = 0;
  for (const s of steps) {
    if (s.idx > i) break;
    if (s.kind === "quest" && !questDone(s.name)) { S.manualQuests[s.name] = true; n++; }
    if (s.kind === "act" && !activityDone(s.row)) { S.actDone[s.key] = true; n++; }
  }
  save(); refresh(); toast(`Ticked ${n} step${n === 1 ? "" : "s"}.`);
}
function bindRoute() {
  $$(".phase-toggle").forEach(b => b.onclick = () => { const p = b.dataset.p; S.phaseOpen = S.phaseOpen || {}; S.phaseOpen[p] = !b.querySelector(".caret").textContent.includes("▾"); save(); renderRoute(); });
  const setAll = v => e => { e.preventDefault(); S.phaseOpen = { 1: v, 2: v, 3: v, 4: v }; save(); renderRoute(); };
  $("#phases-all").onclick = setAll(true); $("#phases-none").onclick = setAll(false);
  $("#guide-pick").onchange = e => { S.guideChoice = e.target.value; save(); renderRoute(); };
  $$(".toggle").forEach(t => t.onclick = () => { const r = t.closest(".row"); r.classList.toggle("open"); S.openRows[r.dataset.key] = r.classList.contains("open"); save(); });
  $$(".qdone").forEach(c => c.onchange = () => { S.manualQuests[c.dataset.q] = c.checked; save(); refresh(); });
  $$(".actdone").forEach(c => c.onchange = () => { S.actDone[c.dataset.k] = c.checked; save(); refresh(); });
  $$(".gdone").forEach(c => c.onchange = () => { S.goalsDone[c.dataset.g] = c.checked; save(); refresh(); });
  $$(".reqdone").forEach(c => c.onchange = () => { S.reqDone[c.dataset.k] = c.checked; save(); refresh(); });
  $$(".mark-tree").forEach(a => a.onclick = e => { e.preventDefault(); markTree(a.dataset.q); });
  $$(".mark-upto").forEach(a => a.onclick = e => { e.preventDefault(); if (confirm("Tick every quest and step up to and including this one?")) markUpTo(+a.dataset.i); });
  if ($("#tick-only")) $("#tick-only").onchange = e => { S.tickOnly = e.target.checked; save(); renderRoute(); };
  if ($("#can-start")) $("#can-start").onchange = e => { S.canStart = e.target.checked; save(); renderRoute(); };
  $$(".todo-group").forEach(d => d.ontoggle = () => { S.todoClosed = S.todoClosed || {}; S.todoClosed[d.dataset.p] = !d.open; save(); });
  $$(".done-group").forEach(d => d.ontoggle = () => { S.doneOpen = S.doneOpen || {}; S.doneOpen[d.dataset.p] = d.open; save(); });
  $$(".notes-more").forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); const n = a.parentElement.classList.toggle("full"); a.textContent = n ? "Show less ▴" : "Show all notes ▾"; });
  $$(".train-link").forEach(a => a.onclick = e => { e.preventDefault(); S.trainSkill = a.dataset.skill; S.trainTo = +a.dataset.to; S.trainFrom = a.dataset.from ? +a.dataset.from : null; save(); showTab("training"); });
  const qs = $("#qsearch");
  if (qs) { qs.oninput = () => { S.qsearch = qs.value; const t = qs.value.toLowerCase(); $$(".qitem").forEach(d => d.style.display = d.dataset.n.includes(t) ? "" : "none"); }; qs.oninput(); }
  const qc = $("#qchecklist"); if (qc) qc.ontoggle = () => { S.checklistOpen = qc.open; save(); };
}

function defaultTrainSkill() {
  const st = (ROUTE?.steps || []).find(x => x.status !== "green" && x.train?.length);
  if (st) { S.trainTo = S.trainTo || st.train[0].to; return st.train[0].skill; }
  return [...SKILLS()].sort((a, b) => (XP[a] || 0) - (XP[b] || 0))[0] || "Attack";
}
/* ---- Training: each skill's wiki training guide, step by step (same layout as Path to Max RS3) ---- */
const num = t => { if (t == null) return null; const m = String(t).replace(/−/g, "-").replace(/,/g, "").match(/-?\d+(\.\d+)?\s*[kmb]?/i); if (!m) return null;
  let v = parseFloat(m[0]); const u = m[0].slice(-1).toLowerCase(); if (u === "k") v *= 1e3; else if (u === "m") v *= 1e6; else if (u === "b") v *= 1e9; return v; };
const lvlRange = t => { const m = String(t || "").match(/(\d+)\s*(?:[–\-]\s*(\d+))?/); return m ? [+m[1], m[2] ? +m[2] : null] : [null, null]; };
// Which column of a guide table holds what (by its heading text).
function guideCols(head, rows = []) {
  const h = head.map(x => (x || "").toLowerCase()), find = f => h.findIndex(f);
  const lvl = find(x => /^levels?\b|level req|^lvl|^range$|^level$/.test(x)) >= 0 ? find(x => /^levels?\b|level req|^lvl|^range$|^level$/.test(x)) : find(x => /level/.test(x) && !/combat|construction|slayer/.test(x));
  const xph = find(x => /(xp|exp|experience).*(hour|\/h|hr)|(hour|hr).*(xp|exp)|^xp\/h|xp rate/.test(x) && !/gp|profit|cost|coin/.test(x));
  const each = find((x, i) => i !== xph && /^(base )?(xp|exp|experience)\b|xp (per|each)|experience (per|each)|xp\/(action|item|log|ore|gem|bar)/.test(x) && !/hour|\/h|hr|gp|profit|cost|total/.test(x));
  const gpxp = find(x => /(gp|profit|cost|coins).*\/\s*xp|gp\/xp|per xp/.test(x));
  const textCol = i => rows.length && rows.filter(r => r[i] && !/^[\d.,\s–\-−\/+%]+$/.test(r[i])).length >= rows.length / 2;
  const name = h.findIndex((x, i) => i !== lvl && i !== xph && i !== each && i !== gpxp && !/price|cost|profit|xp|exp|hour|volume|limit|time|image|icon|picture/.test(x) && (!rows.length || textCol(i)));
  return { lvl, xph, each, gpxp, name };
}
// The XP/hour a step's text states, e.g. "around 5,000 experience an hour" or "60k xp/h".
function statedRate(texts) {
  for (const t of texts) {
    const m = t.match(/([\d.,]+\s*[km]?)\s*(?:base\s*)?(?:experience|xp|exp)\s*(?:an|per|\/|each)\s*(?:hour|hr|h)\b/i) || t.match(/(?:experience|xp) rates? (?:of|around|up to|is)?\s*(?:about|around|roughly)?\s*([\d.,]+\s*[km]?)/i);
    if (m) { const v = num(m[1]); if (v && v >= 500) return v; }
  }
  return null;
}
function stepState(st, L) {
  if (st.from == null) return "info";
  if (st.to != null && L >= st.to) return "done";
  if (L >= st.from && (st.to == null || L < st.to)) return "here";
  return L < st.from ? "later" : "info";
}
function renderTraining() {
  ROUTE = ROUTE || buildRoute();
  const sk = S.trainSkill || defaultTrainSkill();
  const fromL = S.trainFrom ?? realLevel(sk);
  const fromXp = S.trainFrom ? xpFor(sk, S.trainFrom) : XP[sk];
  const to = Math.max(S.trainTo || Math.min(99, fromL + 5), fromL + 1);
  const T = null;
  const G = GUIDES[sk] || { guide: null, url: null, intro: [], cats: [] };
  const mult = 1, iron = isIron();
  const toXp = xpFor(sk, Math.min(to, 99));
  // Tabs: the guide's own sections, plus an AFK tab built from steps the guide itself calls AFK.
  const afkSteps = G.cats.flatMap(c => c.steps.filter(s => s.afk).map(s => ({ ...s, cat: c.name })));
  const tabs = G.cats.map((c, i) => ({ key: "c" + i, name: c.name, steps: c.steps }));
  tabs.push({ key: "afk", name: "AFK", steps: afkSteps, afk: true });
  const covers = t => t.steps.some(s => stepState(s, fromL) === "here");
  const want = S.trainTab?.[sk];
  const tab = tabs.find(t => t.key === want) || tabs.find(t => !t.afk && covers(t)) || tabs[0];

  const rowLvl = (c, r) => c.lvl >= 0 ? lvlRange(r[c.lvl]) : [null, null];
  const usableRow = (c, r) => { const [a] = rowLvl(c, r); return (a == null || a <= fromL) && ((c.each >= 0 && num(r[c.each])) || (c.xph >= 0 && num(r[c.xph]))); };
  const tableHtml = (tb, pick) => {
    const c = guideCols(tb.head, tb.rows);
    return `<div class="tscroll"><table class="gtable"><tr>${tb.head.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${tb.rows.map((r, i) => {
      const lv = rowLvl(c, r)[0], locked = lv != null && lv > fromL;
      return `<tr class="${i === pick ? "pick" : locked ? "locked" : ""}">${r.map((x, j) => `<td>${esc(x)}${i === pick && j === (c.name >= 0 ? c.name : 0) ? " ★" : ""}</td>`).join("")}</tr>`; }).join("")}</table></div>`;
  };
  // Pick the guide-table row to use at this level: the fastest XP/hour you can do, else the most XP each.
  // A summary table split into level ranges: the row for your level. Otherwise the fastest row you can do.
  const pickRow = tb => {
    const c = guideCols(tb.head, tb.rows);
    const band = tb.rows.findIndex(r => { const [a, b] = rowLvl(c, r); return a != null && b != null && a <= fromL && fromL < b; });
    if (band >= 0) return band;
    let best = -1, bv = -1;
    tb.rows.forEach((r, i) => { if (!usableRow(c, r)) return;
      const v = (c.xph >= 0 ? num(r[c.xph]) : null) ?? (c.each >= 0 ? num(r[c.each]) : null); if (v != null && v > bv) { bv = v; best = i; } });
    return best;
  };
  const worked = (st, quiet) => {
    const a = Math.max(fromXp, st.from ? xpFor(sk, st.from) : fromXp), b = Math.min(toXp, st.to ? xpFor(sk, Math.min(st.to, 99)) : toXp);
    const need = Math.max(0, Math.round(b - a)); if (!need) return "";
    const aL = lvlFor(sk, a), bL = lvlFor(sk, b);
    const rows = [];
    const tb = st.tables.find(t => { const c = guideCols(t.head, t.rows); return t.rows.some(r => usableRow(c, r)); });
    if (tb) {
      const c = guideCols(tb.head, tb.rows), pick = pickRow(tb);
      const usable = tb.rows.map((r, i) => ({ r, i })).filter(({ r }) => usableRow(c, r))
        .sort((x, y) => (x.i === pick ? -1 : y.i === pick ? 1 : 0) || ((num(y.r[c.xph]) || num(y.r[c.each]) || 0) - (num(x.r[c.xph]) || num(x.r[c.each]) || 0))).slice(0, 3);
      for (const { r, i } of usable) {
        const each = c.each >= 0 ? num(r[c.each]) : null, xph = c.xph >= 0 ? num(r[c.xph]) : null, gx = c.gpxp >= 0 ? num(r[c.gpxp]) : null;
        const costCol = c.gpxp >= 0 && /cost/i.test(tb.head[c.gpxp]) && !/profit/i.test(tb.head[c.gpxp]);
        const n = each ? Math.ceil(need / (each * mult)) : null, h = xph ? need / (xph * mult) : null, money = gx != null ? Math.round(need * (costCol ? -Math.abs(gx) : gx)) : null;
        rows.push(`<tr class="${i === pick ? "pick" : ""}"><td><b>${esc(r[c.name >= 0 ? c.name : 0])}</b>${i === pick ? " ★" : ""}</td>
          <td class="num">${n != null ? fmt(n) + `<div class="sum">${fmt(need)} ÷ ${each}${mult > 1 ? " × " + mult.toFixed(2) : ""}</div>` : "–"}</td>
          <td class="num">${h != null ? hrs(h) + `<div class="sum">÷ ${fmt(xph)}/hour${mult > 1 ? " × " + mult.toFixed(2) : ""}</div>` : `<span class="sum">the guide gives no rate</span>`}</td>
          <td class="num">${money != null ? `${money < 0 ? "costs " + gp(-money) : "earns " + gp(money)}<div class="sum">${fmt(need)} × ${gx} gp/xp</div>` : "–"}</td></tr>`);
      }
      if (rows.length) return `<div class="lbl calc">Worked out for you (${aL} → ${bL})</div><div class="calcbox"><div class="tscroll"><table><tr><th>${esc(tb.head[c.name >= 0 ? c.name : 0] || "Method")}</th><th class="num">How many</th><th class="num">Time at the guide's rate</th><th class="num">${iron ? "GE value (reference)" : "Cost / profit"}</th></tr>${rows.join("")}</table></div>
        <div class="sum">${fmt(need)} XP needed in this step. ${mult > 1 ? `Includes your ticked boosts (+${Math.round((mult - 1) * 100)}%). ` : ""}Prices are the wiki's GE prices when the guide was read${iron ? " (for reference: ironmen can't use the GE)" : ""}.</div></div>`;
    }
    if (quiet) return "";
    let rate = statedRate(st.text), from = "the guide's stated";
    if (!rate) { // a summary table elsewhere in this section, split by level, may give the rate for this level
      for (const t of tab.steps.flatMap(x => x.tables)) { const c = guideCols(t.head, t.rows); if (c.xph < 0) continue;
        const r = t.rows.find(r => { const [a, b] = rowLvl(c, r); return a != null && b != null && a <= aL && aL < b; });
        if (r && num(r[c.xph])) { rate = num(r[c.xph]); from = "the summary table's rate of"; break; } }
    }
    return `<div class="lbl calc">Worked out for you (${aL} → ${bL})</div><div class="calcbox">${fmt(need)} XP needed in this step. ${rate ? `At ${from} ${fmt(rate)} XP/hour${mult > 1 ? ` (× ${mult.toFixed(2)} boosts)` : ""}: <b>${hrs(need / (rate * mult))}</b>.` : "The guide gives no XP rate here, so no time estimate."}</div>`;
  };
  const stepHtml = st => {
    const state = stepState(st, fromL), open = state === "here" || !tab.steps.some(x => x.from != null) && st === tab.steps[0];
    const tag = { done: `<span class="tag t-done">done</span>`, here: `<span class="tag t-here">you are here · ${fromL}</span>`, later: `<span class="tag t-later">from ${st.from}</span>`, info: "" }[state];
    const pick = st.tables.map(t => pickRow(t));
    return `<details class="gstep ${state}" ${open ? "open" : ""}><summary><span class="gtitle">${esc(st.title)}</span>${tag}${st.afk ? `<span class="tag">AFK</span>` : ""}${st.cat ? `<span class="small muted">${esc(st.cat)}</span>` : ""}<a class="wl small" href="${G.url}#${encodeURIComponent(st.anchor || "")}" target="_blank" rel="noopener">Wiki section ↗</a></summary>
      <div class="gbody">${st.text.length ? `<div class="lbl">The guide says</div><div class="quote">${st.text.map(t => `<p>${esc(t)}</p>`).join("")}</div>` : ""}
      ${st.tables.map((t, i) => `<div class="lbl">The guide's table${state === "here" || state === "info" ? " (faded rows need a higher level; ★ = what you'd use now)" : ""}</div>${tableHtml(t, state === "done" || state === "later" ? -1 : pick[i])}`).join("")}
      ${state === "here" || state === "later" && st.from < to ? worked(st) : state === "info" ? worked(st, true) : ""}</div></details>`;
  };
  const ladder = tab.steps.length ? tab.steps.map(stepHtml).join("")
    : `<p class="small">${tab.afk ? `The wiki's ${esc(G.guide || sk + " training")} guide doesn't call any of its methods AFK. The Dashboard's AFK list shows other skills' AFK methods.` : "This section of the guide has no steps."}</p>`;
  $("#view").innerHTML = `${ironNote()}<div class="panel card"><div class="toolbar">
      <label>Skill <select id="tsk">${SKILLS().map(s => `<option ${s === sk ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      <label>From <input id="tfrom" type="number" min="1" max="98" value="${fromL}" style="width:64px"></label>
      <label>To <input id="tto" type="number" min="2" max="99" value="${to}" style="width:64px"></label>
      <span class="gsrc small">Source: <a href="${G.url || T?.guide_url}" target="_blank" rel="noopener">${esc(G.guide || T?.guide || "wiki guide")} ↗</a> · read from the wiki ${niceDate(D.meta?.built_at || "")}</span></div>
      ${G.intro?.length ? `<div class="quote small">${esc(G.intro[0])}</div>` : ""}
      <div class="gtabs">${tabs.map(t => `<button class="gtab ${t === tab ? "on" : ""}" data-k="${t.key}">${esc(t.name)}${t.afk ? ` (${afkSteps.length})` : covers(t) ? " •" : ""}</button>`).join("")}</div>
      <div class="small muted">These tabs are the guide's own sections (• marks the ones with a step for your level). Text and tables come straight from the wiki; <span class="calc-word">blue boxes</span> are worked out for your account.</div></div>
    <div class="gladder">${ladder}</div>
    <div class="panel card">${questXpPanel(sk, fromL, to)}</div>
    ${milestonePanel(sk)}`;
  $$(".gtab").forEach(b => b.onclick = () => { S.trainTab = S.trainTab || {}; S.trainTab[sk] = b.dataset.k; save(); renderTraining(); });
  $$(".ms-target").forEach(b => b.onclick = () => { S.trainTo = +b.dataset.l; save(); renderTraining(); });
  $("#tsk").onchange = e => { S.trainSkill = e.target.value; S.trainFrom = null; S.trainTo = Math.min(99, realLevel(e.target.value) + 5); save(); renderTraining(); };
  $("#tfrom").onchange = e => { S.trainFrom = +e.target.value === realLevel(sk) ? null : +e.target.value; save(); renderTraining(); };
  $("#tto").onchange = e => { S.trainTo = +e.target.value; save(); renderTraining(); };

}
/* Next milestones: the levels in this skill that unlock something on the route (quest requirements,
   goals and Adventure Guide steps), what each one unlocks, and how to get there. */
function milestonePanel(sk) {
  const L = realLevel(sk), by = {};
  const add = (lvl, html) => { if (lvl > L && lvl <= 99) (by[lvl] = by[lvl] || []).push(html); };
  for (const q of Object.values(D.quests.quests)) {
    if (q.removed || questDone(q.name)) continue;
    for (const r of questReqs(q)) if (r.skill === sk) add(r.level, `📜 Quest: <a href="${q.wiki}" target="_blank">${esc(q.name)}</a>${r.boostable ? ' <span class="small muted">(boostable)</span>' : ""}`);
  }
  for (const g of allGoals()) {
    if (goalMet(g)) continue;
    for (const r of goalSkillReqs(g)) if (r.skill === sk) add(r.level, `★ ${esc(g.title)}`);
  }
  const lvls = Object.keys(by).map(Number).sort((a, b) => a - b).slice(0, 6);
  // quests you can do right now that give XP in this skill
  const xpQuests = Object.values(D.quests.quests).filter(q => !q.removed && !questDone(q.name) &&
      (q.xp?.[sk] || 0) > 0 &&
      questReqs(q).every(r => realLevel(r.skill) >= r.level) && (q.prereq_quests || []).every(n => !D.quests.quests[n] || questDone(n)))
    .map(q => ({ q, xp: q.xp[sk] })).sort((a, b) => b.xp - a.xp).slice(0, 6);
  const rows = lvls.map(l => {
    const need = Math.max(0, xpFor(sk, l) - XP[sk]), h = trainHint({ skill: sk, fromXp: XP[sk] });
    return `<div class="ms"><div class="ms-head"><b>Level ${l}</b> <span class="small muted">${fmt(need)} xp to go</span>
        <button class="btn small ms-target" data-l="${l}">Plan to ${l}</button></div>
      <div class="small">${by[l].slice(0, 6).join("<br>")}${by[l].length > 6 ? `<br><span class="muted">…and ${by[l].length - 6} more</span>` : ""}</div>
      <div class="small train">How: ${esc(h.method)}</div></div>`;
  }).join("");
  return `<div class="panel card milestones"><h3>${sIcon(sk)}Next ${sk} milestones</h3>
    <div class="small muted">Levels that unlock a quest or goal you haven't done yet. You're ${L}.</div>
    ${rows || `<div class="small">Nothing left on your route needs more ${sk}.</div>`}
    ${xpQuests.length ? `<div class="small" style="margin-top:8px"><b>Quests you can do now that give ${sk} XP:</b><br>${xpQuests.map(x => `<a href="${x.q.wiki}" target="_blank">${esc(x.q.name)}</a> (${fmt(x.xp)} xp)`).join(" · ")}</div>` : ""}</div>`;
}
/* Quests on the route (progression-guide order) that give XP or reward lamps in this skill. */
function routeQuestXp(sk) {
  ROUTE = ROUTE || buildRoute();
  const out = [];
  for (const st of ROUTE.steps) {
    if (st.status === "green") continue;
    if (st.kind !== "quest" && st.kind !== "act") continue;
    const q = st.kind === "quest" ? D.quests.quests[st.name] : { name: st.row.label, wiki: st.row.page ? wurl(st.row.page) : "#" };
    const fixed = st.questXp?.[sk] || 0, lamp = 0;
    if (fixed + lamp > 0) out.push({ st, q, fixed, lamp });
  }
  return out;
}
function questXpPanel(sk, fromL, to) {
  const list = routeQuestXp(sk); if (!list.length) return "";
  const tot = list.reduce((t, x) => t + x.fixed + x.lamp, 0), shown = list.slice(0, 10);
  return `<div class="qxp"><b>📜 Quests and steps that give ${sk} XP, in Optimal quest guide order</b> <span class="small muted">(${fmt(tot)} xp in all${list.length > shown.length ? `, first ${shown.length} of ${list.length} shown` : ""}). Do these before training by hand.</span>
    <ol class="small">${shown.map(x => `<li><a href="${x.q.wiki}" target="_blank">${esc(x.q.name)}</a> <span class="muted">· phase ${x.st.phase}</span> · ${x.fixed ? `${fmt(x.fixed)} xp` : ""}${x.fixed && x.lamp ? " + " : ""}${x.lamp ? `💡 lamp ${fmt(x.lamp)} xp` : ""}${x.st.status === "red" ? ` <span class="muted">(needs other steps first)</span>` : ""}</li>`).join("")}</ol></div>`;
}
function ironNote() {
  return isIron() ? `<div class="panel card iron-note">${accountBadge()}<span><b>${ACCOUNT_TYPES[accountType()][0]}:</b> you can't use the Grand Exchange, so treat the guide's "buy" amounts as supplies to gather yourself. GE values are shown for reference only.</span></div>` : "";
}

/* ---- Max cape ---- */
function maxPct() { let have = 0; for (const k of SKILLS()) have += Math.min(xpFor(k, 99), XP[k] || 0); return 100 * have / (SKILLS().length * xpFor("Attack", 99)); }
function renderMax() {
  const route = ROUTE || buildRoute();
  const soon = new Set(route.steps.filter(s => s.status !== "green").slice(0, 60).flatMap(s => s.train.map(t => t.skill)));
  const rows = SKILLS().map(s => { const x = XP[s], need = Math.max(0, xpFor(s, 99) - x); return { s, x, need, pct: Math.min(100, 100 * x / xpFor(s, 99)) }; });
  const tot = rows.reduce((a, r) => a + r.need, 0);
  const suggest = rows.filter(r => r.need).sort((a, b) => (soon.has(b.s) - soon.has(a.s)) || (a.x - b.x)).slice(0, 6);
  const qs = QUEST_LIST(), qd = qs.filter(q => questDone(q.name)).length;
  const areas = DIARY_AREAS, dd = areas.filter(a => diaryDone(a, "Elite")).length;
  $("#view").innerHTML = `${ironNote()}<div class="banner"><img src="${iconFile("Max cape.png")}" style="height:34px" alt=""><h2>Max cape</h2><div class="xpbar"><div style="width:${maxPct().toFixed(1)}%"></div><span>${fmt(tot)} xp to go</span></div></div>
    <div class="grid2"><div class="panel card"><h3>Totals</h3><p>XP left to 99 in every skill: <b>${fmt(tot)}</b><br>Skills at 99: <b>${rows.filter(r => !r.need).length} / ${rows.length}</b><br>Total level: <b>${totalLevel()} / ${99 * rows.length}</b></p>
      <div class="small muted">The max cape needs 99 in all ${rows.length} skills, Sailing included. For methods, open a skill: the Training page follows that skill's wiki guide.</div></div>
      <div class="panel card"><h3>Work on next</h3><div class="small muted">Skills your next route steps need come first, then your lowest.</div>${suggest.map(r => `<div>${sIcon(r.s)}<a href="#" class="go-train" data-s="${r.s}">${r.s}</a> ${realLevel(r.s)} ${soon.has(r.s) ? `<span class="tag prio">needed on the route</span>` : ""}</div>`).join("")}</div></div>
    ${mfold("capes", "Quest and diary capes", `${qd} / ${qs.length} quests · ${dd} / ${areas.length} elite diaries`, `<div class="grid2 cards">${questCapeCard()}
      ${diaryCapeCard()}</div>`)}
    ${mfold("dbars", "Diary progress", diarySum(), diaryBars())}
    ${mfold("skilltable", "Every skill", `${rows.filter(r => !r.need).length} / ${rows.length} at 99`, `<div class="panel card"><table class="max-table"><tr><th>Skill</th><th class="num">Level</th><th class="num">XP</th><th class="num">XP to 99</th><th>Progress</th><th></th></tr>
    ${rows.map(r => `<tr><td>${sIcon(r.s)}<a href="#" class="go-train" data-s="${r.s}">${r.s}</a></td><td class="num">${realLevel(r.s)}</td><td class="num">${fmt(r.x)}</td><td class="num">${fmt(r.need)}</td>
      <td style="min-width:140px"><div class="xpbar"><div style="width:${r.pct.toFixed(1)}%"></div><span>${r.pct.toFixed(1)}%</span></div></td><td class="small">${r.need ? `<a href="#" class="go-train" data-s="${r.s}">Training guide →</a>` : "✔ 99"}</td></tr>`).join("")}</table></div>`)}`;
  $$(".go-train").forEach(a => a.onclick = e => { e.preventDefault(); S.trainSkill = a.dataset.s; S.trainFrom = null; S.trainTo = 99; save(); showTab("training"); });
}

/* ---- Combat & bosses ---- */
const price = n => D.prices[n]?.price;
function ownedTag(name, short) { const o = owned(name); if (!o) return ""; const w = [...o.where].join(", ");
  return ` <span class="tag ok owned" title="You have ${fmt(o.qty)} (${esc(w)})">✓${short ? "" : " owned"}</span>`; }
function renderCombat() {
  const style = STYLE_SKILLS[S.mainStyle] ? S.mainStyle : "Melee";
  const lvl = Math.min(...STYLE_SKILLS[style].map(realLevel));
  const tiers = D.combat.gear[style] || [];
  const cur = [...tiers].reverse().find(t => t.level <= lvl), nxt = tiers.find(t => t.level > lvl);
  const list = t => t ? [...t.weapons, ...t.armour].map(it => `<div>${itemIcon(it)}${wikiLink(it)}${ownedTag(it)} <span class="small muted">${price(it) ? gp(price(it)) : D.prices[it] && !D.prices[it].tradeable ? "not on the GE" : ""}</span></div>`).join("") : "<i>None</i>";
  const acts = S.imported?.activities || {};
  const bosses = Object.entries(acts).filter(([k]) => !/^(Clue|League|Deadman|Bounty|LMS|PvP|Soul Wars|Colosseum Glory|Grid|Collections|Rifts)/.test(k)).sort((a, b) => b[1] - a[1]);
  const clues = Object.entries(acts).filter(([k]) => /^Clue/.test(k));
  $("#view").innerHTML = `<div class="toolbar"><label>Main combat style <select id="main-style">${Object.keys(STYLE_SKILLS).map(k => `<option ${k === style ? "selected" : ""}>${k}</option>`).join("")}</select></label><span>${STYLE_SKILLS[style].join(" & ")} level used: <b>${lvl}</b></span></div>
    <div class="panel card">${COMBAT_SKILLS.map(s => `<span class="chip ok">${sIcon(s)}${realLevel(s)} ${s}</span>`).join(" ")}</div>
    ${nxt ? `<div class="grid2 cards"><div class="panel card"><h3>Your gear tier now (level ${cur?.level ?? "–"})</h3>${list(cur)}</div>
      <div class="panel card"><h3>Next upgrade at level ${nxt.level}</h3>${list(nxt)}</div></div>`
      : `<div class="panel card"><h3>Your gear tier now (level ${cur?.level ?? "–"}) <span class="small muted">· the top of this ladder</span></h3><div class="gear-cols">${list(cur)}</div></div>`}
    ${(() => { const c = caStats(); return mfold("ca", "Combat Achievements", c ? `${fmt(c.pts)} points · ${c.cur || "no tier"}` : "needs WikiSync", caPanel()); })()}
    ${mfold("ladder", `Gear ladder for ${style}`, `${tiers.length} tiers · you're at ${cur?.level ?? "–"}`, `<div class="section-title">Gear ladder for ${style}</div>
    <div class="small muted">A common upgrade path by ${STYLE_SKILLS[style].join(" & ")} level. This is this site's list, not a wiki guide; every item links to its wiki page for exact requirements (many also need Defence, quests or a boss drop). Prices are the OSRS Wiki's live GE prices${isIron() ? ", for reference only on an ironman" : ""}.</div>
    <div class="panel card"><table class="ladder"><tr><th>Level</th><th>Weapon</th><th>Armour and extras</th><th class="num">Tradeable pieces</th></tr>${tiers.map(t => {
      const cost = [...t.weapons, ...t.armour].reduce((x, i) => x + (price(i) || 0), 0), here = t === cur;
      return `<tr class="${here ? "you-here" : t.level <= lvl ? "past" : ""}"><td><b>${t.level}</b>${here ? ` <span class="tag ok">you</span>` : t === nxt ? ` <span class="tag prio">next</span>` : ""}</td><td>${t.weapons.map(i => itemIcon(i) + wikiLink(i) + ownedTag(i)).join("<br>")}</td><td class="small">${t.armour.map(i => wikiLink(i) + ownedTag(i, true)).join(", ")}</td><td class="num">${cost ? gp(cost) : "–"}</td></tr>`;
    }).join("")}</table></div>`)}
    ${(() => {
      const tiles = [...clues.map(([k, v]) => [fmt(v), k.replace(/^Clue Scrolls \((.*)\)$/, "$1 clues").replace("all clues", "clues (all)")]),
        ...(S.imported?.ca != null ? [[fmt(S.imported.ca), "combat achievements"]] : []), ...(acts["Collections Logged"] ? [[fmt(acts["Collections Logged"]), "collection log slots"]] : [])];
      const bossTable = list => `<table class="kc-table"><tr><th>Boss</th><th class="num">Kills</th></tr>${list.map(([k, v]) => `<tr><td>${wikiLink(k.replace(/^Barrows Chests$/, "Barrows"), k)}${D.goals.kc_proves_quest[k] ? ` <span class="small muted">→ ${esc(D.goals.kc_proves_quest[k])}</span>` : ""}</td><td class="num">${fmt(v)}</td></tr>`).join("")}</table>`;
      const half = Math.ceil(bosses.length / 2);
      return mfold("kills", "Boss kills and clues", `${bosses.length} bosses ranked · ${fmt(acts["Clue Scrolls (all)"] || 0)} clues`, `<div class="section-title">Your boss kills and clues (OSRS hiscores)</div>
    <div class="small muted">Kill counts only show on the hiscores once you have enough kills to be ranked. Some of them prove quests are done (for example Vorkath means Dragon Slayer II).</div>
    ${tiles.length ? `<div class="sstats tiles-row" style="--n:${Math.min(tiles.length, 8)}">${tiles.map(([v, l]) => `<div class="sstat"><b>${v}</b><span>${esc(l)}</span></div>`).join("")}</div>` : ""}
    <div class="panel card">${bosses.length ? `<div class="kc-cols">${bossTable(bosses.slice(0, half))}${bosses.length > 1 ? bossTable(bosses.slice(half)) : ""}</div>` : "<p class='small'>No ranked boss kills yet.</p>"}</div>`); })()}`;
}

/* ---- Goals & diaries ---- */
const DIARY_AREAS = ["Ardougne", "Desert", "Falador", "Fremennik", "Kandarin", "Karamja", "Kourend & Kebos", "Lumbridge & Draynor", "Morytania", "Varrock", "Western Provinces", "Wilderness"];
const TIERS = ["Easy", "Medium", "Hard", "Elite"];
function diaryTaskDone(a, t, i) {
  const k = `dtask:${a}:${t}:${i}`; if (S.reqDone[k] != null) return S.reqDone[k];
  if (diaryDone(a, t)) return true;
  const tk = S.imported?.diaries?.[a]?.[t]?.tasks; return tk ? !!tk[i] : false;
}
// Diary progress as bars: one row per area, one segment per tier (sized by its task count, filled by tasks done)
// A stacked bar: parts = [[label, count, class], ...]
function tline(t, d, n) { return `<div class="tier-line"><span class="tl-name">${t}</span><div class="sbar">${d ? `<div class="sb-done" style="flex:${d}"></div>` : ""}${n - d ? `<div style="flex:${n - d}"></div>` : ""}</div><span class="tl-n">${d}/${n}</span></div>`; }
function stackBar(parts, total) {
  return `<div class="sbar">${parts.filter(p => p[1] > 0).map(([l, n, c]) => `<div class="sb-${c}" style="flex:${n}" title="${esc(l)}: ${n}">${n / total > 0.06 ? n : ""}</div>`).join("")}</div>
    <div class="sb-legend">${parts.map(([l, n, c]) => `<span><i class="sb-${c}"></i>${esc(l)} <b>${n}</b></span>`).join("")}</div>`;
}
function questEligibility() {
  const out = { done: [], ready: [], levels: [], quests: [] };
  for (const q of QUEST_LIST()) {
    if (questDone(q.name)) { out.done.push(q); continue; }
    const qOk = q.prereq_quests.every(questDone) && (!q.qp_req || qpNow() >= q.qp_req);
    const lOk = questReqs(q).every(r => realLevel(r.skill) >= r.level) && (!q.combat_req || combatLevel() >= q.combat_req);
    (qOk && lOk ? out.ready : !qOk ? out.quests : out.levels).push(q);
  }
  return out;
}
function questCapeCard() {
  const e = questEligibility(), n = QUEST_LIST().length;
  const gaps = {}; for (const q of e.levels) for (const r of questReqs(q)) if (realLevel(r.skill) < r.level) gaps[r.skill] = Math.max(gaps[r.skill] || 0, r.level);
  const gl = Object.entries(gaps).sort((a, b) => (b[1] - realLevel(b[0])) - (a[1] - realLevel(a[0])));
  return `<div class="panel card"><h3><img src="${iconFile("Quest point cape.png")}" class="icon" alt="">Quest point cape</h3>
    <p>${e.done.length} / ${n} quests · ${qpNow()} quest points · <b>${Math.round(100 * e.done.length / n)}%</b></p>
    ${tline("Done", e.done.length, n)}${tline("Can start now", e.ready.length, n - e.done.length)}${tline("Need levels", e.levels.length, n - e.done.length)}${tline("Need other quests", e.quests.length, n - e.done.length)}
    ${e.ready.length ? `<details class="small" open><summary><b>You can start ${e.ready.length} now</b></summary>${e.ready.map(q => `<a href="${q.wiki}" target="_blank" rel="noopener">${esc(q.name)}</a>`).join(" · ")}</details>` : ""}
    ${gl.length ? `<details class="small"><summary><b>Levels that unlock ${e.levels.length} more</b></summary>${gl.map(([k, l]) => chipSkill(k, l, realLevel(k))).join(" ")}</details>` : ""}</div>`;
}
function diaryCapeCard() {
  const tiers = TIERS.map(t => {
    let done = 0, now = 0, blk = 0;
    for (const a of DIARY_AREAS) {
      if (diaryDone(a, t)) { done++; continue; }
      const ts = (D.diaries?.[a]?.tiers[t]?.tasks || []).map((x, i) => ({ ...x, i })).filter(x => !diaryTaskDone(a, t, x.i));
      const ok = ts.every(x => x.skills.every(r => realLevel(r.skill) >= r.level) && x.quests.every(q => questDone(q.name) || (q.started && questStarted(q.name))));
      if (ok && D.diaries) now++; else blk++;
    }
    return { t, done, now, blk };
  });
  const finishable = [];
  for (const t of TIERS) for (const a of DIARY_AREAS) if (!diaryDone(a, t) && TIERS.slice(0, TIERS.indexOf(t)).every(x => true)) {
    const ts = (D.diaries?.[a]?.tiers[t]?.tasks || []).map((x, i) => ({ ...x, i })).filter(x => !diaryTaskDone(a, t, x.i));
    if (D.diaries && ts.every(x => x.skills.every(r => realLevel(r.skill) >= r.level) && x.quests.every(q => questDone(q.name) || (q.started && questStarted(q.name))))) finishable.push(`${a} ${t} <span class="muted">(${ts.length} left)</span>`);
  }
  const dd = DIARY_AREAS.filter(a => diaryDone(a, "Elite")).length;
  return `<div class="panel card"><h3><img src="${iconFile("Achievement diary cape.png")}" class="icon" alt="">Achievement diary cape</h3>
    <p>${dd} / 12 elite diaries${S.imported?.diaries ? "" : ` <span class="small muted">(tick them on Goals &amp; diaries, or use WikiSync)</span>`}</p>
    ${tiers.map(x => `<div class="tier-line"><span class="tl-name">${x.t}</span>${stackBar([["Done", x.done, "done"], ["Can finish now", x.now, "ready"], ["Need levels or quests", x.blk, "lvl"]], 12).split('<div class="sb-legend">')[0]}<span class="tl-n">${x.done}/12</span></div>`).join("")}
    <div class="sb-legend"><span><i class="sb-done"></i>Done</span><span><i class="sb-ready"></i>Every task left is within your levels</span><span><i class="sb-lvl"></i>Needs levels or quests</span></div>
    ${finishable.length ? `<details class="small" open><summary><b>Diaries you can finish now (${finishable.length})</b></summary>${finishable.join(" · ")}<div class="muted">Your levels and quests cover every task left; some tasks still need items or kills.</div></details>` : `<div class="small muted">No diary tier is fully within your levels yet. The Goals &amp; diaries tab shows what each one needs.</div>`}</div>`;
}
function diaryBars() {
  if (!D.diaries) return "";
  const tot = Object.fromEntries(TIERS.map(t => [t, [0, 0]])); let all = 0, allDone = 0;
  const rows = DIARY_AREAS.filter(a => D.diaries[a]).map(a => {
    const segs = TIERS.map(t => { const n = (D.diaries[a].tiers[t]?.tasks || []).length; let d = 0; for (let i = 0; i < n; i++) if (diaryTaskDone(a, t, i)) d++; tot[t][0] += d; tot[t][1] += n; return { t, n, d }; });
    const n = segs.reduce((x, y) => x + y.n, 0), d = segs.reduce((x, y) => x + y.d, 0); all += n; allDone += d;
    return `<div class="dbar-row"><span class="dbar-name">${esc(a)}</span><div class="dbar">${segs.map(g => `<div class="dseg dseg-${g.t.toLowerCase()} ${g.d === g.n ? "full" : ""}" style="flex:1" title="${g.t}: ${g.d} / ${g.n} tasks${g.d === g.n ? " (complete)" : ""}"><div style="width:${(100 * g.d / Math.max(1, g.n)).toFixed(0)}%"></div><span>${g.t === "Elite" ? "Elite" : g.t[0]}${g.d === g.n ? " ✔" : ` ${g.d}/${g.n}`}</span></div>`).join("")}</div><span class="dbar-pct">${Math.round(100 * d / n)}%</span></div>`;
  }).join("");
  return `<div class="panel card"><h3><img src="${iconFile("Achievement diary cape.png")}" class="icon" alt="">Achievement diary progress <span class="small muted">${allDone} / ${all} tasks · ${Math.round(100 * allDone / all)}%</span></h3>
    <div class="dtot">${TIERS.map(t => `<span class="chip ${tot[t][0] === tot[t][1] ? "ok" : ""}"><b>${t}</b> ${tot[t][0]} / ${tot[t][1]} tasks · ${DIARY_AREAS.filter(a => diaryDone(a, t)).length} / 12 areas</span>`).join(" ")}</div>
    ${rows}<div class="small muted" style="margin-top:4px">E / M / H = Easy, Medium, Hard. The cape needs all 12 Elites, which is a late-game goal; Easy and Medium diaries give the most useful early unlocks.${S.imported?.diaries ? "" : " No WikiSync data, so this counts the tasks you've ticked on Goals &amp; diaries."}</div></div>`;
}
function diaryChecklist() {
  if (!D.diaries) return "";
  const sync = !!S.imported?.diaries;
  S.diaryOpen = S.diaryOpen || {};
  const taskLi = (a, t, x, i) => { const d = diaryTaskDone(a, t, i);
    return `<li class="${d ? "dt-done" : ""}"><span class="cbrow"><input type="checkbox" class="dtask" data-k="dtask:${a}:${t}:${i}" ${d ? "checked" : ""}> ${esc(x.task)}</span>
      ${d ? "" : x.skills.map(r => chipSkill(r.skill, r.level, realLevel(r.skill), r.boostable ? "boost" : "")).join("") + x.quests.map(q => `<span class="chip ${questDone(q.name) || (q.started && questStarted(q.name)) ? "ok" : "need"}"><img src="${iconFile("Quest point icon.png")}">${q.started ? "Started: " : ""}${esc(q.name)}</span>`).join("")}</li>`; };
  const areas = DIARY_AREAS.filter(a => D.diaries[a]).map(a => {
    const tiers = TIERS.map(t => { const ts = D.diaries[a].tiers[t]?.tasks || []; const dn = ts.filter((x, i) => diaryTaskDone(a, t, i)).length; return { t, ts, dn }; });
    const summary = tiers.map(({ t, ts, dn }) => `<span class="dsum ${dn === ts.length ? "good" : dn ? "" : "muted"}">${t} ${dn === ts.length ? "✔" : `${dn}/${ts.length}`}</span>`).join(" ");
    const body = tiers.map(({ t, ts, dn }) => {
      const left = ts.map((x, i) => [x, i]).filter(([x, i]) => !diaryTaskDone(a, t, i)), done = ts.map((x, i) => [x, i]).filter(([x, i]) => diaryTaskDone(a, t, i));
      const rw = D.diaries[a].tiers[t]?.rewards || [];
      return `<div class="dtier"><h4>${t} <span class="small muted">${dn} / ${ts.length} done${rw[0] ? ` · reward: ${esc(rw[0])}` : ""}</span></h4>
        ${left.length ? `<ul class="diary-tasks">${left.map(([x, i]) => taskLi(a, t, x, i)).join("")}</ul>` : `<div class="small good">✔ Tier complete</div>`}
        ${done.length && left.length ? `<details class="dt-donelist"><summary class="small">✔ Completed (${done.length})</summary><ul class="diary-tasks">${done.map(([x, i]) => taskLi(a, t, x, i)).join("")}</ul></details>` : ""}</div>`;
    }).join("");
    return `<details class="diary-area" data-a="${esc(a)}" ${S.diaryOpen[a] ? "open" : ""}><summary><b>${esc(a)}</b> ${summary}</summary>${body}<a class="small" href="${D.diaries[a].wiki}" target="_blank" rel="noopener">${esc(a)} Diary on the wiki ↗</a></details>`;
  }).join("");
  return `<div class="panel card" id="diary-checklist"><h3>Diary task checklist</h3><div class="small muted">${sync ? `Every task in every diary, ticked from WikiSync (${esc(niceDate(S.imported.syncAt))}). Tasks left are listed first; finished ones fold away. Ticking a box overrides WikiSync.` : "No WikiSync data for this account, so tick tasks as you do them (or turn on WikiSync in RuneLite and press Refresh stats)."}</div>${areas}</div>`;
}
function diaryNextPanel() {
  if (!D.diaries) return "";
  const cards = DIARY_AREAS.map(a => {
    const info = D.diaries[a]; if (!info) return null;
    const t = TIERS.find(x => !diaryDone(a, x)); if (!t) return null;
    const tier = info.tiers[t] || { tasks: [], rewards: [] };
    const tasks = tier.tasks.map((x, i) => ({ ...x, i, done: diaryTaskDone(a, t, i) })).filter(x => !x.done);
    const ready = x => x.skills.every(r => realLevel(r.skill) >= r.level) && x.quests.every(q => q.started ? questDone(q.name) || questStarted(q.name) : questDone(q.name));
    const nReady = tasks.filter(ready).length, blocked = tasks.length - nReady;
    return { a, t, tier, tasks, nReady, blocked, wiki: info.wiki };
  }).filter(Boolean).sort((x, y) => x.blocked - y.blocked || x.tasks.length - y.tasks.length);
  if (!cards.length) return `<div class="panel card"><h3>Next diary tasks</h3><p class="good">Every diary is done. 🎉</p></div>`;
  const known = !!S.imported?.diaries;
  return `<div class="panel card"><h3>Next diary tasks</h3><div class="small muted">The next tier you haven't finished in each area${known ? ", with only the tasks WikiSync says are left" : ""}. Levels are checked against yours; areas closest to done come first.</div>
    ${cards.map(c => `<details class="diary-next"><summary><b>${esc(c.a)} ${c.t}</b> · ${c.tasks.length} task${c.tasks.length === 1 ? "" : "s"} left · <span class="good">${c.nReady} you can do now</span>${c.blocked ? ` · <span class="warn">${c.blocked} need levels or quests</span>` : ""}${c.tier.rewards[0] ? ` <span class="small muted">· reward: ${esc(c.tier.rewards[0])}</span>` : ""}</summary>
      <ul class="diary-tasks">${c.tasks.map(x => `<li>${esc(x.task)} ${x.skills.map(r => chipSkill(r.skill, r.level, realLevel(r.skill), r.boostable ? "boost" : "")).join("")}${x.quests.map(q => `<span class="chip ${questDone(q.name) || (q.started && questStarted(q.name)) ? "ok" : "need"}"><img src="${iconFile("Quest point icon.png")}">${q.started ? "Started: " : ""}${esc(q.name)}</span>`).join("")}</li>`).join("")}</ul>
      ${c.tier.rewards.length ? `<div class="small"><b>${c.t} rewards:</b> ${c.tier.rewards.map(esc).join(" · ")}</div>` : ""}<a class="small" href="${c.wiki}" target="_blank" rel="noopener">${esc(c.a)} Diary on the wiki ↗</a></details>`).join("")}</div>`;
}

/* ---- Combat Achievements (from WikiSync) ---- */
function caStats() {
  const C = D.ca, ids = S.imported?.caIds; if (!C || !ids) return null;
  const done = new Set(ids), tiers = Object.keys(C.thresholds);
  const all = Object.entries(C.tasks).map(([id, t]) => ({ id: +id, ...t }));
  let pts = 0; for (const t of all) if (done.has(t.id)) pts += C.points[t.tier] || 0;
  const cur = [...tiers].reverse().find(t => pts >= C.thresholds[t]), nxt = tiers.find(t => pts < C.thresholds[t]);
  return { pts, cur, nxt, max: C.thresholds.Grandmaster, need: nxt ? C.thresholds[nxt] : null, per: tiers.map(t => { const ts = all.filter(x => x.tier === t); return [t, ts.filter(x => done.has(x.id)).length, ts.length]; }) };
}
// Dashboard: the account at a glance, as charts
function diarySum() { let all = 0, done = 0; for (const a of DIARY_AREAS) for (const t of TIERS) { const n = (D.diaries?.[a]?.tiers[t]?.tasks || []).length; all += n; for (let k = 0; k < n; k++) if (diaryTaskDone(a, t, k)) done++; }
  return `${done} / ${all} tasks · ${all ? Math.round(100 * done / all) : 0}%`; }
function diaryTiersLeft() { return DIARY_AREAS.reduce((x, a) => x + TIERS.filter(t => !diaryDone(a, t)).length, 0); }
function glancePanel() {
  if (!S.imported) return "";
  const e = questEligibility(), nq = QUEST_LIST().length;
  const sk = SKILLS().map(k => [k, Math.min(1, (XP[k] || 0) / xpFor(k, 99))]).sort((a, b) => b[1] - a[1]);
  const tierDone = TIERS.map(t => [t, DIARY_AREAS.filter(a => diaryDone(a, t)).length]);
  const ca = caStats();
  const ring = (pct, label, sub) => `<div class="ring" style="--p:${(pct * 100).toFixed(1)}"><div><b>${Math.round(pct * 100)}%</b><span>${label}</span></div></div><div class="small muted ring-sub">${sub}</div>`;
  // cards run left to right from closest to done to furthest; the max cape is always last
  let dAll = 0, dDone = 0; for (const a of DIARY_AREAS) for (const t of TIERS) { const n = (D.diaries?.[a]?.tiers[t]?.tasks || []).length; dAll += n; for (let k = 0; k < n; k++) if (diaryTaskDone(a, t, k)) dDone++; }
  const cards = [
    [e.done.length / nq, `<div class="panel card g-card" data-go="route"><h3>Quests</h3>${ring(e.done.length / nq, "quests", `${qpNow()} quest points`)}
      ${tline("Done", e.done.length, nq)}${tline("Can start", e.ready.length, nq - e.done.length)}${tline("Need levels", e.levels.length, nq - e.done.length)}${tline("Need quests", e.quests.length, nq - e.done.length)}</div>`],
    [dAll ? dDone / dAll : 0, `<div class="panel card g-card" data-go="goals"><h3>Diaries</h3>${ring(dAll ? dDone / dAll : 0, "tasks", `${dDone} / ${dAll} tasks · ${tierDone.reduce((a, x) => a + x[1], 0)} / 48 tiers`)}${tierDone.map(([t, d]) => `<div class="tier-line"><span class="tl-name">${t}</span><div class="sbar">${d ? `<div class="sb-done" style="flex:${d}"></div>` : ""}${12 - d ? `<div style="flex:${12 - d}"></div>` : ""}</div><span class="tl-n">${d}/12</span></div>`).join("")}</div>`],
    (() => { const gl = activeGoals(), gq = gl.filter(g => g.qol), gg = gl.filter(g => !g.qol), m = x => x.filter(g => goalMet(g)).length;
      const pct = gl.length ? m(gl) / gl.length : 0;
      return [pct, `<div class="panel card g-card" data-go="goals"><h3>Goals &amp; QoL</h3>${ring(pct, "done", `${m(gl)} / ${gl.length} goals and QoL unlocks`)}
        ${[["Goals", m(gg), gg.length], ["QoL", m(gq), gq.length]].map(([t, d, n]) => `<div class="tier-line"><span class="tl-name">${t}</span><div class="sbar">${d ? `<div class="sb-done" style="flex:${d}"></div>` : ""}${n - d ? `<div style="flex:${n - d}"></div>` : ""}</div><span class="tl-n">${d}/${n}</span></div>`).join("")}</div>`]; })(),
    [ca ? ca.pts / ca.max : -1, `<div class="panel card g-card" data-go="combat"><h3 title="Combat Achievements">Combat Ach.</h3>${ca ? `${ring(ca.pts / ca.max, "points", `${fmt(ca.pts)} points · tier: ${ca.cur || "none"}${ca.nxt ? ` · ${fmt(ca.need - ca.pts)} to ${ca.nxt}` : ""}`)}
      ${ca.per.map(([t, d, n]) => `<div class="tier-line"><span class="tl-name">${t === "Grandmaster" ? "GM" : t}</span><div class="sbar">${d ? `<div class="sb-done" style="flex:${d}"></div>` : ""}${n - d ? `<div style="flex:${n - d}"></div>` : ""}</div><span class="tl-n">${d}/${n}</span></div>`).join("")}` : `<div class="small muted">Needs the WikiSync plugin in RuneLite.</div>`}</div>`],
  ].sort((a, b) => b[0] - a[0]).map(c => c[1]);
  const gSum = `Quests ${Math.round(100 * e.done.length / nq)}% · Diaries ${dAll ? Math.round(100 * dDone / dAll) : 0}% · Max ${Math.round(maxPct())}%`;
  const lvAvg = (SKILLS().reduce((a, k) => a + realLevel(k), 0) / SKILLS().length).toFixed(1);
  return mfold("glance", "Account at a glance", gSum, `<div class="section-title">Your account at a glance <span class="small muted">(closest to done on the left)</span></div><div class="glance">
    ${cards.join("")}
    <div class="panel card g-card" data-go="max"><h3>Max cape</h3>${ring(maxPct() / 100, "to max", `${fmt(SKILLS().reduce((a, k) => a + Math.max(0, xpFor(k, 99) - (XP[k] || 0)), 0))} xp to go`)}
      ${tline("At 99", SKILLS().filter(k => realLevel(k) >= 99).length, SKILLS().length)}${tline("Total lvl", totalLevel(), 99 * SKILLS().length)}</div>
  </div>`) + mfold("skills", "Skills and XP", `Average level ${lvAvg} · ${SKILLS().filter(k => realLevel(k) >= 99).length} / ${SKILLS().length} at 99`, `<div class="section-title">Skills and XP</div><div class="glance-row2">
    <div class="panel card g-card" data-go="max"><h3>Every skill toward 99 <span class="small muted">(closest first, left to right)</span></h3><div class="skillbars">${sk.map(([k, p]) => `<div class="skb" title="${k}: level ${realLevel(k)}, ${(p * 100).toFixed(1)}% of the XP for 99">${sIcon(k)}<div class="skb-bar"><div style="width:${(p * 100).toFixed(1)}%" class="${p >= 1 ? "max" : ""}"></div></div><span>${realLevel(k)}</span></div>`).join("")}</div>${skillStats()}</div>
    ${xpCard()}
  </div>`);
}
/* ---- XP gained chart: Wise Old Man history (read only) plus the points this browser saved ---- */
const WOM = {};
function womLoad(name) {
  const k = name.toLowerCase(); if (WOM[k]) return;
  WOM[k] = { loading: true, pts: [] };
  fetch(`https://api.wiseoldman.net/v2/players/${encodeURIComponent(name)}/snapshots/timeline?metric=overall&period=year`)
    .then(r => r.ok ? r.json() : []).then(j => { WOM[k] = { pts: (Array.isArray(j) ? j : []).map(p => ({ t: Date.parse(p.date), xp: p.value })).filter(p => p.xp > 0) }; })
    .catch(() => { WOM[k] = { pts: [] }; })
    .then(() => { if (TAB === "home" && (S.rsn || "").toLowerCase() === k) { const c = $("#xp-card"); if (c) { c.outerHTML = xpCard(); bindXpCard(); } } });
}
// a row of equal stat boxes under the skill bars
function skillStats() {
  const ks = SKILLS(), lv = ks.map(realLevel), left = ks.map(k => Math.max(0, xpFor(k, 99) - (XP[k] || 0)));
  const near = ks.filter(k => realLevel(k) < 99).sort((a, b) => (xpFor(a, 99) - XP[a]) - (xpFor(b, 99) - XP[b]))[0];
  const far = ks.filter(k => realLevel(k) < 99).sort((a, b) => (xpFor(b, 99) - XP[b]) - (xpFor(a, 99) - XP[a]))[0];
  const box = (v, l) => `<div class="sstat"><b>${v}</b><span>${l}</span></div>`;
  return `<div class="sstats">${box((lv.reduce((a, b) => a + b, 0) / ks.length).toFixed(1), "average level")}${box(`${lv.filter(l => l >= 90).length} / ${ks.length}`, "skills at 90+")}
    ${box(near ? `${sIcon(near)}${fmt(xpFor(near, 99) - XP[near])}` : "–", near ? `closest: ${near}` : "all 99")}${box(far ? `${sIcon(far)}${fmt(xpFor(far, 99) - XP[far])}` : "–", far ? `farthest: ${far}` : "all 99")}</div>`;
}
function xpCard() {
  if (!S.rsn || !S.imported) return "";
  womLoad(S.rsn);
  const days = S.xpDays || 30, now = Date.now(), from = now - days * 864e5;
  const total = SKILLS().reduce((a, k) => a + (XP[k] || 0), 0);
  const w = WOM[S.rsn.toLowerCase()] || { pts: [] };
  const pts = [...w.pts, ...(S.snapshots || []), { t: now, xp: total }].filter(p => p.t >= from - 864e5).sort((a, b) => a.t - b.t);
  // start value: the last point at or before the window start, else the first point inside it
  const before = [...w.pts, ...(S.snapshots || [])].filter(p => p.t <= from).sort((a, b) => b.t - a.t)[0];
  const startXp = before ? before.xp : pts[0]?.xp ?? total;
  const series = [{ t: from, xp: startXp }, ...pts.filter(p => p.t > from)].map(p => ({ t: p.t, g: Math.max(0, p.xp - startXp) }));
  const gained = Math.max(0, total - startXp), maxG = Math.max(1, ...series.map(p => p.g));
  const W = 320, H = 150, L = 6, R = 6, T = 8, B = 18;
  const x = t => L + (W - L - R) * (t - from) / (now - from), y = g => T + (H - T - B) * (1 - g / maxG);
  const line = series.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.g).toFixed(1)}`).join("");
  const area = line + `L${x(series[series.length - 1].t).toFixed(1)},${y(0)}L${x(series[0].t).toFixed(1)},${y(0)}Z`;
  const enough = series.length > 2 || gained > 0;
  const src = w.loading ? "loading Wise Old Man history…" : w.pts.length ? "history from Wise Old Man, plus your refreshes" : "from your refreshes on this browser (track the name on Wise Old Man for older history)";
  return `<div class="panel card" id="xp-card"><h3>XP gained</h3>
    <div class="xp-days">${[7, 30, 90].map(d => `<button class="btn small ${d === days ? "active" : ""}" data-days="${d}">${d} days</button>`).join("")}</div>
    <div class="xp-total"><b class="good">+${fmt(gained)}</b> <span class="small muted">xp in the last ${days} days</span></div>
    ${enough ? `<svg class="xp-svg" viewBox="0 0 ${W} ${H}"><line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="xp-axis"/><line x1="${L}" x2="${W - R}" y1="${y(maxG)}" y2="${y(maxG)}" class="xp-grid"/>
      <path d="${area}" class="xp-area"/><path d="${line}" class="xp-line"/>
      ${series.map(p => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.g).toFixed(1)}" r="2.6" class="xp-dot"><title>${new Date(p.t).toLocaleDateString()} · +${fmt(p.g)} xp</title></circle>`).join("")}
      <text x="${L}" y="${H - 4}" class="xp-lbl">${new Date(from).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</text><text x="${W - R}" y="${H - 4}" text-anchor="end" class="xp-lbl">today</text><text x="${W - R}" y="${y(maxG) - 2}" text-anchor="end" class="xp-lbl">+${fmt(maxG)}</text></svg>`
      : `<div class="small muted" style="padding:30px 0;text-align:center">Not enough history yet. Each refresh adds a point.</div>`}
    <div class="small muted">${src}</div>
    <div class="sstats two"><div class="sstat"><b>${fmt(Math.round(gained / days))}</b><span>xp a day</span></div><div class="sstat"><b>${fmt(total)}</b><span>total xp</span></div></div></div>`;
}
function bindXpCard() { $$("#xp-card [data-days]").forEach(b => b.onclick = e => { e.stopPropagation(); S.xpDays = +b.dataset.days; save(); const c = $("#xp-card"); c.outerHTML = xpCard(); bindXpCard(); }); }
function caPanel() {
  const C = D.ca; if (!C) return "";
  const ids = S.imported?.caIds;
  if (!ids) return `<div class="panel card"><h3>Combat Achievements</h3><p class="small muted">Turn on the <a href="https://oldschool.runescape.wiki/w/RuneScape:WikiSync" target="_blank" rel="noopener">WikiSync</a> plugin in RuneLite and press Refresh stats to see your Combat Achievement tiers here.</p></div>`;
  const done = new Set(ids), tiers = Object.keys(C.thresholds);
  const all = Object.entries(C.tasks).map(([id, t]) => ({ id: +id, ...t }));
  let pts = 0; for (const t of all) if (done.has(t.id)) pts += C.points[t.tier] || 0;
  const cur = [...tiers].reverse().find(t => pts >= C.thresholds[t]), nxt = tiers.find(t => pts < C.thresholds[t]);
  const prevPts = cur ? C.thresholds[cur] : 0, pct = nxt ? 100 * (pts - prevPts) / (C.thresholds[nxt] - prevPts) : 100;
  const per = tiers.map(t => { const ts = all.filter(x => x.tier === t); return [t, ts.filter(x => done.has(x.id)).length, ts.length]; });
  const easiest = all.filter(x => !done.has(x.id)).sort((a, b) => tiers.indexOf(a.tier) - tiers.indexOf(b.tier)).slice(0, 12);
  return `<div class="panel card"><h3>Combat Achievements</h3>
    <p><b>${fmt(pts)}</b> points · reward tier: <b>${cur || "none yet"}</b>${nxt ? ` · <b>${fmt(C.thresholds[nxt] - pts)}</b> points to <b>${nxt}</b>` : " · all tiers done"}</p>
    <div class="xpbar"><div style="width:${pct.toFixed(1)}%"></div><span>${nxt ? `${fmt(pts)} / ${fmt(C.thresholds[nxt])}` : "complete"}</span></div>
    <table class="kc-table" style="margin-top:8px"><tr><th>Tier</th><th class="num">Tasks done</th><th class="num">Points each</th><th class="num">Reward at</th></tr>${per.map(([t, d, n]) => `<tr class="${t === nxt ? "you-here" : ""}"><td>${t}</td><td class="num">${d} / ${n}</td><td class="num">${C.points[t]}</td><td class="num">${fmt(C.thresholds[t])}${pts >= C.thresholds[t] ? " ✔" : ""}</td></tr>`).join("")}</table>
    ${nxt && C.rewards[nxt]?.length ? `<details style="margin-top:6px"><summary><b>${nxt} rewards</b></summary><ul class="small">${C.rewards[nxt].map(r => `<li>${esc(r)}</li>`).join("")}</ul></details>` : ""}
    <details style="margin-top:6px"><summary><b>Easiest tasks you haven't done</b></summary><ul class="small">${easiest.map(t => `<li><span class="tag">${t.tier}</span> <b>${esc(t.name)}</b>${t.monster ? ` · ${wikiLink(t.monster)}` : ""} · ${esc(t.task)}</li>`).join("")}</ul></details>
    <a class="small" href="https://oldschool.runescape.wiki/w/Combat_Achievements" target="_blank" rel="noopener">Combat Achievements on the wiki ↗</a></div>`;
}

function renderGoals() {
  const gs = allGoals().sort((a, b) => a.phase - b.phase);
  const synced = !!S.imported?.diaries;
  $("#view").innerHTML = `${mfold("dtable", "Achievement diaries", `${48 - diaryTiersLeft()} / 48 tiers done`, `<div class="panel card"><h3>Achievement diaries</h3><div class="small muted">${synced ? `From WikiSync (${esc(niceDate(S.imported.syncAt))}). Ticking a box overrides it.` : "No WikiSync data for this account, so tick the tiers you've finished."}</div>
      <table><tr><th>Area</th>${TIERS.map(t => `<th>${t}</th>`).join("")}</tr>${DIARY_AREAS.map(a => `<tr><td>${wikiLink(a + " Diary", a)}</td>${TIERS.map(t => `<td><label><input type="checkbox" class="diary" data-k="diary:${a}:${t}" ${diaryDone(a, t) ? "checked" : ""}></label>${S.imported?.diaries?.[a]?.[t] && !S.imported.diaries[a][t].complete ? ` <span class="small muted">${S.imported.diaries[a][t].tasks.filter(Boolean).length}/${S.imported.diaries[a][t].tasks.length}</span>` : ""}</td>`).join("")}</tr>`).join("")}</table></div>`)}
    ${mfold("dbars", "Diary progress", diarySum(), diaryBars())}
    ${mfold("dcheck", "Diary task checklist", `${diaryTiersLeft()} tiers left`, diaryChecklist())}
    ${mfold("dnext", "Next diary tasks", `${diaryTiersLeft()} tiers left`, diaryNextPanel())}
    <div class="panel card"><h3>Goals</h3><div class="small muted">Goals are placed on the quest route right after the last quest they need. Untick to hide one, or move it to another phase.</div>
      ${(() => { const row = g => `<tr><td><input type="checkbox" class="genable" data-g="${g.id}" ${!S.goalsDisabled[g.id] ? "checked" : ""}></td>
      <td>${g.wiki ? `<a href="${g.wiki}" target="_blank" rel="noopener">${esc(g.title)}</a>` : esc(g.title)} ${g.custom ? `<span class="tag">custom</span>` : ""}${goalMet(g) ? ` <span class="good">✔</span>` : ""}</td>
      <td><select class="gphase" data-g="${g.id}">${[1, 2, 3, 4].map(p => `<option value="${p}" ${g.phase === p ? "selected" : ""}>${esc(PHASES[p])}</option>`).join("")}</select></td>
      <td>${g.custom ? `<button class="btn small gdel" data-g="${g.id}">✕</button>` : ""}</td></tr>`;
        const open = gs.filter(g => !goalMet(g)), done = gs.filter(g => goalMet(g));
        const cols = list => { const h = Math.ceil(list.length / 2); return `<div class="goal-cols"><table>${list.slice(0, h).map(row).join("")}</table>${list.length > 1 ? `<table>${list.slice(h).map(row).join("")}</table>` : ""}</div>`; };
        return `${cols(open)}${done.length ? `<details class="goal-done"><summary>✔ Completed goals (${done.length})</summary>${cols(done)}</details>` : ""}`; })()}</div>
    <div class="grid2 cards"><div class="panel card"><h3>Add a goal from a wiki page</h3><div class="small muted">Any OSRS Wiki page. A quest becomes a quest goal; anything else becomes a step you tick yourself.</div>
      <div class="toolbar" style="margin-top:6px"><input id="cg-page" placeholder="e.g. Elite void"><label class="small">Phase <select id="cg-phase">${[1, 2, 3, 4].map(p => `<option value="${p}">${esc(PHASES[p])}</option>`).join("")}</select></label><button class="btn gold" id="cg-add">Add</button><span id="cg-msg" class="small"></span></div></div>
      <div class="panel card"><h3>Add a custom checkpoint</h3><div class="small muted">A step of your own, with the levels it needs. It goes on the route in the phase you pick.</div><div class="toolbar" style="margin-top:6px"><input id="cc-title" placeholder="Title"><input id="cc-skills" placeholder="Skills e.g. Slayer 85, Agility 70" style="width:220px"><label class="small">Phase <select id="cc-phase">${[1, 2, 3, 4].map(p => `<option value="${p}">${esc(PHASES[p])}</option>`).join("")}</select></label><button class="btn" id="cc-add">Add</button></div></div></div>`;
  $$(".dtask").forEach(c => c.onchange = () => { S.reqDone[c.dataset.k] = c.checked; save(); refresh(); });
  $$(".diary-area").forEach(d => d.ontoggle = () => { S.diaryOpen = S.diaryOpen || {}; S.diaryOpen[d.dataset.a] = d.open; save(); });
  $$(".diary").forEach(c => c.onchange = () => { S.reqDone[c.dataset.k] = c.checked; save(); refresh(); });
  $$(".genable").forEach(c => c.onchange = () => { S.goalsDisabled[c.dataset.g] = !c.checked; save(); refresh(); });
  $$(".gphase").forEach(c => c.onchange = () => { S.goalPhase[c.dataset.g] = +c.value; save(); refresh(); });
  $$(".gdel").forEach(b => b.onclick = () => { S.customGoals = S.customGoals.filter(g => g.id !== b.dataset.g); save(); refresh(); });
  $("#cg-add").onclick = async () => {
    const page = $("#cg-page").value.trim(); if (!page) return; $("#cg-msg").textContent = "Reading the wiki…";
    const g = await fetch("/api/goal?page=" + encodeURIComponent(page)).then(r => r.json()).catch(e => ({ error: e.message }));
    if (g.error) { $("#cg-msg").textContent = g.error; return; }
    g.phase = +$("#cg-phase").value; S.customGoals.push(g); save(); refresh();
  };
  $("#cc-add").onclick = () => {
    const title = $("#cc-title").value.trim(); if (!title) return;
    const req = [...$("#cc-skills").value.matchAll(/([A-Za-z]+)\s*(\d+)/g)].map(m => ({ type: "skill", skill: SKILLS().find(s => s.toLowerCase() === m[1].toLowerCase()), level: +m[2] })).filter(r => r.skill);
    if (!req.length) req.push({ type: "manual", text: title });
    S.customGoals.push({ id: "cc_" + Date.now(), title, custom: true, phase: +$("#cc-phase").value, requires: req }); save(); refresh();
  };
}

/* ---- Bank ----
   Two sources, both from common RuneLite plugins: groupiron.men (Group Ironmen Tracker plugin, synced automatically) and
   a paste of Bank Memory's "Copy item data to clipboard" (any account). Item names and GE prices: OSRS Wiki prices API. */
let ITEMS = null, OWN = {};
const BANK_PARTS = { bank: "bank", equipment: "worn", inventory: "inventory", seed_vault: "seed vault", rune_pouch: "rune pouch" };
async function loadItems() { if (ITEMS) return ITEMS; try { ITEMS = await fetch("/api/items").then(r => r.json()); } catch { ITEMS = {}; } return ITEMS; }
const itemName = id => ITEMS?.[id]?.[0] || { 995: "Coins", 13204: "Platinum token" }[id] || "Item " + id;
const itemPrice = id => +id === 995 ? 1 : +id === 13204 ? 1000 : ITEMS?.[id]?.[1] || 0;
function bankIcon(id, name) {
  const ic = ITEMS?.[id]?.[2] || (D.prices[name]?.icon) || null;
  return ic ? `<img class="icon" src="https://oldschool.runescape.wiki/images/${encodeURIComponent(ic.replace(/ /g, "_"))}" alt="" loading="lazy" onerror="this.style.display='none'">` : "";
}
function bankRows(includeShared = true) {
  const b = S.bank; if (!b) return [];
  const rows = [];
  for (const [k, arr] of Object.entries(b.sections || {})) for (const [id, qty, name] of arr || []) rows.push({ id, qty, name: name || itemName(id), where: BANK_PARTS[k] || k });
  if (includeShared) for (const [id, qty, name] of b.shared || []) rows.push({ id, qty, name: name || itemName(id), where: "shared bank" });
  return rows;
}
function computeOwned() {
  OWN = {};
  for (const r of bankRows()) { const k = r.name.toLowerCase(); const o = OWN[k] = OWN[k] || { qty: 0, where: new Set() }; o.qty += r.qty; o.where.add(r.where); }
}
// "Amulet of glory" also matches "Amulet of glory(4)"; charged and degraded items carry a suffix in brackets.
function owned(name) {
  const n = String(name).toLowerCase(); if (OWN[n]) return OWN[n];
  const k = Object.keys(OWN).find(k => k.startsWith(n + "(") || k.startsWith(n + " ("));
  return k ? OWN[k] : null;
}
const sameName = (a, b) => String(a).toLowerCase().replace(/[\s_\-]+/g, " ").trim() === String(b).toLowerCase().replace(/[\s_\-]+/g, " ").trim();
const GI_BASE = "https://groupiron.men";
const giPairs = a => { const out = []; for (let i = 0; i + 1 < (a || []).length; i += 2) if (a[i] > 0 && a[i + 1] > 0) out.push([a[i], a[i + 1]]); return out; };
function giShape(members) {
  const out = { members: [], shared: [] };
  for (const m of members || []) {
    if (m.shared_bank) out.shared = giPairs(m.shared_bank);
    if (m.name === "@SHARED") continue;
    out.members.push({ name: m.name, updated: m.last_updated, bank: giPairs(m.bank), inventory: giPairs(m.inventory), equipment: giPairs(m.equipment), seed_vault: giPairs(m.seed_vault), rune_pouch: giPairs(m.rune_pouch) });
  }
  return out;
}
const GI_BAD = "groupiron.men says that group name and token don't match. Both must be exactly as in the Group Ironmen Tracker plugin settings, including capital letters and spaces.";
// Ask groupiron.men straight from the browser (its API allows this, and it's how its own site works); if the browser
// can't reach it, go through this site's server instead. Either way the token goes only to groupiron.men.
async function fetchGroupiron(g) {
  let direct = "";
  try {
    const r = await fetch(`${GI_BASE}/api/group/${encodeURIComponent(g.group)}/get-group-data?from_time=1970-01-01T00:00:00.000Z`, { headers: { Authorization: g.token } });
    if (r.ok) return giShape(await r.json());
    if (r.status === 401 || r.status === 404) return { error: GI_BAD };
    direct = `HTTP ${r.status}`;
  } catch (e) { direct = "blocked by the browser"; }
  const r = await fetch("/api/groupiron", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group: g.group, token: g.token }) })
    .then(r => r.json()).catch(() => ({ error: "Couldn't reach the site's server." }));
  if (r.error && direct) r.error += ` (Asking from your browser: ${direct}.)`;
  return r;
}
async function syncGroupiron(quiet) {
  const g = S.groupiron; if (!g?.group || !g?.token || !S.rsn) return;
  const r = await fetchGroupiron(g);
  if (r.error) { if (!quiet) toast(r.error, true); if (TAB === "bank") { const el = $("#gi-error"); if (el) el.textContent = r.error; } return; }
  await loadItems();
  g.members = r.members.map(m => m.name); save();
  const m = r.members.find(x => sameName(x.name, S.rsn));
  if (!m) { if (!quiet) toast(`${S.rsn} isn't in the groupiron.men group "${g.group}". Its members are ${g.members.join(", ") || "none yet"}.`, true); if (TAB === "bank") refresh(); return; }
  const named = a => (a || []).map(([id, q]) => [id, q, itemName(id)]);
  const sections = Object.fromEntries(Object.keys(BANK_PARTS).map(k => [k, named(m[k])]));
  if (!sections.bank.length && S.bank?.source === "groupiron" && S.bank.sections?.bank?.length) sections.bank = S.bank.sections.bank; // bank not opened since the last sync
  S.bank = { source: "groupiron", at: m.updated || new Date().toISOString(), sections, shared: named(r.shared) };
  save(); refresh();
  if (!quiet) toast(`Bank synced from groupiron.men for ${S.rsn}.`);
}
function parseBankMemory(text) {
  const rows = [];
  for (const line of String(text).split(/\r?\n/)) {
    const c = line.split("\t"); if (c.length < 3) continue;
    const id = parseInt(c[0], 10), qty = parseInt(c[c.length - 1].replace(/,/g, ""), 10);
    if (id > 0 && qty > 0) rows.push([id, qty, c.slice(1, -1).join(" ").trim()]);
  }
  return rows;
}
function renderBank() {
  const b = S.bank, g = S.groupiron || {};
  const showShared = S.bankShared !== false;
  const rows = bankRows(showShared), merged = {};
  for (const r of rows) { const k = r.name.toLowerCase(); const m = merged[k] = merged[k] || { id: r.id, name: r.name, qty: 0, where: new Set() }; m.qty += r.qty; m.where.add(r.where); }
  const list = Object.values(merged).map(m => Object.assign(m, { value: m.qty * itemPrice(m.id) })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const total = list.reduce((t, m) => t + m.value, 0);
  const src = !b ? "No bank loaded yet for this account." : b.source === "groupiron" ? `From groupiron.men (Group Ironmen Tracker plugin), last seen ${esc(niceDate(b.at))}.` : `Pasted from the Bank Memory plugin on ${esc(niceDate(b.at))}.`;
  const inGroup = g.members && g.members.some(n => sameName(n, S.rsn));
  $("#view").innerHTML = `<div class="panel card"><h3>${esc(S.rsn)}'s bank</h3><p>${src}</p>
      ${b ? `<p><b>${fmt(list.length)}</b> different items worth about <b>${gp(total)}</b> at GE prices${ITEMS ? "" : " (prices still loading)"}.${isIron() ? " Ironmen can't sell on the GE, so treat this as a rough guide." : ""}</p>` : ""}
      ${b?.shared?.length ? `<label class="gim-switch"><input type="checkbox" id="bank-shared" ${showShared ? "checked" : ""}> Include the group's shared bank</label>` : ""}
      ${b ? `<div class="small muted">Items you own get a <span class="tag ok">✓ owned</span> mark on the Combat &amp; bosses page.</div>` : ""}</div>
    <div class="grid2"><div class="panel card"><h3>Sync from groupiron.men</h3>
      <div class="small muted">For accounts that run the <a href="https://runelite.net/plugin-hub/show/group-ironmen-tracker" target="_blank" rel="noopener">Group Ironmen Tracker</a> plugin. Use the same group name and token you typed into the plugin. A groupiron.men group is just a name and a token, so it works for any account you add to it. The token stays in this browser and is only sent on to groupiron.men.</div>
      <div class="bank-form"><label class="small">Group name<input id="gi-group" value="${esc(g.group || "")}" autocomplete="off" spellcheck="false"></label>
      <label class="small">Group token<input id="gi-token" type="password" value="${esc(g.token || "")}" autocomplete="off" placeholder="${g.token ? "saved" : ""}"></label></div>
      <div class="toolbar"><button class="btn gold" id="gi-sync">${g.group ? "Sync now" : "Save and sync"}</button>${g.group ? ` <button class="btn" id="gi-forget">Forget group</button>` : ""}</div>
      <div id="gi-error" class="small warn"></div>
      ${g.members ? `<div class="small ${inGroup ? "muted" : "warn"}">Members of ${esc(g.group)}: ${g.members.map(esc).join(", ") || "none"}.${inGroup ? " This account syncs every time you load it." : ` ${esc(S.rsn)} isn't one of them; add it on groupiron.men if you want it synced.`}</div>` : ""}</div>
    <div class="panel card"><h3>Paste from Bank Memory</h3>
      <div class="small muted">Works for any account. In RuneLite, open the <a href="https://runelite.net/plugin-hub/show/bank-memory" target="_blank" rel="noopener">Bank Memory</a> side panel, right-click this account's current bank, choose <b>Copy item data to clipboard</b>, then paste it here.</div>
      <textarea id="bm-paste" rows="5" placeholder="Item id&#9;Item name&#9;Item quantity"></textarea>
      <div class="toolbar"><button class="btn gold" id="bm-use">Use this bank</button>${b ? ` <button class="btn" id="bank-clear">Clear bank</button>` : ""}</div></div></div>
    ${b ? `<div class="panel card"><div class="toolbar"><input id="bank-filter" type="search" placeholder="Filter items…" style="max-width:260px"> <span class="small muted" id="bank-count"></span></div>
      <table class="kc-table bank-table"><tr><th>Item</th><th class="num">Qty</th><th class="num">GE value</th><th>Where</th></tr>${list.map(m => `<tr class="bank-row" data-n="${esc(m.name.toLowerCase())}"><td>${bankIcon(m.id, m.name)}${wikiLink(m.name)}</td><td class="num">${fmt(m.qty)}</td><td class="num">${m.value ? gp(m.value) : "–"}</td><td class="small muted">${esc([...m.where].join(", "))}</td></tr>`).join("")}</table></div>` : ""}`;
  const sh = $("#bank-shared"); if (sh) sh.onchange = e => { S.bankShared = e.target.checked; save(); refresh(); };
  $("#gi-sync").onclick = async () => {
    const group = $("#gi-group").value.trim(), token = $("#gi-token").value.trim();
    if (!group || !token) return toast("Enter the group name and token from groupiron.men.", true);
    S.groupiron = { group, token, members: S.groupiron?.group === group ? S.groupiron.members : null }; save();
    $("#gi-sync").disabled = true; $("#gi-sync").textContent = "Syncing…";
    await syncGroupiron(false);
    const err = $("#gi-error")?.textContent; if (TAB === "bank") { refresh(); if (err && $("#gi-error")) $("#gi-error").textContent = err; }
  };
  const gf = $("#gi-forget"); if (gf) gf.onclick = () => { if (confirm("Forget the groupiron.men group name and token in this browser?")) { S.groupiron = null; save(); refresh(); } };
  $("#bm-use").onclick = () => {
    const items = parseBankMemory($("#bm-paste").value);
    if (!items.length) return toast("That doesn't look like Bank Memory's item data. Copy it again with right-click, Copy item data to clipboard.", true);
    S.bank = { source: "bankmemory", at: new Date().toISOString(), sections: { bank: items }, shared: [] }; save(); refresh(); toast(`Saved ${items.length} items for ${S.rsn}.`);
  };
  const bc = $("#bank-clear"); if (bc) bc.onclick = () => { if (confirm(`Clear the saved bank for ${S.rsn}?`)) { S.bank = null; save(); refresh(); } };
  const f = $("#bank-filter");
  if (f) { const cnt = () => { const v = f.value.trim().toLowerCase(); let n = 0; $$(".bank-table tr.bank-row").forEach(tr => { const show = !v || tr.dataset.n.includes(v); tr.hidden = !show; n += show; }); $("#bank-count").textContent = `${fmt(n)} items`; }; f.oninput = cnt; cnt(); }
}

/* ---- Settings ---- */
function renderSettings() {
  const m = D.meta, src = S.imported?.sources || {};
  const sk = SKILLS(), per = Math.ceil(sk.length / 3);
  const statTable = list => `<table class="stat-t">${list.map(s => `<tr><td>${sIcon(s)}${s}</td><td class="num">${S.imported?.xp?.[s] != null ? fmt(S.imported.xp[s]) + " xp" : `<span class="warn">not ranked</span>`}</td><td><input class="mxp" data-s="${s}" value="${S.manualXp[s] ?? ""}" placeholder="level or xp"></td></tr>`).join("")}</table>`;
  $("#view").innerHTML = `<div class="grid2 cards">
    <div class="panel card"><h3>Account type</h3><p>${accountBadge(true)}<b>${ACCOUNT_TYPES[accountType()][0]}</b> ${S.gim ? "(group ironman, set by you)" : "(from the OSRS hiscores)"}</p>
      <label class="gim-switch"><input type="checkbox" id="gim2" ${S.gim ? "checked" : ""}> This is a group ironman</label>
      <div class="small muted">Group ironmen show up as standard accounts on the hiscores, so tick this for one. It switches the quest route to the Ironman guide.</div></div>
    <div class="panel card"><h3>Where your data comes from</h3><p class="small">OSRS hiscores: <b>${esc(src.hiscores || "–")}</b><br>WikiSync (RuneLite plugin): <b>${esc(src.wikisync === "ok" ? "yes, " + niceDate(S.imported.syncAt) : src.wikisync || "–")}</b></p>
      <div class="small muted">With the <a href="https://oldschool.runescape.wiki/w/RuneScape:WikiSync" target="_blank" rel="noopener">WikiSync</a> plugin turned on in RuneLite, your quests and achievement diaries fill in by themselves after you log in. Without it, tick quests on the Quest route page.</div></div>
    <div class="panel card"><h3>Data</h3><p>Wiki data built: <b>${esc(niceDate(m.built_at))}</b><br>GE prices: <b>${esc(niceDate(m.prices_at))}</b><br>Your stats updated: <b>${esc(S.imported?.at ? niceDate(S.imported.at) : "never")}</b></p>
      <div class="btn-row"><button class="btn" id="re-prices">Refresh GE prices</button>${IS_LOCAL ? ` <button class="btn" id="re-wiki">Re-pull everything from the wiki</button>` : ""} <span id="job" class="small muted"></span></div></div>
    <div class="panel card"><h3>Backup</h3><div class="small muted">Your ticks and settings live only in this browser. Export them to keep a copy or move them to another device.</div>
      <div class="btn-row"><button class="btn" id="exp">Export progress (JSON)</button> <label class="btn">Import progress<input type="file" id="imp" accept=".json" hidden></label> <button class="btn" id="reset">Clear my quest ticks</button></div></div></div>
    <div class="panel card"><h3>Your stats (your entries win)</h3><div class="small muted">Leave blank to use the hiscores. Enter a level (1-99) or exact XP. Blue-bordered skills weren't ranked on the hiscores.</div>
      <div class="stat-grid">${[0, 1, 2].map(i => statTable(sk.slice(i * per, (i + 1) * per))).join("")}</div></div>`;
  $$(".mxp").forEach(i => i.onchange = () => { if (i.value === "") delete S.manualXp[i.dataset.s]; else S.manualXp[i.dataset.s] = +i.value; save(); refresh(); });
  $("#gim2").onchange = e => { S.gim = e.target.checked; save(); refresh(); };
  $("#exp").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.assign({}, S, { groupiron: null }), null, 1)], { type: "application/json" })); a.download = `path-to-max-osrs-${(S.rsn || "progress").replace(/\W/g, "_")}-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
  $("#imp").onchange = async e => { const f = e.target.files[0]; if (!f) return; const keep = S.groupiron; S = Object.assign(defaults(), JSON.parse(await f.text())); S.groupiron = S.groupiron || keep; save(); refresh(); };
  $("#reset").onclick = () => { if (confirm("Clear every quest and step you ticked for this account?")) { S.manualQuests = {}; S.actDone = {}; save(); refresh(); } };
  const job = async url => { const r = await fetch(url, { method: "POST" }).then(r => r.json()).catch(() => ({})); if (r.error) { $("#job").textContent = r.error; return; } poll(); };
  const poll = async () => { const j = await fetch("/api/job").then(r => r.json()); $("#job").textContent = j.running ? "Working… " + (j.log.trim().split("\n").pop() || "") : j.log ? "Finished. Reload the page to use the new data." : ""; if (j.running) setTimeout(poll, 1500); };
  $("#re-prices").onclick = () => job("/api/refresh-prices"); const rw = $("#re-wiki"); if (rw) rw.onclick = () => job("/api/rebuild");
}

/* ---------------- shell ---------------- */
const PAGES = { home: "Dashboard", route: "Quest route", training: "Training", combat: "Combat & bosses", max: "Max cape", goals: "Goals & diaries", bank: "Bank", settings: "Data & settings" };
const WIDE = new Set(["home", "route", "training", "combat", "max", "goals", "bank", "settings"]);
let TAB = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "home";
function showTab(t, opts = {}) {
  TAB = PAGES[t] ? t : "home";
  if (location.hash.slice(1) !== TAB) history.pushState(null, "", "#" + TAB);
  document.body.classList.remove("nav-open");
  refresh();
  if (!opts.keepScroll) window.scrollTo(0, 0);
  // On a phone the route opens at the step you're on, not at the top of a long page.
  if (TAB === "route" && !opts.keepScroll && PHONE()) { const h = $(".row.ihere"); if (h) h.scrollIntoView({ block: "center" }); }
}
const PHONE = () => window.matchMedia("(max-width:820px)").matches;
const TAB_WORDS = [[/\b(Quest route)( page| tab)?\b/, "route"], [/\b(Training page|Training tab)\b/, "training"], [/\b(Combat (?:&|&amp;) bosses)( tab| page)?/, "combat"],
  [/\b(Max cape tab|Max cape page)\b/, "max"], [/\b(Goals (?:&|&amp;) diaries)( tab| page)?/, "goals"], [/\b(Data (?:&|&amp;) settings)( tab| page)?/, "settings"], [/\b(Bank tab|Bank page)\b/, "bank"]];
function tabLinks(root) {
  if (!root) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest("a,button,select,option,script,style,h1,h2,.tab-link") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const hits = []; let n; while ((n = walk.nextNode())) if (TAB_WORDS.some(([re]) => re.test(n.nodeValue))) hits.push(n);
  for (const node of hits) {
    let html = esc(node.nodeValue);
    for (const [re, tab] of TAB_WORDS) html = html.replace(new RegExp(re.source.replace("(?:&|&amp;)", "&amp;"), "g"), m => `<a href="#${tab}" class="tab-link" data-tab-link="${tab}">${m}</a>`);
    const span = document.createElement("span"); span.innerHTML = html; node.replaceWith(...span.childNodes);
  }
}
document.addEventListener("click", e => { const a = e.target.closest("[data-tab-link]"); if (!a) return; e.preventDefault(); showTab(a.dataset.tabLink); });

// The account card lives beside the page; the Dashboard borrows it for its top row.
const IB = document.querySelector(".infobox");
function parkInfobox() { const g = document.querySelector(".content-grid"); if (IB && IB.parentElement !== g) g.appendChild(IB); }
/* Phone folding: secondary panels start closed on phones behind a one-line summary; desktop always shows them open. */
const FOLD = JSON.parse(sessionStorage.getItem("mfold") || "{}");
const isPhone = () => window.matchMedia("(max-width:820px)").matches;
function mfold(key, title, summary, inner) {
  return `<details class="mfold" data-k="${key}"><summary class="mf-sum"><b>${title}</b><span class="mf-s">${summary}</span></summary>${inner}</details>`;
}
function applyFolds(root = document) {
  $$("details.mfold", root).forEach(d => {
    d.open = !isPhone() || !!FOLD[d.dataset.k];
    if (!d.dataset.bound) { d.dataset.bound = 1; d.addEventListener("toggle", () => { if (!isPhone()) return; FOLD[d.dataset.k] = d.open; sessionStorage.setItem("mfold", JSON.stringify(FOLD)); }); }
  });
}
window.addEventListener("resize", (() => { let ph = null; return () => { const p = isPhone(); if (p !== ph) { ph = p; applyFolds(); } }; })());
function refresh() {
  parkInfobox();
  computeXP(); computeQuests(); computeOwned(); renderSkills(); ROUTE = null;
  $$(".tabs button, .bottombar button[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === TAB));
  const more = $(".bottombar [data-more]"); if (more) more.classList.toggle("active", !["home", "route", "training", "max"].includes(TAB));
  const chip = $("#name-chip"); if (chip) { chip.hidden = !S.rsn; chip.innerHTML = S.rsn ? `${accountBadge()}<span>${esc(S.rsn)}</span><span class="caret">▾</span>` : ""; }
  $("#page-title").textContent = PAGES[TAB];
  $("#crumbs").innerHTML = TAB === "home" ? "Planner" : `<a href="#home">Planner</a> › ${PAGES[TAB]}`;
  $(".content-grid").classList.toggle("wide", WIDE.has(TAB)); fillAccounts();
  const t = accountType();
  $(".infobox-title").innerHTML = S.rsn ? `${accountBadge(true)}${esc(S.rsn)}${S.target && goalById(S.target) ? `<div class="acct-target">🎯 Aiming for: <b>${esc(goalById(S.target).title)}</b></div>` : ""}<div class="acct-type">${esc(ACCOUNT_TYPES[t][0])} account · ${S.gim ? "group ironman set by you" : "from hiscores"}${hasSync() ? " · WikiSync ✔" : ""}</div><label class="gim-inline" title="The hiscores can't tell group ironmen apart from standard accounts. Tick this for a group ironman."><input type="checkbox" id="gim" ${S.gim ? "checked" : ""}> This is a group ironman</label><a href="#" class="share-link small" onclick="copyShare();return false" title="Copy a link that opens this account">🔗 Copy share link</a>` : "No player loaded";
  const gimBox = $("#gim"); if (gimBox) gimBox.onchange = e => { S.gim = e.target.checked; save(); refresh(); toast(S.gim ? "Group ironman: the route now follows the Ironman quest guide." : "Standard account."); };
  document.title = PAGES[TAB] + " · Path to Max OSRS";
  document.body.classList.toggle("no-rsn", !S.rsn);
  if (!S.rsn) { $("#page-title").textContent = "Welcome"; $("#crumbs").textContent = "Start here"; $(".content-grid").classList.add("wide"); return renderWelcome(); }
  ({ home: renderHome, route: renderRoute, training: renderTraining, combat: renderCombat, max: renderMax, goals: renderGoals, bank: renderBank, settings: renderSettings })[TAB]();
  if (TAB !== "route") tabLinks($("#view"));
  applyFolds($("#view"));
  const ms = $("#main-style"); if (ms) ms.onchange = e => { S.mainStyle = e.target.value; save(); refresh(); };
}

/* ---------------- welcome and dashboard ---------------- */
function renderWelcome() {
  $("#view").innerHTML = `<div class="hero welcome"><div><div class="eyebrow">Welcome</div><h2>Plan your Old School path to the max cape</h2>
    <p>Type your Old School RuneScape name. Your levels and boss kills load from the official hiscores, and the quest route, training plans and goals fill in for you.</p>
    <form id="welcome-form" class="welcome-form"><input id="welcome-rsn" placeholder="Your Old School name" autocomplete="off" spellcheck="false" maxlength="12" required><button class="btn gold">Load my account</button></form>
    <p class="small">Only public data is used. Your ticks and settings stay in this browser.</p></div></div>
    <div class="section-title">How it works</div>
    <div class="tiles how">
      <div class="tile"><h3>1 · Load your account</h3><div class="small muted">Levels, XP, boss kills and clues come from the Old School hiscores. Ironman, Hardcore and Ultimate accounts are spotted automatically; tick "group ironman" in the sidebar for a group ironman.</div></div>
      <div class="tile"><h3>2 · Follow the quest route</h3><div class="small muted">Quests in the order of the OSRS Wiki's Optimal quest guide (or its Ironman version), with its "train X to Y" steps in between, split into four phases.</div></div>
      <div class="tile"><h3>3 · Train the gaps</h3><div class="small muted">When a level is short, the route says what to train on. The Training page follows each skill's wiki training guide and works out how many actions and how long.</div></div>
      <div class="tile"><h3>4 · Track goals</h3><div class="small muted">Barrows gloves, Fairy rings, Piety, Prifddinas, the Fire and Infernal capes, diaries and the max cape. Pick one to aim for and the Dashboard tells you what to do next.</div></div>
    </div>
    <div class="panel card cant-see"><h3>✋ What the site can and can't see</h3><div class="small">The OSRS hiscores share levels, XP, boss kill counts and clue counts, but <b>not quests</b>. If you use the free <a href="https://oldschool.runescape.wiki/w/RuneScape:WikiSync" target="_blank" rel="noopener">WikiSync</a> plugin in RuneLite, your quests and diaries fill in by themselves. Without it, tick quests on the Quest route ("✔ Done everything up to here" makes it quick). Some quests are ticked for you from boss kills (Vorkath means Dragon Slayer II, for example) and marked <span class="tag auto">auto</span>. Things nothing can see (your bank, items, minigames) are marked <span class="tag manual">✋ tick yourself</span>.</div></div>
    <p class="small muted">Colors: <span class="st-red">red</span> = can't start yet · <span class="st-yellow">yellow</span> = ready · <span class="st-green">green</span> = done. All guides and data come from the Old School RuneScape Wiki.</p>`;
  const acc = knownAccounts();
  if (acc.length) $(".welcome-form").insertAdjacentHTML("afterend", `<p class="small">Or pick up where you left off: ${acc.map(a => `<button class="btn small acct-go" data-n="${esc(a.name)}">${esc(a.name)}</button>`).join(" ")}</p>`);
  $$(".acct-go").forEach(b => b.onclick = e => { e.preventDefault(); useAccount(b.dataset.n); });
  $("#welcome-rsn").focus();
  $("#welcome-form").onsubmit = e => { e.preventDefault(); $("#rsn").value = $("#welcome-rsn").value; importPlayer(true); };
}
function targetPlan(g) {
  const order = [], seen = new Set();
  for (const qn of goalQuests(g)) questClosure(qn, order, seen);
  const quests = order.filter(q => D.quests.quests[q] && !questDone(q)).sort((a, b) => (D.quests.quests[a].order ?? 9999) - (D.quests.quests[b].order ?? 9999));
  const need = {}; const add = (sk, l) => { if (l > (need[sk] || 0)) need[sk] = l; };
  for (const r of goalSkillReqs(g)) add(r.skill, r.level);
  for (const qn of quests) for (const r of questReqs(D.quests.quests[qn])) add(r.skill, r.level);
  const gaps = Object.entries(need).filter(([sk, l]) => realLevel(sk) < l).map(([sk, l]) => ({ skill: sk, to: l })).sort((a, b) => (b.to - realLevel(b.skill)) - (a.to - realLevel(a.skill)));
  return { quests, gaps };
}
function nextStepsCard(R) {
  const tg = S.target && goalById(S.target);
  const next = tg && !goalMet(tg) ? tg : goalById((R.steps.find(x => x.kind === "goal" && x.status !== "green") || {}).id);
  const mode = S.playMode || "focus";
  const opts = activeGoals().filter(g => !goalMet(g));
  const byP = {}; for (const g of opts) (byP[g.phase] = byP[g.phase] || []).push(g);
  const sel = `<select id="target-pick" title="Saved with this account"><option value="">Next goal on the route</option>${Object.keys(byP).sort().map(p => `<optgroup label="${esc(PHASES[p])}">${byP[p].map(g => `<option value="${g.id}" ${S.target === g.id ? "selected" : ""}>${esc(g.title)}</option>`).join("")}</optgroup>`).join("")}</select>`;
  if (!next) return `<div class="season panel"><div class="season-top"><div><div class="eyebrow">Aiming for</div>${sel}</div></div><p>Every goal on your route is done.</p></div>`;
  const plan = tg && !goalMet(tg) ? targetPlan(next) : (() => {
    const open = R.steps.filter(x => x.status !== "green" && x.kind !== "info").slice(0, 40), need = {};
    for (const st of R.steps.filter(x => x.status !== "green").slice(0, 40)) for (const t of st.train || []) if (t.to > (need[t.skill] || 0)) need[t.skill] = t.to;
    return { quests: open.filter(x => x.kind === "quest").map(x => x.name), gaps: Object.entries(need).filter(([k, l]) => realLevel(k) < l).map(([k, l]) => ({ skill: k, to: l })) };
  })();
  const qRow = qn => { const q = D.quests.quests[qn], st = R.steps.find(x => x.name === qn); const ok = st ? st.status === "yellow" : q.prereq_quests.every(questDone) && questReqs(q).every(r => realLevel(r.skill) >= r.level);
    return `<li><a href="${q.quick_guide}" target="_blank" rel="noopener">${esc(qn)}</a> ${ok ? `<span class="tag ok">can start</span>` : `<span class="small muted">needs other steps first</span>`}</li>`; };
  const gapRow = (g, how) => `<li><a href="#" class="go-skill" data-s="${g.skill}" data-to="${g.to}">${sIcon(g.skill)}${g.skill} ${realLevel(g.skill)} → ${g.to}</a> · <span class="small">${how}</span></li>`;
  let body;
  if (mode === "focus") {
    const qs = plan.quests.slice(0, 4), gs = plan.gaps.slice(0, 3);
    body = `<div class="small muted">Hands-on play: the next quests and the guide's fastest training.</div>
      ${qs.length ? `<b class="small">Quests, in Optimal quest guide order</b><ol class="todo">${qs.map(qRow).join("")}</ol>` : ""}
      ${gs.length ? `<b class="small">Train (wiki guide)</b><ul class="todo">${gs.map(g => gapRow(g, esc(trainHint({ skill: g.skill, fromXp: XP[g.skill] }).method))).join("")}</ul>` : ""}
      ${!qs.length && !gs.length ? `<p class="small">No quests or levels left for this; just finish its other steps.</p>` : ""}`;
  } else {
    const onPath = plan.gaps.map(g => ({ g, m: afkOption(g.skill, realLevel(g.skill)) })).filter(x => x.m).slice(0, 4);
    const used = new Set(onPath.map(x => x.g.skill));
    const other = SKILLS().filter(k => !used.has(k) && realLevel(k) < 99).map(k => ({ k, m: afkOption(k, realLevel(k)) })).filter(x => x.m).sort((a, b) => realLevel(a.k) - realLevel(b.k)).slice(0, 4);
    body = `<div class="small muted">Low-attention play: training the wiki's guides call AFK.</div>
      ${onPath.length ? `<b class="small">AFK training that helps this goal</b><ul class="todo">${onPath.map(x => gapRow(x.g, `<a href="${x.m.wiki}" target="_blank" rel="noopener">${esc(x.m.method)}</a> (AFK)`)).join("")}</ul>` : `<p class="small">${plan.gaps.length ? "The wiki guides list no AFK method for the levels still needed; switch to Focus for those." : "No more levels needed for this."}</p>`}
      ${other.length ? `<b class="small">Other AFK training at your levels</b> <span class="small muted">(helps toward the max cape)</span><ul class="todo">${other.map(x => `<li><a href="#" class="go-skill" data-s="${x.k}" data-to="${Math.min(99, realLevel(x.k) + 5)}">${sIcon(x.k)}${x.k} ${realLevel(x.k)}</a> · <a class="small" href="${x.m.wiki}" target="_blank" rel="noopener">${esc(x.m.method)}</a></li>`).join("")}</ul>` : ""}`;
  }
  return `<div class="season panel"><div class="season-top"><div><div class="eyebrow">What to do next · aiming for</div>${sel}${tg ? "" : `<div class="season-goal"><b>${esc(next.title)}</b></div>`}</div>
      <div class="mode-switch" role="tablist"><button data-mode="focus" class="${mode === "focus" ? "on" : ""}">Focus</button><button data-mode="afk" class="${mode === "afk" ? "on" : ""}">AFK</button></div></div>${body}</div>`;
}
/* ---- QoL: data age, gains since last visit, share links ---- */
function parseWhen(v) { if (!v) return NaN; return new Date(/T|Z|\+/.test(v) ? v : String(v).replace(" ", "T") + "Z").getTime(); }
function importedAge() { const t = parseWhen(S.imported?.at); return isNaN(t) ? Infinity : Date.now() - t; }
function snapshot() {
  return { at: new Date().toISOString(), xp: Object.fromEntries(SKILLS().map(k => [k, XP[k] || 0])),
    quests: QUEST_LIST().filter(q => questDone(q.name)).map(q => q.name), qp: qpNow(), cb: combatLevel(), total: totalLevel() };
}
function agoText(ms) { const h = ms / 36e5; return h < 1 ? "less than an hour ago" : h < 48 ? `${Math.round(h)} hours ago` : `${Math.round(h / 24)} days ago`; }
function gainsCard() {
  const b = S.baseline; if (!b || !S.imported) return "";
  const now = snapshot();
  const lv = SKILLS().map(k => [k, lvlFor(k, b.xp[k] || 0), realLevel(k), (XP[k] || 0) - (b.xp[k] || 0)]).filter(x => x[3] > 0).sort((a, c) => c[3] - a[3]);
  const newQ = now.quests.filter(q => !b.quests.includes(q));
  const xpTot = lv.reduce((a, x) => a + x[3], 0);
  const since = `since your last visit (${agoText(Date.now() - parseWhen(b.at))})`;
  if (!lv.length && !newQ.length) return `<div class="panel card gains"><h3>Since last time</h3><div class="small muted">No new XP or quests ${since}. Play a bit and come back!</div></div>`;
  return `<div class="panel card gains"><h3>Since last time <span class="small muted">${esc(since)}</span></h3>
    <div class="gains-top"><span class="big good">+${fmt(xpTot)} xp</span>${now.total > b.total ? `<span class="chip ok">Total +${now.total - b.total}</span>` : ""}${now.cb > b.cb ? `<span class="chip ok">${sIcon("Combat")}Combat ${b.cb} → ${now.cb}</span>` : ""}${now.qp > b.qp ? `<span class="chip ok"><img src="${iconFile("Quest point icon.png")}">+${now.qp - b.qp} QP</span>` : ""}</div>
    <div class="gains-list">${lv.slice(0, 12).map(([k, a, c, x]) => `<span class="gain">${sIcon(k)}<b>${k}</b> ${c > a ? `${a} → ${c}` : c} <span class="small muted">+${fmt(x)}</span></span>`).join("")}</div>
    ${newQ.length ? `<div class="small" style="margin-top:6px">Quests finished: ${newQ.map(q => `<b>${esc(q)}</b>`).join(", ")}</div>` : ""}</div>`;
}
function shareUrl() { return location.origin + location.pathname + "?rsn=" + encodeURIComponent(S.rsn || ""); }
function copyShare() { const u = shareUrl(); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast("Link copied. Anyone who opens it sees " + S.rsn + "'s page."), () => prompt("Copy this link:", u)); }

function renderHome() {
  parkInfobox();
  const R = ROUTE = buildRoute();
  const open = R.steps.filter(s => s.status !== "green" && s.kind !== "info");
  const next = open[0], nextTrain = R.steps.find(s => s.status !== "green" && s.train.length);
  let hero;
  if (!next) hero = `<div><div class="eyebrow">All caught up</div><h2>Every step on your route is done</h2><p>Add a goal under Goals &amp; diaries.</p></div>`;
  else {
    const title = next.kind === "quest" ? next.name : next.kind === "act" ? next.row.label : "★ " + goalById(next.id).title;
    const q = next.kind === "quest" ? D.quests.quests[next.name] : null;
    const sub = next.train.length ? "First: " + next.train.map(t => `train ${t.skill} ${t.from} → ${t.to}`).join(", ") + "." : (PHASES[next.phase] || "");
    hero = `<div><div class="eyebrow">Next up · ${esc(PHASES[next.phase] || "")}</div><h2>${esc(title)}</h2><p>${esc(sub)}</p>
      ${q ? `<p class="small" style="margin-top:6px"><a href="${q.wiki}" target="_blank" rel="noopener">Wiki</a> · <a href="${q.quick_guide}" target="_blank" rel="noopener">Quick guide</a></p>` : ""}</div><button class="btn gold" id="go-next">Open in the route →</button>`;
  }
  const byPhase = {}; R.steps.filter(s => s.kind !== "info").forEach(s => (byPhase[s.phase] = byPhase[s.phase] || []).push(s));
  const tiles = Object.keys(byPhase).sort().map(p => { const st = byPhase[p], d = st.filter(s => s.status === "green").length, ng = st.find(x => x.kind === "goal" && x.status !== "green");
    return `<div class="tile" data-go="route" data-phase="${p}"><h3>${esc(PHASES[p])}</h3><div class="big">${d} / ${st.length}</div><div class="small muted">steps done${ng ? `<br>Next goal: <b>${esc(goalById(ng.id).title)}</b>` : ""}</div><div class="xpbar"><div style="width:${(100 * d / st.length).toFixed(1)}%"></div></div></div>`; }).join("");
  const maxed = SKILLS().filter(k => realLevel(k) >= 99).length, to99 = SKILLS().reduce((a, k) => a + Math.max(0, xpFor(k, 99) - XP[k]), 0);
  const upcoming = open.slice(0, 8).map((s, i) => `<div class="nl"><span class="num">${i + 1}</span><span class="st-${s.status}">${s.kind === "quest" ? esc(s.name) : s.kind === "act" ? esc(s.row.label) : "★ " + esc(goalById(s.id).title)}</span>${s.kind === "quest" ? `<a class="qlink" href="${D.quests.quests[s.name].quick_guide}" target="_blank" rel="noopener">Guide ↗</a>` : ""}${s.train.length ? `<span class="small train" style="margin-left:auto">needs ${s.train.map(t => `${t.skill} ${t.to}`).join(", ")}</span>` : ""}</div>`).join("");
  const ticks = [];
  for (const g of activeGoals().filter(g => !goalMet(g))) for (const x of manualTodo(g)) ticks.push({ g, ...x });
  const ticked = [];
  for (const g of activeGoals()) (g.requires || []).forEach((r, i) => { if (!isManualReq(r)) return; const k = r.type === "diary" ? `diary:${r.area}:${r.tier}` : `${g.id}:${i}`; if (S.reqDone[k]) ticked.push({ g, r, k }); });
  const tickedHtml = ticked.length ? `<details class="tick-done"><summary class="nl small">✔ Completed (${ticked.length})</summary>${ticked.map(x => `<div class="nl tick"><input type="checkbox" class="reqdone" data-k="${x.k}" checked><span><b>${esc(x.g.title)}</b> · ${esc(x.r.text || "")}</span></div>`).join("")}</details>` : "";
  const tickList = ticks.slice(0, 10).map(x => `<div class="nl tick"><input type="checkbox" class="reqdone" data-k="${x.k}"><span><b>${esc(x.g.title)}</b> · ${esc(x.r.text || "")}</span>${x.r.wiki ? `<a class="qlink" href="${x.r.wiki}" target="_blank" rel="noopener">Wiki ↗</a>` : ""}</div>`).join("");
  const syncNote = hasSync() ? "" : `<div class="panel card small">📜 <b>Quests aren't on the OSRS hiscores.</b> Tick yours on the <a href="#route">Quest route</a> ("✔ Done everything up to here" is quickest), or turn on the <a href="https://oldschool.runescape.wiki/w/RuneScape:WikiSync" target="_blank" rel="noopener">WikiSync</a> plugin in RuneLite and press Refresh stats.</div>`;
  const strip = `<div class="acct-strip">${accountBadge()}<b>${esc(S.rsn)}</b><span>Total ${totalLevel()}</span><span>Combat ${combatLevel()}</span><span>QP ${qpNow()}</span></div>`;
  const phaseSum = Object.keys(byPhase).sort().map(p => { const st = byPhase[p]; return `P${p} ${st.filter(s => s.status === "green").length}/${st.length}`; }).join(" · ");
  $("#view").innerHTML = `${strip}<div class="home-top"><div class="home-main"><div class="hero">${hero}</div>${syncNote}${gainsCard()}${nextStepsCard(R)}</div><div class="home-side">${mfold("stats", "Levels and stats", `Total ${totalLevel()} · Combat ${combatLevel()} · QP ${qpNow()}`, "")}</div></div>${glancePanel()}
    ${mfold("phases", "Your route by phase", phaseSum, `<div class="section-title">Your route by phase</div><div class="tiles">${tiles}
      <div class="tile" data-go="max"><h3>Max cape</h3><div class="big">${maxed} / ${SKILLS().length}</div><div class="small muted">skills at 99 · ${fmt(to99)} xp to go</div><div class="xpbar"><div style="width:${maxPct().toFixed(1)}%"></div><span>${maxPct().toFixed(1)}%</span></div></div>
      <div class="tile" data-go="training"><h3>Next training gap</h3><div class="small muted">${nextTrain ? `<b class="train">${sIcon(nextTrain.train[0].skill)}${nextTrain.train[0].skill} ${realLevel(nextTrain.train[0].skill)} → ${nextTrain.train[0].to}</b><br>${esc(trainHint(nextTrain.train[0]).method)}` : "Nothing to train right now"}</div></div></div>`)}
    ${mfold("upcoming", "Coming up · tick yourself", `${open.length} steps left · ${ticks.length} to tick`, `<div class="grid2 eq"><div><div class="section-title">Coming up</div><div class="panel next-list">${upcoming || `<div class="nl muted">Nothing left.</div>`}</div></div>
      <div><div class="section-title">✋ Tick these off yourself <span class="small muted">(${ticks.length})</span></div><div class="panel next-list manual-list"><div class="nl small muted">Things no API shares (items, minigames, some kills). Tick each one once it's done.</div>${tickList || `<div class="nl muted">Nothing to tick right now.</div>`}${ticks.length > 10 ? `<div class="nl small muted">…and ${ticks.length - 10} more further along.</div>` : ""}${tickedHtml}</div></div></div>`)}`;
  const side = $(".home-side details"); if (side && IB) side.appendChild(IB);
  $$("#view .reqdone").forEach(c => c.onchange = () => { S.reqDone[c.dataset.k] = c.checked; save(); refresh(); });
  bindXpCard();
  $$(".g-card").forEach(c => c.onclick = e => { if (e.target.closest("a,summary,details")) return; showTab(c.dataset.go); });
  $$(".mode-switch button").forEach(b => b.onclick = () => { S.playMode = b.dataset.mode; save(); renderHome(); });
  const tp = $("#target-pick"); if (tp) tp.onchange = e => { S.target = e.target.value || null; save(); refresh(); };
  $$(".go-skill").forEach(a => a.onclick = e => { e.preventDefault(); S.trainSkill = a.dataset.s; S.trainFrom = null; S.trainTo = +a.dataset.to; save(); showTab("training"); });
  if ($("#go-next")) $("#go-next").onclick = () => { S.phaseOpen = S.phaseOpen || {}; S.phaseOpen[next.phase] = true; S.openRows[stepKey(next)] = true; save(); showTab("route"); jumpToRow(stepKey(next)); };
  $$(".tile[data-go]").forEach(t => t.onclick = () => {
    if (t.dataset.phase) { S.phaseOpen = S.phaseOpen || {}; S.phaseOpen[t.dataset.phase] = true; save(); }
    if (t.dataset.go === "training" && nextTrain) { S.trainSkill = nextTrain.train[0].skill; S.trainFrom = nextTrain.train[0].from; S.trainTo = nextTrain.train[0].to; save(); }
    showTab(t.dataset.go);
    if (t.dataset.phase) setTimeout(() => { const b = $(`.phase-toggle[data-p="${t.dataset.phase}"]`); if (b) b.scrollIntoView({ block: "start" }); }, 50);
  });
}
function jumpToRow(key) { setTimeout(() => { const r = $$(".row").find(x => x.dataset.key === key); if (r) { const dg = r.closest("details"); if (dg) dg.open = true; r.scrollIntoView({ block: "center" }); r.classList.add("flash"); setTimeout(() => r.classList.remove("flash"), 1600); } }, 60); }

/* ---------------- search ---------------- */
function setupSearch() {
  const box = $("#search"), out = $("#search-results");
  let items = [], sel = 0;
  const pick = r => {
    if (!r) return;
    out.hidden = true; box.value = ""; box.blur();
    if (r.kind === "wiki") return window.open("https://oldschool.runescape.wiki/?search=" + encodeURIComponent(r.key), "_blank", "noopener");
    if (r.kind === "skill") { S.trainSkill = r.key; S.trainFrom = null; S.trainTo = Math.min(99, realLevel(r.key) + 1); save(); return showTab("training"); }
    const st = buildRoute().steps.find(s => stepKey(s) === r.key);
    if (st) { S.phaseOpen = S.phaseOpen || {}; S.phaseOpen[st.phase] = true; S.openRows[r.key] = true; save(); showTab("route"); jumpToRow(r.key); }
    else if (r.kind === "goal") showTab("goals"); else window.open(D.quests.quests[r.key].wiki, "_blank");
  };
  const run = () => {
    const q = box.value.trim().toLowerCase();
    if (q.length < 2) { out.hidden = true; return; }
    const res = [];
    for (const k of SKILLS()) if (k.toLowerCase().includes(q)) res.push({ kind: "skill", label: k, key: k });
    for (const g of allGoals()) if (g.title.toLowerCase().includes(q)) res.push({ kind: "goal", label: g.title, key: g.id });
    for (const n of Object.keys(D.quests.quests)) if (n.toLowerCase().includes(q)) res.push({ kind: D.quests.quests[n].type, label: n, key: n });
    res.sort((a, b) => (a.label.toLowerCase().startsWith(q) ? 0 : 1) - (b.label.toLowerCase().startsWith(q) ? 0 : 1));
    items = res.slice(0, 12); items.push({ kind: "wiki", label: `Search the OSRS Wiki for "${box.value.trim()}" ↗`, key: box.value.trim() }); sel = 0;
    out.innerHTML = items.length ? items.map((r, i) => `<a href="#" data-i="${i}" class="${i === 0 ? "sel" : ""}">${r.kind === "skill" ? sIcon(r.key) : ""}${esc(r.label)}<span class="kind">${r.kind}</span></a>`).join("") : `<a class="muted">No matches</a>`;
    out.hidden = false;
    $$("a[data-i]", out).forEach(a => a.onmousedown = e => { e.preventDefault(); pick(items[+a.dataset.i]); });
  };
  box.oninput = run; box.onfocus = run;
  box.onblur = () => setTimeout(() => { out.hidden = true; }, 150);
  box.onkeydown = e => {
    if (out.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : items.length - 1)) % Math.max(1, items.length); $$("a[data-i]", out).forEach((a, i) => a.classList.toggle("sel", i === sel)); }
    if (e.key === "Enter") { e.preventDefault(); pick(items[sel]); }
    if (e.key === "Escape") out.hidden = true;
  };
}
async function init() {
  load();
  const names = ["quests", "goals", "combat", "prices", "meta", "guides"];
  const res = await Promise.all(names.map(n => fetch(`/data/${n}.json`).then(r => r.json())));
  names.forEach((n, i) => D[n] = res[i]);
  for (const n of ["diaries", "ca"]) D[n] = await fetch(`/data/${n}.json`).then(r => r.ok ? r.json() : null).catch(() => null);
  GUIDES = D.guides;
  $("#rsn").value = S.rsn;
  $("#btn-import").onclick = () => { if (!S.rsn && !$("#rsn").value.trim()) return toast("Type an Old School name first, then press Enter or Load."); if (S.rsn && !$("#rsn").value.trim()) $("#rsn").value = S.rsn; importPlayer(true); };
  $("#rsn").onkeydown = e => { if (e.key === "Enter") importPlayer(true); };
  $("#btn-load").onclick = () => importPlayer(true);
  $("#rsn").oninput = e => {
    const v = $("#rsn").value.trim(), known = knownAccounts().find(a => a.name.toLowerCase() === v.toLowerCase());
    if (known && e.inputType !== "insertText" && e.inputType !== "deleteContentBackward" && v.toLowerCase() !== (S.rsn || "").toLowerCase()) return useAccount(known.name);
    $("#btn-load").classList.toggle("ready", !!v && v.toLowerCase() !== (S.rsn || "").toLowerCase());
  };
  $("#btn-load2").onclick = () => { $("#rsn").value = $("#rsn2").value; importPlayer(true); document.body.classList.remove("nav-open"); };
  $$(".tabs button").forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $("#menu-btn").onclick = () => document.body.classList.toggle("nav-open");
  window.addEventListener("popstate", () => { const t = location.hash.slice(1); if (PAGES[t] && t !== TAB) { TAB = t; refresh(); } });
  setupSearch();
  acctMenu($("#rsn"), n => useAccount(n));
  acctMenu($("#rsn2"), n => useAccount(n));
  $("#rsn2").value = S.rsn;
  $("#rsn2").onkeydown = e => { if (e.key === "Enter") { $("#rsn").value = e.target.value; importPlayer(true); document.body.classList.remove("nav-open"); } };
  $("#footer").innerHTML = `Data from the <a href="https://oldschool.runescape.wiki" target="_blank" rel="noopener">Old School RuneScape Wiki</a> (CC BY-NC-SA 3.0); skill and item icons © Jagex, via the wiki. Stats: Old School hiscores and WikiSync. Prices: OSRS Wiki real-time prices. Wiki data ${esc(niceDate(D.meta.built_at))}. Not affiliated with Jagex.`;
  if (S.imported) $("#import-status").textContent = `Updated ${niceDate(S.imported.at)}`;
  refresh();
  loadItems().then(() => { if (S.bank && (TAB === "bank" || TAB === "combat")) refresh(); });
  const shared = new URLSearchParams(location.search).get("rsn");
  if (shared) { history.replaceState(null, "", location.pathname + location.hash); if (shared.toLowerCase() !== (S.rsn || "").toLowerCase()) { $("#rsn").value = shared; return importPlayer(true); } }
  // a new visit: remember where the account was, so the Dashboard can show what's new since then
  if (S.rsn && S.imported && (!S.baseline || Date.now() - parseWhen(S.baseline.seen || S.baseline.at) > 3 * 36e5)) S.baseline = snapshot();
  if (S.baseline) { S.baseline.seen = new Date().toISOString(); save(); }
  if (S.rsn && importedAge() > 5 * 60e3) importPlayer(false);
  // coming back to an open tab later: refresh then too
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.rsn && importedAge() > 30 * 60e3) importPlayer(false); });
}
init();

// Keep the sidebar tucked exactly under the header, whatever height the header wraps to.
(function syncHeaderHeight() {
  const set = () => { const m = document.querySelector(".masthead"); if (m) document.documentElement.style.setProperty("--mh", m.offsetHeight + "px"); };
  set(); window.addEventListener("resize", set); window.addEventListener("load", set);
  if (window.ResizeObserver) { const m = document.querySelector(".masthead"); if (m) new ResizeObserver(set).observe(m); }
})();

// Phone layout: bottom tab bar, name chip, search behind an icon, and tables that turn into cards.
(function phoneLayout() {
  $$(".bottombar button[data-tab]").forEach(b => b.onclick = () => showTab(b.dataset.tab));
  const more = $(".bottombar [data-more]"); if (more) more.onclick = () => document.body.classList.toggle("nav-open");
  const chip = $("#name-chip"); if (chip) chip.onclick = () => { document.body.classList.add("nav-open"); setTimeout(() => $("#rsn2")?.focus(), 150); };
  const sb = $("#search-btn"); if (sb) sb.onclick = () => { const on = document.body.classList.toggle("search-open"); if (on) $("#search").focus(); };
  $("#search")?.addEventListener("blur", () => setTimeout(() => { if (!$("#search").value) document.body.classList.remove("search-open"); }, 200));
  // Tapping outside the open menu closes it.
  document.addEventListener("click", e => { if (document.body.classList.contains("nav-open") && !e.target.closest(".sidebar, .bottombar, #menu-btn, #name-chip")) document.body.classList.remove("nav-open"); });
  // Simple tables (one header row, no merged cells) get a label on each cell so CSS can show them as cards on phones.
  const label = () => $$("#view table").forEach(t => {
    if (t.classList.contains("ipath-t") || t.classList.contains("max-table") || t.dataset.stack) return;
    const rows = [...t.rows], head = rows[0];
    if (!head || rows.length < 2 || [...head.cells].some(c => c.tagName !== "TH") || head.cells.length < 3) return;
    if (t.querySelector("[colspan]:not([colspan='1']),[rowspan]:not([rowspan='1'])")) return;
    const names = [...head.cells].map(c => c.textContent.trim());
    rows.slice(1).forEach(r => [...r.cells].forEach((c, i) => { if (names[i]) c.dataset.label = names[i]; }));
    head.classList.add("stack-head"); t.classList.add("stack"); t.dataset.stack = "1";
  });
  const v = $("#view"); if (v && window.MutationObserver) new MutationObserver(() => requestAnimationFrame(label)).observe(v, { childList: true, subtree: true });
  label();
})();
