const $ = (id) => document.getElementById(id);

let theme = { ...WB.DEFAULT_THEME };
let style = { ...WB.DEFAULT_STYLE };
let presets = WB.clone(WB.DEFAULT_PRESETS);
let pinCfg = { ...WB.DEFAULT_PIN };
let settings = { ...WB.DEFAULT_SETTINGS, blockedSites: [] };
let customFonts = [];   // fonts stored in the extension earlier (can still be removed)
let localFonts = [];    // names of fonts installed on this PC
let pinnedFonts = [];
let pendingType = "pin";
let editMode = false;
let editingId = null;   // preset being edited, or null when saving a new one

WB.hydrateIcons();
WB.initTheme();
WB.initCollapsibles("options");
WB.initVersion();
WB.startTimer($("timerText"), "Locks in ");

// ---------- "Saved" indicator + short-lived messages ----------
let savedTimer;
function flashSaved() {
  $("saved").classList.add("show");
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => $("saved").classList.remove("show"), 1600);
}
const msgTimers = {};
function msg(id, text, bad) { // messages disappear after 6 seconds, like the popup's
  const el = $(id), wrap = $(id + "Wrap"); // a wrapper (e.g. pinMsgWrap) opens the card smoothly and closes it again
  el.style.color = bad ? "var(--danger)" : "";
  clearTimeout(msgTimers[id]);
  if (text) {
    el.textContent = text;
    if (wrap) WB.setReveal(wrap, true);
    msgTimers[id] = setTimeout(() => { if (wrap) WB.setReveal(wrap, false); setTimeout(() => { el.textContent = ""; }, 320); if (!wrap) el.textContent = ""; }, 6000);
  } else { if (wrap) WB.setReveal(wrap, false); el.textContent = ""; }
}

// ================= dropdowns =================
const DURATIONS = [
  { value: "60", label: "1 hour" },
  { value: "300", label: "5 hours" },
  { value: "600", label: "10 hours" },
  { value: "1440", label: "24 hours" },
  { value: "custom", label: "Custom" },
];
const UNITS = [
  { value: "minutes", label: "Minutes" },
  { value: "hours", label: "Hours" },
  { value: "days", label: "Days" },
];
const MODES = [
  { value: "self", label: "Only me" },
  { value: "others", label: "Only other people" },
  { value: "both", label: "Me and other people" },
];

const durationDD = WB.createDropdown({
  getItems: () => DURATIONS, value: "300",
  onChange: async (v) => {
    if (v === "custom") await savePin({ ...pinCfg, mode: "custom" });
    else await savePin({ ...pinCfg, mode: "preset", durationMin: +v });
    fillPin();
  },
});
$("durationMount").replaceWith(durationDD.el);

const unitDD = WB.createDropdown({
  getItems: () => UNITS, value: "hours",
  onChange: async (v) => { await savePin({ ...pinCfg, customUnit: v }); fillPin(); },
});
$("unitMount").replaceWith(unitDD.el);
unitDD.el.id = "unitDD";
unitDD.el.classList.add("hidden");

const modeDD = WB.createDropdown({
  getItems: () => MODES, value: "self",
  onChange: async (v) => {
    settings.blockMode = v;
    WB.setReveal($("censorOpts"), v === "others" || v === "both");
    await chrome.storage.sync.set({ blockMode: v });
    flashSaved();
  },
});
$("modeMount").replaceWith(modeDD.el);

const fontDD = WB.createDropdown({
  getItems: () => WB.fontItems(customFonts, localFonts, pinnedFonts, theme.font),
  value: theme.font, searchable: true, searchPlaceholder: "Search fonts",
  onChange: async (v) => { await WB.registerFontFor(v); setThemeKey("font", v); },
  onRemove: (v) => removeCustomFont(v.slice(5)),
  onPin: async (v) => {
    pinnedFonts = pinnedFonts.includes(v) ? pinnedFonts.filter((x) => x !== v) : [...pinnedFonts, v];
    await chrome.storage.sync.set({ pinnedFonts });
    flashSaved();
  },
});
$("fontMount").replaceWith(fontDD.el);

// ================= theme =================
let themeTimer;
function saveThemeSoon() {
  clearTimeout(themeTimer);
  themeTimer = setTimeout(async () => { await chrome.storage.sync.set({ theme }); flashSaved(); }, 350);
}
function setThemeKey(key, value) {
  theme[key] = value;
  WB.applyTheme(theme);
  saveThemeSoon();
  renderPresets();
}

