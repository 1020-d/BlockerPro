// BlockerPro background: toolbar icon (+ padlock), blocked pages, credential checks, ad blocker, optional backups.
const SIZES = [16, 32, 48, 128];
const DEFAULT_ACCENT = "#a93434";
const BACKUP_FILE = "BlockerPro/blockerpro-backup.json";
const IGNORE_LOCAL_KEYS = new Set(["unlockUntil", "lastBackup", "collapsed", "siteAllow"]);
const EXT_URL = chrome.runtime.getURL("");

// ---------- helpers ----------
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function pinCfg() {
  const { pin } = await chrome.storage.local.get({ pin: null });
  const cfg = { enabled: false, hash: null, lockType: "pin", pinLen: 4, durationMin: 300, mode: "preset", customValue: 5, customUnit: "hours", ...(pin || {}) };
  if (pin && pin.hash && !pin.pinLen && cfg.lockType === "pin") cfg.pinLen = 0;
  if (cfg.mode === "custom") {
    const unit = { minutes: 1, hours: 60, days: 1440 }[cfg.customUnit] || 60;
    cfg.durationMin = Math.min(43200, Math.max(1, Math.round((+cfg.customValue || 1) * unit)));
  }
  return cfg;
}
const hasCred = (cfg) => !!(cfg.enabled && cfg.hash);
async function checkCred(text) {
  const cfg = await pinCfg();
  return hasCred(cfg) && (await sha256("wb:" + String(text))) === cfg.hash;
}

function hexToRgb(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}


// ---------- locking: the blocked websites are locked exactly when BlockerPro is locked ----------
// One switch decides everything (unlockUntil). BlockerPro locked (by hand, by shortcut or because the auto-lock timer ran out)
// => every blocked website is locked again, including tabs that are open right now. BlockerPro unlocked (PIN typed anywhere:
// the popup, settings, a site's lock screen or the Alt+Q prompt) => every blocked website is open, and tabs that are sitting
// on a lock screen go straight back to their page. A site can never be open while BlockerPro is locked, or the other way round.
async function unlockBlockedTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      if (t.id == null || !t.url || !t.url.startsWith(EXT_URL)) continue;
      if (!/\/(blocked|fakeerror)\.html(\?|$)/.test(t.url)) continue;
      let target = "";
      try { target = new URL(t.url).searchParams.get("u") || ""; } catch (e) { continue; }
      if (target && !target.startsWith(EXT_URL)) chrome.tabs.update(t.id, { url: target }).catch(() => {});
    }
  } catch (e) { console.error("BlockerPro unlock tabs:", e); }
}
async function relockBlockedSites() {
  await chrome.storage.local.remove("siteAllow").catch(() => {}); // older versions unlocked single sites; that no longer exists
  try {
    const { enabled, blockedSites } = await chrome.storage.sync.get({ enabled: true, blockedSites: [] });
    if (!enabled || !blockedSites.length) return;
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) if (t.id != null && t.url) checkNav(t.id, t.url); // open tabs on blocked sites go back behind the lock
  } catch (e) { console.error("BlockerPro relock:", e); }
}
// An automatic lock (the timer ran out) is not a storage change, so it is noticed here:
// once per expiry, then unlockUntil is reset to 0 so it is never handled twice.
async function enforceLock() {
  const cfg = await pinCfg();
  if (!hasCred(cfg)) return;
  const { unlockUntil } = await chrome.storage.local.get({ unlockUntil: 0 });
  if (unlockUntil > 0 && unlockUntil <= Date.now()) {
    await chrome.storage.local.set({ unlockUntil: 0 });
    await relockBlockedSites();
  }
}

