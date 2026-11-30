"use strict";
const $ = id => document.getElementById(id);
const KEY = "swim-transfer-v1";
const FIELDS = ["sport","name","dob","hijri","nat","pid","mob","pno","clubOld","clubNew","gName","gId","gMob"];
const SKEY = "swim-transfer-settings-v1";
const FONTS = {plex: ["IBM Plex Sans Arabic", '"IBM Plex Sans Arabic"'], cairo: ["Cairo", '"Cairo"'], tajawal: ["Tajawal", '"Tajawal"'], kufi: ["Noto Kufi Arabic", '"Noto Kufi Arabic"'],
  naskh: ["Noto Naskh Arabic (نسخ)", '"Noto Naskh Arabic"'], amiri: ["Amiri (نسخ كلاسيكي)", '"Amiri"'], system: ["خط الجهاز", "Tahoma"]};
const FALLBACK = ',"Noto Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif';
let settings = {font: "plex", color: "#000000", clubOld: "نادي سما المواهب الرياضي", clubNew: "نادي حلم الابطال", dateOn: true, date: "", stampOn: true, stamp: "", stampSize: 56, dateOn2: true, date2: "", stampOn2: true, stamp2: "", stampSize2: 56};
try { Object.assign(settings, JSON.parse(localStorage.getItem(SKEY) || "{}")); } catch (e) {}
if (!FONTS[settings.font]) settings.font = "plex";
const saveSettings = () => Store.set("settings", settings);
const todayIso = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };
let swimmers = [], editingId = null, editPhoto = "", editFinger = "", previewOf = null, downloads = null;
const inHost = !!(window.claude && typeof window.claude.use === "function");

/* ---------- helpers ---------- */
const clean = v => v == null ? "" : String(v).replace(/\s+/g, " ").trim();
const digitsOnly = v => clean(v).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/\D/g, "");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function toast(msg, ms = 4200){ const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), ms); }
function el(tag, attrs = {}, ...kids){ const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const k of kids) if (k != null) e.append(k); return e; }
function parseDob(s){ const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)) : null; }
function ageOf(s){ const d = parseDob(s); if (!d) return null; const n = new Date();
  let a = n.getFullYear() - d.getUTCFullYear(); if (n.getMonth() < d.getUTCMonth() || (n.getMonth() === d.getUTCMonth() && n.getDate() < d.getUTCDate())) a--; return a; }
function toHijri(s){ const d = parseDob(s); if (!d) return "";
  try { const p = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {year:"numeric", month:"2-digit", day:"2-digit", timeZone:"UTC"}).formatToParts(d);
    const g = t => (p.find(x => x.type === t) || {}).value || ""; const y = g("year"), m = g("month"), dd = g("day");
    return y && +y < 1700 ? `${y}/${m.padStart(2,"0")}/${dd.padStart(2,"0")}` : ""; } catch (e) { return ""; } }
function normHijri(v){ const p = (digitsOnly(String(v).replace(/[\/\-.]/g, " ").replace(/\s+/g, "x").replace(/x/g, "/")) , String(v).match(/[\d٠-٩]+/g) || []).map(digitsOnly);
  if (p.length !== 3) return ""; const [a, b, c] = p[0].length === 4 ? p : p.slice().reverse(); return `${a}/${b.padStart(2,"0")}/${c.padStart(2,"0")}`; }

/* ---------- validation ---------- */
function issuesOf(s){
  const err = [], warn = [], age = ageOf(s.dob), minor = age != null && age < 18;
  if (!s.name) err.push("الاسم الرباعي مطلوب");
  if (!s.dob) err.push("تاريخ الميلاد مطلوب");
  if (!s.nat) err.push("الجنسية مطلوبة");
  if (!/^\d{10}$/.test(s.pid)) err.push("رقم الهوية يجب أن يكون 10 أرقام");
  if (!/^05\d{8}$/.test(s.mob)) err.push("رقم الجوال 10 أرقام يبدأ بـ 05");
  if (!s.clubOld) err.push("اسم النادي السابق مطلوب");
  if (!s.clubNew) err.push("اسم النادي المراد الانتقال إليه مطلوب");
  if (minor) {
    if (!s.gName) err.push("اسم ولي الأمر مطلوب (دون 18 سنة)");
    if (!/^\d{10}$/.test(s.gId)) err.push("رقم هوية ولي الأمر يجب أن يكون 10 أرقام");
    if (!/^05\d{8}$/.test(s.gMob)) err.push("رقم جوال ولي الأمر 10 أرقام يبدأ بـ 05");
  }
  if (!s.photo) err.push(s.photoName ? `الصورة غير مرفوعة (${s.photoName})` : "الصورة الشخصية مطلوبة");
  if (s.pid && swimmers.some(o => o.id !== s.id && o.pid === s.pid)) warn.push("رقم الهوية مكرر مع سباح آخر");
  const calc = toHijri(s.dob);
  if (s.hijri && calc && s.hijri !== calc) warn.push(`التاريخ الهجري المدخل (${s.hijri}) لا يطابق الميلادي؛ المقابل ${calc}`);
  if (!s.pno) warn.push("رقم اللاعب فارغ");
  return {err, warn, age, minor};
}

