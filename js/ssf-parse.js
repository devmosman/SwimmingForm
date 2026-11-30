"use strict";
/* Reads the federation results extract (the .zip as delivered, or the results .csv) into a compact
   columnar dataset. Runs in a Web Worker (ssf-worker.js) and, as a fallback, on the main thread. */
const SSF_COLS = {meet: Uint16Array, ev: Uint8Array, course: Uint8Array, relay: Uint8Array, round: Uint8Array, g: Uint8Array, cat: Uint8Array, age: Uint8Array,
  rank: Uint16Array, medal: Uint8Array, sw: Int32Array, club: Uint16Array, st: Uint8Array, t: Int32Array, e: Int32Array, fina: Uint16Array, total: Float32Array,
  lane: Uint8Array, heat: Uint16Array, pid: Int32Array};
const SSF_STATUS = ["OK", "DQ", "DNS", "INVALID"], SSF_MEDAL = ["", "gold", "silver", "bronze"];
const SSF_REQUIRED = ["portal_result_id", "meet_id", "event", "competition_date", "time_seconds", "club_code"];

class CsvStream {
  constructor(onRow){ this.onRow = onRow; this.buf = ""; }
  push(chunk){
    const s = this.buf + chunk, n = s.length; let i = 0, rowStart = 0, row = [];
    outer: for (;;) {
      if (i >= n) break;
      if (s.charCodeAt(i) === 34) {                         // quoted field
        let j = i + 1, val = "";
        for (;;) { const q = s.indexOf('"', j); if (q < 0 || q + 1 >= n) break outer;
          if (s.charCodeAt(q + 1) === 34) { val += s.slice(j, q + 1); j = q + 2; continue; }
          val += s.slice(j, q); i = q + 1; break; }
        row.push(val);
      } else { let k = i, c; while (k < n && (c = s.charCodeAt(k)) !== 44 && c !== 10 && c !== 13) k++;
        if (k >= n) break; row.push(s.slice(i, k)); i = k; }
      const c = s.charCodeAt(i);
      if (c === 44) { i++; if (i >= n) break; continue; }
      if (c === 13) { if (i + 1 >= n) break; i += s.charCodeAt(i + 1) === 10 ? 2 : 1; } else if (c === 10) i++; else break;
      this.onRow(row); row = []; rowStart = i;
    }
    this.buf = s.slice(rowStart);
  }
  end(){ if (this.buf.length) { const rest = this.buf; this.buf = ""; this.push(rest + "\n"); } }
}

/* Locate the results CSV: either the file itself or the largest .csv inside the zip. */
async function ssfOpenCsv(file){
  if (/\.csv$/i.test(file.name)) return {stream: file.stream(), size: file.size, name: file.name};
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("الملف ليس zip ولا csv صالحًا.");
  const count = dv.getUint16(e + 10, true), dec = new TextDecoder(); let p = dv.getUint32(e + 16, true), best = null;
  for (let i = 0; i < count && dv.getUint32(p, true) === 0x02014b50; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true),
      nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true),
      name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    if (/\.csv$/i.test(name) && !/^__MACOSX/.test(name) && (!best || usize > best.usize)) best = {method, csize, usize, off, name};
    p += 46 + nl + xl + cl;
  }
  if (!best) throw new Error("لا يوجد ملف csv داخل الملف المضغوط.");
  const start = best.off + 30 + dv.getUint16(best.off + 26, true) + dv.getUint16(best.off + 28, true);
  let stream = new Blob([buf.subarray(start, start + best.csize)]).stream();
  if (best.method === 8) { if (typeof DecompressionStream === "undefined") throw new Error("هذا المتصفح لا يفك الضغط. فك الملف وارفع ملف النتائج csv مباشرة.");
    stream = stream.pipeThrough(new DecompressionStream("deflate-raw")); }
  else if (best.method !== 0) throw new Error("طريقة ضغط غير مدعومة. فك الملف وارفع ملف النتائج csv مباشرة.");
  return {stream, size: best.usize, name: best.name};
}