document.querySelectorAll(".color-row").forEach((row) => {
  const key = row.dataset.key;
  const picker = row.querySelector("input[type=color]");
  const hex = row.querySelector(".hex");
  picker.addEventListener("input", () => { hex.value = picker.value; setThemeKey(key, picker.value); });
  hex.addEventListener("input", () => {
    let v = hex.value.trim();
    if (v && v[0] !== "#") v = "#" + v;
    if (WB.isHex(v)) { picker.value = v; setThemeKey(key, v.toLowerCase()); }
  });
  hex.addEventListener("change", () => { hex.value = theme[key]; });
});

function fillTheme() {
  document.querySelectorAll(".color-row").forEach((row) => {
    const v = theme[row.dataset.key];
    row.querySelector("input[type=color]").value = v;
    row.querySelector(".hex").value = v;
  });
  fontDD.setValue(theme.font);
}

// ================= preset themes =================
const sameTheme = (a, b) => ["bg", "accent", "text", "highlight", "font"].every((k) => String(a[k]).toLowerCase() === String(b[k]).toLowerCase());

function renderPresets() {
  const box = $("presets");
  box.classList.toggle("editing", editMode);
  box.replaceChildren();
  presets.forEach((p) => {
    const el = document.createElement("div");
    el.className = "preset" + (sameTheme(theme, p.theme) ? " sel" : "");
    el.dataset.id = p.id;
    const sw = document.createElement("div");
    sw.className = "sw";
    sw.style.setProperty("--p-bg", p.theme.bg);
    sw.style.setProperty("--p-ac", p.theme.accent);
    const nm = document.createElement("span");
    nm.className = "nm";
    nm.textContent = p.name;
    const ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML =
      `<button data-act="edit" aria-label="Edit preset">${WB.svg("pencil", 11)}</button>` +
      `<button data-act="del" class="del" aria-label="Delete preset">${WB.svg("x", 11)}</button>`;
    el.append(sw, nm, ov);
    box.append(el);
  });
  $("presetEdit").classList.toggle("active", editMode);
  $("presetEdit").querySelector(".t").textContent = editMode ? "Done" : "Edit";
}

async function savePresets() {
  await chrome.storage.sync.set({ presets });
  flashSaved();
  renderPresets();
}

function applyPreset(p) {
  theme = { ...WB.DEFAULT_THEME, ...p.theme };
  WB.registerFontFor(theme.font).then(() => WB.applyTheme(theme));
  WB.applyTheme(theme);
  fillTheme();
  saveThemeSoon();
  renderPresets();
}

function openPresetBar(id) {
  editingId = id;
  const p = presets.find((x) => x.id === id);
  $("presetName").value = p ? p.name : "";
  $("presetConfirm").textContent = p ? "Update preset" : "Save";
  $("presetBar").classList.remove("hidden");
  $("presetName").focus();
}
function closePresetBar() { editingId = null; $("presetBar").classList.add("hidden"); }

$("presets").addEventListener("click", async (e) => {
  const el = e.target.closest(".preset");
  if (!el) return;
  const p = presets.find((x) => x.id === el.dataset.id);
  if (!p) return;
  const act = e.target.closest("[data-act]");
  if (act && act.dataset.act === "edit") { applyPreset(p); openPresetBar(p.id); return; }
  if (act && act.dataset.act === "del") {
    const ok = await WB.confirmDialog({ title: `Delete "${p.name}"?`, text: "This preset will be removed.", confirmLabel: "Delete" });
    if (!ok) return;
    presets = presets.filter((x) => x.id !== p.id);
    if (editingId === p.id) closePresetBar();
    await savePresets();
    return;
  }
  applyPreset(p);
});