/* ---------- storage ---------- */
function save(){ Store.set("swimmers", swimmers); Store.askPersist(); }
function exampleSwimmer(){ return {id: uid(), example: true, sport: "سباحة", name: "سارة أحمد محمد العتيبي", dob: "2012-03-15", hijri: "1433/04/22", nat: "سعودية",
  pid: "1012345678", mob: "0551234567", pno: "", clubOld: settings.clubOld, clubNew: settings.clubNew, gName: "أحمد محمد عبدالله العتيبي", gId: "1087654321", gMob: "0559876543", photo: placeholderPhoto(), photoName: ""}; }
function placeholderPhoto(){ const c = document.createElement("canvas"); c.width = 413; c.height = 531; const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 413, 531); g.fillStyle = "#7FA9BC"; g.beginPath(); g.arc(206, 170, 72, 0, 7); g.fill();
  g.beginPath(); g.ellipse(206, 470, 150, 190, 0, Math.PI, 0); g.fill(); g.fillStyle = "#fff"; g.fillRect(0, 460, 413, 80);
  g.fillStyle = "#666"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.fillText("SAMPLE", 206, 506); return c.toDataURL("image/jpeg", .85); }

/* ---------- list ---------- */
function render(){
  const list = $("list"); list.replaceChildren(); let ok = 0;
  swimmers.forEach((s, i) => {
    const q = issuesOf(s); if (!q.err.length) ok++;
    const thumb = s.photo ? el("img", {class: "thumb", src: s.photo, alt: ""}) : el("div", {class: "thumb"}, "بدون صورة");
    const pills = el("div", {class: "pills"},
      el("span", {class: "pill " + (q.err.length ? "bad" : "ok")}, q.err.length ? `ناقصة (${q.err.length})` : "مكتملة"),
      q.age != null ? el("span", {class: "pill info"}, `${q.age} سنة · يوقّع ${q.minor ? "ولي الأمر" : "اللاعب"}`) : null,
      s.example ? el("span", {class: "pill warn"}, "مثال توضيحي") : null);
    const iss = el("ul", {class: "issues"}, ...q.err.map(t => el("li", {}, t)), ...q.warn.map(t => el("li", {class: "w"}, t)));
    const btns = el("div", {class: "rowbtns"},
      el("button", {class: "btn small primary", type: "button", onclick: () => openPreview(s.id)}, "معاينة وتنزيل"),
      el("button", {class: "btn small", type: "button", onclick: () => openEdit(s.id)}, "تعديل"),
      el("button", {class: "btn small danger", type: "button", onclick: () => askDelete(s.id)}, "حذف"));
    list.append(el("article", {class: "row " + (q.err.length ? "bad" : "ok")}, thumb,
      el("div", {}, el("h3", {}, `${i + 1}. ${s.name || "بدون اسم"}`),
        el("div", {class: "meta"}, [s.sport, s.nat, s.clubOld && s.clubNew ? `${s.clubOld} ← ${s.clubNew}` : ""].filter(Boolean).join(" · ")),
        pills, (q.err.length || q.warn.length) ? iss : null, btns)));
  });
  if (!swimmers.length) list.append(el("div", {class: "panel empty"}, "لا يوجد سباحون بعد. أضف سباحًا أو استورد ملف الإكسيل."));
  $("st-total").textContent = swimmers.length; $("st-ok").textContent = ok; $("st-bad").textContent = swimmers.length - ok;
  $("btn-all").disabled = !swimmers.length;
}

/* ---------- editor ---------- */
function openEdit(id){
  editingId = id; const s = swimmers.find(x => x.id === id) || {sport: "سباحة", clubOld: settings.clubOld, clubNew: settings.clubNew};
  $("edit-title").textContent = id ? "تعديل بيانات السباح" : "إضافة سباح";
  FIELDS.forEach(f => $("f-" + f).value = s[f] || (f === "sport" ? "سباحة" : ""));
  editPhoto = s.photo || ""; showEditPhoto(); $("f-photo").value = ""; editFinger = s.finger || ""; showEditFinger(); $("f-finger").value = ""; updateAgeHint(); $("dlg-edit").showModal();
}
function showEditPhoto(){ $("f-photo-img").hidden = !editPhoto; $("f-photo-ph").hidden = !!editPhoto; if (editPhoto) $("f-photo-img").src = editPhoto; }
function showEditFinger(){ $("f-finger-img").hidden = !editFinger; $("f-finger-del").hidden = !editFinger; if (editFinger) $("f-finger-img").src = editFinger; }
$("f-finger").addEventListener("change", async e => { const f = e.target.files[0]; if (!f) return; try { editFinger = await fileToStamp(f); showEditFinger(); } catch (err) { toast("تعذّر قراءة صورة البصمة."); } });
$("f-finger-del").addEventListener("click", () => { editFinger = ""; showEditFinger(); });
function updateAgeHint(){ const a = ageOf($("f-dob").value); const minor = a != null && a < 18;
  $("age-hint").textContent = a == null ? "" : `العمر ${a} سنة. يوقّع على الموافقة: ${minor ? "ولي الأمر" : "اللاعب نفسه"}.`;
  $("fs-guardian").hidden = a != null && !minor; }