// ---------- toolbar icon ----------
function drawLock(ctx, s) {
  const b = s * 0.58, x = s - b, y = s - b;
  const bw = b * 0.8, bh = b * 0.54, bx = x + (b - bw) / 2, by = y + b - bh;
  const cx = x + b / 2, r = bw * 0.29;
  const lw = Math.max(1.5, s * 0.09), out = Math.max(1.2, s * 0.08);
  const shackle = () => {
    ctx.beginPath();
    ctx.moveTo(cx - r, by);
    ctx.lineTo(cx - r, by - r * 0.4);
    ctx.arc(cx, by - r * 0.4, r, Math.PI, 0);
    ctx.lineTo(cx + r, by);
  };
  const body = (pad) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2, Math.max(1, s * 0.07));
    else ctx.rect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2);
  };
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#111"; ctx.fillStyle = "#111"; ctx.lineWidth = lw + out * 2;
  shackle(); ctx.stroke();
  body(out * 0.7); ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.fillStyle = "#fff"; ctx.lineWidth = lw;
  shackle(); ctx.stroke();
  body(0); ctx.fill();
  ctx.restore();
}

async function applyIcon() {
  try {
    const { theme } = await chrome.storage.sync.get({ theme: {} });
    const local = await chrome.storage.local.get({ unlockUntil: 0 });
    const cfg = await pinCfg();
    const locked = hasCred(cfg) && local.unlockUntil <= Date.now();
    const [r, g, b] = hexToRgb(theme.accent || DEFAULT_ACCENT);
    const blob = await (await fetch(chrome.runtime.getURL("icons/icon128.png"))).blob();
    const bmp = await createImageBitmap(blob);
    const imageData = {};
    for (const s of SIZES) {
      const canvas = new OffscreenCanvas(s, s);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0, s, s);
      const img = ctx.getImageData(0, 0, s, s);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; }
      ctx.putImageData(img, 0, 0);
      if (locked) drawLock(ctx, s);
      imageData[s] = ctx.getImageData(0, 0, s, s);
    }
    await chrome.action.setIcon({ imageData });
    if (hasCred(cfg) && !locked) chrome.alarms.create("wb-lock", { when: local.unlockUntil + 800 });
    else chrome.alarms.clear("wb-lock");
  } catch (e) {
    console.error("BlockerPro icon:", e);
  }
}
chrome.alarms.onAlarm.addListener(async (a) => { if (a.name === "wb-lock" || a.name === "wb-tick") { await enforceLock(); applyIcon(); } });

// ---------- words used to live in sync storage (capped); move them to local (unlimited) ----------
async function migrateWords() {
  const l = await chrome.storage.local.get({ words: null });
  if (Array.isArray(l.words)) return;
  const s = await chrome.storage.sync.get({ words: [] });
  const coll = new Intl.Collator(undefined, { sensitivity: "base" });
  const words = [...new Set((s.words || []).map((w) => String(w).trim().toLowerCase()).filter(Boolean))].sort(coll.compare);
  await chrome.storage.local.set({ words });
  if (s.words && s.words.length) await chrome.storage.sync.remove("words");
}

// ---------- ad blocker ----------
async function applyAdblock() {
  try {
    const { adblock, enabled } = await chrome.storage.sync.get({ adblock: false, enabled: true });
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      adblock && enabled ? { enableRulesetIds: ["ads"] } : { disableRulesetIds: ["ads"] });
  } catch (e) { console.error("BlockerPro adblock:", e); }
}
let adCssCache = null;
async function adCss() {
  if (adCssCache) return adCssCache;
  const base = "ins.adsbygoogle,.adsbygoogle,amp-ad,amp-embed,[id^='google_ads_iframe'],[id^='div-gpt-ad'],[id^='aswift_']," +
    "iframe[src*='doubleclick.net'],iframe[src*='googlesyndication.com'],iframe[id^='google_ads']," +
    "[data-google-query-id],[data-ad-slot],[data-ad-client]{display:none!important}\n";
  try {
    const sels = await (await fetch(chrome.runtime.getURL("adselectors.json"))).json();
    // one rule per selector, so a selector this browser doesn't understand can't break the others
    adCssCache = base + sels.map((s) => s + "{display:none!important}").join("\n");
  } catch (e) { adCssCache = base; }
  return adCssCache;
}