$("presetEdit").onclick = () => {
  editMode = !editMode;
  if (!editMode && editingId) closePresetBar(); // leaving edit mode also closes the title editor
  renderPresets();
};
$("presetSave").onclick = () => {
  if (presets.length >= WB.MAX_PRESETS) { msg("fontMsg", `You can keep up to ${WB.MAX_PRESETS} presets.`, true); return; }
  openPresetBar(null);
};
$("presetCancel").onclick = closePresetBar;
$("presetConfirm").onclick = async () => {
  const name = $("presetName").value.trim().slice(0, 24);
  if (!name) { $("presetName").focus(); return; }
  if (editingId) {
    const p = presets.find((x) => x.id === editingId);
    if (p) { p.name = name; p.theme = { ...theme }; }
  } else {
    presets.push({ id: "u" + Date.now().toString(36), name, theme: { ...theme } });
  }
  closePresetBar();
  clearTimeout(themeTimer);
  await chrome.storage.sync.set({ theme });
  await savePresets();
};
$("presetName").addEventListener("keydown", (e) => { if (e.key === "Enter") $("presetConfirm").click(); });

// ================= fonts =================
function updateLocalBtn() { $("localFonts").querySelector(".t").textContent = localFonts.length ? "Unload local fonts" : "Load local fonts"; }

async function saveFontLists() {
  customFonts = [...new Set(customFonts)].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  await chrome.storage.local.set({ customFonts, localFonts });
  fontDD.refresh();
  updateLocalBtn();
}