$("f-dob").addEventListener("change", () => { const h = toHijri($("f-dob").value); if (h) $("f-hijri").value = h; updateAgeHint(); });
$("f-photo").addEventListener("change", async e => { const f = e.target.files[0]; if (!f) return;
  try { editPhoto = await fileToPhoto(f); showEditPhoto(); } catch (err) { toast("تعذّر قراءة الصورة. جرّب صورة JPG أو PNG."); } });
$("form-edit").addEventListener("submit", e => { e.preventDefault();
  const s = swimmers.find(x => x.id === editingId) || {id: uid(), photoName: ""};
  s.sport = $("f-sport").value; s.name = clean($("f-name").value); s.dob = $("f-dob").value; s.hijri = normHijri($("f-hijri").value) || toHijri(s.dob);
  s.nat = clean($("f-nat").value); s.clubOld = clean($("f-clubOld").value); s.clubNew = clean($("f-clubNew").value); s.gName = clean($("f-gName").value);
  ["pid","mob","pno","gId","gMob"].forEach(f => s[f] = digitsOnly($("f-" + f).value));
  s.photo = editPhoto; s.finger = editFinger; delete s.example;
  if (!s.name) { toast("اكتب الاسم الرباعي أولًا."); $("f-name").focus(); return; }
  if (!swimmers.includes(s)) swimmers.push(s);
  save(); render(); $("dlg-edit").close(); const n = issuesOf(s).err.length; toast(n ? `حُفظ. ما زال ${n} حقل ناقصًا.` : "حُفظ. البيانات مكتملة."); });
let pendingDelete = null;
function askDelete(id){ pendingDelete = id; const s = swimmers.find(x => x.id === id); $("confirm-text").textContent = `حذف «${s.name || "بدون اسم"}» من القائمة؟`; $("dlg-confirm").showModal(); }
$("confirm-yes").addEventListener("click", () => { const p = pendingDelete; $("dlg-confirm").close();
  if (p && p.group) { groups = groups.filter(g => g.id !== p.group); saveGroups(); renderGroups(); renderRepControls(); }
  else if (p && p.ssf) clearSsf();
  else { swimmers = swimmers.filter(x => x.id !== p); save(); render(); } });

/* ---------- photos ---------- */
function loadImage(src){ return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; }); }
async function fileToPhoto(file){ const url = URL.createObjectURL(file);
  try { const im = await loadImage(url), W = 413, H = 531, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); const k = Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k;
    g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); return c.toDataURL("image/jpeg", .88); } finally { URL.revokeObjectURL(url); } }

/* ---------- Excel import ---------- */
const COLS = [["gName","اسم ولي"],["gId","هوية ولي"],["gMob","جوال ولي"],["sport","اللعبة"],["name","الاسم"],["dob","ميلادي"],["hijri","هجري"],["nat","الجنسية"],
  ["pid","رقم الهوية"],["mob","جوال"],["pno","رقم اللاعب"],["clubOld","السابق"],["clubNew","المراد"],["photoName","الصورة"]];
function cellDate(v){ if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 3000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const m = /(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(clean(v)) ; if (m) return `${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")}`;
  const r = /(\d{1,2})\D(\d{1,2})\D(\d{4})/.exec(clean(v)); return r ? `${r[3]}-${r[2].padStart(2,"0")}-${r[1].padStart(2,"0")}` : ""; }
function parseWorkbook(buf){
  const wb = XLSX.read(buf, {type: "array"}), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: true, defval: ""});
  const hi = rows.findIndex(r => r.some(c => clean(c).includes("الاسم الرباعي")));
  if (hi < 0) throw new Error("لم أجد صف العناوين. استخدم قالب الإكسيل المرفق.");
  const map = {}; rows[hi].forEach((h, i) => { h = clean(h); const hit = COLS.find(([k, w]) => h.includes(w) && !(k in map)); if (hit) map[hit[0]] = i; });
  const out = [];
  for (const r of rows.slice(hi + 1)) { const g = k => k in map ? r[map[k]] : ""; const name = clean(g("name"));
    if (!name || name.includes("(مثال")) continue;
    const dob = cellDate(g("dob"));
    out.push({id: uid(), sport: ["سباحة","غطس","كرة ماء"].includes(clean(g("sport"))) ? clean(g("sport")) : "سباحة", name, dob,
      hijri: normHijri(g("hijri")) || toHijri(dob), nat: clean(g("nat")), pid: digitsOnly(g("pid")), mob: fixMob(g("mob")), pno: digitsOnly(g("pno")),
      clubOld: clean(g("clubOld")) || settings.clubOld, clubNew: clean(g("clubNew")) || settings.clubNew, gName: clean(g("gName")), gId: digitsOnly(g("gId")), gMob: fixMob(g("gMob")),
      photo: "", photoName: clean(g("photoName")).split(/[\\/]/).pop()}); }
  return out;
}
function fixMob(v){ let d = digitsOnly(v); if (/^5\d{8}$/.test(d)) d = "0" + d; if (/^9665\d{8}$/.test(d)) d = "0" + d.slice(3); return d; }
async function doImport(replace){
  const xf = $("imp-xlsx").files[0]; if (!xf) { $("imp-status").textContent = "اختر ملف الإكسيل أولًا."; return; }
  let rows; try { rows = parseWorkbook(new Uint8Array(await xf.arrayBuffer())); } catch (e) { $("imp-status").textContent = e.message || "تعذّرت قراءة الملف."; return; }
  if (!rows.length) { $("imp-status").textContent = "الملف لا يحتوي صفوف سباحين."; return; }
  const photos = {}; for (const f of $("imp-photos").files) { const n = f.name.toLowerCase(); photos[n] = f; photos[n.replace(/\.[^.]+$/, "")] = f; }
  let matched = 0;
  for (const s of rows) { const n = s.photoName.toLowerCase(), f = photos[n] || photos[n.replace(/\.[^.]+$/, "")];
    if (f) { try { s.photo = await fileToPhoto(f); matched++; } catch (e) {} } }
  swimmers = replace ? rows : swimmers.filter(s => !s.example).concat(rows);
  save(); render(); $("dlg-import").close(); $("imp-xlsx").value = ""; $("imp-photos").value = "";
  toast(`استُورد ${rows.length} سباح، ورُبطت ${matched} صورة.` + (matched < rows.length ? " أضف الصور الناقصة من زر تعديل." : ""), 6000);
}
$("imp-add").addEventListener("click", () => doImport(false));
$("imp-replace").addEventListener("click", () => doImport(true));
function simpleTemplate(){ const head = ["م","اللعبة","الاسم الرباعي","تاريخ الميلاد (ميلادي)","تاريخ الميلاد (هجري) اختياري","الجنسية","رقم الهوية (10 أرقام)","رقم جوال المستفيد","رقم اللاعب (إن وجد)","اسم النادي السابق","اسم النادي المراد الانتقال إليه","اسم ولي الأمر (لمن دون 18)","رقم هوية ولي الأمر","رقم جوال ولي الأمر","اسم ملف الصورة الشخصية"];
  const ws = XLSX.utils.aoa_to_sheet([head]); ws["!cols"] = head.map(h => ({wch: Math.max(14, h.length + 2)})); ws["!views"] = [{RTL: true}];
  const wb = XLSX.utils.book_new(); wb.Workbook = {Views: [{RTL: true}]}; XLSX.utils.book_append_sheet(wb, ws, "بيانات السباحين");
  return new Blob([XLSX.write(wb, {type: "array", bookType: "xlsx"})]); }
