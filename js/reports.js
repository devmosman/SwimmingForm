"use strict";
/* Reports over the federation dataset. Each report builds one plain "doc" object
   ({title, sub, stats, sections, chart}) that the screen, the Excel export and the PDF export all read. */
const repState = {type: "swimmer", group: "", group2: "", season: 0, season2: 0, sw: -1, evKey: "", meet: -1, ev: "", course: 0, cat: "", q: "", gender: -1, limit: 30, roster: "current", year: 0, only: "all"};
let repDoc = null;
const REP_TYPES = [["swimmer", "ملف السباح"], ["group", "تقرير المجموعة"], ["ages", "أعمار المجموعة"], ["promo", "ترحيل الفئات العمرية"], ["meet", "تقرير بطولة"], ["rank", "الترتيب"], ["compare", "مقارنة"]];
const GENDER_AR = g => g === 0 ? "رجال" : g === 1 ? "سيدات" : "الجنسان";
/* Federation age bands. The category is the calendar year minus the birth year (checked against every 2026 result in the extract), so everyone moves on 1 January. */
/* Written "7-8" with no spaces so the two numbers keep their order inside right-to-left text. */
const BANDS = ["أقل من 7", "7-8", "9-10", "11-12", "13-14", "15-17", "18 فأكثر"];
const CAT_AR = (k, unit) => k.replace(/(\d+) - (\d+) years/, unit === false ? "$1-$2" : "$1-$2 سنة").replace(" years", unit === false ? "" : " سنة");
const bandOf = age => age < 7 ? 0 : age <= 8 ? 1 : age <= 10 ? 2 : age <= 12 ? 3 : age <= 14 ? 4 : age <= 17 ? 5 : 6;
const CAT_ORDER = s => parseInt(s, 10) || 999;
const seasonOf = i => SSF.meets[SSF.cols.meet[i]].season, dateOf = i => SSF.meets[SSF.cols.meet[i]].date;
const medalsOf = rows => { const m = [0, 0, 0, 0], c = SSF.cols; rows.forEach(i => m[c.medal[i]]++); return m; };
const distinct = (rows, col) => { const s = new Set(); rows.forEach(i => { const v = SSF.cols[col][i]; if (!(col === "sw" && v < 0)) s.add(v); }); return s; };
const groupById = id => groups.find(g => g.id === id) || null;
const scopeName = g => g ? g.name : "كل المملكة";

/* ---------- report builders ---------- */
function docSwimmer(si, evKey){
  const c = SSF.cols, rows = SSF.bySw[si].slice().reverse(), ok = rows.filter(i => c.st[i] === 0 && c.t[i] > 0), md = medalsOf(rows), best = new Map();
  ok.forEach(i => { const k = c.ev[i] + ":" + c.course[i], b = best.get(k); if (!b) best.set(k, {i, n: 1}); else { b.n++; if (c.t[i] < c.t[b.i]) b.i = i; } });
  const pbs = [...best.entries()].sort((a, b) => { const A = SSF.events[c.ev[a[1].i]], B = SSF.events[c.ev[b[1].i]]; return A.localeCompare(B, "en", {numeric: true}) || c.course[a[1].i] - c.course[b[1].i]; });
  const year = new Date().getFullYear(), by = +SSF.sw.dob[si].slice(0, 4), age = by ? year - by : null;
  const band = age == null ? "" : BANDS[bandOf(age)];
  let chart = null; const key = evKey && best.has(evKey) ? evKey : (pbs.length ? pbs.slice().sort((a, b) => b[1].n - a[1].n)[0][0] : "");
  if (key) { const [e, co] = key.split(":").map(Number), pts = ok.filter(i => c.ev[i] === e && c.course[i] === co).map(i => ({x: dateOf(i), y: c.t[i]})).sort((a, b) => a.x < b.x ? -1 : 1);
    chart = {title: `تطور الزمن: ${EVENT_AR(SSF.events[e])} (${COURSE_AR[co]})`, pts, key}; }
  return {title: `ملف السباح: ${swName(si)}`, file: `ملف_السباح_${SSF.sw.aff[si]}`,
    sub: [`${SSF.sw.en[si]} · رقم الانتساب ${SSF.sw.aff[si]} · الميلاد ${SSF.sw.dob[si]} · ${SSF.sw.nat[si]}`, `النادي الحالي: ${clubName(SSF.swClub[si])}` + (band ? ` · فئة ${year}: ${band}` : "")],
    warn: SSF.sw.dobs && SSF.sw.dobs[si].includes("|") ? `تنبيه: رقم الانتساب ${SSF.sw.aff[si]} يظهر في ملفات الاتحاد بأكثر من تاريخ ميلاد (${SSF.sw.dobs[si].split("|").join("، ")}). قد يكون تصحيحًا للتاريخ، وقد تكون النتائج لأكثر من سباح.` : "",
    stats: [["رقم الانتساب", String(SSF.sw.aff[si])], ["بطولات", distinct(rows, "meet").size], ["سباحات", rows.length], ["ذهب", md[1]], ["فضة", md[2]], ["برونز", md[3]], ["أفضل FINA", Math.max(0, ...ok.map(i => c.fina[i]))]],
    chart, chartOptions: pbs.map(([k, b]) => [k, `${EVENT_AR(SSF.events[c.ev[b.i]])} (${COURSE_AR[c.course[b.i]]})`]),
    sections: [
      {title: "أفضل الأزمنة", cols: ["السباق", "المسبح", "أفضل زمن", "التاريخ", "البطولة", "FINA", "مشاركات"], w: [3, 1.2, 1.6, 1.8, 4, 1, 1.3],
        rows: pbs.map(([, b]) => [EVENT_AR(SSF.events[c.ev[b.i]]), COURSE_AR[c.course[b.i]], fmtT(c.t[b.i]), dateOf(b.i), SSF.meets[c.meet[b.i]].name, c.fina[b.i] || "", b.n])},
      {title: "سجل النتائج", list: true, cols: ["التاريخ", "البطولة", "السباق", "المسبح", "الدور", "الزمن", "زمن التسجيل", "الفرق", "المركز", "الميدالية", "FINA", "النادي"], w: [1.8, 3.2, 2.2, 1, 1.3, 1.4, 1.8, 1.1, 1, 1.3, 1, 2.2],
        rows: rows.map(i => [dateOf(i), SSF.meets[c.meet[i]].name, EVENT_AR(SSF.events[c.ev[i]]), COURSE_AR[c.course[i]], c.round[i] === 9 ? "نهائي" : "تصفيات", c.st[i] ? STATUS_AR[c.st[i]] : fmtT(c.t[i]), fmtT(c.e[i]),
          c.st[i] === 0 && c.t[i] > 0 && c.e[i] > 0 ? ((c.t[i] - c.e[i]) / 100).toFixed(2) : "", c.rank[i] || "", MEDAL_AR[c.medal[i]], c.fina[i] || "", clubName(c.club[i])])}]};
}
/* "انتقل" when the club a result was achieved with is not the swimmer's current club. Two codes of the same group (one club under several codes) do not count as a move. */
const MOVED = "انتقل", MOVED_NOTE = "الصفوف المظللة: النتيجة تحققت مع نادٍ غير النادي الحالي للسباح.";
function movedFlag(clubAt, sw, sel){ const cur = SSF.swClub[sw]; if (cur === clubAt || cur === 65535 || clubAt === 65535 || clubAt === SSF.natClub || cur === SSF.natClub) return ""; return sel && sel.clubs.has(cur) && sel.clubs.has(clubAt) ? "" : MOVED; }
function swAgg(rows){ const c = SSF.cols, m = new Map();
  rows.forEach(i => { const s = c.sw[i]; if (s < 0) return; let a = m.get(s); if (!a) m.set(s, a = {s, n: 0, g: 0, sv: 0, b: 0, best: -1, club: c.club[i], last: "", mc: new Map()});
    a.n++; if (c.medal[i] === 1) a.g++; else if (c.medal[i] === 2) a.sv++; else if (c.medal[i] === 3) a.b++;
    if (c.medal[i]) { let k = a.mc.get(c.club[i]); if (!k) a.mc.set(c.club[i], k = [0, 0, 0, 0]); k[c.medal[i]]++; }
    if (c.st[i] === 0 && c.fina[i] > 0 && (a.best < 0 || c.fina[i] > c.fina[a.best])) a.best = i; const d = dateOf(i); if (d >= a.last) { a.last = d; a.club = c.club[i]; } });
  return [...m.values()]; }
