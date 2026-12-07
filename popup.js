const $ = (id) => document.getElementById(id);
let state = { words: [], set: new Set(), enabled: true };
const CHUNK = 250;           // chips are rendered in batches so a huge dictionary stays smooth
let rendered = 0;

WB.hydrateIcons();
WB.initTheme();
// While the words card folds or unfolds, only the part of a huge list that is on screen (plus a screen either side)
// is kept in the DOM; the rest waits in memory behind exact-height spacers, so the animation stays smooth no matter
// how many thousands of words are loaded. Afterwards the list is put back a few rows per frame (no hitch), or all at once
// the moment something needs the whole list (scrolling to the end, adding / removing a word).
let frozen = null, thawRaf = 0;
function freezeList() {
  const list = $("list");
  if (frozen || list.classList.contains("hidden")) return;
  const kids = list.children, n = kids.length;
  if (n < 400) return;
  const view0 = list.scrollTop, h = list.clientHeight;
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
  const all = Array.from(kids);
  const tops = all.map((c) => c.offsetTop), hts = all.map((c) => c.offsetHeight);
  const firstAtOrAfter = (y) => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (tops[m] < y) a = m + 1; else b = m; } return a; };
  let s = firstAtOrAfter(view0 - h);
  while (s > 0 && tops[s - 1] === tops[s]) s--;                           // start on the first chip of its row
  let e = firstAtOrAfter(view0 + 2 * h);
  if (e < n) { while (e < n && tops[e] === tops[e - 1]) e++; } else e = n;  // end on a whole row
  if (s < 20 && n - e < 20) return;                                       // nothing worth removing
  const f = { all, tops, hts, s, e, gap, total: 0, topSp: null, botSp: null };
  f.total = rowBottom(f, n - 1);
  const spacer = (px) => { const d = document.createElement("div"); d.className = "wb-spacer"; d.style.height = px + "px"; return d; };
  const frag = document.createDocumentFragment();
  if (s > 0) { f.topSp = spacer(tops[s] - tops[0] - gap); frag.append(f.topSp); }
  for (let i = s; i < e; i++) frag.appendChild(all[i]);
  if (e < n) { f.botSp = spacer(f.total - rowBottom(f, e - 1) - gap); frag.append(f.botSp); }
  frozen = f;
  list.replaceChildren(frag);
  list.scrollTop = view0;
}
function rowBottom(f, i) { const top = f.tops[i]; let b = 0; for (let k = i; k >= 0 && f.tops[k] === top; k--) b = Math.max(b, top + f.hts[k]); return b; }
// puts back about `budget` chips (whole rows, so every chip keeps exactly the place it had); true when nothing is left
function thawStep(budget) {
  const f = frozen, list = $("list"), n = f.all.length;
  let left = budget;
  while (left > 0 && (f.e < n || f.s > 0)) {
    const frag = document.createDocumentFragment();
    if (f.e < n) {
      let b = Math.min(n, f.e + left);
      while (b < n && f.tops[b] === f.tops[b - 1]) b++;
      for (let i = f.e; i < b; i++) frag.appendChild(f.all[i]);
      list.insertBefore(frag, f.botSp);
      left -= b - f.e; f.e = b;
      if (f.botSp) { if (b >= n) { f.botSp.remove(); f.botSp = null; } else f.botSp.style.height = Math.max(0, f.total - rowBottom(f, b - 1) - f.gap) + "px"; }
    } else {
      let a = Math.max(0, f.s - left);
      while (a > 0 && f.tops[a] === f.tops[a - 1]) a--;
      for (let i = a; i < f.s; i++) frag.appendChild(f.all[i]);
      list.insertBefore(frag, f.topSp ? f.topSp.nextSibling : list.firstChild);
      left -= f.s - a; f.s = a;
      if (f.topSp) { if (a === 0) { f.topSp.remove(); f.topSp = null; } else f.topSp.style.height = f.tops[a] - f.tops[0] - f.gap + "px"; }
    }
  }
  return f.s === 0 && f.e >= n;
}
function thawList() {            // everything back right now
  cancelAnimationFrame(thawRaf);
  if (!frozen) return;
  const st = $("list").scrollTop;
  thawStep(Infinity);
  frozen = null;
  $("list").scrollTop = st;
}
function thawSoon() {            // everything back, a few rows per frame
  cancelAnimationFrame(thawRaf);
  const tick = () => {
    if (!frozen) return;
    const st = $("list").scrollTop;
    if (thawStep(120)) frozen = null;
    $("list").scrollTop = st;
    if (frozen) thawRaf = requestAnimationFrame(tick);
  };
  thawRaf = requestAnimationFrame(tick);
}
WB.initCollapsibles("popup", $("shell"), {
  before: (card) => { if (card.dataset.key === "words") freezeList(); },
  after: (card, collapsed) => { if (card.dataset.key === "words" && !collapsed) thawSoon(); },
});
WB.initVersion();
WB.startTimer($("timerText"));
WB.initLockShortcut();