$("btn-tpl").addEventListener("click", async () => { let b = null;
  try { const r = await fetch("players-template.xlsx"); if (r.ok) b = await r.blob(); } catch (e) {}
  try { await saveFile(b || simpleTemplate(), "قالب_بيانات_السباحين.xlsx"); } catch (e) { toast("تعذّر تنزيل القالب."); } });

/* ---------- form rendering (coordinates in PDF points on the official A4 form) ---------- */
const S = 200 / 72, PW = 1654, PH = 2339;
const SECTIONS = [  // endorsement blocks: stamp centre, Gregorian and Hijri date slots (year, month, day), row y-range
  {k: "", c: [370,608], g: [[292,334],[337,365],[368,389]], h: [[150,191],[194,222],[225,246]], y: [559,577]},
  {k: "2", c: [350,765], g: [[280,322],[325,352],[355,377]], h: [[138,179],[182,210],[213,234]], y: [703,721]}];
const FINGER_BOX = [79,389,142,478];
const ID1 = [41.5,61.5,81.0,100.8,120.6,140.2,160.0,179.8,199.5,219.5,239.0], ID2 = [272.6,291.5,310.6,329.5,348.5,367.5,386.4,405.5,424.2,443.2,462.2];
const SPORT = {"سباحة": [377,98,397,118], "غطس": [311,98,332,118], "كرة ماء": [250,98,271,118]};
let tplPromise = null; const template = () => tplPromise || (tplPromise = loadImage("template.png"));
async function drawForm(s){
  const tpl = await template(), fam = FONTS[settings.font][1] + FALLBACK, INK = settings.color || "#000000";
  try { await document.fonts.load(`500 20px ${FONTS[settings.font][1]}`, "نادي 0123456789"); } catch (e) {}
  const c = document.createElement("canvas"); c.width = PW; c.height = PH; const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, PW, PH); g.drawImage(tpl, 0, 0, PW, PH); g.fillStyle = INK; g.strokeStyle = INK; g.textAlign = "center"; g.textBaseline = "middle";
  const put = (b, t, size = 11, pad = 6) => { t = clean(t); if (!t) return; g.direction = /[؀-ۿ]/.test(t) ? "rtl" : "ltr";
    const maxW = (b[2] - b[0] - 2 * pad) * S; do { g.font = `500 ${size * S}px ${fam}`; size -= .5; } while (g.measureText(t).width > maxW && size > 6);
    g.fillText(t, (b[0] + b[2]) / 2 * S, (b[1] + b[3]) / 2 * S + 1); };
  const boxes = (xs, y0, y1, str) => [...str].slice(0, 10).forEach((ch, i) => put([xs[i], y0, xs[i + 1], y1], ch, 12, 1));
  const sp = SPORT[s.sport]; if (sp) { const cx = (sp[0] + sp[2]) / 2 * S, cy = (sp[1] + sp[3]) / 2 * S; g.lineWidth = 2 * S; g.lineCap = g.lineJoin = "round";
    g.beginPath(); g.moveTo(cx - 5 * S, cy); g.lineTo(cx - 1.5 * S, cy + 4 * S); g.lineTo(cx + 6 * S, cy - 5 * S); g.stroke(); }
  put([227,219,489,248], s.name, 12);
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.dob || "");
  if (d) { put([56,216,90,232], d[1], 10, 1); put([93,216,121,232], d[2], 10, 1); put([124,216,144,232], d[3], 10, 1); }
  const h = (s.hijri || toHijri(s.dob)).split("/");
  if (h.length === 3) { put([56,238,91,254], h[0], 10, 1); put([95,238,122,254], h[1], 10, 1); put([125,238,145,254], h[2], 10, 1); }
  put([320,250,490,278], s.nat); boxes(ID1, 259, 280.2, s.pid); put([319,282,490,310], s.mob); put([55,284,237,313], s.pno);
  put([319,314,490,342], s.clubOld); put([56,315,240,344], s.clubNew);
  const minor = issuesOf(s).minor, sg = minor ? [s.gName, s.gId, s.gMob] : [s.name, s.pid, s.mob];
  put([270,381,469,409], sg[0]); boxes(ID2, 413.8, 434.8, sg[1]); put([275,443,473,471], sg[2]);
  const stampIn = async (src, b) => { try { const im = await loadImage(src), bw = (b[2] - b[0]) * S, bh = (b[3] - b[1]) * S, k = Math.min(bw / im.width, bh / im.height), w = im.width * k, h2 = im.height * k;
    g.save(); g.globalCompositeOperation = "multiply"; g.drawImage(im, b[0] * S + (bw - w) / 2, b[1] * S + (bh - h2) / 2, w, h2); g.restore(); } catch (e) {} };
  for (const sec of SECTIONS) { const k = sec.k, y = sec.y;
    if (settings["dateOn" + k]) { const iso = settings["date" + k] || todayIso(), dd = iso.split("-"), hh = toHijri(iso).split("/");
      dd.forEach((v, i) => put([sec.g[i][0], y[0], sec.g[i][1], y[1]], v, 10, 1)); if (hh.length === 3) hh.forEach((v, i) => put([sec.h[i][0], y[0], sec.h[i][1], y[1]], v, 10, 1)); }
    if (settings["stampOn" + k] && settings["stamp" + k]) { const r = (settings["stampSize" + k] || 56) / 2; await stampIn(settings["stamp" + k], [sec.c[0] - r, sec.c[1] - r, sec.c[0] + r, sec.c[1] + r]); } }
  if (s.finger) await stampIn(s.finger, FINGER_BOX);
  if (s.photo) { try { const im = await loadImage(s.photo), bx = [44,42,137,164], bw = (bx[2] - bx[0]) * S, bh = (bx[3] - bx[1]) * S;
    g.fillStyle = "#fff"; g.fillRect(bx[0] * S, bx[1] * S, bw, bh); const k = Math.min(bw / im.width, bh / im.height), w = im.width * k, hh = im.height * k;
    g.drawImage(im, bx[0] * S + (bw - w) / 2, bx[1] * S + (bh - hh) / 2, w, hh); } catch (e) {} }
  return c;
}
const canvasJpeg = c => new Promise(res => c.toBlob(async b => res(new Uint8Array(await b.arrayBuffer())), "image/jpeg", .92));