// ---------- blocked pages ----------
function matchEntry(url, entries) {
  const full = url.toLowerCase();
  let u = null;
  try { u = new URL(url); } catch (e) { return null; }
  const web = u.protocol === "http:" || u.protocol === "https:";
  for (const raw of entries) {
    const e = raw.trim().toLowerCase();
    if (!e) continue;
    if (/^(chrome|edge|brave|about|chrome-extension|file|view-source):/.test(e)) {   // internal pages: prefix match
      const base = e.replace(/\/+$/, "");
      const target = full.replace(/\/+$/, "");
      if (target === base || target.startsWith(base + "/") || target.startsWith(base + "?") || target.startsWith(base + "#")) return raw;
      continue;
    }
    if (!web) continue;
    const m = e.replace(/^https?:\/\//, "").replace(/^www\./, "").match(/^([^/?#]+)(.*)$/);
    if (!m) continue;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== m[1] && !host.endsWith("." + m[1])) continue;
    const path = m[2].replace(/\/+$/, "");
    if (!path || (u.pathname + u.search).toLowerCase().startsWith(path)) return raw;
  }
  return null;
}
async function checkNav(tabId, url) {
  if (!url || url.startsWith(EXT_URL)) return;
  const s = await chrome.storage.sync.get({ enabled: true, blockedSites: [], siteMode: "lock" });
  if (!s.enabled || !s.blockedSites.length) return;
  const entry = matchEntry(url, s.blockedSites);
  if (!entry) return;
  await enforceLock(); // if BlockerPro's timer ran out since the last visit, every site is locked again first
  const { unlockUntil } = await chrome.storage.local.get({ unlockUntil: 0 });
  const cfg = await pinCfg();
  if (hasCred(cfg) && unlockUntil > Date.now()) return; // BlockerPro is unlocked, so every blocked website is open too
  const cred = hasCred(cfg);
  const page = cred && s.siteMode === "fake" ? "fakeerror.html" : "blocked.html";
  chrome.tabs.update(tabId, { url: chrome.runtime.getURL(page) + "?e=" + encodeURIComponent(entry) + "&u=" + encodeURIComponent(url) });
}
chrome.webNavigation.onBeforeNavigate.addListener((d) => { if (d.frameId === 0) checkNav(d.tabId, d.url); });
chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.url) checkNav(tabId, info.url); });

// ---------- messages from pages ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target === "offscreen") return;
  (async () => {
    if (msg.type === "wb-lockinfo") {
      const cfg = await pinCfg();
      sendResponse({ hasCred: hasCred(cfg), lockType: cfg.lockType, pinLen: cfg.pinLen });
    } else if (msg.type === "wb-check") {
      sendResponse({ ok: await checkCred(msg.text) });
    } else if (msg.type === "wb-unblock") { // PIN typed on a blocked site's lock screen: BlockerPro unlocks, and with it every site
      if (!(await unlockWith(msg.text))) { sendResponse({ ok: false }); return; }
      if (sender.tab && msg.url && !String(msg.url).startsWith(EXT_URL)) chrome.tabs.update(sender.tab.id, { url: msg.url }).catch(() => {});
      sendResponse({ ok: true });
    } else if (msg.type === "wb-adcss") {
      sendResponse(await adCss());
    } else if (msg.type === "wb-ai-classify") {
      sendResponse(await aiClassify(msg));
    } else if (msg.type === "wb-ai-test") {
      sendResponse(await aiSelfTest());
    } else if (msg.type === "wb-lock") {
      sendResponse({ ok: await lockNow() });
    } else if (msg.type === "wb-toggle") {
      sendResponse(await toggleLock());
    }
  })();
  return true;
});

// ---------- automatic backup (off by default) ----------
let backupTimer;
const scheduleBackup = () => { clearTimeout(backupTimer); backupTimer = setTimeout(runBackup, 5000); };