function ssfBuilder(){
  const cols = {}; for (const k in SSF_COLS) cols[k] = [];
  const dict = () => { const m = new Map(), list = []; return {m, list, id(v){ let i = m.get(v); if (i === undefined) { i = list.length; m.set(v, i); list.push(v); } return i; }}; };
  const events = dict(), cats = dict(), clubM = new Map(), clubs = [], meetM = new Map(), meets = [], swM = new Map(),
    sw = {aff: [], en: [], ar: [], sex: [], nat: [], dob: [], last: [], dobs: []}, pidM = new Map();
  let n = 0;
  const AR = /[؀-ۿ]/;
  return {
    get count(){ return n; },
    /* r: plain record with the CSV's field names (strings) */
    add(r){
      const pid = +r.portal_result_id; if (!pid) return;
      let code = (r.club_code || "").trim(), car = (r.club_ar || "").trim();
      if (AR.test(code) && car && !AR.test(car)) { const x = code; code = car; car = x; }   // older rows have the two swapped
      let ci = 65535; if (code) { ci = clubM.get(code); if (ci === undefined) { ci = clubs.length; clubM.set(code, ci); clubs.push({code, ar: car}); } else if (!clubs[ci].ar && car) clubs[ci].ar = car; }
      let mi = meetM.get(r.meet_id); if (mi === undefined) { mi = meets.length; meetM.set(r.meet_id, mi);
        meets.push({id: r.meet_id, season: +r.season || +(r.competition_date || "").slice(0, 4) || 0, name: r.competition || "", level: r.meet_level || "", venue: r.venue || "", region: r.region || "", country: r.country || "", date: r.competition_date || ""}); }
      let si = -1; const aff = parseInt(r.affiliation_number, 10);
      if (aff > 0 && r.is_relay !== "yes") { si = swM.get(aff); const d = r.competition_date || "";
        if (si === undefined) { si = sw.aff.length; swM.set(aff, si); sw.aff.push(aff); sw.en.push(r.swimmer_en || ""); sw.ar.push(r.swimmer_ar || ""); sw.sex.push(r.sex || ""); sw.nat.push(r.nationality || ""); sw.dob.push(r.date_of_birth || ""); sw.last.push(d); sw.dobs.push(new Set()); }
        else if (d >= sw.last[si]) { sw.last[si] = d; if (r.swimmer_en) sw.en[si] = r.swimmer_en; if (r.swimmer_ar) sw.ar[si] = r.swimmer_ar; if (r.sex) sw.sex[si] = r.sex; if (r.nationality) sw.nat[si] = r.nationality; if (r.date_of_birth) sw.dob[si] = r.date_of_birth; }
        if (r.date_of_birth) sw.dobs[si].add(r.date_of_birth); if (r._dobs) r._dobs.split("|").forEach(v => v && sw.dobs[si].add(v)); }
      const cs = v => { const x = parseFloat(v); return x > 0 ? Math.round(x * 100) : -1; }, num = (v, max) => { const x = parseFloat(v); return x >= 0 ? Math.min(Math.round(x), max) : 0; };
      let i = pidM.get(pid); if (i === undefined) { i = n++; pidM.set(pid, i); }
      cols.pid[i] = pid; cols.meet[i] = mi; cols.ev[i] = events.id(r.event || ""); cols.course[i] = r.course === "SCM" ? 1 : 0; cols.relay[i] = r.is_relay === "yes" ? 1 : 0;
      cols.round[i] = num(r.round_code, 255); cols.g[i] = r.gender === "Women" ? 1 : 0; cols.cat[i] = cats.id(r.age_category || ""); cols.age[i] = r.age_at_meet === "" || r.age_at_meet == null ? 255 : num(r.age_at_meet, 254);
      cols.rank[i] = num(r.rank, 65535); cols.medal[i] = Math.max(0, SSF_MEDAL.indexOf(r.medal || "")); cols.sw[i] = si; cols.club[i] = ci; cols.st[i] = Math.max(0, SSF_STATUS.indexOf(r.status || "OK"));
      cols.t[i] = cs(r.time_seconds); cols.e[i] = cs(r.entry_time_seconds); cols.fina[i] = num(r.fina_points, 65535); cols.total[i] = parseFloat(r.total_points) || 0; cols.lane[i] = num(r.lane, 255); cols.heat[i] = num(r.heat, 65535);
    },
    /* Feed the rows of an already stored dataset back in (used when merging a newer extract). */
    addDataset(d){ const c = d.cols;
      for (let i = 0; i < d.n; i++) { const m = d.meets[c.meet[i]], s = c.sw[i], cl = c.club[i] === 65535 ? null : d.clubs[c.club[i]];
        this.add({portal_result_id: c.pid[i], meet_id: m.id, season: m.season, competition: m.name, meet_level: m.level, venue: m.venue, region: m.region, country: m.country, competition_date: m.date,
          course: c.course[i] ? "SCM" : "LCM", event: d.events[c.ev[i]], is_relay: c.relay[i] ? "yes" : "no", round_code: c.round[i], gender: c.g[i] ? "Women" : "Men", age_category: d.cats[c.cat[i]],
          age_at_meet: c.age[i] === 255 ? "" : c.age[i], rank: c.rank[i], medal: SSF_MEDAL[c.medal[i]], affiliation_number: s < 0 ? "" : d.sw.aff[s], swimmer_en: s < 0 ? "" : d.sw.en[s], swimmer_ar: s < 0 ? "" : d.sw.ar[s],
          sex: s < 0 ? "" : d.sw.sex[s], nationality: s < 0 ? "" : d.sw.nat[s], date_of_birth: s < 0 ? "" : d.sw.dob[s], _dobs: s < 0 || !d.sw.dobs ? "" : d.sw.dobs[s], club_code: cl ? cl.code : "", club_ar: cl ? cl.ar : "", status: SSF_STATUS[c.st[i]],
          time_seconds: c.t[i] < 0 ? "" : c.t[i] / 100, entry_time_seconds: c.e[i] < 0 ? "" : c.e[i] / 100, fina_points: c.fina[i], total_points: c.total[i], lane: c.lane[i], heat: c.heat[i]}); } },
    finish(source){
      const out = {}; for (const k in SSF_COLS) out[k] = SSF_COLS[k].from(cols[k]);
      return {v: 1, n, source, importedAt: new Date().toISOString(), events: events.list, cats: cats.list, clubs, meets,
        sw: {aff: Int32Array.from(sw.aff), en: sw.en, ar: sw.ar, sex: sw.sex, nat: sw.nat, dob: sw.dob, dobs: sw.dobs.map(x => [...x].sort().join("|"))}, cols: out};
    }
  };
}