$("localFonts").onclick = async () => {
  if (localFonts.length) { // unload
    const used = theme.font.startsWith("font:") && !customFonts.includes(theme.font.slice(5));
    localFonts = [];
    await saveFontLists();
    if (used) { setThemeKey("font", "inter"); fontDD.setValue("inter"); }
    msg("fontMsg", "Local fonts unloaded.");
    return;
  }
  if (!window.queryLocalFonts) { msg("fontMsg", "This browser can't list installed fonts.", true); return; }
  try {
    const list = await window.queryLocalFonts();
    localFonts = [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    await saveFontLists();
    msg("fontMsg", `Added ${localFonts.length} installed fonts to the list.`);
  } catch (err) {
    msg("fontMsg", "Permission to read installed fonts was denied.", true);
  }
};

async function removeCustomFont(name) {
  await FontDB.remove(name).catch(() => {});
  customFonts = customFonts.filter((n) => n !== name);
  await saveFontLists();
  if (theme.font === "font:" + name) { setThemeKey("font", "inter"); fontDD.setValue("inter"); }
}

// ================= blocked word style =================
function renderSample() {
  $("sample").className = "hl-sample" + Object.keys(style).filter((k) => style[k]).map((k) => " s-" + k).join("");
}
document.querySelectorAll("[data-style]").forEach((cb) => {
  cb.onchange = async () => {
    style[cb.dataset.style] = cb.checked;
    renderSample();
    await chrome.storage.sync.set({ style });
    flashSaved();
  };
});
function fillStyle() {
  document.querySelectorAll("[data-style]").forEach((cb) => { cb.checked = !!style[cb.dataset.style]; });
  renderSample();
}

$("resetAppearance").onclick = async () => {
  const ok = await WB.confirmDialog({
    title: "Reset appearance?",
    text: "Colors, font and blocked word style go back to their defaults, and any built-in preset themes you deleted or changed come back. Your own presets are kept.",
    confirmLabel: "Reset",
  });
  if (!ok) return;
  clearTimeout(themeTimer);
  theme = { ...WB.DEFAULT_THEME };
  style = { ...WB.DEFAULT_STYLE };
  presets = [...WB.clone(WB.DEFAULT_PRESETS), ...presets.filter((p) => !p.builtin)]; // built-ins back, custom ones stay
  editMode = false;
  closePresetBar();
  await chrome.storage.sync.set({ theme, style, presets });
  WB.applyTheme(theme);
  fillTheme();
  fillStyle();
  renderPresets();
  flashSaved();
};

// ================= misc: blocking =================
const showsOthers = (m) => m === "others" || m === "both";
function setHoldUI(sec) {
  document.querySelectorAll("input.hold").forEach((r) => { r.value = sec; r.style.setProperty("--p", ((sec - 1) / 14) * 100 + "%"); });
  document.querySelectorAll(".holdVal").forEach((v) => { v.textContent = sec + "s"; });
}
let holdTimer;
document.querySelectorAll("input.hold").forEach((r) => {
  r.addEventListener("input", () => {
    settings.holdSeconds = +r.value;
    setHoldUI(settings.holdSeconds);
    clearTimeout(holdTimer);
    holdTimer = setTimeout(async () => { await chrome.storage.sync.set({ holdSeconds: settings.holdSeconds }); flashSaved(); }, 300);
  });
});

function fillBlocking() {
  modeDD.setValue(settings.blockMode);
  WB.setReveal($("censorOpts"), showsOthers(settings.blockMode));
  const pct = Math.round(settings.censorOpacity * 100);
  $("censorOpacity").value = pct;
  $("censorOpacity").style.setProperty("--p", ((pct - 5) / 95) * 100 + "%");
  $("censorVal").textContent = pct + "%";
  $("partial").checked = !!settings.partial;
  $("typeAnyway").checked = !!settings.typeAnyway;
  WB.setReveal($("holdOptsA"), !!settings.typeAnyway);
  setHoldUI(settings.holdSeconds);
  $("smartCensor").checked = !!settings.smartCensor;
  WB.setReveal($("smartOpts"), !!settings.smartCensor);
  setLevelUI(WB_SMART.clampLevel(settings.smartLevel));
  if (settings.smartCensor) checkSmartAI(false); else setSmart("");
}

// ---- smart censor strictness: 0 Very lenient ... 2 Context-first (default, the middle) ... 4 Very strict ----
function setLevelUI(lv) {
  const L = WB_SMART.LEVELS[lv];
  $("smartLevel").value = lv;
  $("smartLevel").style.setProperty("--p", (lv / 4) * 100 + "%");
  $("smartLevelHint").textContent = L.hint;
  document.querySelectorAll("#stopLabels span").forEach((sp, i) => sp.classList.toggle("on", i === lv));
}
let levelTimer;
function chooseLevel(lv) {
  lv = WB_SMART.clampLevel(lv);
  settings.smartLevel = lv;
  setLevelUI(lv);
  clearTimeout(levelTimer);
  levelTimer = setTimeout(async () => { await chrome.storage.sync.set({ smartLevel: lv }); flashSaved(); }, 250);
}
$("smartLevel").addEventListener("input", (e) => chooseLevel(+e.target.value));
document.querySelectorAll("#stopLabels span").forEach((sp, i) => sp.addEventListener("click", () => chooseLevel(i)));

let opacityTimer;
$("censorOpacity").addEventListener("input", (e) => {
  const pct = +e.target.value;
  e.target.style.setProperty("--p", ((pct - 5) / 95) * 100 + "%");
  $("censorVal").textContent = pct + "%";
  settings.censorOpacity = pct / 100;
  clearTimeout(opacityTimer);
  opacityTimer = setTimeout(async () => { await chrome.storage.sync.set({ censorOpacity: settings.censorOpacity }); flashSaved(); }, 300);
});
// ----- smart censor bar: Chrome's built-in Prompt API (on-device). Check first, download only on a click, then test end to end. -----
const AI_OPTS = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };
const SMART_NOTE = "Only decides whether a censor bar is shown. Blocked words stay blocked. Uses Chrome's on-device AI, so page text never leaves this computer.";
let smartRun = 0;
const setSmart = (extra) => { $("smartMsg").textContent = SMART_NOTE + (extra ? " " + extra : ""); };
async function checkSmartAI(fromClick) {
  const run = ++smartRun;
  try {
    if (typeof LanguageModel === "undefined") { setSmart("Chrome's on-device AI isn't available in this browser (it needs a recent desktop Chrome), so normal censor bars are used."); return; }
    let a = await LanguageModel.availability(AI_OPTS);
    if (a === "unavailable") { setSmart("This computer can't run Chrome's on-device model (see chrome://on-device-internals), so normal censor bars are used."); return; }
    if (a === "downloadable" && !fromClick) { setSmart("The on-device model isn't downloaded yet. Switch this off and on again to download it."); return; }
    if (a === "downloadable" || (a === "downloading" && fromClick)) { // creating a session starts/joins the download, and it needs this click
      setSmart("Downloading the on-device model… 0%");
      const sess = await LanguageModel.create({ ...AI_OPTS, monitor(m) { m.addEventListener("downloadprogress", (e) => { if (run === smartRun) setSmart("Downloading the on-device model… " + Math.round(e.loaded * 100) + "%"); }); } });
      try { sess.destroy(); } catch (e) {}
      a = await LanguageModel.availability(AI_OPTS);
    }
    if (a === "downloading") { setSmart("The model is still downloading; normal censor bars are used until it is ready."); return; }
    if (a !== "available") { setSmart("The model isn't ready yet; normal censor bars are used until it is."); return; }
    setSmart("Checking…");
    const r = await chrome.runtime.sendMessage({ type: "wb-ai-test" }).catch(() => null);
    if (run !== smartRun) return;
    if (r && r.state === "ok") setSmart("Working: the on-device model is ready and answered a test.");
    else setSmart("The model is downloaded but didn't answer a test (" + ((r && r.detail) || "no reply") + "), so normal censor bars are used.");
  } catch (e) {
    setSmart("The on-device AI isn't available right now (" + ((e && e.message) || e) + "), so normal censor bars are used.");
  }
}
$("smartCensor").onchange = async (e) => {
  settings.smartCensor = e.target.checked;
  WB.setReveal($("smartOpts"), settings.smartCensor);
  await chrome.storage.sync.set({ smartCensor: settings.smartCensor });
  flashSaved();
  if (settings.smartCensor) checkSmartAI(true); else { smartRun++; setSmart(""); }
};
$("partial").onchange = async (e) => { settings.partial = e.target.checked; await chrome.storage.sync.set({ partial: settings.partial }); flashSaved(); };
$("typeAnyway").onchange = async (e) => {
  settings.typeAnyway = e.target.checked;
  WB.setReveal($("holdOptsA"), settings.typeAnyway);
  await chrome.storage.sync.set({ typeAnyway: settings.typeAnyway });
  flashSaved();
};