/* ---------- minimal PDF writer: one A4 page per JPEG ---------- */
const DATA_NAME = "swim-forms-data.json", DATA_PREFIX = '{"app":"swim-transfer-forms"';
/* pages: Uint8Array (a form page) or {bytes, w, h}. attach: Uint8Array stored as an embedded file so the data can be restored from the PDF later. */
function buildPdf(pagesIn, attach){
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, head, stream) => { offs[n] = len; push(`${n} 0 obj\n${head}\n`); if (stream) { push("stream\n"); push(stream); push("\nendstream\n"); } push("endobj\n"); };
  push("%PDF-1.4\n%âãÏÓ\n");
  const jpegs = pagesIn.map(p => p.bytes ? p : {bytes: p, w: PW, h: PH}), n = jpegs.length, kids = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" "), fs = 3 + n * 3;
  obj(1, `<< /Type /Catalog /Pages 2 0 R${attach ? ` /Names << /EmbeddedFiles << /Names [(${DATA_NAME}) ${fs} 0 R] >> >>` : ""} >>`); obj(2, `<< /Type /Pages /Count ${n} /Kids [${kids}] >>`);
  jpegs.forEach((j, i) => { const p = 3 + i * 3, content = enc.encode("q 595.32 0 0 841.92 0 0 cm /Im0 Do Q");
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.32 841.92] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    obj(p + 1, `<< /Length ${content.length} >>`, content);
    obj(p + 2, `<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.bytes.length} >>`, j.bytes); });
  if (attach) { obj(fs, `<< /Type /Filespec /F (${DATA_NAME}) /UF (${DATA_NAME}) /EF << /F ${fs + 1} 0 R >> >>`); obj(fs + 1, `<< /Type /EmbeddedFile /Subtype /application#2Fjson /Length ${attach.length} >>`, attach); }
  const total = 3 + n * 3 + (attach ? 2 : 0), xref = len; let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, "0") + " 00000 n \n";
  push(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, {type: "application/pdf"});
}
const KEEP = [...FIELDS, "photo", "finger", "photoName"];
const formsAttachment = list => new TextEncoder().encode(JSON.stringify({app: "swim-transfer-forms", v: 1, kind: "forms", exportedAt: new Date().toISOString(), swimmers: list.map(s => Object.fromEntries(KEEP.map(k => [k, s[k] || ""])))}));
/* Find the embedded data in a PDF this app produced. Returns the parsed object or null. */
function extractPdfData(bytes){
  const pre = new TextEncoder().encode(DATA_PREFIX); let at = -1;
  outer: for (let i = bytes.length - pre.length; i >= 0; i--) { for (let k = 0; k < pre.length; k++) if (bytes[i + k] !== pre[k]) continue outer; at = i; break; }
  if (at < 0) return null;
  const headTxt = String.fromCharCode(...bytes.subarray(Math.max(0, at - 160), at)), m = /\/Length (\d+) >>\s*stream\r?\n$/.exec(headTxt); if (!m) return null;
  try { return JSON.parse(new TextDecoder().decode(bytes.subarray(at, at + +m[1]))); } catch (e) { return null; }
}
const fileName = (s, i) => `استمارة_انتقال_${String(i + 1).padStart(2, "0")}_${(s.name || "سباح").replace(/\s+/g, "_")}.pdf`;