let offscreenPending = null;
async function ensureOffscreen() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (ctx.length) return;
  if (!offscreenPending) {
    offscreenPending = chrome.offscreen.createDocument({
      url: "offscreen.html", reasons: ["BLOBS"],
      justification: "Build the backup file so it can be saved with the downloads API, and run Chrome's on-device language model (a window-only API) for the smart censor bar.",
    }).catch(async (e) => { // another caller created it at the same moment
      const again = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
      if (!again.length) throw e;
    }).finally(() => { offscreenPending = null; });
  }
  await offscreenPending;
}
// sends a message to the offscreen document, retrying briefly while it is still starting up
async function toOffscreen(message) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try {
      await ensureOffscreen();
      const res = await chrome.runtime.sendMessage(message);
      if (res !== undefined) return res;
      lastErr = new Error("no reply");
    } catch (e) {
      lastErr = e;
      if (!/Receiving end|Could not establish|no reply/i.test(String((e && e.message) || e))) throw e; // only "still starting up" is retried
    }
    await new Promise((r) => setTimeout(r, 200 * (i + 1)));
  }
  throw lastErr || new Error("offscreen unavailable");
}

// ---------- the lock shortcut (Alt+Q): works on every page, including the new tab page ----------
// Unlocked -> locks BlockerPro (and with it every blocked page). Locked -> opens the unlock prompt (PIN / password),
// and once that is entered BlockerPro and every blocked page open again. Nothing is ever unlocked without the PIN / password.
async function lockNow() {
  if (!hasCred(await pinCfg())) return false;
  await chrome.storage.local.set({ unlockUntil: 0 });
  return true;
}
// right PIN / password => BlockerPro is unlocked for the auto-lock period (every blocked site opens with it)
async function unlockWith(text) {
  if (!(await checkCred(text))) return false;
  const cfg = await pinCfg();
  await chrome.storage.local.set({ unlockUntil: Date.now() + cfg.durationMin * 60000 });
  return true;
}
// Alt+Q is a plain switch: locked -> unlocked (no PIN needed) for the auto-lock period, unlocked -> locked.
// Every blocked website follows at once, through the storage change below.
async function unlockNow() {
  const cfg = await pinCfg();
  if (!hasCred(cfg)) return false;
  await chrome.storage.local.set({ unlockUntil: Date.now() + cfg.durationMin * 60000 });
  return true;
}
let lastToggle = 0;
async function toggleLock() {
  if (Date.now() - lastToggle < 600) return { state: "ignored" }; // the browser shortcut and the page shortcut must never both fire
  lastToggle = Date.now();
  if (!hasCred(await pinCfg())) return { state: "nolock" };
  const { unlockUntil } = await chrome.storage.local.get({ unlockUntil: 0 });
  if (unlockUntil > Date.now()) { await lockNow(); return { state: "locked" }; }
  await unlockNow();
  return { state: "unlocked" };
}
chrome.commands.onCommand.addListener((cmd) => { if (cmd === "lock-blockerpro") toggleLock(); });
// a tab brought to the front is checked right away, so a page whose unlock just ended is locked as soon as you look at it
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try { const t = await chrome.tabs.get(tabId); if (t && t.url) checkNav(tabId, t.url); } catch (e) { /* tab gone */ }
});