function docGroup(g, season, gender){
  const sel = groupSel(g), medalClubs = a => [...a.mc.entries()].map(([cl, k]) => `${clubName(cl) || "—"}: ${k[1]} ذ، ${k[2]} ف، ${k[3]} ب`).join(" | ");
  const c = SSF.cols, all = rowsOf(g, 0, gender), rows = season ? all.filter(i => seasonOf(i) === season) : all, md = medalsOf(rows), agg = swAgg(rows), cat = new Map();
  rows.forEach(i => { const k = SSF.cats[c.cat[i]] + "|" + c.g[i]; let a = cat.get(k); if (!a) cat.set(k, a = {cat: SSF.cats[c.cat[i]], g: c.g[i], sw: new Set(), n: 0, m: [0, 0, 0, 0]}); if (c.sw[i] >= 0) a.sw.add(c.sw[i]); a.n++; a.m[c.medal[i]]++; });
  const bySeason = new Map(); all.forEach(i => { const y = seasonOf(i); let a = bySeason.get(y); if (!a) bySeason.set(y, a = []); a.push(i); });
  return {title: `تقرير المجموعة: ${g.name}`, file: `تقرير_${g.name}`, sub: [`${season ? `موسم ${season}` : `كل المواسم (${SSF.from.slice(0, 4)}–${SSF.to.slice(0, 4)})`} · ${GENDER_AR(gender)}`, `أكواد الأندية: ${g.clubs.join("، ") || "—"}` + (g.swimmers.length ? ` · ${g.swimmers.length} لاعب بالاسم` : "")],
    stats: [["سباحون", agg.length], ["سباحات", rows.length], ["بطولات", distinct(rows, "meet").size], ["ذهب", md[1]], ["فضة", md[2]], ["برونز", md[3]]],
    sections: [
      {title: "حسب الفئة العمرية والجنس", cols: ["الفئة", "الجنس", "سباحون", "سباحات", "ذهب", "فضة", "برونز"], w: [2.4, 1.4, 1.4, 1.4, 1, 1, 1],
        rows: [...cat.values()].sort((a, b) => CAT_ORDER(a.cat) - CAT_ORDER(b.cat) || a.g - b.g).map(a => [CAT_AR(a.cat), a.g ? "سيدات" : "رجال", a.sw.size, a.n, a.m[1], a.m[2], a.m[3]])},
      {title: "أفضل السباحين بنقاط FINA", list: true, flagCol: 10, note: MOVED_NOTE, cols: ["#", "السباح", "رقم الانتساب", "الميلاد", "النادي وقت السباق", "النادي الحالي", "FINA", "السباق", "الزمن", "التاريخ", "تغيّر النادي"], w: [.7, 3.2, 1.4, 1.1, 2.4, 2.4, 1, 2.3, 1.4, 1.7, 1.3],
        rows: agg.filter(a => a.best >= 0).sort((a, b) => c.fina[b.best] - c.fina[a.best]).map((a, k) => [k + 1, swName(a.s), SSF.sw.aff[a.s], SSF.sw.dob[a.s].slice(0, 4), clubName(c.club[a.best]), clubName(SSF.swClub[a.s]), c.fina[a.best], `${EVENT_AR(SSF.events[c.ev[a.best]])} (${COURSE_AR[c.course[a.best]]})`, fmtT(c.t[a.best]), dateOf(a.best), movedFlag(c.club[a.best], a.s, sel)])},
      {title: "جدول الميداليات", list: true, flagCol: 10, note: MOVED_NOTE, cols: ["#", "السباح", "رقم الانتساب", "الميلاد", "ذهب", "فضة", "برونز", "المجموع", "حصل عليها مع", "النادي الحالي", "تغيّر النادي"], w: [.7, 3.2, 1.4, 1.1, .9, .9, .9, 1.1, 4.2, 2.4, 1.3],
        rows: agg.filter(a => a.g + a.sv + a.b).sort((a, b) => b.g - a.g || b.sv - a.sv || b.b - a.b).map((a, k) => [k + 1, swName(a.s), SSF.sw.aff[a.s], SSF.sw.dob[a.s].slice(0, 4), a.g, a.sv, a.b, a.g + a.sv + a.b, medalClubs(a), clubName(SSF.swClub[a.s]), [...a.mc.keys()].some(cl => movedFlag(cl, a.s, sel)) ? MOVED : ""])},
      {title: "النشاط حسب الموسم", cols: ["الموسم", "سباحون", "سباحات", "بطولات", "ذهب", "فضة", "برونز"], w: [1.4, 1.4, 1.4, 1.4, 1, 1, 1],
        rows: [...bySeason.entries()].sort((a, b) => b[0] - a[0]).map(([y, r]) => { const m = medalsOf(r); return [y, distinct(r, "sw").size, r.length, distinct(r, "meet").size, m[1], m[2], m[3]]; })}]};
}
function docMeet(g, mi, gender){
  const c = SSF.cols, m = SSF.meets[mi], sel = g ? groupSel(g) : null, rows = [];
  for (let i = 0; i < SSF.n; i++) if (c.meet[i] === mi && !(gender >= 0 && c.g[i] !== gender) && (!sel || sel.clubs.has(c.club[i]) || (c.sw[i] >= 0 && sel.sws.has(c.sw[i])))) rows.push(i);
  let pb = 0, first = 0, faster = 0; const note = new Map();
  rows.forEach(i => { if (c.st[i] !== 0 || !(c.t[i] > 0)) return; if (c.e[i] > 0 && c.t[i] < c.e[i]) faster++; const s = c.sw[i]; if (s < 0) return;
    let prev = Infinity, bestHere = Infinity; SSF.bySw[s].forEach(j => { if (c.ev[j] !== c.ev[i] || c.course[j] !== c.course[i] || c.st[j] !== 0 || !(c.t[j] > 0)) return; if (c.meet[j] === mi) bestHere = Math.min(bestHere, c.t[j]); else if (dateOf(j) < m.date) prev = Math.min(prev, c.t[j]); });
    if (c.t[i] !== bestHere) return; if (prev === Infinity) { note.set(i, "أول زمن"); first++; } else if (c.t[i] < prev) { note.set(i, `رقم شخصي (−${((prev - c.t[i]) / 100).toFixed(2)})`); pb++; } });
  const md = medalsOf(rows), who = i => c.sw[i] >= 0 ? swName(c.sw[i]) : (c.relay[i] ? `تتابع ${clubName(c.club[i])}` : "غير مسجل");
  rows.sort((a, b) => who(a).localeCompare(who(b), "ar") || c.ev[a] - c.ev[b] || c.round[a] - c.round[b]);
  return {title: `تقرير بطولة: ${m.name}`, file: `تقرير_بطولة_${m.id}`, sub: [`${m.date} · ${m.region} · ${m.level}`, `النطاق: ${scopeName(g)} · ${GENDER_AR(gender)}`],
    stats: [["سباحون", distinct(rows, "sw").size], ["سباحات", rows.length], ["ذهب", md[1]], ["فضة", md[2]], ["برونز", md[3]], ["أرقام شخصية", pb], ["أسرع من زمن التسجيل", faster]],
    sections: [{title: "النتائج", list: true, cols: ["السباح", "رقم الانتساب", "السباق", "الدور", "الفئة", "الزمن", "زمن التسجيل", "الفرق", "المركز", "الميدالية", "FINA", "ملاحظة"], w: [3.1, 1.4, 2.2, 1.3, 1.2, 1.4, 1.8, 1.1, 1, 1.3, 1, 2.5],
      rows: rows.map(i => [who(i), c.sw[i] >= 0 ? SSF.sw.aff[c.sw[i]] : "", EVENT_AR(SSF.events[c.ev[i]]), c.round[i] === 9 ? "نهائي" : "تصفيات", CAT_AR(SSF.cats[c.cat[i]], false), c.st[i] ? STATUS_AR[c.st[i]] : fmtT(c.t[i]), fmtT(c.e[i]),
        c.st[i] === 0 && c.t[i] > 0 && c.e[i] > 0 ? ((c.t[i] - c.e[i]) / 100).toFixed(2) : "", c.rank[i] || "", MEDAL_AR[c.medal[i]], c.fina[i] || "", note.get(i) || ""])}]};
}
function docRank(g, st){
  const c = SSF.cols, ev = SSF.events.indexOf(st.ev), cat = st.cat ? SSF.cats.indexOf(st.cat) : -1, sel = g ? groupSel(g) : null, best = new Map();
  for (let i = 0; i < SSF.n; i++) { if (c.ev[i] !== ev || c.course[i] !== st.course || (st.gender >= 0 && c.g[i] !== st.gender) || c.relay[i] || c.st[i] !== 0 || !(c.t[i] > 0) || c.sw[i] < 0) continue;
    if (cat >= 0 && c.cat[i] !== cat) continue; if (st.season && seasonOf(i) !== st.season) continue; if (sel && !sel.clubs.has(c.club[i]) && !sel.sws.has(c.sw[i])) continue;
    const b = best.get(c.sw[i]); if (b === undefined || c.t[i] < c.t[b]) best.set(c.sw[i], i); }
  const list = [...best.values()].sort((a, b) => c.t[a] - c.t[b]), top = list;
  return {title: `الترتيب: ${EVENT_AR(st.ev)} (${COURSE_AR[st.course]})`, file: `ترتيب_${st.ev.replace(/\s+/g, "_")}`,
    sub: [`${GENDER_AR(st.gender)} · ${st.cat ? CAT_AR(st.cat) : "كل الفئات"} · ${st.season || "كل المواسم"}`, `النطاق: ${scopeName(g)} · أفضل زمن لكل سباح`],
    stats: [["سباحون في الترتيب", list.length], ["أفضل زمن", top.length ? fmtT(c.t[top[0]]) : "—"]],
    sections: [{title: "الترتيب", list: true, flagCol: 11, note: MOVED_NOTE, cols: ["#", "السباح", "رقم الانتساب", "الجنس", "الميلاد", "النادي وقت السباق", "النادي الحالي", "الزمن", "FINA", "التاريخ", "البطولة", "تغيّر النادي"], w: [.7, 3.1, 1.4, 1, 1.1, 2.3, 2.3, 1.4, 1, 1.7, 2.8, 1.3],
      rows: top.map((i, k) => [k + 1, swName(c.sw[i]), SSF.sw.aff[c.sw[i]], c.g[i] ? "سيدات" : "رجال", SSF.sw.dob[c.sw[i]].slice(0, 4), clubName(c.club[i]), clubName(SSF.swClub[c.sw[i]]), fmtT(c.t[i]), c.fina[i] || "", dateOf(i), SSF.meets[c.meet[i]].name, movedFlag(c.club[i], c.sw[i], sel)])}]};
}
function docCompare(a, sa, b, sb, gender){
  const c = SSF.cols, side = (g, season) => { const rows = rowsOf(g, season || 0, gender), md = medalsOf(rows), f = rows.filter(i => c.st[i] === 0 && c.fina[i] > 0).map(i => c.fina[i]), cats = new Map();
    rows.forEach(i => { if (c.sw[i] < 0) return; const k = SSF.cats[c.cat[i]]; if (!cats.has(k)) cats.set(k, new Set()); cats.get(k).add(c.sw[i]); });
    return {v: [distinct(rows, "sw").size, rows.length, distinct(rows, "meet").size, md[1], md[2], md[3], md[1] + md[2] + md[3], f.length ? Math.round(f.reduce((x, y) => x + y, 0) / f.length) : 0, f.length ? Math.max(...f) : 0], cats}; };
  const A = side(a, sa), B = side(b, sb), la = `${a.name} ${sa || "كل المواسم"}`, lb = `${b.name} ${sb || "كل المواسم"}`, names = ["سباحون", "سباحات", "بطولات", "ذهب", "فضة", "برونز", "مجموع الميداليات", "متوسط نقاط FINA", "أعلى نقاط FINA"];
  const cats = [...new Set([...A.cats.keys(), ...B.cats.keys()])].sort((x, y) => CAT_ORDER(x) - CAT_ORDER(y));
  return {title: "مقارنة", file: "مقارنة", sub: [`أ: ${la}`, `ب: ${lb}`, GENDER_AR(gender)], stats: [],
    sections: [{title: "المؤشرات", cols: ["المؤشر", "أ", "ب", "الفرق (أ − ب)"], w: [3, 1.6, 1.6, 1.8], rows: names.map((n, i) => [n, A.v[i], B.v[i], A.v[i] - B.v[i]])},
      {title: "السباحون حسب الفئة العمرية", cols: ["الفئة", "أ", "ب"], w: [3, 1.6, 1.6], rows: cats.map(k => [CAT_AR(k), (A.cats.get(k) || new Set()).size, (B.cats.get(k) || new Set()).size])}]};
}