/* ---------- saving and sharing ---------- */
async function saveFile(blob, filename){
  if (inHost) { if (!downloads) downloads = await window.claude.use("downloads");
    if (!downloads) { toast("التنزيل غير متاح في هذا العرض. افتح التطبيق في المتصفح."); return false; }
    try { await downloads.save({filename, data: blob}); return true; }
    catch (e) { const c = e && e.code; toast(c === "declined" ? "أُلغي التنزيل." : c === "rate_limited" ? "انتظر لحظة ثم أعد المحاولة." : c === "host_unavailable" ? "هذا التطبيق لا يحفظ الملفات. افتح الصفحة في المتصفح." : "تعذّر التنزيل."); return false; } }
  const a = el("a", {href: URL.createObjectURL(blob), download: filename}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); return true;
}
function canShareFiles(){ if (inHost || !navigator.canShare) return false; try { return navigator.canShare({files: [new File([new Blob(["x"])], "a.pdf", {type: "application/pdf"})]}); } catch (e) { return false; } }

/* ---------- preview / generate ---------- */
let previewBlob = null;
async function openPreview(id){ const s = swimmers.find(x => x.id === id); previewOf = s; previewBlob = null;
  $("prev-title").textContent = `معاينة: ${s.name}`; $("prev-img").removeAttribute("src"); $("prev-share").hidden = !canShareFiles(); $("dlg-prev").showModal();
  try { const c = await drawForm(s), j = await canvasJpeg(c); previewBlob = buildPdf([j], formsAttachment([s])); $("prev-img").src = URL.createObjectURL(new Blob([j], {type: "image/jpeg"})); }
  catch (e) { toast("تعذّر إنشاء الاستمارة."); } }
$("prev-dl").addEventListener("click", async () => { if (previewBlob && await saveFile(previewBlob, fileName(previewOf, swimmers.indexOf(previewOf)))) toast("حُفظت الاستمارة."); });
$("prev-share").addEventListener("click", async () => { if (!previewBlob) return; try { await navigator.share({files: [new File([previewBlob], fileName(previewOf, swimmers.indexOf(previewOf)), {type: "application/pdf"})], title: "استمارة انتقال"}); } catch (e) {} });
$("btn-all").addEventListener("click", async () => { const b = $("btn-all"), label = b.textContent; b.disabled = true;
  try { const pages = []; for (let i = 0; i < swimmers.length; i++) { b.textContent = `جارٍ الإنشاء ${i + 1} من ${swimmers.length}`; pages.push(await canvasJpeg(await drawForm(swimmers[i]))); }
    const bad = swimmers.filter(s => issuesOf(s).err.length).length;
    if (await saveFile(buildPdf(pages, formsAttachment(swimmers)), "استمارات_الانتقال_مجمعة.pdf")) toast(`أُنشئت ${pages.length} استمارة.` + (bad ? ` تنبيه: ${bad} منها بياناتها ناقصة.` : ""), 6000); }
  catch (e) { toast("تعذّر إنشاء الملف."); } finally { b.textContent = label; b.disabled = !swimmers.length; } });

