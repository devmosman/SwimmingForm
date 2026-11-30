"use strict";
importScripts("ssf-parse.js");
self.onmessage = async ev => {
  try {
    const {file, existing} = ev.data;
    const res = await ssfParse(file, existing, (p, rows) => self.postMessage({progress: p, rows}));
    const d = res.dataset, transfer = Object.values(d.cols).map(a => a.buffer).concat([d.sw.aff.buffer]);
    self.postMessage({done: res}, transfer);
  } catch (e) { self.postMessage({error: (e && e.message) || "تعذّرت قراءة الملف."}); }
};