// ================= misc: blocked page screen + ad blocker =================
$("siteMode").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-mode]");
  if (!b) return;
  settings.siteMode = b.dataset.mode;
  document.querySelectorAll("#siteMode button").forEach((x) => x.classList.toggle("on", x === b));
  await chrome.storage.sync.set({ siteMode: settings.siteMode });
  flashSaved();
});
function fillTools() {
  $("adblock").checked = settings.adblock;
  $("lockKbd").textContent = settings.lockKey || "None";
  document.querySelectorAll("#siteMode button").forEach((x) => x.classList.toggle("on", x.dataset.mode === settings.siteMode));
}
$("adblock").onchange = async (e) => { settings.adblock = e.target.checked; await chrome.storage.sync.set({ adblock: settings.adblock }); flashSaved(); };

// ----- lock shortcut (Security): Alt+Q by default -----
let recording = false;
function stopRecording() { recording = false; $("lockKbd").classList.remove("rec"); $("lockKbd").textContent = settings.lockKey || "None"; }
$("lockSet").onclick = () => { recording = true; $("lockKbd").classList.add("rec"); $("lockKbd").textContent = "Press the keys..."; };
$("lockDefault").onclick = async () => {
  settings.lockKey = WB.DEFAULT_SETTINGS.lockKey;
  stopRecording();
  await chrome.storage.sync.set({ lockKey: settings.lockKey });
  flashSaved();
};
window.addEventListener("keydown", async (e) => {
  if (!recording) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === "Escape") { stopRecording(); return; }
  const combo = wbCombo(e);
  if (!combo) return;
  if (!(e.ctrlKey || e.altKey || e.metaKey || /^F\d{1,2}$/.test(e.key))) { $("lockKbd").textContent = "Include Ctrl, Alt or Win/Cmd"; return; }
  settings.lockKey = combo;
  stopRecording();
  await chrome.storage.sync.set({ lockKey: combo });
  flashSaved();
}, true);
WB.initLockShortcut(() => recording);

// the browser-level shortcut (chrome://extensions/shortcuts) is what makes the lock key work on pages extensions can't touch
async function checkBrowserShortcut() {
  try {
    const cmds = await chrome.commands.getAll();
    const c = cmds.find((x) => x.name === "lock-blockerpro");
    $("cmdNote").classList.toggle("hidden", !!(c && c.shortcut));
  } catch (e) { /* not available */ }
}
$("openShortcuts").onclick = () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkBrowserShortcut(); });
checkBrowserShortcut();

// ================= security =================
async function savePin(cfg) {
  const before = WB.durationOf ? WB.durationOf(pinCfg) : 0;
  pinCfg = cfg;
  await WB.savePinCfg(cfg);
  pinCfg = await WB.getPinCfg();
  const after = WB.durationOf ? WB.durationOf(pinCfg) : 0;
  if (after !== before) { // a new auto-lock time applies to the current unlock as well
    const { unlockUntil } = await chrome.storage.local.get({ unlockUntil: 0 });
    if (unlockUntil > Date.now()) await chrome.storage.local.set({ unlockUntil: Date.now() + after * 60000 });
  }
  flashSaved();
}