// ---------- sizing: the popup follows its content; the shell scrolls once Chrome's 600px popup limit is reached ----------
const MAX_W = 790, LIST_H = 170;
function fadeList(l) {
  if (!l || l.classList.contains("hidden")) return;
  l.style.setProperty("--ft", l.scrollTop > 1 ? "26px" : "0px");
  l.style.setProperty("--fb", l.scrollTop + l.clientHeight < l.scrollHeight - 1 ? "26px" : "0px");
}
const updateFades = () => { fadeList($("list")); fadeList($("siteList")); };
function fit() {
  const shell = $("shell");
  const z0 = document.body.style.zoom;
  if (z0 && z0 !== "1") document.body.style.zoom = 1;
  $("list").style.setProperty("--chips-h", LIST_H + "px"); // the words window always keeps its full size
  const r = shell.getBoundingClientRect();
  const z = r.width > MAX_W ? Math.max(0.5, MAX_W / r.width) : 1;
  if (String(z) !== document.body.style.zoom && !(z === 1 && !document.body.style.zoom)) document.body.style.zoom = z;
  updateFades();
}
const fitSoon = () => requestAnimationFrame(fit);
if (window.ResizeObserver) new ResizeObserver(fitSoon).observe($("shell"));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSoon);

// ---------- state ----------
async function loadState() {
  const s = await WB.getSettings();
  const words = await WB.getWords();
  state = { words, set: new Set(words), enabled: s.enabled };
}
const saveWords = () => WB.setWords(state.words);

function chipEl(w) {
  const chip = document.createElement("div");
  chip.className = "chip";
  chip.dataset.w = w;
  const t = document.createElement("span");
  t.textContent = w;
  const x = document.createElement("button");
  x.setAttribute("aria-label", "Remove " + w);
  x.dataset.word = w;
  x.innerHTML = WB.svg("x", 12);
  chip.append(t, x);
  return chip;
}
function appendChunk(to) {
  thawList();
  const end = Math.min(state.words.length, to === undefined ? rendered + CHUNK : to);
  const frag = document.createDocumentFragment();
  for (let i = rendered; i < end; i++) frag.append(chipEl(state.words[i]));
  $("list").append(frag);
  rendered = end;
}
function renderList(keepTo = 0, keepScroll = 0) {
  cancelAnimationFrame(thawRaf);
  frozen = null;
  const list = $("list");
  list.replaceChildren();
  rendered = 0;
  appendChunk(Math.max(CHUNK, keepTo));
  list.scrollTop = keepScroll;
}
function renderMeta() {
  $("enabled").checked = state.enabled;
  $("count").textContent = state.words.length.toLocaleString();
  $("clearAll").disabled = state.words.length === 0;
  $("empty").classList.toggle("hidden", state.words.length > 0);
  $("list").classList.toggle("hidden", state.words.length === 0);
}
function render() { renderMeta(); renderList(); fitSoon(); }

$("list").addEventListener("scroll", () => {
  const l = $("list");
  if (rendered < state.words.length && l.scrollTop + l.clientHeight > l.scrollHeight - 220) appendChunk();
  updateFades();
});

async function updateLockButton() {
  const cfg = await WB.getPinCfg();
  $("lockNow").classList.toggle("hidden", !WB.hasCredential(cfg));
}
async function updateNotice() {
  const { armed } = await chrome.storage.local.get({ armed: true });
  $("notice").classList.toggle("hidden", armed !== false);
}
async function onOpen() {
  await loadState();
  render();
  updateLockButton();
  updateNotice();
}
WB.setupGate({ lockEl: $("lock"), mainEl: $("main"), onOpen, purpose: "continue" });

