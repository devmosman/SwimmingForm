"use strict";
/* Federation results: load/store the dataset, browse it, and manage report groups. */
let SSF = null, groups = [], fedTab = "sw", editGroup = null;
const normAr = s => (s || "").toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const fmtT = cs => { if (!(cs > 0)) return ""; const m = Math.floor(cs / 6000), s = (cs % 6000) / 100; return (m ? m + ":" + (s < 10 ? "0" : "") : "") + s.toFixed(2); };
const fmtN = n => (+n || 0).toLocaleString("en-US");
const MEDAL_AR = ["", "ذهبية", "فضية", "برونزية"], STATUS_AR = ["", "شطب", "لم يشارك", "غير صالح"];
const COURSE_AR = ["50م", "25م"];
const EVENT_AR = name => name.replace("Freestyle", "حرة").replace("Backstroke", "ظهر").replace("Breaststroke", "صدر").replace("Butterfly", "فراشة").replace("Medley", "متنوع").replace(/(\d+)m/g, "$1م").replace(" x ", " × ");
const swName = i => i < 0 ? "غير مسجل" : (SSF.sw.ar[i] || SSF.sw.en[i] || String(SSF.sw.aff[i]));
const clubName = i => i === 65535 ? "" : (SSF.clubs[i].ar || SSF.clubs[i].code);

function setSsf(d){
  const c = d.cols, nS = d.sw.aff.length, bySw = Array.from({length: nS}, () => []), clubRows = new Int32Array(d.clubs.length), meetRows = new Int32Array(d.meets.length), pair = new Set(), clubSw = new Int32Array(d.clubs.length);
  for (let i = 0; i < d.n; i++) { const s = c.sw[i], cl = c.club[i]; meetRows[c.meet[i]]++;
    if (s >= 0) bySw[s].push(i);
    if (cl !== 65535) { clubRows[cl]++; if (s >= 0) { const k = cl * 100000 + s; if (!pair.has(k)) { pair.add(k); clubSw[cl]++; } } } }
  const mdate = i => d.meets[c.meet[i]].date, swClub = new Uint16Array(nS).fill(65535);
  const nat = d.clubs.findIndex(x => x.code === "KSA");   // swims for the national team are not a change of club
  for (let s = 0; s < nS; s++) { const rows = bySw[s]; rows.sort((a, b) => mdate(a) < mdate(b) ? -1 : mdate(a) > mdate(b) ? 1 : a - b);
    for (let k = rows.length - 1; k >= 0; k--) { const cl = c.club[rows[k]]; if (cl !== 65535 && (cl !== nat || swClub[s] === 65535)) { swClub[s] = cl; if (cl !== nat) break; } } }
  const dates = d.meets.map(m => m.date).filter(Boolean).sort();
  SSF = Object.assign({}, d, {bySw, clubRows, clubSw, meetRows, swClub, affIdx: new Map(Array.from(d.sw.aff, (a, i) => [a, i])), clubIdx: new Map(d.clubs.map((x, i) => [x.code, i])),
    swKey: d.sw.ar.map((a, i) => normAr(a + " " + d.sw.en[i] + " " + d.sw.aff[i])), natClub: nat, clubKey: d.clubs.map(x => normAr(x.code + " " + x.ar)),
    meetOrder: d.meets.map((m, i) => i).sort((a, b) => d.meets[a].date < d.meets[b].date ? 1 : -1), seasons: [...new Set(d.meets.map(m => m.season))].sort((a, b) => b - a), from: dates[0] || "", to: dates[dates.length - 1] || ""});
}