function updateChangeForm() {
  const has = !!pinCfg.hash, saved = pinCfg.lockType, want = pendingType, isPin = want === "pin";
  const savedNoun = saved === "pin" ? "PIN" : "password";
  $("curPin").classList.toggle("hidden", !has);
  $("pinGrid").classList.toggle("two", !has);
  $("changeTitle").textContent = !has
    ? (isPin ? "Set PIN" : "Set password")
    : want !== saved ? (isPin ? "Switch to a PIN" : "Switch to a password") : (isPin ? "Change PIN" : "Change password");
  $("curPin").placeholder = "Current " + savedNoun;
  $("newPin").placeholder = isPin ? "New PIN (4-8 digits)" : "New password (4+ characters)";
  $("newPin2").placeholder = isPin ? "Confirm new PIN" : "Confirm new password";
  $("newPin").inputMode = $("newPin2").inputMode = isPin ? "numeric" : "text";
  $("changePin").querySelector(".t").textContent = !has || want !== saved ? (isPin ? "Set PIN" : "Set password") : (isPin ? "Update PIN" : "Update password");
  document.querySelectorAll("#lockType button").forEach((b) => b.classList.toggle("on", b.dataset.type === want));
}

function fillPin() {
  $("pinEnabled").checked = pinCfg.enabled;
  WB.setReveal($("pinOptions"), pinCfg.enabled);
  $("showTimer").checked = pinCfg.showTimer;
  const custom = pinCfg.mode === "custom";
  durationDD.setValue(custom ? "custom" : String(pinCfg.durationMin));
  $("customValue").classList.toggle("hidden", !custom);
  unitDD.el.classList.toggle("hidden", !custom);
  $("customValue").value = pinCfg.customValue;
  unitDD.setValue(pinCfg.customUnit);
  updateChangeForm();
}

$("pinEnabled").onchange = async (e) => {
  await savePin({ ...pinCfg, enabled: e.target.checked }); // nothing locks until a PIN or password is set
  fillPin();
};
$("showTimer").onchange = async (e) => { await savePin({ ...pinCfg, showTimer: e.target.checked }); };
$("customValue").onchange = async (e) => {
  const v = Math.min(999, Math.max(1, Math.round(+e.target.value || 1)));
  await savePin({ ...pinCfg, customValue: v });
  fillPin();
};
$("lockType").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-type]");
  if (!b) return;
  pendingType = b.dataset.type;
  updateChangeForm();
});

$("changePin").onclick = async () => {
  const has = !!pinCfg.hash;
  const cur = $("curPin").value, n1 = $("newPin").value, n2 = $("newPin2").value;
  const savedNoun = pinCfg.lockType === "pin" ? "PIN" : "password";
  if (has && !(await WB.checkPin(cur))) return msg("pinMsg", `Current ${savedNoun} is wrong.`, true);
  if (pendingType === "pin" && !/^\d{4,8}$/.test(n1)) return msg("pinMsg", "A PIN must be 4-8 digits.", true);
  if (pendingType === "password" && n1.length < 4) return msg("pinMsg", "A password needs at least 4 characters.", true);
  if (n1 !== n2) return msg("pinMsg", "The new entries don't match.", true);
  // keep this session unlocked right after setting it
  await chrome.storage.local.set({ unlockUntil: Date.now() + pinCfg.durationMin * 60000 });
  await savePin({ ...pinCfg, enabled: true, hash: await WB.hashPin(n1), lockType: pendingType, pinLen: pendingType === "pin" ? n1.length : 0 });
  ["curPin", "newPin", "newPin2"].forEach((id) => ($(id).value = ""));
  msg("pinMsg", pendingType === "pin" ? "PIN saved." : "Password saved.");
  fillPin();
};