chrome.storage.onChanged.addListener((c, area) => {
  if (area === "local" && c.words) {
    const nv = c.words.newValue || [];
    if (nv.length === state.words.length && nv.every((w, i) => w === state.words[i])) return; // our own change: nothing to redraw
    const l = $("list"), keepTo = rendered, keepScroll = l.scrollTop;
    loadState().then(() => { renderMeta(); renderList(keepTo, keepScroll); fitSoon(); });
  }
  if (area === "sync" && c.enabled) loadState().then(renderMeta);
  if (area === "sync" && c.blockedSites) {
    const nv = sortedSites(c.blockedSites.newValue || []);
    if (nv.length === sites.length && nv.every((w, i) => w === sites[i])) return;
    sites = nv; renderSites(true);
  }
  if (area === "local" && c.pin) updateLockButton();
  if (area === "local" && c.armed) updateNotice();
});

// ---------- header + tools ----------
$("lockNow").onclick = () => WB.lock();
$("openSettings").onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
$("noticeRestore").onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
$("noticeFresh").onclick = () => chrome.storage.local.set({ armed: true });
$("enabled").onchange = (e) => { state.enabled = e.target.checked; chrome.storage.sync.set({ enabled: state.enabled }); };

// ---------- words: the box both adds new words and finds existing ones ----------
function flashChip(word) {
  thawList();
  const list = $("list");
  const idx = WB.indexOfSorted(state.words, word);
  if (idx < 0) return;
  if (idx >= rendered) appendChunk(idx + 80); // make sure the chip exists before scrolling to it
  const chip = [...list.querySelectorAll(".chip")].find((c) => c.dataset.w === word);
  if (!chip) return;
  const top = Math.max(0, chip.offsetTop - list.clientHeight / 2 + chip.offsetHeight / 2);
  if (list.scrollTo) list.scrollTo({ top, behavior: "smooth" }); else list.scrollTop = top;
  chip.classList.remove("flash");
  void chip.offsetWidth;
  chip.classList.add("flash");
  setTimeout(() => chip.classList.remove("flash"), 2700);
}

async function addWords() {
  const parts = [...new Set($("word").value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!parts.length) return;
  const existing = parts.filter((p) => state.set.has(p));
  const fresh = parts.filter((p) => !state.set.has(p));
  const list = $("list");
  const keepTo = rendered, keepScroll = list.scrollTop;
  fresh.forEach((p) => { WB.insertSorted(state.words, p); state.set.add(p); });
  $("word").value = "";
  if (fresh.length) { await saveWords(); renderMeta(); renderList(keepTo, keepScroll); fitSoon(); }
  existing.forEach((w, i) => setTimeout(() => flashChip(w), i === 0 ? 60 : 0));
  if (existing.length) setStatus(existing.length === 1 ? `"${existing[0]}" is already in your list.` : `${existing.length} of those are already in your list.`);
}
$("add").onclick = addWords;
$("word").addEventListener("keydown", (e) => { if (e.key === "Enter") addWords(); });
$("list").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-word]");
  if (!btn) return;
  thawList();
  const w = btn.dataset.word;
  const i = WB.indexOfSorted(state.words, w);
  if (i >= 0) { state.words.splice(i, 1); state.set.delete(w); if (i < rendered) rendered--; }
  btn.closest(".chip").remove();
  await saveWords();
  renderMeta();
  updateFades();
  fitSoon();
});

$("clearAll").onclick = async () => {
  if (!state.words.length) return;
  const n = state.words.length;
  const ok = await WB.confirmDialog({
    title: "Clear all blocked words?",
    text: `This will permanently remove all ${n.toLocaleString()} blocked word${n === 1 ? "" : "s"}. This can't be undone.`,
    confirmLabel: "Clear all",
  });
  if (!ok) return;
  state.words = [];
  state.set = new Set();
  await saveWords();
  render();
  setStatus("Blocked word list cleared.");
};