// ---------- smart censor bar: classification runs locally in the offscreen document ----------
async function aiSelfTest() {
  try {
    return (await toOffscreen({ target: "offscreen", type: "selftest" })) || { state: "error", detail: "no reply" };
  } catch (e) { return { state: "error", detail: String((e && e.message) || e) }; }
}
async function aiClassify(msg) {
  const { smartCensor, enabled, smartLevel } = await chrome.storage.sync.get({ smartCensor: false, enabled: true, smartLevel: 2 });
  if (!smartCensor || !enabled) return { state: "off" };
  if (!Array.isArray(msg.items) || !msg.items.length) return { state: "ok", results: {} };
  try {
    const res = await toOffscreen({ target: "offscreen", type: "classify", lang: String(msg.lang || ""), level: smartLevel, peek: !!msg.peek, items: msg.items.slice(0, msg.peek ? 80 : 12) });
    return res ? { ...res, level: smartLevel } : { state: "error" };
  } catch (e) {
    return { state: "error", detail: String((e && e.message) || e) };
  }
}
function waitForDownload(id) {
  return new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(timer); chrome.downloads.onChanged.removeListener(onChange); fn(v); };
    const timer = setTimeout(() => done(reject, new Error("timeout")), 30000);
    const onChange = (d) => {
      if (d.id !== id || !d.state) return;
      if (d.state.current === "complete") done(resolve);
      else if (d.state.current === "interrupted") done(reject, new Error("interrupted"));
    };
    chrome.downloads.onChanged.addListener(onChange);
    chrome.downloads.search({ id }).then((r) => { if (r[0] && r[0].state === "complete") done(resolve); });
  });
}
async function runBackup() {
  const local = await chrome.storage.local.get(null);
  if (local.autoBackup !== true || local.armed === false) return;
  const sync = await chrome.storage.sync.get(null);
  ["unlockUntil", "lastBackup", "collapsed", "siteAllow"].forEach((k) => delete local[k]);
  let url = null, uiHidden = false;
  try {
    await ensureOffscreen();
    const res = await chrome.runtime.sendMessage({ target: "offscreen", type: "make-backup", sync, local });
    if (!res || !res.url) return;
    url = res.url;
    try { await chrome.downloads.setUiOptions({ enabled: false }); uiHidden = true; } catch (e) { /* not supported */ }
    const id = await chrome.downloads.download({ url, filename: BACKUP_FILE, conflictAction: "overwrite", saveAs: false });
    await waitForDownload(id);
    await chrome.downloads.erase({ id });
    await chrome.storage.local.set({ lastBackup: Date.now() });
  } catch (e) {
    console.error("BlockerPro backup:", e);
  } finally {
    if (uiHidden) { try { await chrome.downloads.setUiOptions({ enabled: true }); } catch (e) {} }
    try { if (url) await chrome.runtime.sendMessage({ target: "offscreen", type: "revoke", url }); } catch (e) {}
    try { // the smart censor bar keeps using this document, so only close it when that is off
      const { smartCensor } = await chrome.storage.sync.get({ smartCensor: false });
      if (!smartCensor) await chrome.offscreen.closeDocument();
    } catch (e) {}
  }
}

// ---------- events ----------
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.theme) applyIcon();
  if (area === "sync" && (changes.adblock || changes.enabled)) applyAdblock();
  if (area === "sync" && changes.smartCensor && !changes.smartCensor.newValue) chrome.offscreen.closeDocument().catch(() => {}); // nothing left to run
  if (area === "local" && (changes.pin || changes.unlockUntil)) applyIcon();
  if (area === "local" && changes.unlockUntil) {
    const was = +changes.unlockUntil.oldValue || 0, now = +changes.unlockUntil.newValue || 0;
    if (was > Date.now() && now <= Date.now()) relockBlockedSites();      // BlockerPro was locked (button, shortcut): websites lock with it
    else if (was <= Date.now() && now > Date.now()) unlockBlockedTabs();   // BlockerPro was unlocked: websites open with it
  }
  const keys = Object.keys(changes).filter((k) => !(area === "local" && IGNORE_LOCAL_KEYS.has(k)));
  if (keys.length) scheduleBackup();
});

function boot() {
  chrome.alarms.create("wb-tick", { periodInMinutes: 1 }); // safety net: an automatic lock is applied within a minute at the latest
  migrateWords();
  enforceLock().then(applyIcon);
  applyAdblock();
  try { chrome.downloads.setUiOptions({ enabled: true }).catch(() => {}); } catch (e) {} // never leave downloads hidden
}
chrome.runtime.onInstalled.addListener(async (details) => {
  boot();
  // the element remover was removed: its saved data and settings go too
  chrome.storage.local.remove("zapData").catch(() => {});
  chrome.storage.sync.remove(["zapEnabled", "zapKey"]).catch(() => {});
  if (details.reason !== "install") return;
  let found = false;
  try {
    const items = await chrome.downloads.search({
      filenameRegex: "(BlockerPro[\\\\/]blockerpro|WordBlocker[\\\\/]wordblocker)-backup\\.json$", exists: true, limit: 1,
    });
    found = items.length > 0;
  } catch (e) {}
  await chrome.storage.local.set({ armed: !found });
  if (found) chrome.tabs.create({ url: chrome.runtime.getURL("options.html") });
});
chrome.runtime.onStartup.addListener(boot);
boot();
