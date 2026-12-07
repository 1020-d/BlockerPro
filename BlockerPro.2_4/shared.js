const WB = (() => {
  // ================= defaults =================
  const DEFAULT_THEME = { bg: "#121212", accent: "#a93434", text: "#e6e4ee", highlight: "#e53935", font: "inter" };
  const DEFAULT_STYLE = { highlight: true, underline: true };
  const DEFAULT_PIN = {
    enabled: false, durationMin: 300, mode: "preset", customValue: 5, customUnit: "hours", showTimer: false,
    hash: null, lockType: "pin", pinLen: 4,
  };
  const DEFAULT_SETTINGS = {
    enabled: true, partial: false, blockMode: "self", censorOpacity: 1, typeAnyway: false, holdSeconds: 5, smartCensor: false, smartLevel: 2,
    lockKey: "Alt+Q", adblock: false, pinnedFonts: [], siteMode: "lock",
  };
  const PRESET_MINUTES = [60, 300, 600, 1440];
  const UNIT_MIN = { minutes: 1, hours: 60, days: 1440 };
  const MAX_PRESETS = 24;
  const BLOCK_MODES = ["self", "others", "both"];   // "Neither" was removed; an old "none" now reads as "self"

  const DEFAULT_PRESETS = [
    { id: "p1", name: "Crimson", builtin: true, theme: { bg: "#121212", accent: "#a93434", text: "#e6e4ee", font: "inter", highlight: "#e53935" } },
    { id: "p2", name: "Ocean", builtin: true, theme: { bg: "#1b1b1f", accent: "#5ca4b7", text: "#ffffff", font: "trebuchet", highlight: "#5ca4b7" } },
    { id: "p3", name: "Amethyst", builtin: true, theme: { bg: "#161619", accent: "#a356ed", text: "#d7d0dd", font: "arial", highlight: "#a356ed" } },
    { id: "p4", name: "Blurple", builtin: true, theme: { bg: "#222227", accent: "#6971df", text: "#c6c6ca", font: "inter", highlight: "#677bdb" } },
    { id: "p6", name: "Steel", builtin: true, theme: { bg: "#000000", accent: "#c0c0c0", text: "#c0c0c0", font: "verdana", highlight: "#c0c0c0" } },
    { id: "p7", name: "Paper", builtin: true, theme: { bg: "#ffffff", accent: "#000000", text: "#000000", font: "verdana", highlight: "#000000" } },
  ];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULT_PRESETS_P4 = DEFAULT_PRESETS.find((p) => p.id === "p4");
  const blockModeOf = (s) => (BLOCK_MODES.includes(s && s.blockMode) ? s.blockMode : s && s.blockIncoming ? "both" : "self");

  // ================= icons (inline SVG) =================
  const FILLED = new Set(["tri", "starfill"]);
  const ICONS = {
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    reset: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    chevron: '<polyline points="6 9 12 15 18 9"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    type: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
    crosshair: '<circle cx="12" cy="12" r="9"/><line x1="22" y1="12" x2="17" y2="12"/><line x1="7" y1="12" x2="2" y2="12"/><line x1="12" y1="7" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="17"/>',
    tri: '<polygon points="5 8 19 8 12 17"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    starfill: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  };
  const svg = (name, size = 16) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${FILLED.has(name) ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

  function hydrateIcons(root = document) {
    root.querySelectorAll("[data-icon]").forEach((el) => {
      el.insertAdjacentHTML("afterbegin", svg(el.dataset.icon, +el.dataset.size || 16));
      el.classList.add("ico");
      el.removeAttribute("data-icon");
    });
  }

  // ================= fonts =================
  const fontStack = (key) => WB_FONTS.stack(key);
  const isFontKey = (k) => typeof k === "string" && k.length < 90 && (!!WB_FONTS.byKey[k] || k.startsWith("font:"));

  const _inst = {};
  function fontInstalled(family) {
    if (family in _inst) return _inst[family];
    try {
      const ctx = document.createElement("canvas").getContext("2d");
      const text = "mmmmmmmmmmlli1WwOo0@#";
      const bases = ["monospace", "sans-serif", "serif"];
      const ref = bases.map((b) => { ctx.font = `72px ${b}`; return ctx.measureText(text).width; });
      _inst[family] = bases.some((b, i) => { ctx.font = `72px "${family}", ${b}`; return ctx.measureText(text).width !== ref[i]; });
    } catch (e) { _inst[family] = true; }
    return _inst[family];
  }

  // dropdown order: "System default" first, then pinned fonts (A-Z), then everything else (A-Z).
  // Fonts that aren't bundled and aren't installed on this PC are simply not listed.
  function fontItems(custom = [], local = [], pinned = [], current = "") {
    const pin = new Set(pinned);
    const mk = (value, label, extra = {}) => ({ value, label, fontFamily: fontStack(value), pinned: pin.has(value), pinnable: value !== "system", ...extra });
    const items = [];
    const onPc = new Set(local.map((n) => n.toLowerCase())); // the browser's own list of installed fonts is trusted
    for (const f of WB_FONTS.CATALOG) {
      if (f.bundled || f.always || f.key === current || onPc.has(f.family.toLowerCase()) || fontInstalled(f.family)) items.push(mk(f.key, f.label));
    }
    const known = new Set(WB_FONTS.CATALOG.map((f) => f.family.toLowerCase()));
    custom.forEach((n) => { known.add(n.toLowerCase()); items.push(mk("font:" + n, n, { removable: true })); });
    local.forEach((n) => {
      if (known.has(n.toLowerCase())) return;
      known.add(n.toLowerCase());
      items.push(mk("font:" + n, n));
    });
    const az = (a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
    const sys = items.find((i) => i.value === "system");
    const rest = items.filter((i) => i !== sys);
    const pinnedItems = rest.filter((i) => i.pinned).sort(az);
    const others = rest.filter((i) => !i.pinned).sort(az);
    const out = [sys, ...pinnedItems, ...others];
    out[pinnedItems.length > 0 ? pinnedItems.length : 0].sepbelow = true; // divider under the pinned group
    return out;
  }

  async function registerFontFor(key) {
    if (typeof key === "string" && key.startsWith("font:")) {
      try { await FontDB.register(key.slice(5)); } catch (e) { /* font not stored on this PC */ }
    }
  }

  // ================= theme =================
  function hexToRgb(hex) {
    let h = hex.replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

  let _favImg = null;
  async function updateFavicon(accent) {
    const link = document.querySelector('link[rel~="icon"]');
    if (!link) return;
    if (!_favImg) {
      _favImg = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = chrome.runtime.getURL("icons/icon128.png");
      });
    }
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d");
    x.drawImage(_favImg, 0, 0, 64, 64);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = accent;
    x.fillRect(0, 0, 64, 64);
    link.href = c.toDataURL("image/png");
  }

  function applyTheme(t) {
    t = { ...DEFAULT_THEME, ...(t || {}) };
    const s = document.documentElement.style;
    s.setProperty("--bg", t.bg);
    s.setProperty("--accent", t.accent);
    s.setProperty("--text", t.text);
    s.setProperty("--hl", t.highlight);
    s.setProperty("--font", fontStack(t.font));
    s.setProperty("--on-accent", luminance(t.accent) > 0.45 ? "#111111" : "#ffffff");
    s.colorScheme = luminance(t.bg) > 0.5 ? "light" : "dark";
    updateFavicon(t.accent).catch(() => {});
  }

  async function getTheme() {
    const { theme } = await chrome.storage.sync.get({ theme: DEFAULT_THEME });
    return { ...DEFAULT_THEME, ...theme };
  }
  async function getStyle() {
    const { style } = await chrome.storage.sync.get({ style: DEFAULT_STYLE });
    return { ...DEFAULT_STYLE, ...style };
  }
  function migratePresets(list) {
    return list
      .filter((p) => !(p.id === "p5" && p.builtin && p.name === "Mint")) // Mint was removed
      .map((p) => {
        if (p.id !== "p4" || !p.builtin) return p;
        const old = p.theme && (p.theme.bg === "#33333a" || p.name === "Periwinkle"); // still the original, unedited preset
        return old ? { ...p, name: "Blurple", theme: { ...DEFAULT_PRESETS_P4.theme } } : p;
      });
  }
  async function getPresets() {
    const { presets } = await chrome.storage.sync.get({ presets: null });
    return Array.isArray(presets) && presets.length ? migratePresets(presets) : clone(DEFAULT_PRESETS);
  }
  async function getSettings() {
    const s = await chrome.storage.sync.get({ ...DEFAULT_SETTINGS, blockIncoming: false, blockedSites: [] });
    s.blockMode = blockModeOf(s);
    if (typeof s.lockKey !== "string") s.lockKey = DEFAULT_SETTINGS.lockKey;
    return s;
  }

  // Blocked words live in local storage (no size cap, unlike sync which stops at roughly 800 words).
  const COLL = new Intl.Collator(undefined, { sensitivity: "base" });
  const sortWords = (a) => a.sort(COLL.compare);
  const normWords = (arr) => [...new Set((arr || []).map((w) => String(w).trim().toLowerCase()).filter(Boolean))];
  function insertSorted(arr, w) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (COLL.compare(arr[mid], w) < 0) lo = mid + 1; else hi = mid; }
    arr.splice(lo, 0, w);
    return lo;
  }
  function indexOfSorted(arr, w) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (COLL.compare(arr[mid], w) < 0) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < arr.length && COLL.compare(arr[i], w) === 0; i++) if (arr[i] === w) return i;
    return -1;
  }
  async function getWords() {
    const l = await chrome.storage.local.get({ words: null });
    if (Array.isArray(l.words)) return l.words;
    const old = await chrome.storage.sync.get({ words: [] }); // one-time move from the old location
    const words = sortWords(normWords(old.words));
    await chrome.storage.local.set({ words });
    if (old.words.length) await chrome.storage.sync.remove("words");
    return words;
  }
  const setWords = (words) => chrome.storage.local.set({ words });

  async function initTheme() {
    const t = await getTheme();
    await registerFontFor(t.font);
    applyTheme(t);
    document.documentElement.classList.add("ready");
    chrome.storage.onChanged.addListener(async (c, area) => {
      if (area === "sync" && c.theme) {
        const nt = { ...DEFAULT_THEME, ...c.theme.newValue };
        await registerFontFor(nt.font);
        applyTheme(nt);
      }
    });
  }

  // ================= collapsible cards + reveal blocks =================
  async function initCollapsibles(prefix, shell, hooks = {}) {
    const { collapsed } = await chrome.storage.local.get({ collapsed: {} });
    document.querySelectorAll(".card[data-key]").forEach((card) => {
      const key = prefix + ":" + card.dataset.key;
      const top = card.querySelector(":scope > .card-top");
      if (!top) return;
      const body = document.createElement("div");
      body.className = "cbody";
      const inner = document.createElement("div");
      inner.className = "cinner";
      const pad = document.createElement("div");
      pad.className = "cpad";
      [...card.children].filter((c) => c !== top).forEach((c) => pad.append(c));
      inner.append(pad);
      body.append(inner);
      card.append(body);

      const btn = top.querySelector(".collapse-btn");
      btn.innerHTML = `<span class="tri">${svg("tri", 12)}</span>`;
      const apply = (c) => { card.classList.toggle("collapsed", c); btn.setAttribute("aria-expanded", String(!c)); };
      card.classList.add("no-anim");
      apply(!!collapsed[key]);
      requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove("no-anim")));

      let t;
      const toggle = async () => {
        const c = !card.classList.contains("collapsed");
        clearTimeout(t);
        if (hooks.before) { try { hooks.before(card, c); } catch (e) { /* never block the animation */ } }
        card.classList.add("anim");
        apply(c); // the card and (in the popup) the whole window animate together, frame by frame
        t = setTimeout(() => { card.classList.remove("anim"); if (hooks.after) { try { hooks.after(card, c); } catch (e) { /* ignore */ } } }, 300);
        const cur = (await chrome.storage.local.get({ collapsed: {} })).collapsed;
        cur[key] = c;
        await chrome.storage.local.set({ collapsed: cur });
      };
      top.addEventListener("click", (e) => {
        if (e.target.closest("button:not(.collapse-btn), input, a, .dd")) return;
        toggle();
      });
    });
  }

  function setReveal(el, open) {
    if (!!el.classList.contains("open") === !!open) return;
    clearTimeout(el._t);
    el.classList.remove("settled");
    el.classList.toggle("open", !!open);
    if (open) el._t = setTimeout(() => el.classList.add("settled"), 280);
  }

  // ================= lock: PIN / password =================
  async function sha256(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  const hashPin = (p) => sha256("wb:" + p);

  const durationOf = (cfg) =>
    cfg.mode === "custom"
      ? Math.min(43200, Math.max(1, Math.round((+cfg.customValue || 1) * (UNIT_MIN[cfg.customUnit] || 60))))
      : cfg.durationMin;

  async function getPinCfg() {
    const { pin } = await chrome.storage.local.get({ pin: null });
    const cfg = { ...DEFAULT_PIN, ...(pin || {}) };
    if (pin && !pin.mode) { // saved by an older version
      if (PRESET_MINUTES.includes(cfg.durationMin)) cfg.mode = "preset";
      else { cfg.mode = "custom"; cfg.customValue = cfg.durationMin; cfg.customUnit = "minutes"; }
    }
    if (pin && pin.hash && !pin.pinLen && cfg.lockType === "pin") cfg.pinLen = 0; // unknown length -> plain box
    cfg.durationMin = durationOf(cfg);
    return cfg;
  }
  async function savePinCfg(cfg) {
    cfg.durationMin = durationOf(cfg);
    await chrome.storage.local.set({ pin: cfg });
  }
  const hasCredential = (cfg) => !!(cfg.enabled && cfg.hash);
  async function checkPin(input) {
    const cfg = await getPinCfg();
    if (!cfg.hash) return false;
    return (await hashPin(input)) === cfg.hash;
  }
  async function isUnlocked() {
    const cfg = await getPinCfg();
    if (!hasCredential(cfg)) return true; // nothing is locked until a PIN or password has been set
    const { unlockUntil } = await chrome.storage.local.get({ unlockUntil: 0 });
    return unlockUntil > Date.now();
  }
  async function unlock() {
    const cfg = await getPinCfg();
    await chrome.storage.local.set({ unlockUntil: Date.now() + cfg.durationMin * 60000 });
  }
  const lock = () => chrome.storage.local.set({ unlockUntil: 0 });

  function formatRemaining(ms) {
    if (ms <= 0) return "0m";
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}m`;
    if (m >= 5) return `${m}m`;
    return `${m}m ${String(sec).padStart(2, "0")}s`;
  }

  // plain text "Locks in 4h 12m" (shown only when enabled + "show time remaining" is on).
  // The value is re-read from storage every few seconds and whenever the page becomes visible again,
  // so a changed duration, a new unlock or an expired lock is always picked up.
  function startTimer(el, prefix = "Locks in ") {
    let cfg = null, until = 0;
    const load = async () => {
      cfg = await getPinCfg();
      until = (await chrome.storage.local.get({ unlockUntil: 0 })).unlockUntil;
      tick();
    };
    function tick() {
      const left = until - Date.now();
      const show = !!(cfg && hasCredential(cfg) && cfg.showTimer && left > 0);
      el.classList.toggle("hidden", !show);
      if (show) el.textContent = prefix + formatRemaining(left);
    }
    chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c.pin || c.unlockUntil)) load(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
    setInterval(tick, 1000);
    setInterval(load, 15000);
    load();
  }

  // the version, shown next to the BlockerPro name (every <span class="ver">)
  function initVersion() {
    const v = "v" + chrome.runtime.getManifest().version;
    document.querySelectorAll(".ver").forEach((el) => { el.textContent = v; });
  }

  // lock shortcut (default Alt+Q) for extension pages: locks BlockerPro right away.
  // Web pages get the same shortcut from the content script, which uses the same lock.
  function initLockShortcut(isBusy) {
    let key = DEFAULT_SETTINGS.lockKey;
    chrome.storage.sync.get({ lockKey: key }).then((r) => { key = r.lockKey; });
    chrome.storage.onChanged.addListener((c, area) => { if (area === "sync" && c.lockKey) key = c.lockKey.newValue || DEFAULT_SETTINGS.lockKey; });
    window.addEventListener("keydown", async (e) => {
      if (isBusy && isBusy()) return;
      if (!key || typeof wbCombo !== "function" || wbCombo(e) !== key) return;
      e.preventDefault();
      if (!hasCredential(await getPinCfg())) return;
      if (await isUnlocked()) await lock(); else await unlock(); // the same switch as on web pages: no PIN needed
    }, true);
  }

  // the input shown on the lock screen: Proton-style boxes for a PIN, a normal box for a password.
  // It is emptied after every attempt, so nothing typed earlier is ever left in the box.
  function buildLockInput(cfg, submit) {
    const box = document.createElement("div");
    box.className = "lock-input";

    if (cfg.lockType === "pin" && cfg.pinLen > 0) {
      const len = cfg.pinLen;
      const wrap = document.createElement("div");
      wrap.className = "pinbox";
      const cells = document.createElement("div");
      cells.className = "pin-cells";
      for (let i = 0; i < len; i++) {
        const c = document.createElement("div");
        c.className = "cell" + (len === 6 && i === 3 ? " gap" : "");
        cells.append(c);
      }
      const input = document.createElement("input");
      input.type = "password";
      input.inputMode = "numeric";
      input.maxLength = len;
      input.autocomplete = "off";
      input.className = "pin-real";
      input.setAttribute("aria-label", "PIN");
      const paint = () => {
        const n = input.value.length, focused = document.activeElement === input;
        [...cells.children].forEach((c, i) => {
          c.classList.toggle("filled", i < n);
          c.classList.toggle("cur", focused && i === Math.min(n, len - 1));
        });
      };
      input.addEventListener("input", async () => {
        input.value = input.value.replace(/\D/g, "");
        paint();
        if (input.value.length === len) {
          const typed = input.value;
          input.value = "";
          paint();
          const ok = await submit(typed);
          if (!ok) {
            wrap.classList.remove("shake");
            void wrap.offsetWidth;
            wrap.classList.add("shake");
          }
        }
      });
      input.addEventListener("focus", paint);
      input.addEventListener("blur", paint);
      wrap.append(cells, input);
      box.append(wrap);
      return { el: box, focus: () => { input.focus(); paint(); } };
    }

    const row = document.createElement("div");
    row.className = "row";
    const input = document.createElement("input");
    input.type = "password";
    input.placeholder = cfg.lockType === "pin" ? "PIN" : "Password";
    input.autocomplete = "new-password";
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.textContent = "Unlock";
    const go = async () => {
      const typed = input.value;
      input.value = "";
      const ok = await submit(typed);
      if (!ok) input.focus();
    };
    btn.onclick = go;
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    row.append(input, btn);
    box.append(row);
    return { el: box, focus: () => input.focus() };
  }

  function setupGate({ lockEl, mainEl, onOpen, purpose = "continue" }) {
    const errEl = lockEl.querySelector("#err");
    const promptEl = lockEl.querySelector("#lockPrompt");
    const mount = lockEl.querySelector("#lockInput");
    let wasOpen = false, shownKey = null, widget = null;

    async function renderInput() {
      const cfg = await getPinCfg();
      const key = cfg.lockType + ":" + cfg.pinLen;
      if (key === shownKey && widget) return;
      shownKey = key;
      const noun = cfg.lockType === "pin" ? "PIN" : "password";
      widget = buildLockInput(cfg, async (text) => {
        if (await checkPin(text)) { errEl.textContent = ""; await unlock(); refresh(); return true; }
        errEl.textContent = "Wrong " + noun;
        return false;
      });
      mount.replaceChildren(widget.el);
      promptEl.textContent = `Enter your ${noun} to ${purpose}`;
    }
    async function refresh() {
      const ok = await isUnlocked();
      lockEl.classList.toggle("hidden", ok);
      mainEl.classList.toggle("hidden", !ok);
      if (!ok) {
        if (wasOpen) { shownKey = null; errEl.textContent = ""; } // just locked: start from a brand-new, empty box
        await renderInput();
        widget.focus();
      }
      if (ok && !wasOpen && onOpen) onOpen();
      wasOpen = ok;
    }
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === "local" && (c.pin || c.unlockUntil)) refresh();
    });
    setInterval(refresh, 5000);
    refresh();
  }

  // ================= dropdown (rounded, replaces native <select>) =================
  function createDropdown({ getItems, value, onChange, onRemove, onPin, searchable = false, searchPlaceholder = "Search", align = "right" }) {
    const root = document.createElement("div");
    root.className = "dd";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dd-btn";
    const lab = document.createElement("span");
    lab.className = "dd-label";
    const chev = document.createElement("span");
    chev.className = "ico";
    chev.innerHTML = svg("chevron", 16);
    btn.append(lab, chev);

    const panel = document.createElement("div");
    panel.className = "dd-panel" + (align === "left" ? " left" : "");
    // same structure as the section cards (grid rows 0fr -> 1fr), so it opens and closes with the same animation
    const inner = document.createElement("div");
    inner.className = "dd-inner";
    const pad = document.createElement("div");
    pad.className = "dd-pad";
    const list = document.createElement("div");
    list.className = "dd-list";
    let search = null;
    if (searchable) {
      search = document.createElement("input");
      search.type = "text";
      search.className = "dd-search";
      search.placeholder = searchPlaceholder;
      search.autocomplete = "off";
      pad.append(search);
    }
    pad.append(list);
    inner.append(pad);
    panel.append(inner);
    root.append(btn, panel);

    let current = value, shown = [], active = -1;

    function renderLabel() {
      const it = getItems().find((i) => i.value === current);
      lab.textContent = it ? it.label : String(current);
      lab.style.fontFamily = it && it.fontFamily ? it.fontFamily : "";
    }
    function renderList() {
      const q = search ? search.value.trim().toLowerCase() : "";
      shown = getItems().filter((i) => !q || i.label.toLowerCase().includes(q));
      list.replaceChildren();
      shown.forEach((it, idx) => {
        const row = document.createElement("div");
        row.className = "dd-item" + (it.value === current ? " sel" : "") + (idx === active ? " active" : "") + (it.sepbelow && !q ? " sepbelow" : "");
        row.dataset.idx = idx;
        const t = document.createElement("span");
        t.className = "dd-t";
        t.textContent = it.label;
        if (it.fontFamily) t.style.fontFamily = it.fontFamily;
        const end = document.createElement("span");
        end.className = "dd-end";
        if (it.tag) {
          const g = document.createElement("span");
          g.className = "dd-tag";
          g.textContent = it.tag;
          end.append(g);
        }
        if (it.removable && onRemove) {
          const x = document.createElement("button");
          x.type = "button";
          x.className = "dd-x";
          x.dataset.remove = idx;
          x.setAttribute("aria-label", "Remove font");
          x.innerHTML = svg("x", 12);
          end.append(x);
        }
        if (it.pinnable && onPin) {
          const s = document.createElement("button");
          s.type = "button";
          s.className = "dd-star" + (it.pinned ? " on" : "");
          s.dataset.pin = idx;
          s.setAttribute("aria-label", it.pinned ? "Unpin font" : "Pin font");
          s.innerHTML = svg(it.pinned ? "starfill" : "star", 14);
          end.append(s);
        }
        row.append(t, end);
        list.append(row);
      });
      if (!shown.length) {
        const e = document.createElement("div");
        e.className = "dd-empty";
        e.textContent = "No matches";
        list.append(e);
      }
    }

    const isOpen = () => root.classList.contains("open");
    let closeTimer = 0;
    // keep an item inside the list's visible part without scrolling anything else (the panel is clipped while it animates)
    function ensureVisible(el, center) {
      if (!el) return;
      const top = el.offsetTop, bottom = top + el.offsetHeight;
      if (center) list.scrollTop = Math.max(0, top - (list.clientHeight - el.offsetHeight) / 2);
      else if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
    function close() {
      if (!isOpen()) return;
      root.classList.remove("open");
      root.classList.add("closing"); // keeps the panel above neighbouring cards while it folds away
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => root.classList.remove("closing"), 300);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey, true);
    }
    function open() {
      clearTimeout(closeTimer);
      root.classList.remove("closing");
      active = Math.max(0, getItems().findIndex((i) => i.value === current));
      if (search) search.value = "";
      renderList();
      panel.classList.remove("up");
      const r = btn.getBoundingClientRect();
      const need = Math.min(300, pad.offsetHeight + 2);
      if (window.innerHeight - r.bottom < need + 12 && r.top > window.innerHeight - r.bottom) panel.classList.add("up");
      ensureVisible(list.querySelector(".sel"), true);
      root.classList.add("open");
      document.addEventListener("pointerdown", outside, true);
      document.addEventListener("keydown", onKey, true);
    }
    function outside(e) { if (!root.contains(e.target)) close(); }
    function choose(idx) {
      const it = shown[idx];
      if (!it) return;
      current = it.value;
      renderLabel();
      close();
      if (onChange) onChange(it.value);
    }
    function onKey(e) {
      if (e.key === "Escape") { e.stopPropagation(); close(); btn.focus(); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        active = Math.min(shown.length - 1, Math.max(0, active + (e.key === "ArrowDown" ? 1 : -1)));
        renderList();
        ensureVisible(list.querySelector(".active"), false);
      } else if (e.key === "Enter" && isOpen() && active >= 0) { e.preventDefault(); choose(active); }
    }

    btn.addEventListener("click", () => (isOpen() ? close() : open()));
    if (search) search.addEventListener("input", () => { active = 0; renderList(); });
    list.addEventListener("click", async (e) => {
      const x = e.target.closest(".dd-x");
      if (x) {
        e.stopPropagation();
        const it = shown[+x.dataset.remove];
        if (it && onRemove) { await onRemove(it.value); renderList(); renderLabel(); }
        return;
      }
      const st = e.target.closest(".dd-star");
      if (st) {
        e.stopPropagation();
        const it = shown[+st.dataset.pin];
        if (it && onPin) { const top = list.scrollTop; await onPin(it.value); renderList(); list.scrollTop = top; }
        return;
      }
      const row = e.target.closest(".dd-item");
      if (row) choose(+row.dataset.idx);
    });

    renderLabel();
    return {
      el: root,
      setValue(v) { current = v; renderLabel(); },
      getValue: () => current,
      refresh() { renderLabel(); if (isOpen()) renderList(); },
      close,
    };
  }

  // ================= confirmation dialog =================
  function confirmDialog({ title, text, confirmLabel = "Confirm" }) {
    return new Promise((resolve) => {
      const ov = document.createElement("div");
      ov.className = "modal-overlay";
      ov.innerHTML =
        `<div class="modal" role="dialog" aria-modal="true">
           <div class="modal-title"><span class="ico" style="color:var(--danger)">${svg("alert", 18)}</span><span class="t"></span></div>
           <p></p>
           <div class="modal-actions">
             <button class="btn ghost sm" data-a="no">Cancel</button>
             <button class="btn danger sm" data-a="yes"></button>
           </div>
         </div>`;
      ov.querySelector(".t").textContent = title;
      ov.querySelector("p").textContent = text;
      ov.querySelector("[data-a=yes]").textContent = confirmLabel;
      const done = (v) => { document.removeEventListener("keydown", onKey); ov.remove(); resolve(v); };
      const onKey = (e) => { if (e.key === "Escape") done(false); };
      ov.addEventListener("click", (e) => {
        const a = e.target.closest("[data-a]");
        if (a) done(a.dataset.a === "yes");
        else if (e.target === ov) done(false);
      });
      document.addEventListener("keydown", onKey);
      document.body.appendChild(ov);
      ov.querySelector("[data-a=no]").focus();
    });
  }

  // ================= import / restore =================
  const bool = (v) => typeof v === "boolean";

  function cleanTheme(t) {
    const out = {};
    if (!t || typeof t !== "object") return out;
    ["bg", "accent", "text", "highlight"].forEach((k) => { if (isHex(t[k])) out[k] = t[k].toLowerCase(); });
    if (isFontKey(t.font)) out.font = t.font;
    return out;
  }
  function cleanPresets(list) {
    if (!Array.isArray(list)) return null;
    const out = list.slice(0, MAX_PRESETS).map((p) => {
      const th = cleanTheme(p && p.theme);
      if (!p || typeof p.name !== "string" || Object.keys(th).length < 5) return null;
      return { id: String(p.id || "u" + Math.random().toString(36).slice(2, 8)), name: p.name.slice(0, 24), builtin: !!p.builtin, theme: th };
    }).filter(Boolean);
    return out.length ? migratePresets(out) : null;
  }
  function cleanPin(p) {
    if (!p || typeof p !== "object") return null;
    const out = { ...DEFAULT_PIN };
    if (bool(p.enabled)) out.enabled = p.enabled;
    if (bool(p.showTimer)) out.showTimer = p.showTimer;
    if (p.mode === "custom" || p.mode === "preset") out.mode = p.mode;
    if (UNIT_MIN[p.customUnit]) out.customUnit = p.customUnit;
    if (+p.customValue > 0) out.customValue = +p.customValue;
    if (+p.durationMin > 0) out.durationMin = Math.min(43200, Math.round(+p.durationMin));
    if (p.lockType === "pin" || p.lockType === "password") out.lockType = p.lockType;
    if (Number.isInteger(p.pinLen) && p.pinLen >= 0 && p.pinLen <= 8) out.pinLen = p.pinLen;
    if (typeof p.hash === "string" && /^[0-9a-f]{64}$/.test(p.hash)) out.hash = p.hash;
    return out;
  }
  // Accepts: a full automatic backup, a manual export, a JSON array, or plain text words.
  async function importText(text) {
    let obj = null;
    try { obj = JSON.parse(text); } catch (e) { /* plain text */ }
    const full = !!(obj && obj.kind === "full-backup");
    let src, rawWords;
    if (full) {
      src = { ...(obj.sync || {}) };
      rawWords = [...((obj.local && obj.local.words) || []), ...(Array.isArray(src.words) ? src.words : [])];
    } else if (Array.isArray(obj)) {
      src = {};
      rawWords = obj;
    } else if (obj && typeof obj === "object" && Array.isArray(obj.words)) {
      const st = obj.settings || {};
      src = { ...obj, enabled: st.enabled, partial: st.partial };
      rawWords = obj.words;
    } else {
      src = {};
      rawWords = String(text).split(/[,\n\r]+/);
    }

    const incoming = normWords(rawWords);
    if (!incoming.length && !full) return { ok: false };

    const cur = await getWords();
    const have = new Set(cur);
    const merged = [...cur];
    let added = 0;
    for (const w of incoming) if (!have.has(w)) { have.add(w); merged.push(w); added++; }
    if (added) sortWords(merged);
    await setWords(merged);

    const curTheme = (await chrome.storage.sync.get({ theme: DEFAULT_THEME })).theme;
    const update = {};
    if (bool(src.enabled)) update.enabled = src.enabled;
    if (bool(src.partial)) update.partial = src.partial;
    if (BLOCK_MODES.includes(src.blockMode)) update.blockMode = src.blockMode;
    else if (bool(src.blockIncoming)) update.blockMode = src.blockIncoming ? "both" : "self";
    if (typeof src.censorOpacity === "number") update.censorOpacity = Math.min(1, Math.max(0.05, src.censorOpacity));
    if (typeof src.lockKey === "string" && src.lockKey.length < 40) update.lockKey = src.lockKey;
    if (bool(src.adblock)) update.adblock = src.adblock;
    if (bool(src.typeAnyway)) update.typeAnyway = src.typeAnyway;
    if (bool(src.smartCensor)) update.smartCensor = src.smartCensor;
    if (Number.isInteger(src.smartLevel) && src.smartLevel >= 0 && src.smartLevel <= 4) update.smartLevel = src.smartLevel;
    if (typeof src.holdSeconds === "number") update.holdSeconds = Math.min(15, Math.max(1, Math.round(src.holdSeconds)));
    if (src.siteMode === "lock" || src.siteMode === "fake") update.siteMode = src.siteMode;
    if (Array.isArray(src.blockedSites)) {
      const have2 = (await chrome.storage.sync.get({ blockedSites: [] })).blockedSites;
      update.blockedSites = [...new Set([...have2, ...src.blockedSites.filter((x) => typeof x === "string" && x.length < 300)])].slice(0, 300);
    }
    if (Array.isArray(src.pinnedFonts)) update.pinnedFonts = src.pinnedFonts.filter(isFontKey).slice(0, 200);
    const th = cleanTheme(src.theme);
    if (Object.keys(th).length) update.theme = { ...DEFAULT_THEME, ...curTheme, ...th };
    const pr = cleanPresets(src.presets);
    if (pr) update.presets = pr;
    if (src.style && typeof src.style === "object") {
      const st = {};
      Object.keys(DEFAULT_STYLE).forEach((k) => { if (bool(src.style[k])) st[k] = src.style[k]; });
      update.style = { ...DEFAULT_STYLE, ...st };
    }
    if (Object.keys(update).length) await chrome.storage.sync.set(update);

    if (full) {
      const l = obj.local || {};
      const localUpdate = { armed: true };
      if (Array.isArray(l.localFonts)) localUpdate.localFonts = l.localFonts.filter((n) => typeof n === "string").slice(0, 3000);
      if (bool(l.autoBackup)) localUpdate.autoBackup = l.autoBackup;
      const pin = cleanPin(l.pin);
      if (pin) {
        pin.durationMin = durationOf(pin);
        localUpdate.pin = pin;
        if (hasCredential(pin)) localUpdate.unlockUntil = Date.now() + pin.durationMin * 60000; // don't lock you out mid-restore
      }
      const names = [];
      for (const f of Array.isArray(obj.fonts) ? obj.fonts : []) {
        if (!f || typeof f.name !== "string" || typeof f.data !== "string") continue;
        try { await FontDB.put(f.name, f.mime || "font/ttf", FontDB.b64ToBuf(f.data)); names.push(f.name); } catch (e) { /* skip */ }
      }
      if (names.length) {
        const { customFonts } = await chrome.storage.local.get({ customFonts: [] });
        localUpdate.customFonts = [...new Set([...customFonts, ...names])].sort((a, b) => a.localeCompare(b));
      }
      await chrome.storage.local.set(localUpdate);
    }
    return { ok: true, full, added, total: incoming.length };
  }

  return {
    DEFAULT_THEME, DEFAULT_STYLE, DEFAULT_PIN, DEFAULT_SETTINGS, DEFAULT_PRESETS, MAX_PRESETS, UNIT_MIN, PRESET_MINUTES, BLOCK_MODES,
    clone, svg, hydrateIcons, fontStack, fontItems, isFontKey, registerFontFor,
    applyTheme, getTheme, getStyle, getPresets, getSettings, blockModeOf, initTheme, isHex,
    initCollapsibles, setReveal, initVersion, initLockShortcut,
    getPinCfg, savePinCfg, hashPin, checkPin, hasCredential, isUnlocked, unlock, lock, durationOf,
    formatRemaining, startTimer, setupGate, buildLockInput, createDropdown, confirmDialog,
    durationOf, sortWords, insertSorted, indexOfSorted, normWords, getWords, setWords, importText,
  };
})();