$("resetSecurity").onclick = async () => {
  const ok = await WB.confirmDialog({
    title: "Reset security?",
    text: "The lock is turned off and the saved PIN or password is removed.",
    confirmLabel: "Reset",
  });
  if (!ok) return;
  pinCfg = { ...WB.DEFAULT_PIN };
  pendingType = "pin";
  await WB.savePinCfg(pinCfg);
  await chrome.storage.local.set({ unlockUntil: 0 });
  settings.lockKey = WB.DEFAULT_SETTINGS.lockKey;
  await chrome.storage.sync.set({ lockKey: settings.lockKey });
  fillTools();
  pinCfg = await WB.getPinCfg();
  ["curPin", "newPin", "newPin2"].forEach((id) => ($(id).value = ""));
  fillPin();
  flashSaved();
};

// ================= misc: data =================
async function refreshCount() {
  const words = await WB.getWords();
  $("clearWords").disabled = words.length === 0;
}
async function refreshBackupInfo() {
  const l = await chrome.storage.local.get({ autoBackup: false, armed: true });
  $("autoBackup").checked = l.autoBackup === true;
  $("welcome").classList.toggle("hidden", l.armed !== false);
}
chrome.storage.onChanged.addListener((c, area) => {
  if (area === "local" && c.words) refreshCount();
  if (area === "local" && (c.armed || c.autoBackup)) refreshBackupInfo();
});

$("autoBackup").onchange = async (e) => { await chrome.storage.local.set({ autoBackup: e.target.checked }); flashSaved(); };

$("clearWords").onclick = async () => {
  const words = await WB.getWords();
  if (!words.length) return;
  const ok = await WB.confirmDialog({
    title: "Clear all blocked words?",
    text: `This will permanently remove all ${words.length.toLocaleString()} blocked word${words.length === 1 ? "" : "s"}. This can't be undone.`,
    confirmLabel: "Clear all",
  });
  if (!ok) return;
  await WB.setWords([]);
  refreshCount();
  flashSaved();
};

async function doRestore(file) {
  try {
    const res = await WB.importText(await file.text());
    if (!res.ok) { msg("restoreMsg", "That file has no BlockerPro data.", true); return; }
    await loadAll();
    msg("restoreMsg", res.full ? "Backup restored." : `Imported ${res.added.toLocaleString()} new word(s).`);
  } catch (err) {
    msg("restoreMsg", "Couldn't read that file.", true);
  }
}
$("restoreBtn").onclick = () => $("restoreFile").click();
$("welcomeRestore").onclick = () => $("restoreFile").click();
$("restoreFile").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) await doRestore(f); };
$("welcomeFresh").onclick = async () => { await chrome.storage.local.set({ armed: true }); };

$("resetAll").onclick = async () => {
  const ok = await WB.confirmDialog({
    title: "Reset all settings?",
    text: "Every setting goes back to its default. Your blocked words, blocked pages and custom presets are not affected.",
    confirmLabel: "Reset all",
  });
  if (!ok) return;
  clearTimeout(themeTimer);
  theme = { ...WB.DEFAULT_THEME };
  style = { ...WB.DEFAULT_STYLE };
  pinCfg = { ...WB.DEFAULT_PIN };
  pendingType = "pin";
  presets = [...WB.clone(WB.DEFAULT_PRESETS), ...presets.filter((p) => !p.builtin)]; // built-ins come back, yours stay
  await chrome.storage.sync.set({ theme, style, presets, ...WB.DEFAULT_SETTINGS }); // words + blocked pages untouched
  await chrome.storage.local.set({ pin: pinCfg, autoBackup: false, unlockUntil: 0 });
  WB.applyTheme(theme);
  await loadAll();
  flashSaved();
};

// ================= startup =================
async function loadAll() {
  theme = await WB.getTheme();
  style = await WB.getStyle();
  presets = await WB.getPresets();
  pinCfg = await WB.getPinCfg();
  settings = await WB.getSettings();
  pinnedFonts = settings.pinnedFonts || [];
  pendingType = pinCfg.lockType;
  const l = await chrome.storage.local.get({ customFonts: [], localFonts: [] });
  customFonts = l.customFonts;
  localFonts = l.localFonts;
  for (const n of customFonts) { FontDB.register(n).catch(() => {}); }
  fillTheme();
  fillStyle();
  fillPin();
  fillBlocking();
  fillTools();
  renderPresets();
  fontDD.refresh();
  updateLocalBtn();
  refreshCount();
  refreshBackupInfo();
}
WB.setupGate({ lockEl: $("lock"), mainEl: $("main"), onOpen: loadAll, purpose: "open settings" });