// ---------- export / import ----------
let statusTimer;
function setStatus(msg, bad) {
  $("status").style.color = bad ? "var(--danger)" : "";
  $("status").textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $("status").textContent = ""; fitSoon(); }, 6000);
  fitSoon();
}

$("export").onclick = async () => {
  const [theme, style, presets, s] = await Promise.all([WB.getTheme(), WB.getStyle(), WB.getPresets(), WB.getSettings()]);
  const data = {
    app: "blockerpro", version: 5, exportedAt: new Date().toISOString(),
    settings: { enabled: s.enabled, partial: s.partial },
    theme, style, presets, blockMode: s.blockMode, censorOpacity: s.censorOpacity, typeAnyway: s.typeAnyway, holdSeconds: s.holdSeconds, smartCensor: s.smartCensor, smartLevel: s.smartLevel,
    lockKey: s.lockKey, adblock: s.adblock, pinnedFonts: s.pinnedFonts,
    siteMode: s.siteMode, blockedSites: s.blockedSites, words: state.words,
  };
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "blockerpro-backup.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(`Exported ${state.words.length.toLocaleString()} word(s) and your settings.`);
};

async function applyImport(text) {
  const res = await WB.importText(text);
  if (!res.ok) { setStatus("No words found in that file/text.", true); return; }
  await loadState();
  render();
  setStatus(`Imported ${res.added.toLocaleString()} new word(s) (${(res.total - res.added).toLocaleString()} already existed).`);
}