async function ssfParse(file, existing, onProgress){
  const src = await ssfOpenCsv(file), b = ssfBuilder(); let before = 0;
  if (existing && existing.n) { b.addDataset(existing); before = b.count; }
  let head = null, idx = null, read = 0, rows = 0, lastTick = 0;
  const parser = new CsvStream(row => {
    if (!head) { head = row.map(h => h.replace(/^﻿/, "").trim()); const miss = SSF_REQUIRED.filter(k => !head.includes(k));
      if (miss.length) throw new Error(`«${src.name}» ليس ملف نتائج الاتحاد: تنقصه الأعمدة ${miss.join("، ")}.`); idx = head; return; }
    const r = {}; for (let i = 0; i < idx.length; i++) r[idx[i]] = row[i] === undefined ? "" : row[i];
    b.add(r); rows++;
  });
  const reader = src.stream.getReader(), dec = new TextDecoder("utf-8");
  for (;;) { const {done, value} = await reader.read(); if (done) break; read += value.length; parser.push(dec.decode(value, {stream: true}));
    const now = Date.now(); if (onProgress && now - lastTick > 150) { lastTick = now; onProgress(Math.min(0.99, read / (src.size || 1)), rows); } }
  parser.push(dec.decode()); parser.end();
  if (!rows) throw new Error("الملف لا يحتوي نتائج.");
  const d = b.finish(file.name); return {dataset: d, rowsRead: rows, added: d.n - before};
}