/* ---------- settings ---------- */
const editStamp = {"": "", "2": ""};
async function fileToStamp(file){ const url = URL.createObjectURL(file);
  try { const im = await loadImage(url), k = Math.min(1, 700 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", .9); } finally { URL.revokeObjectURL(url); } }
function showStamp(k){ $("s-stamp-img" + k).hidden = !editStamp[k]; $("s-stamp-del" + k).hidden = !editStamp[k]; if (editStamp[k]) $("s-stamp-img" + k).src = editStamp[k]; }
function showSize(k){ $("s-size-out" + k).textContent = (+$("s-stampSize" + k).value * 0.3528 / 10).toFixed(1) + " سم"; }
function showSample(){ const p = $("s-sample"); p.style.fontFamily = FONTS[$("s-font").value][1] + FALLBACK; p.style.color = $("s-color").value; }
Object.entries(FONTS).forEach(([k, v]) => $("s-font").append(el("option", {value: k}, v[0])));
$("btn-settings").addEventListener("click", () => { $("s-font").value = settings.font; $("s-color").value = settings.color; $("s-clubOld").value = settings.clubOld; $("s-clubNew").value = settings.clubNew;
  for (const k of ["", "2"]) { $("s-dateOn" + k).checked = settings["dateOn" + k]; $("s-date" + k).value = settings["date" + k]; $("s-stampOn" + k).checked = settings["stampOn" + k];
    $("s-stampSize" + k).value = settings["stampSize" + k] || 56; editStamp[k] = settings["stamp" + k]; $("s-stamp" + k).value = ""; showStamp(k); showSize(k); }
  showSample(); $("dlg-settings").showModal(); });
$("s-font").addEventListener("change", showSample); $("s-color").addEventListener("input", showSample);
for (const k of ["", "2"]) {
  $("s-stamp" + k).addEventListener("change", async e => { const f = e.target.files[0]; if (!f) return; try { editStamp[k] = await fileToStamp(f); $("s-stampOn" + k).checked = true; showStamp(k); } catch (err) { toast("تعذّر قراءة صورة الختم."); } });
  $("s-stamp-del" + k).addEventListener("click", () => { editStamp[k] = ""; showStamp(k); });
  $("s-stampSize" + k).addEventListener("input", () => showSize(k)); }
$("form-settings").addEventListener("submit", e => { e.preventDefault();
  Object.assign(settings, {font: $("s-font").value, color: $("s-color").value, clubOld: clean($("s-clubOld").value), clubNew: clean($("s-clubNew").value)});
  for (const k of ["", "2"]) Object.assign(settings, {["dateOn" + k]: $("s-dateOn" + k).checked, ["date" + k]: $("s-date" + k).value, ["stampOn" + k]: $("s-stampOn" + k).checked, ["stampSize" + k]: +$("s-stampSize" + k).value, ["stamp" + k]: editStamp[k]});
  saveSettings(); $("dlg-settings").close(); toast("حُفظت الإعدادات. تُطبَّق على كل الاستمارات التالية."); });

/* ---------- wiring ---------- */
$("btn-add").addEventListener("click", () => openEdit(null));
$("btn-import").addEventListener("click", () => { $("imp-status").textContent = ""; $("dlg-import").showModal(); });
document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));

/* ---------- export and restore ---------- */
const XL_HEAD = ["م","اللعبة","الاسم الرباعي","تاريخ الميلاد (ميلادي)","تاريخ الميلاد (هجري) اختياري","الجنسية","رقم الهوية (10 أرقام)","رقم جوال المستفيد","رقم اللاعب (إن وجد)","اسم النادي السابق","اسم النادي المراد الانتقال إليه","اسم ولي الأمر (لمن دون 18)","رقم هوية ولي الأمر","رقم جوال ولي الأمر","اسم ملف الصورة الشخصية"];
const realSwimmers = () => swimmers.filter(s => !s.example);
function formsXlsx(){ const rows = realSwimmers().map((s, i) => [String(i + 1), s.sport, s.name, (s.dob || "").replace(/-/g, "/"), s.hijri, s.nat, s.pid, s.mob, s.pno, s.clubOld, s.clubNew, s.gName, s.gId, s.gMob, s.photoName || ""].map(v => v == null ? "" : String(v)));
  const ws = XLSX.utils.aoa_to_sheet([XL_HEAD, ...rows]); ws["!cols"] = XL_HEAD.map(h => ({wch: Math.max(14, h.length + 2)})); ws["!views"] = [{RTL: true}];
  const wb = XLSX.utils.book_new(); wb.Workbook = {Views: [{RTL: true}]}; XLSX.utils.book_append_sheet(wb, ws, "بيانات السباحين"); return new Blob([XLSX.write(wb, {type: "array", bookType: "xlsx"})]); }
const backupBlob = () => new Blob([JSON.stringify({app: "swim-transfer-forms", v: 1, kind: "backup", exportedAt: new Date().toISOString(), swimmers: realSwimmers(), settings, groups})], {type: "application/json"});
const okImg = v => typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(v) ? v : "";
function cleanRecord(r){ const s = {id: uid(), photoName: clean(r.photoName)}; FIELDS.forEach(k => s[k] = clean(r[k]));
  if (!["سباحة","غطس","كرة ماء"].includes(s.sport)) s.sport = "سباحة"; if (!/^\d{4}-\d{2}-\d{2}$/.test(s.dob)) s.dob = ""; ["pid","mob","pno","gId","gMob"].forEach(k => s[k] = digitsOnly(s[k]));
  s.photo = okImg(r.photo); s.finger = okImg(r.finger); return s; }
/* A record updates an existing swimmer only when both the ID number and the name match one that was already here; everything else is added. */
function mergeRecords(list, replace){ let add = 0, upd = 0; if (replace) swimmers = []; else swimmers = realSwimmers(); const before = swimmers.slice();
  list.filter(r => r && clean(r.name)).forEach(r => { const s = cleanRecord(r), old = s.pid ? before.find(x => x.pid === s.pid && x.name === s.name) : null;
    if (old) { Object.assign(old, s, {id: old.id}); upd++; } else { swimmers.push(s); add++; } });
  save(); render(); return {add, upd}; }
let pendingBackup = null;
async function restoreFile(file){
  const bytes = new Uint8Array(await file.arrayBuffer()); let data = null;
  if (bytes[0] === 0x25 && bytes[1] === 0x50) data = extractPdfData(bytes);            // %P… a PDF
  else { try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) {} }
  if (!data || data.app !== "swim-transfer-forms" || !Array.isArray(data.swimmers)) { $("data-msg").textContent = bytes[0] === 0x25 ? "هذا الملف لا يحتوي بيانات قابلة للاسترداد. الاسترداد يعمل مع ملفات PDF التي أنشأها هذا التطبيق من هذا الإصدار فصاعدًا، وليس مع الممسوحة ضوئيًا." : "الملف ليس نسخة احتياطية من هذا التطبيق."; return; }
  if (data.kind === "backup") { pendingBackup = data; $("restore-text").textContent = `النسخة الاحتياطية بتاريخ ${String(data.exportedAt || "").slice(0, 10).replace(/-/g, "/")}: ${data.swimmers.length} سباح، ${(data.groups || []).length} مجموعة، مع الإعدادات والأختام.`; $("dlg-data").close(); $("dlg-restore").showModal(); return; }
  const r = mergeRecords(data.swimmers, false); $("dlg-data").close(); toast(`استُرد من الملف: أُضيف ${r.add} وحُدِّث ${r.upd}.`, 6000);
}
function applyBackup(replace){ const d = pendingBackup; pendingBackup = null; $("dlg-restore").close(); if (!d) return;
  const r = mergeRecords(d.swimmers, replace); const gl = Array.isArray(d.groups) ? d.groups.filter(g => g && g.name).map(g => ({id: g.id || uid(), name: clean(g.name), clubs: (g.clubs || []).map(String), swimmers: (g.swimmers || []).map(Number).filter(Boolean)})) : [];
  if (replace) { groups = gl; if (d.settings && typeof d.settings === "object") { for (const k in settings) if (k in d.settings && typeof d.settings[k] === typeof settings[k]) settings[k] = /^stamp2?$/.test(k) ? okImg(d.settings[k]) : d.settings[k]; if (!FONTS[settings.font]) settings.font = "plex"; saveSettings(); } }
  else gl.forEach(g => { if (!groups.some(x => x.id === g.id)) groups.push(g); });
  saveGroups(); renderGroups(); renderRepControls(); toast(`استُردت النسخة: أُضيف ${r.add} وحُدِّث ${r.upd} سباح، ${gl.length} مجموعة.`, 6000); }