$("importFile").onclick = () => $("fileInput").click();
$("fileInput").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  await applyImport(await file.text());
  e.target.value = "";
};
$("importPaste").onclick = () => {
  const open = !$("pasteWrap").classList.contains("open");
  WB.setReveal($("pasteWrap"), open);
  if (open) setTimeout(() => { $("pasteText").focus({ preventScroll: true }); $("pasteBox").scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 260);
};
$("doPaste").onclick = async () => { await applyImport($("pasteText").value); $("pasteText").value = ""; };


// =====================================================================
// Blocked pages: same behaviour as the blocked words card, for websites / page addresses
// =====================================================================
const MAX_SITES = 300;
const normSite = (v) => String(v || "").trim().replace(/\s+/g, "").toLowerCase();
const sortedSites = (a) => WB.sortWords([...new Set((a || []).map(normSite).filter(Boolean))]);
let sites = [];

function siteChip(w) {
  const chip = document.createElement("div");
  chip.className = "chip";
  chip.dataset.w = w;
  const t = document.createElement("span");
  t.textContent = w;
  const x = document.createElement("button");
  x.setAttribute("aria-label", "Remove " + w);
  x.dataset.site = w;
  x.innerHTML = WB.svg("x", 12);
  chip.append(t, x);
  return chip;
}
function renderSites(keepScroll) {
  const list = $("siteList"), top = list.scrollTop;
  list.replaceChildren(...sites.map(siteChip));
  list.classList.toggle("hidden", !sites.length);
  $("siteEmpty").classList.toggle("hidden", sites.length > 0);
  $("siteCount").textContent = sites.length.toLocaleString();
  $("siteClearAll").disabled = sites.length === 0;
  if (keepScroll) list.scrollTop = top;
  fitSoon();
}
const saveSites = () => chrome.storage.sync.set({ blockedSites: sites });
let siteStatusTimer;
function setSiteStatus(msg, bad) {
  $("siteStatus").style.color = bad ? "var(--danger)" : "";
  $("siteStatus").textContent = msg;
  clearTimeout(siteStatusTimer);
  siteStatusTimer = setTimeout(() => { $("siteStatus").textContent = ""; fitSoon(); }, 6000);
  fitSoon();
}
function flashSite(w) {
  const list = $("siteList");
  const chip = [...list.querySelectorAll(".chip")].find((c) => c.dataset.w === w);
  if (!chip) return;
  const top = Math.max(0, chip.offsetTop - list.clientHeight / 2 + chip.offsetHeight / 2);
  if (list.scrollTo) list.scrollTo({ top, behavior: "smooth" }); else list.scrollTop = top;
  chip.classList.remove("flash");
  void chip.offsetWidth;
  chip.classList.add("flash");
  setTimeout(() => chip.classList.remove("flash"), 2700);
}
async function addSites() {
  const parts = [...new Set($("siteWord").value.split(",").map(normSite).filter(Boolean))];
  if (!parts.length) return;
  const have = new Set(sites);
  const existing = parts.filter((p) => have.has(p));
  const fresh = parts.filter((p) => !have.has(p)).slice(0, Math.max(0, MAX_SITES - sites.length));
  $("siteWord").value = "";
  if (fresh.length) { fresh.forEach((p) => WB.insertSorted(sites, p)); await saveSites(); renderSites(true); }
  else if (!existing.length) setSiteStatus(`You can block up to ${MAX_SITES} pages.`, true);
  existing.forEach((w, i) => setTimeout(() => flashSite(w), i === 0 ? 60 : 0));
  if (existing.length) setSiteStatus(existing.length === 1 ? `"${existing[0]}" is already in your list.` : `${existing.length} of those are already in your list.`);
}
$("siteAdd").onclick = addSites;
$("siteWord").addEventListener("keydown", (e) => { if (e.key === "Enter") addSites(); });
$("siteList").addEventListener("scroll", () => fadeList($("siteList")));
$("siteList").addEventListener("click", async (e) => { // removes in place: the list stays where it is
  const btn = e.target.closest("button[data-site]");
  if (!btn) return;
  const i = sites.indexOf(btn.dataset.site);
  if (i >= 0) sites.splice(i, 1);
  btn.closest(".chip").remove();
  $("siteCount").textContent = sites.length.toLocaleString();
  $("siteClearAll").disabled = sites.length === 0;
  $("siteEmpty").classList.toggle("hidden", sites.length > 0);
  $("siteList").classList.toggle("hidden", sites.length === 0);
  await saveSites();
  fadeList($("siteList"));
  fitSoon();
});
$("siteClearAll").onclick = async () => {
  if (!sites.length) return;
  const n = sites.length;
  const ok = await WB.confirmDialog({
    title: "Clear all blocked pages?",
    text: `This will permanently remove all ${n.toLocaleString()} blocked page${n === 1 ? "" : "s"}. This can't be undone.`,
    confirmLabel: "Clear all",
  });
  if (!ok) return;
  sites = [];
  await saveSites();
  renderSites();
  setSiteStatus("Blocked page list cleared.");
};
$("siteExport").onclick = () => {
  const blob = new Blob([JSON.stringify({ app: "blockerpro", kind: "pages", blockedSites: sites })], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "blockerpro-pages.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setSiteStatus(`Exported ${sites.length.toLocaleString()} page(s).`);
};
async function importSites(text) {
  let list = null;
  try {
    const o = JSON.parse(text);
    list = Array.isArray(o) ? o : Array.isArray(o && o.blockedSites) ? o.blockedSites : Array.isArray(o && o.sites) ? o.sites : null;
  } catch (e) { /* plain text */ }
  if (!list) list = String(text).split(/[,\n\r]+/);
  const incoming = [...new Set(list.filter((x) => typeof x === "string" && x.length < 300).map(normSite).filter(Boolean))];
  if (!incoming.length) { setSiteStatus("No pages found in that file/text.", true); return; }
  const have = new Set(sites);
  const fresh = incoming.filter((x) => !have.has(x)).slice(0, Math.max(0, MAX_SITES - sites.length));
  sites = sortedSites([...sites, ...fresh]);
  await saveSites();
  renderSites();
  setSiteStatus(`Imported ${fresh.length.toLocaleString()} new page(s) (${(incoming.length - fresh.length).toLocaleString()} already existed or didn't fit).`);
}
$("siteImportFile").onclick = () => $("siteFileInput").click();
$("siteFileInput").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  await importSites(await f.text());
  e.target.value = "";
};
$("siteImportPaste").onclick = () => {
  const open = !$("sitePasteWrap").classList.contains("open");
  WB.setReveal($("sitePasteWrap"), open);
  if (open) setTimeout(() => { $("sitePasteText").focus({ preventScroll: true }); $("sitePasteText").scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 260);
};
$("siteDoPaste").onclick = async () => { await importSites($("sitePasteText").value); $("sitePasteText").value = ""; };

chrome.storage.sync.get({ blockedSites: [] }).then((r) => { sites = sortedSites(r.blockedSites); renderSites(); });
