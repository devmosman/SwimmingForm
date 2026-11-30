"use strict";
/* Start-up: load saved state (migrating older versions), wire the screens, route on the hash. */
const VIEWS = ["forms", "federation", "groups", "reports"];
function route(){
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "forms";
  VIEWS.forEach(k => { $("view-" + k).hidden = k !== v; });
  document.querySelectorAll("nav.tabs a").forEach(a => a.getAttribute("href") === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (v === "federation") renderFed(); else if (v === "groups") renderGroups(); else if (v === "reports") renderRepControls();
}
(async function init(){
  wireSsf(); wireReports(); wireData();
  const st = await Store.loadAll();
  if (st.settings && typeof st.settings === "object") { Object.assign(settings, st.settings); if (!FONTS[settings.font]) settings.font = "plex"; }
  swimmers = Array.isArray(st.swimmers) ? st.swimmers.filter(s => s && typeof s === "object") : [exampleSwimmer()];
  swimmers.forEach(s => { if (!s.id) s.id = uid(); });
  groups = Array.isArray(st.groups) ? st.groups : [];
  render();
  try { const d = await DB.get("ssf"); if (d && d.v === 1 && d.n) setSsf(d); } catch (e) {}
  $("f-fed").hidden = !SSF;
  window.addEventListener("hashchange", route); route();
  if ("serviceWorker" in navigator && !inHost) navigator.serviceWorker.register("sw.js", {updateViaCache: "none"}).catch(() => {});
})();