function wireData(){
  $("btn-data").addEventListener("click", () => { $("data-msg").textContent = ""; $("data-file").value = ""; $("dlg-data").showModal(); });
  $("data-xlsx").addEventListener("click", async () => { if (!realSwimmers().length) { toast("لا توجد بيانات للتصدير."); return; } if (await saveFile(formsXlsx(), "بيانات_السباحين.xlsx")) toast("حُفظ ملف الإكسيل. الصور لا تدخل فيه."); });
  $("data-backup").addEventListener("click", async () => { if (await saveFile(backupBlob(), `نسخة_احتياطية_${todayIso()}.json`)) toast("حُفظت النسخة الاحتياطية."); });
  $("data-file").addEventListener("change", e => { const f = e.target.files[0]; if (f) restoreFile(f).catch(() => { $("data-msg").textContent = "تعذّرت قراءة الملف."; }); });
  $("restore-merge").addEventListener("click", () => applyBackup(false)); $("restore-replace").addEventListener("click", () => applyBackup(true));
  /* fill the editor from the federation dataset by licence number */
  $("f-fed").addEventListener("click", () => { const a = +digitsOnly($("f-pno").value), i = SSF ? SSF.affIdx.get(a) : undefined;
    if (i === undefined) { toast(SSF ? "رقم اللاعب غير موجود في بيانات الاتحاد." : "ارفع بيانات الاتحاد أولًا."); return; }
    const NAT = {KSA: ["سعودي", "سعودية"], EG: ["مصري", "مصرية"], EGY: ["مصري", "مصرية"], SY: ["سوري", "سورية"], SYR: ["سوري", "سورية"], JO: ["أردني", "أردنية"], JOR: ["أردني", "أردنية"], YE: ["يمني", "يمنية"], YEM: ["يمني", "يمنية"], SD: ["سوداني", "سودانية"], SUD: ["سوداني", "سودانية"]};
    const set = (id, v) => { if (v && !$(id).value) $(id).value = v; }, n = NAT[SSF.sw.nat[i]];
    set("f-name", SSF.sw.ar[i]); if (!$("f-dob").value && SSF.sw.dob[i]) { $("f-dob").value = SSF.sw.dob[i]; $("f-hijri").value = toHijri(SSF.sw.dob[i]); updateAgeHint(); }
    if (n) set("f-nat", n[SSF.sw.sex[i] === "F" ? 1 : 0]); toast("عُبئت الخانات الفارغة من بيانات الاتحاد. راجعها قبل الحفظ."); });
}