/* Swimmers of a group. "current": the swimmer's latest club is one of the group's clubs (listed swimmers always count). "all": anyone who ever swam for it. */
function groupRoster(g, mode, season, gender){
  const c = SSF.cols, sel = groupSel(g), set = new Set(sel.sws), active = season ? new Set() : null;
  for (let i = 0; i < SSF.n; i++) { const s = c.sw[i]; if (s < 0) continue; if (active && seasonOf(i) === season) active.add(s);
    if (sel.clubs.has(c.club[i]) && (mode === "all" || sel.clubs.has(SSF.swClub[s]))) set.add(s); }
  return [...set].filter(s => (!active || active.has(s)) && !(gender === 0 && SSF.sw.sex[s] !== "M") && !(gender === 1 && SSF.sw.sex[s] !== "F")); }
const rosterSub = (g, st) => `${st.roster === "all" ? "كل من سبح للمجموعة" : "السباحون الحاليون"} · ${st.season ? `شاركوا في موسم ${st.season}` : "أي موسم"} · ${GENDER_AR(st.gender)}`;
const lastSwim = s => { const r = SSF.bySw[s]; return r.length ? dateOf(r[r.length - 1]) : ""; };
const sexAr = s => SSF.sw.sex[s] === "F" ? "سيدات" : SSF.sw.sex[s] === "M" ? "رجال" : "";
function docAges(g, st){
  const Y = st.year, list = groupRoster(g, st.roster, st.season, st.gender), known = list.filter(s => +SSF.sw.dob[s].slice(0, 4) > 1900), by = s => +SSF.sw.dob[s].slice(0, 4);
  const cat = BANDS.map(() => [0, 0]), yr = new Map(); let sum = 0;
  known.forEach(s => { const a = Y - by(s), f = SSF.sw.sex[s] === "F" ? 1 : 0; cat[bandOf(a)][f]++; sum += a; if (!yr.has(by(s))) yr.set(by(s), [0, 0]); yr.get(by(s))[f]++; });
  known.sort((a, b) => bandOf(Y - by(a)) - bandOf(Y - by(b)) || (SSF.sw.dob[a] < SSF.sw.dob[b] ? 1 : -1));
  return {title: `أعمار المجموعة: ${g.name}`, file: `أعمار_${g.name}_${Y}`, sub: [`سنة الاحتساب ${Y} (العمر = ${Y} − سنة الميلاد)`, rosterSub(g, st)],
    stats: [["سباحون", list.length], ["رجال", list.filter(s => SSF.sw.sex[s] === "M").length], ["سيدات", list.filter(s => SSF.sw.sex[s] === "F").length], ["متوسط العمر", known.length ? (sum / known.length).toFixed(1) : "—"], ["بلا تاريخ ميلاد", list.length - known.length]],
    sections: [
      {title: `حسب الفئة العمرية ${Y}`, cols: ["الفئة", "رجال", "سيدات", "المجموع"], w: [2.4, 1.4, 1.4, 1.4], rows: BANDS.map((b, i) => [b, cat[i][0], cat[i][1], cat[i][0] + cat[i][1]]).filter(r => r[3])},
      {title: "حسب سنة الميلاد", cols: ["سنة الميلاد", `العمر في ${Y}`, "الفئة", "رجال", "سيدات", "المجموع"], w: [1.6, 1.6, 1.8, 1.2, 1.2, 1.4],
        rows: [...yr.entries()].sort((a, b) => b[0] - a[0]).map(([y, v]) => [y, Y - y, BANDS[bandOf(Y - y)], v[0], v[1], v[0] + v[1]])},
      {title: "قائمة السباحين", list: true, cols: ["#", "السباح", "رقم الانتساب", "تاريخ الميلاد", "العمر", "الفئة", "الجنس", "النادي الحالي", "آخر مشاركة", "سباحات"], w: [.7, 3.4, 1.5, 1.8, 1, 1.3, 1.1, 2.6, 1.8, 1.1],
        rows: known.map((s, k) => [k + 1, swName(s), SSF.sw.aff[s], SSF.sw.dob[s], Y - by(s), BANDS[bandOf(Y - by(s))], sexAr(s), clubName(SSF.swClub[s]), lastSwim(s), SSF.bySw[s].length])}]};
}
function docPromo(g, st){
  const Y = st.year, N = Y + 1, list = groupRoster(g, st.roster, st.season, st.gender), by = s => +SSF.sw.dob[s].slice(0, 4), known = list.filter(s => by(s) > 1900);
  const sum = BANDS.map(() => ({now: 0, stay: 0, out: 0, inn: 0, next: 0})); let movers = 0;
  const rows = known.map(s => { const a = bandOf(Y - by(s)), b = bandOf(N - by(s)); sum[a].now++; sum[b].next++; if (a === b) sum[a].stay++; else { sum[a].out++; sum[b].inn++; movers++; } return {s, a, b}; });
  rows.sort((x, y) => (y.a !== y.b) - (x.a !== x.b) || x.b - y.b || (SSF.sw.dob[x.s] < SSF.sw.dob[y.s] ? 1 : -1));
  const shown = st.only === "movers" ? rows.filter(r => r.a !== r.b) : rows;
  return {title: `ترحيل الفئات العمرية: ${g.name}`, file: `ترحيل_${g.name}_${Y}_${N}`, sub: [`من ${Y} إلى ${N}. الفئة = السنة − سنة الميلاد، والترحيل في 1 يناير ${N}.`, rosterSub(g, st) + (st.only === "movers" ? " · المترحّلون فقط" : "")],
    stats: [["سباحون", known.length], ["يترحّلون", movers], ["يبقون في فئتهم", known.length - movers], ["بلا تاريخ ميلاد", list.length - known.length]],
    sections: [
      {title: "ملخص الترحيل", cols: ["الفئة", `العدد في ${Y}`, "يبقون", "يغادرونها", "ينضمون إليها", `العدد في ${N}`], w: [2, 1.5, 1.2, 1.4, 1.5, 1.5], rows: BANDS.map((b, i) => [b, sum[i].now, sum[i].stay, sum[i].out, sum[i].inn, sum[i].next]).filter(r => r[1] || r[5])},
      {title: st.only === "movers" ? "السباحون المترحّلون" : "السباحون", list: true, cols: ["#", "السباح", "رقم الانتساب", "تاريخ الميلاد", "الجنس", `العمر ${Y}`, `الفئة ${Y}`, `العمر ${N}`, `الفئة ${N}`, "الحالة", "النادي الحالي"], w: [.7, 3.2, 1.4, 1.8, 1, 1.1, 1.3, 1.1, 1.3, 1.3, 2.4],
        rows: shown.map((r, k) => [k + 1, swName(r.s), SSF.sw.aff[r.s], SSF.sw.dob[r.s], sexAr(r.s), Y - by(r.s), BANDS[r.a], N - by(r.s), BANDS[r.b], r.a === r.b ? "يبقى" : "يترحّل", clubName(SSF.swClub[r.s])])}]};
}