/* ---------- import ---------- */
function runSsfImport(file, existing, onProgress){
  return new Promise((resolve, reject) => {
    let w; try { w = new Worker("js/ssf-worker.js"); } catch (e) { w = null; }
    const fallback = () => ssfParse(file, existing, onProgress).then(resolve, reject);
    if (!w) return fallback();
    let started = false;
    w.onmessage = ev => { const m = ev.data; started = true;
      if (m.progress != null) onProgress(m.progress, m.rows); else if (m.done) { w.terminate(); resolve(m.done); } else if (m.error) { w.terminate(); reject(new Error(m.error)); } };
    w.onerror = () => { w.terminate(); if (started) reject(new Error("تعذّرت قراءة الملف.")); else fallback(); };
    w.postMessage({file, existing});
  });
}
async function importSsf(){
  const f = $("fed-file").files[0]; if (!f) { toast("اختر ملف الاتحاد أولًا (zip أو csv)."); return; }
  const merge = $("fed-merge").checked && SSF, btn = $("fed-go"), bar = $("fed-bar"), msg = $("fed-msg"), t0 = performance.now();
  btn.disabled = true; bar.hidden = false; bar.value = 0; msg.textContent = "جارٍ القراءة…";
  try {
    const raw = merge ? await DB.get("ssf").catch(() => null) : null;
    const res = await runSsfImport(f, raw, (p, rows) => { bar.value = p; msg.textContent = `قُرئ ${fmtN(rows)} صف…`; });
    bar.value = 1; let stored = true; try { await DB.set("ssf", res.dataset); Store.askPersist(); } catch (e) { stored = false; }
    setSsf(res.dataset); $("fed-file").value = ""; renderFed(); renderGroups(); renderRepControls();
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    msg.textContent = `تم في ${secs} ث: ${fmtN(res.rowsRead)} صف مقروء` + (merge ? `، ${fmtN(res.added)} نتيجة جديدة.` : ".") + (stored ? "" : " تعذّر الحفظ على الجهاز، وستبقى البيانات حتى إغلاق الصفحة فقط.");
  } catch (e) { msg.textContent = e.message || "تعذّرت قراءة الملف."; }
  finally { btn.disabled = false; bar.hidden = true; }
}
async function clearSsf(){ try { await DB.del("ssf"); } catch (e) {} SSF = null; renderFed(); renderGroups(); renderRepControls(); toast("حُذفت بيانات الاتحاد من هذا الجهاز."); }

/* ---------- federation screen ---------- */
function searchIdx(keys, q, score, limit){ const k = normAr(q), parts = k ? k.split(" ") : [], out = [];
  for (let i = 0; i < keys.length; i++) if (parts.every(p => keys[i].includes(p))) out.push(i);
  out.sort((a, b) => score(b) - score(a)); return {total: out.length, list: out.slice(0, limit)}; }
function table(cols, rows, flagCol){ const t = el("table", {class: "tbl"}), tr = el("tr");
  cols.forEach(c => tr.append(el("th", {}, c))); t.append(el("thead", {}, tr)); const tb = el("tbody");
  rows.forEach(r => { const x = el("tr", flagCol != null && r[flagCol] ? {class: "moved"} : {}); r.forEach(v => x.append(el("td", {}, v instanceof Node ? v : (v == null ? "" : String(v))))); tb.append(x); }); t.append(tb);
  return el("div", {class: "tbl-wrap"}, t); }
function renderFed(){
  const has = !!SSF; $("fed-empty").hidden = has; $("fed-stats").hidden = !has; $("fed-browse").hidden = !has; $("fed-merge-row").hidden = !has; $("fed-clear").hidden = !has;
  if (!has) return;
  $("fs-n").textContent = fmtN(SSF.n); $("fs-m").textContent = fmtN(SSF.meets.length); $("fs-s").textContent = fmtN(SSF.sw.aff.length); $("fs-c").textContent = fmtN(SSF.clubs.length);
  const sd = v => v.replace(/-/g, "/");
  $("fed-range").textContent = `من ${sd(SSF.from)} إلى ${sd(SSF.to)}. آخر استيراد ${sd(SSF.importedAt.slice(0, 10))} من «${SSF.source}».`;
  document.querySelectorAll("#fed-tabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === fedTab));
  const q = $("fed-q").value, out = $("fed-list"); out.replaceChildren(); let res, tbl;
  if (fedTab === "sw") { res = searchIdx(SSF.swKey, q, i => SSF.bySw[i].length, 60);
    tbl = table(["السباح", "رقم الانتساب", "الميلاد", "النادي الحالي", "سباحات", ""], res.list.map(i => [el("span", {}, swName(i), el("small", {}, SSF.sw.en[i])), SSF.sw.aff[i], SSF.sw.dob[i].slice(0, 4), clubName(SSF.swClub[i]), SSF.bySw[i].length,
      el("button", {class: "btn small", type: "button", onclick: () => openSwimmerReport(i)}, "ملف السباح")])); }
  else if (fedTab === "cl") { res = searchIdx(SSF.clubKey, q, i => SSF.clubRows[i], 60);
    tbl = table(["النادي", "الكود", "سباحون", "سباحات", ""], res.list.map(i => [SSF.clubs[i].ar || "—", SSF.clubs[i].code, SSF.clubSw[i], fmtN(SSF.clubRows[i]),
      el("button", {class: "btn small", type: "button", onclick: () => openGroup(null, SSF.clubs[i])}, "إنشاء مجموعة")])); }
  else { const k = normAr(q), list = SSF.meetOrder.filter(i => { const m = SSF.meets[i]; return !k || normAr(m.name + " " + m.region + " " + m.date + " " + m.level).includes(k); }); res = {total: list.length, list: list.slice(0, 60)};
    tbl = table(["التاريخ", "البطولة", "المنطقة", "المستوى", "سباحات"], res.list.map(i => { const m = SSF.meets[i]; return [m.date.replace(/-/g, "/"), m.name, m.region, m.level, fmtN(SSF.meetRows[i])]; })); }
  out.append(tbl); $("fed-count").textContent = res.total > res.list.length ? `يظهر ${res.list.length} من ${fmtN(res.total)}. اكتب في البحث للتضييق.` : `${fmtN(res.total)} نتيجة.`;
}

/* ---------- groups ---------- */
const saveGroups = () => Store.set("groups", groups);
function groupSel(g){ const clubs = new Set(), sws = new Set(); if (!SSF || !g) return {clubs, sws};
  g.clubs.forEach(code => { const i = SSF.clubIdx.get(code); if (i !== undefined) clubs.add(i); });
  g.swimmers.forEach(a => { const i = SSF.affIdx.get(+a); if (i !== undefined) sws.add(i); }); return {clubs, sws}; }
/* Row indexes of a group (null group = everything), optionally one season. A row belongs to a group when the swim was for one of its clubs or by one of its listed swimmers. */
function rowsOf(g, season, gender){ const c = SSF.cols, out = [], sel = g ? groupSel(g) : null;
  for (let i = 0; i < SSF.n; i++) { if (season && SSF.meets[c.meet[i]].season !== season) continue; if (gender >= 0 && c.g[i] !== gender) continue;
    if (!sel || sel.clubs.has(c.club[i]) || (c.sw[i] >= 0 && sel.sws.has(c.sw[i]))) out.push(i); }
  return out; }
function renderGroups(){
  const out = $("grp-list"); out.replaceChildren();
  if (!groups.length) out.append(el("div", {class: "panel empty"}, SSF ? "لا توجد مجموعات. المجموعة تجمع أكواد أندية وأكاديميات أو قائمة لاعبين لتُبنى عليها التقارير." : "ارفع بيانات الاتحاد أولًا من شاشة «بيانات الاتحاد»، ثم أنشئ مجموعاتك."));
  groups.forEach(g => { let stat = "";
    if (SSF) { const rows = rowsOf(g), c = SSF.cols, sw = new Set(); rows.forEach(i => { if (c.sw[i] >= 0) sw.add(c.sw[i]); }); stat = `${fmtN(sw.size)} سباح · ${fmtN(rows.length)} سباحة`; }
    out.append(el("article", {class: "row ok", style: "grid-template-columns:1fr"}, el("div", {}, el("h3", {}, g.name), el("div", {class: "meta"}, `${g.clubs.length} كود نادٍ · ${g.swimmers.length} لاعب بالاسم` + (stat ? ` · ${stat}` : "")),
      el("div", {class: "pills"}, ...g.clubs.slice(0, 12).map(c => el("span", {class: "pill info"}, c))),
      el("div", {class: "rowbtns"}, el("button", {class: "btn small primary", type: "button", onclick: () => { repState.type = "group"; repState.group = g.id; location.hash = "#reports"; renderRepControls(); }}, "تقرير المجموعة"),
        el("button", {class: "btn small", type: "button", onclick: () => openGroup(g.id)}, "تعديل"), el("button", {class: "btn small danger", type: "button", onclick: () => { pendingDelete = {group: g.id}; $("confirm-text").textContent = `حذف المجموعة «${g.name}»؟`; $("dlg-confirm").showModal(); }}, "حذف"))))); });
  $("btn-grp-add").disabled = !SSF;
}
function openGroup(id, club){
  const g = groups.find(x => x.id === id); editGroup = g ? {id: g.id, name: g.name, clubs: [...g.clubs], swimmers: [...g.swimmers]} : {id: null, name: club ? (club.ar || club.code) : "", clubs: club ? [club.code] : [], swimmers: []};
  $("grp-title").textContent = g ? "تعديل المجموعة" : "مجموعة جديدة"; $("g-name").value = editGroup.name; $("g-club-q").value = ""; $("g-sw-q").value = ""; $("g-paste").value = "";
  renderGroupEdit(); $("dlg-group").showModal();
}
function renderGroupEdit(){
  const chips = (host, items, label, remove) => { host.replaceChildren(); items.forEach(v => host.append(el("button", {class: "chip", type: "button", title: "إزالة", onclick: () => { remove(v); renderGroupEdit(); }}, label(v) + " ✕"))); if (!items.length) host.append(el("span", {class: "hint"}, "لا شيء بعد")); };
  chips($("g-clubs"), editGroup.clubs, code => { const i = SSF.clubIdx.get(code); return i === undefined ? code : `${SSF.clubs[i].ar || code} (${code})`; }, v => editGroup.clubs = editGroup.clubs.filter(x => x !== v));
  chips($("g-sws"), editGroup.swimmers, a => { const i = SSF.affIdx.get(+a); return i === undefined ? `رقم ${a}` : `${swName(i)} (${a})`; }, v => editGroup.swimmers = editGroup.swimmers.filter(x => x !== v));
  const cr = $("g-club-res"); cr.replaceChildren(); const cq = $("g-club-q").value.trim();
  if (cq) searchIdx(SSF.clubKey, cq, i => SSF.clubRows[i], 12).list.filter(i => !editGroup.clubs.includes(SSF.clubs[i].code)).forEach(i => cr.append(el("button", {class: "pick", type: "button", onclick: () => { editGroup.clubs.push(SSF.clubs[i].code); renderGroupEdit(); }},
    `${SSF.clubs[i].ar || "—"} · ${SSF.clubs[i].code} · ${SSF.clubSw[i]} سباح`)));
  const sr = $("g-sw-res"); sr.replaceChildren(); const sq = $("g-sw-q").value.trim();
  if (sq) searchIdx(SSF.swKey, sq, i => SSF.bySw[i].length, 12).list.filter(i => !editGroup.swimmers.includes(SSF.sw.aff[i])).forEach(i => sr.append(el("button", {class: "pick", type: "button", onclick: () => { editGroup.swimmers.push(SSF.sw.aff[i]); renderGroupEdit(); }},
    `${swName(i)} · ${SSF.sw.aff[i]} · ${SSF.sw.dob[i].slice(0, 4)} · ${clubName(SSF.swClub[i])}`)));
}
function wireSsf(){
  $("fed-go").addEventListener("click", importSsf);
  $("fed-clear").addEventListener("click", () => { pendingDelete = {ssf: true}; $("confirm-text").textContent = "حذف بيانات الاتحاد من هذا الجهاز؟ المجموعات والاستمارات لا تتأثر."; $("dlg-confirm").showModal(); });
  $("fed-q").addEventListener("input", renderFed);
  document.querySelectorAll("#fed-tabs button").forEach(b => b.addEventListener("click", () => { fedTab = b.dataset.tab; $("fed-q").value = ""; renderFed(); }));
  $("btn-grp-add").addEventListener("click", () => openGroup(null));
  $("g-club-q").addEventListener("input", renderGroupEdit); $("g-sw-q").addEventListener("input", renderGroupEdit);
  $("g-paste-add").addEventListener("click", () => { const nums = (digitsOnlyKeepSep($("g-paste").value).match(/\d+/g) || []).map(Number); let add = 0, miss = 0;
    nums.forEach(a => { if (SSF.affIdx.has(a)) { if (!editGroup.swimmers.includes(a)) { editGroup.swimmers.push(a); add++; } } else miss++; });
    $("g-paste").value = ""; renderGroupEdit(); toast(`أُضيف ${add} لاعب.` + (miss ? ` ${miss} رقم غير موجود في بيانات الاتحاد.` : "")); });
  $("form-group").addEventListener("submit", e => { e.preventDefault(); const name = clean($("g-name").value);
    if (!name) { toast("اكتب اسم المجموعة."); $("g-name").focus(); return; }
    if (!editGroup.clubs.length && !editGroup.swimmers.length) { toast("أضف نادٍ واحدًا أو لاعبًا واحدًا على الأقل."); return; }
    const g = groups.find(x => x.id === editGroup.id); if (g) Object.assign(g, {name, clubs: editGroup.clubs, swimmers: editGroup.swimmers}); else groups.push({id: uid(), name, clubs: editGroup.clubs, swimmers: editGroup.swimmers});
    saveGroups(); renderGroups(); renderRepControls(); $("dlg-group").close(); toast("حُفظت المجموعة."); });
}
const digitsOnlyKeepSep = v => String(v).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