/* ---------- screen ---------- */
function selectEl(id, label, options, value, onchange){ const s = el("select", {id});
  options.forEach(([v, t]) => { const o = el("option", {value: v}, t); if (String(v) === String(value)) o.selected = true; s.append(o); });
  s.addEventListener("change", () => onchange(s.value)); return el("label", {class: "f"}, label, s); }
function renderRepControls(){
  const host = $("rep-controls"); if (!host) return; host.replaceChildren(); const st = repState, out = $("rep-out");
  $("rep-export").hidden = true; repDoc = null;
  if (!SSF) { out.replaceChildren(el("div", {class: "panel empty"}, "ارفع بيانات الاتحاد من شاشة «بيانات الاتحاد» لتظهر التقارير هنا.")); return; }
  const rerender = () => renderRepControls(), gOpts = groups.map(g => [g.id, g.name]), seasons = [[0, "كل المواسم"], ...SSF.seasons.map(y => [y, String(y)])];
  const genderSel = () => selectEl("r-gender", "الجنس", [[-1, "الكل"], [0, "رجال"], [1, "سيدات"]], st.gender, v => { st.gender = +v; rerender(); });
  const limitSel = () => selectEl("r-limit", "عدد السجلات في القوائم", [[25, "أفضل 25"], [30, "أفضل 30"], [50, "أفضل 50"], [100, "أفضل 100"], [0, "كل البيانات"]], st.limit, v => { st.limit = +v; rerender(); });
  host.append(selectEl("r-type", "نوع التقرير", REP_TYPES, st.type, v => { st.type = v; rerender(); }));
  const needGroup = ["group", "compare", "ages", "promo"].includes(st.type);
  if (needGroup && !groups.length) { out.replaceChildren(el("div", {class: "panel empty"}, "هذا التقرير يحتاج مجموعة. أنشئ مجموعة من شاشة «المجموعات».")); return; }
  if (st.type === "swimmer") {
    host.append(selectEl("r-group", "النطاق", [["", "كل المملكة"], ...gOpts], st.group, v => { st.group = v; rerender(); }), genderSel());
    const q = el("input", {id: "r-q", placeholder: "اسم السباح أو رقم الانتساب", autocomplete: "off"}); q.value = st.q; host.append(el("label", {class: "f"}, "بحث عن سباح", q));
    const res = el("div", {class: "picks", id: "r-res"}); host.append(res);
    const fill = () => { res.replaceChildren(); st.q = q.value; if (!q.value.trim()) return; const g = groupById(st.group), sel = g ? groupSel(g) : null, sex = st.gender === 0 ? "M" : st.gender === 1 ? "F" : "";
      let allowed = null; if (sel) { allowed = new Set(sel.sws); const c = SSF.cols; for (let i = 0; i < SSF.n; i++) if (c.sw[i] >= 0 && sel.clubs.has(c.club[i])) allowed.add(c.sw[i]); }
      searchIdx(SSF.swKey, q.value, i => SSF.bySw[i].length, 400).list.filter(i => (!allowed || allowed.has(i)) && (!sex || SSF.sw.sex[i] === sex)).slice(0, 10).forEach(i => res.append(el("button", {class: "pick", type: "button", onclick: () => { st.sw = i; st.evKey = ""; st.q = ""; rerender(); }},
        `${swName(i)} · ${SSF.sw.aff[i]} · ${SSF.sw.dob[i].slice(0, 4)} · ${clubName(SSF.swClub[i])}`))); };
    q.addEventListener("input", fill); fill();
    if (st.sw < 0 || st.sw >= SSF.sw.aff.length) { out.replaceChildren(el("div", {class: "panel empty"}, "ابحث عن سباح واختره لعرض ملفه.")); return; }
    repDoc = docSwimmer(st.sw, st.evKey);
    if (repDoc.chartOptions.length) host.append(selectEl("r-ev", "سباق منحنى التطور", repDoc.chartOptions, repDoc.chart ? repDoc.chart.key : "", v => { st.evKey = v; rerender(); }));
    host.append(limitSel());
  } else if (st.type === "group") {
    if (!groupById(st.group)) st.group = groups[0].id;
    host.append(selectEl("r-group", "المجموعة", gOpts, st.group, v => { st.group = v; rerender(); }), selectEl("r-season", "الموسم", seasons, st.season, v => { st.season = +v; rerender(); }), genderSel(), limitSel());
    repDoc = docGroup(groupById(st.group), st.season, st.gender);
  } else if (st.type === "ages" || st.type === "promo") {
    if (!groupById(st.group)) st.group = groups[0].id; const maxY = SSF.seasons[0] || new Date().getFullYear(); if (!st.year) st.year = maxY;
    const years = []; for (let y = maxY + 2; y >= maxY - 3; y--) years.push([y, st.type === "promo" ? `من ${y} إلى ${y + 1}` : String(y)]);
    host.append(selectEl("r-group", "المجموعة", gOpts, st.group, v => { st.group = v; rerender(); }), selectEl("r-year", st.type === "promo" ? "الترحيل" : "سنة الاحتساب", years, st.year, v => { st.year = +v; rerender(); }),
      selectEl("r-roster", "السباحون", [["current", "الحاليون (آخر نادٍ لهم ضمن المجموعة)"], ["all", "كل من سبح للمجموعة"]], st.roster, v => { st.roster = v; rerender(); }),
      selectEl("r-season", "شاركوا في موسم", [[0, "أي موسم"], ...SSF.seasons.map(y => [y, String(y)])], st.season, v => { st.season = +v; rerender(); }), genderSel());
    if (st.type === "promo") host.append(selectEl("r-only", "العرض", [["all", "كل السباحين"], ["movers", "المترحّلون فقط"]], st.only, v => { st.only = v; rerender(); }));
    host.append(limitSel());
    repDoc = st.type === "ages" ? docAges(groupById(st.group), st) : docPromo(groupById(st.group), st);
  } else if (st.type === "meet") {
    host.append(selectEl("r-group", "النطاق", [["", "كل المملكة"], ...gOpts], st.group, v => { st.group = v; st.meet = -1; rerender(); }));
    const g = groupById(st.group); let meets = SSF.meetOrder;
    if (g) { const has = distinct(rowsOf(g), "meet"); meets = meets.filter(i => has.has(i)); }
    if (!meets.length) { out.replaceChildren(el("div", {class: "panel empty"}, "لا توجد بطولات لهذه المجموعة.")); return; }
    if (!meets.includes(st.meet)) st.meet = meets[0];
    host.append(selectEl("r-meet", "البطولة", meets.map(i => [i, `${SSF.meets[i].date.replace(/-/g, "/")} · ${SSF.meets[i].name} · ${SSF.meets[i].region}`]), st.meet, v => { st.meet = +v; rerender(); }), genderSel(), limitSel());
    repDoc = docMeet(g, st.meet, st.gender);
  } else if (st.type === "rank") {
    const evs = SSF.events.filter(e => e && !/ x /.test(e)).sort((a, b) => a.localeCompare(b, "en", {numeric: true})); if (!evs.includes(st.ev)) st.ev = evs.includes("50m Freestyle") ? "50m Freestyle" : evs[0];
    const cats = SSF.cats.filter(Boolean).sort((a, b) => CAT_ORDER(a) - CAT_ORDER(b));
    host.append(selectEl("r-group", "النطاق", [["", "كل المملكة"], ...gOpts], st.group, v => { st.group = v; rerender(); }), selectEl("r-ev", "السباق", evs.map(e => [e, EVENT_AR(e)]), st.ev, v => { st.ev = v; rerender(); }),
      selectEl("r-course", "المسبح", [[0, "50م"], [1, "25م"]], st.course, v => { st.course = +v; rerender(); }), genderSel(),
      selectEl("r-cat", "الفئة العمرية", [["", "كل الفئات"], ...cats.map(k => [k, CAT_AR(k)])], st.cat, v => { st.cat = v; rerender(); }), selectEl("r-season", "الموسم", seasons, st.season, v => { st.season = +v; rerender(); }), limitSel());
    repDoc = docRank(groupById(st.group), st);
  } else {
    if (!groupById(st.group)) st.group = groups[0].id; if (!groupById(st.group2)) st.group2 = (groups[1] || groups[0]).id;
    host.append(selectEl("r-group", "المجموعة أ", gOpts, st.group, v => { st.group = v; rerender(); }), selectEl("r-season", "موسم أ", seasons, st.season, v => { st.season = +v; rerender(); }),
      selectEl("r-group2", "المجموعة ب", gOpts, st.group2, v => { st.group2 = v; rerender(); }), selectEl("r-season2", "موسم ب", seasons, st.season2, v => { st.season2 = +v; rerender(); }), genderSel());
    repDoc = docCompare(groupById(st.group), st.season, groupById(st.group2), st.season2, st.gender);
  }
  /* The limit trims list tables only (rankings, rosters, results); summary tables always show in full. Exports carry exactly what is shown. */
  repDoc.sections.forEach(s => { s.total = s.rows.length; if (s.list && st.limit && s.rows.length > st.limit) s.rows = s.rows.slice(0, st.limit); });
  showDates(repDoc); renderDoc(repDoc);
}
/* ISO dates read backwards inside right-to-left text, so they are shown with slashes. */
const slashDate = v => typeof v === "string" ? v.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$1/$2/$3") : v;
function showDates(doc){ if (doc.warn) doc.sub.push(doc.warn); doc.sub = doc.sub.map(slashDate); doc.sections.forEach(s => s.rows.forEach(r => { for (let i = 0; i < r.length; i++) r[i] = slashDate(r[i]); })); }
const secCount = s => s.total > s.rows.length ? `${fmtN(s.rows.length)} من ${fmtN(s.total)}` : fmtN(s.rows.length);
function sectionCsv(s){ const q = v => { v = v == null ? "" : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return new Blob(["\uFEFF" + [s.cols, ...s.rows].map(r => r.map(q).join(",")).join("\r\n") + "\r\n"], {type: "text/csv"}); }
function openSwimmerReport(i){ repState.type = "swimmer"; repState.sw = i; repState.evKey = ""; repState.q = ""; repState.group = ""; location.hash = "#reports"; renderRepControls(); }
function renderDoc(doc){
  const out = $("rep-out"); out.replaceChildren(); $("rep-export").hidden = false;
  const head = el("section", {class: "panel"}, el("h2", {class: "rep-title"}, doc.title), ...doc.sub.map(s => el("p", {class: "meta"}, s)));
  if (doc.stats.length) head.append(el("div", {class: "stats wide"}, ...doc.stats.map(([l, v]) => el("div", {class: "stat"}, el("b", {}, typeof v === "number" ? fmtN(v) : String(v)), el("span", {}, l)))));
  out.append(head);
  if (doc.chart && doc.chart.pts.length > 1) { const cv = el("canvas", {class: "chart", width: 1000, height: 380, role: "img", "aria-label": doc.chart.title}); out.append(el("section", {class: "panel"}, el("h3", {class: "sec-title"}, doc.chart.title), cv)); drawLine(cv, doc.chart.pts); doc.chartCanvas = cv; }
  doc.sections.forEach(s => { const max = 2000, btn = el("button", {class: "btn small", type: "button"}, "تصدير CSV");
    btn.addEventListener("click", async () => { if (await saveFile(sectionCsv(s), `${doc.file}_${s.title}`.replace(/[\\/:*?"<>|\s]+/g, "_") + ".csv")) toast("حُفظ الجدول CSV."); });
    const sec = el("section", {class: "panel"}, el("div", {class: "bar", style: "justify-content:space-between;margin-bottom:10px"}, el("h3", {class: "sec-title", style: "margin:0"}, `${s.title} (${secCount(s)})`), s.rows.length ? btn : null));
    if (!s.rows.length) sec.append(el("p", {class: "hint"}, "لا توجد بيانات.")); else { if (s.note && s.rows.some(r => r[s.flagCol])) sec.append(el("p", {class: "hint moved-note"}, s.note)); sec.append(table(s.cols, s.rows.slice(0, max), s.flagCol)); }
    if (s.rows.length > max) sec.append(el("p", {class: "hint"}, `يظهر على الشاشة أول ${fmtN(max)} صف. التصدير يشمل كل الصفوف.`)); out.append(sec); });
}
function drawLine(cv, pts){
  const g = cv.getContext("2d"), W = cv.width, H = cv.height, cs = getComputedStyle(document.documentElement), col = n => cs.getPropertyValue(n).trim() || "#888", L = 90, R = 24, T = 20, B = 46;
  const ys = pts.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys), pad = Math.max(20, (hi - lo) * .12), y0 = lo - pad, y1 = hi + pad, t = pts.map(p => Date.parse(p.x)), t0 = t[0], t1 = t[t.length - 1] === t0 ? t0 + 864e5 : t[t.length - 1];
  const X = v => L + (v - t0) / (t1 - t0) * (W - L - R), Y = v => T + (v - y0) / (y1 - y0) * (H - T - B);   // faster (smaller) times sit higher
  g.clearRect(0, 0, W, H); g.font = `22px ${getComputedStyle(document.body).fontFamily}`; g.textBaseline = "middle"; g.direction = "ltr";
  for (let k = 0; k <= 4; k++) { const v = y0 + (y1 - y0) * k / 4, y = Y(v); g.strokeStyle = col("--line"); g.lineWidth = 1; g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.fillStyle = col("--muted"); g.textAlign = "right"; g.fillText(fmtT(Math.round(v)), L - 10, y); }
  g.textAlign = "left"; g.fillText(pts[0].x, L, H - 18); g.textAlign = "right"; g.fillText(pts[pts.length - 1].x, W - R, H - 18);
  g.strokeStyle = col("--lane"); g.lineWidth = 3; g.lineJoin = "round"; g.beginPath(); pts.forEach((p, i) => { const x = X(t[i]), y = Y(p.y); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  const bi = ys.indexOf(lo); pts.forEach((p, i) => { g.fillStyle = i === bi ? col("--float") : col("--lane"); g.beginPath(); g.arc(X(t[i]), Y(p.y), i === bi ? 8 : 4.5, 0, 7); g.fill(); });
  g.fillStyle = col("--ink"); g.direction = "rtl"; g.textAlign = X(t[bi]) > W / 2 ? "right" : "left"; g.fillText(`أفضل زمن ${fmtT(lo)}`, X(t[bi]) + (X(t[bi]) > W / 2 ? -14 : 14), Math.max(T + 12, Y(lo) - 18));
}

/* ---------- exports ---------- */
function reportXlsx(doc){
  const wb = XLSX.utils.book_new(); wb.Workbook = {Views: [{RTL: true}]}; const used = new Set();
  const add = (name, aoa) => { let n = name.replace(/[\\\/?*\[\]:]/g, " ").slice(0, 28) || "ورقة", k = 2; while (used.has(n)) n = name.slice(0, 25) + " " + k++; used.add(n);
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!views"] = [{RTL: true}]; ws["!cols"] = (aoa[0] || []).map((_, i) => ({wch: Math.min(40, Math.max(10, ...aoa.slice(0, 200).map(r => String(r[i] == null ? "" : r[i]).length + 2)))})); XLSX.utils.book_append_sheet(wb, ws, n); };
  add("ملخص", [[doc.title], ...doc.sub.map(s => [s]), [], ...doc.stats.map(([l, v]) => [l, v])]);
  doc.sections.forEach(s => add(s.title, [s.cols, ...s.rows]));
  return new Blob([XLSX.write(wb, {type: "array", bookType: "xlsx"})]);
}
async function reportPdf(doc){
  const W = 1240, H = 1754, M = 64, fam = getComputedStyle(document.body).fontFamily, pages = [], AR = /[؀-ۿ]/; let c, g, y;
  const page = () => { c = document.createElement("canvas"); c.width = W; c.height = H; g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.textBaseline = "middle"; pages.push(c); y = M; };
  const text = (t, x, yy, size, o = {}) => { t = String(t == null ? "" : t); g.font = `${o.bold ? 700 : 400} ${size}px ${fam}`; g.fillStyle = o.color || "#111"; g.textAlign = o.align || "right"; g.direction = AR.test(t) ? "rtl" : "ltr";
    if (o.maxW) while (t.length > 2 && g.measureText(t).width > o.maxW) t = t.slice(0, -2) + "…"; g.fillText(t, x, yy); };
  try { await document.fonts.load(`700 20px ${fam.split(",")[0]}`, "تقرير 0123"); } catch (e) {}
  page(); text(doc.title, W - M, y + 20, 36, {bold: true, maxW: W - 2 * M}); y += 58;
  doc.sub.forEach(s => { text(s, W - M, y + 12, 21, {color: "#444", maxW: W - 2 * M}); y += 32; });
  if (doc.stats.length) { y += 8; const n = doc.stats.length, cw = (W - 2 * M) / n; doc.stats.forEach(([l, v], i) => { const x = W - M - i * cw; g.fillStyle = "#EEF3F5"; g.fillRect(x - cw + 6, y, cw - 12, 78);
    text(typeof v === "number" ? fmtN(v) : v, x - cw / 2, y + 28, 28, {bold: true, align: "center"}); text(l, x - cw / 2, y + 60, 17, {color: "#555", align: "center", maxW: cw - 16}); }); y += 100; }
  if (doc.chartCanvas) { const h = Math.round((W - 2 * M) * doc.chartCanvas.height / doc.chartCanvas.width); text(doc.chart.title, W - M, y + 14, 22, {bold: true}); y += 34; g.fillStyle = "#fff"; g.drawImage(doc.chartCanvas, M, y, W - 2 * M, h); y += h + 18; }
  let budget = 4000;
  for (const s of doc.sections) {
    if (y + 150 > H - M) page(); text(`${s.title} (${secCount(s)})`, W - M, y + 16, 24, {bold: true}); y += 44;
    const tot = s.w.reduce((a, b) => a + b, 0), ws = s.w.map(v => v / tot * (W - 2 * M)), size = s.cols.length > 10 ? 13 : s.cols.length > 9 ? 15 : 17;
    const rowDraw = (cells, head, alt) => { const h = head ? 40 : 34; if (head) { g.fillStyle = "#0B3A53"; g.fillRect(M, y, W - 2 * M, h); } else if (s.flagCol != null && cells[s.flagCol]) { g.fillStyle = "#FBEBCD"; g.fillRect(M, y, W - 2 * M, h); } else if (alt) { g.fillStyle = "#F1F5F7"; g.fillRect(M, y, W - 2 * M, h); }
      let x = W - M; cells.forEach((v, i) => { text(v, x - ws[i] / 2, y + h / 2 + 1, size, {align: "center", bold: head, color: head ? "#fff" : "#111", maxW: ws[i] - 10}); x -= ws[i]; }); y += h; };
    if (s.note && s.rows.some(r => r[s.flagCol])) { text(s.note, W - M, y + 8, 16, {color: "#7A4A00"}); y += 30; }
    rowDraw(s.cols, true);
    for (let i = 0; i < s.rows.length && budget > 0; i++, budget--) { if (y + 34 > H - M - 30) { page(); rowDraw(s.cols, true); } rowDraw(s.rows[i], false, i % 2 === 1); }
    y += 26;
  }
  const out = []; for (let i = 0; i < pages.length; i++) { c = pages[i]; g = c.getContext("2d"); g.textBaseline = "middle"; text(`صفحة ${i + 1} من ${pages.length}`, W / 2, H - 34, 16, {align: "center", color: "#666"}); out.push({bytes: await canvasJpeg(c), w: W, h: H}); }
  return buildPdf(out);
}
function wireReports(){
  $("rep-xlsx").addEventListener("click", async () => { if (repDoc && await saveFile(reportXlsx(repDoc), `${repDoc.file}.xlsx`)) toast("حُفظ ملف الإكسيل."); });
  $("rep-pdf").addEventListener("click", async () => { if (!repDoc) return; const b = $("rep-pdf"); b.disabled = true; try { if (await saveFile(await reportPdf(repDoc), `${repDoc.file}.pdf`)) toast("حُفظ التقرير PDF."); } catch (e) { toast("تعذّر إنشاء ملف PDF."); } finally { b.disabled = false; } });
}
