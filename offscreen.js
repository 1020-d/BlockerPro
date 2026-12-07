// Builds the backup file (a Blob URL) for the service worker, which can't create blob URLs itself.

// ---------- smart censor bar: on-device classification with Chrome's built-in Prompt API (Gemini Nano) ----------
// Everything here stays on this computer. For each blocked word found on a page it answers:
//   - the word on its own (no sentence): is it generally used in a bad way?          ("iso")
//   - this occurrence in its sentence: is it used in the unwanted sense right here?   ("ctx")
// The content script combines both with the strictness slider (see smartcore.js) to decide whether a bar is drawn.
// It never changes which words are blocked, and any doubt or failure means "keep the bar".
const AI = (() => {
  const S = WB_SMART;
  const BATCH = 3;                    // items per model call: small on purpose, a long list makes the model skip entries
  const MEMO_MAX = 6000;
  const ISO_STORE = "wbAiIso1", ISO_MAX = 30000;
  const memo = new Map();             // "level|key" -> verdict, kept while this document lives
  const bases = new Map();            // "lang|level" -> Promise<session | null>
  let chain = Promise.resolve();      // one inference at a time, so a busy page can't flood the model
  let detectorP = null, lastError = "";

  // ---- words judged on their own never change, so they are remembered across browser restarts ----
  const CODE = { harmful: "F", harmless: "L", needs_context: "N" }, DECODE = { F: "harmful", L: "harmless", N: "needs_context" };
  const CONF = { high: "h", medium: "m", low: "l" }, UNCONF = { h: "high", m: "medium", l: "low" };
  let iso = null, isoTimer = 0;
  function isoLoad() {
    if (iso) return iso;
    try { iso = JSON.parse(localStorage.getItem(ISO_STORE) || "{}") || {}; } catch (e) { iso = {}; }
    return iso;
  }
  function isoGet(level, word) {
    const v = isoLoad()[level + "|" + word];
    return v && DECODE[v[0]] ? { cls: DECODE[v[0]], conf: UNCONF[v[1]] || "medium", meaning: "" } : null;
  }
  function isoPut(level, word, v) {
    const d = isoLoad();
    d[level + "|" + word] = CODE[v.cls] + (CONF[v.conf] || "m");
    clearTimeout(isoTimer);
    isoTimer = setTimeout(() => {
      try {
        const ks = Object.keys(d);
        if (ks.length > ISO_MAX) ks.slice(0, ks.length - ISO_MAX + 5000).forEach((k) => delete d[k]);
        localStorage.setItem(ISO_STORE, JSON.stringify(d));
      } catch (e) { /* storage full or blocked: still works from memory */ }
    }, 4000);
  }

  const opts = (lang) => ({ expectedInputs: [{ type: "text", languages: [lang] }], expectedOutputs: [{ type: "text", languages: ["en"] }] });
  const baseLang = (l) => String(l || "").toLowerCase().split(/[-_]/)[0];
  const fail = (e) => { lastError = String((e && e.message) || e).slice(0, 120); };

  async function detectLang(text, pageLang) {
    try {
      if (typeof LanguageDetector !== "undefined") {
        if (!detectorP) detectorP = LanguageDetector.availability().then((a) => (a === "available" ? LanguageDetector.create() : null)).catch(() => null);
        const d = await detectorP;
        if (d) {
          const r = await d.detect(text);
          if (r && r[0] && r[0].confidence >= 0.5 && r[0].detectedLanguage !== "und") return baseLang(r[0].detectedLanguage);
        }
      }
    } catch (e) { /* fall back to the page's own language */ }
    return baseLang(pageLang) || "en";
  }

  // a ready session, or null (never starts a download: that needs a click, which the settings page does).
  // The prompt differs per strictness level, so every level has its own base session.
  const SUPPORTED_LANGS = ["en", "es", "ja", "de", "fr"];
  function baseSession(lang, level) {
    if (SUPPORTED_LANGS.indexOf(lang) < 0) return Promise.resolve(null); // unsupported by the model: caller falls back to "en"
    const k = lang + "|" + level;
    if (bases.has(k)) return bases.get(k);
    for (const [ok, p] of bases) { // the slider moved: sessions of other levels are not needed any more
      if (ok.split("|")[1] !== String(level)) { bases.delete(ok); p.then((s) => { try { s && s.destroy(); } catch (e) { /* ignore */ } }); }
    }
    const p = (async () => {
      if (typeof LanguageModel === "undefined") { lastError = "LanguageModel is missing in this context"; return null; }
      const a = await LanguageModel.availability(opts(lang));
      if (a !== "available") { lastError = "model " + a; return null; }
      const initialPrompts = [{ role: "system", content: S.buildPrompt(level) }];
      const make = (extra) => LanguageModel.create({ ...opts(lang), initialPrompts, ...extra });
      try {
        const par = await LanguageModel.params();
        return await make({ temperature: 0, topK: par && par.defaultTopK ? par.defaultTopK : 3 });
      } catch (e) { return make({}); }
    })().catch((e) => { fail(e); return null; }).then((x) => { if (!x) bases.delete(k); return x; });
    bases.set(k, p);
    return p;
  }

  // one model call for up to BATCH items -> { "1": verdict, ... } (whatever came back; may be incomplete)
  async function askBatch(base, items) {
    const q = S.buildQuery(items);
    for (const constrained of [true, false]) { // older Chrome versions don't know responseConstraint: retry without it
      const s = await base.clone();
      try {
        const signal = AbortSignal.timeout(30000);
        const out = await s.prompt(q, constrained ? { responseConstraint: S.SCHEMA, signal } : { signal });
        const got = S.parseReply(out);
        if (Object.keys(got).length) return got;
      } catch (e) { fail(e); if (e && (e.name === "AbortError" || e.name === "TimeoutError")) throw e; }
      finally { try { s.destroy(); } catch (e) { /* ignore */ } }
    }
    return {};
  }

  function remember(level, it, v) {
    if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value);
    memo.set(level + "|" + it.key, v);
    if (!it.context) isoPut(level, it.word, v);
  }

  // one group of items in one language, in model calls of BATCH; every id must come back, anything missing is asked again alone
  async function runGroup(items, level, lang, out) {
    let base = await baseSession(lang, level), foreign = false;
    if (!base && lang !== "en") { base = await baseSession("en", level); foreign = !!base; }
    if (!base) return;
    for (let i = 0; i < items.length; i += BATCH) {
      const chunk = items.slice(i, i + BATCH);
      const q = foreign ? chunk.map((it) => ({ ...it, context: it.context ? "(The text may be in another language.) " + it.context : "" })) : chunk;
      let got = {};
      try { got = await askBatch(base, q); } catch (e) { fail(e); continue; } // timed out: these keep the bar
      for (let n = 0; n < chunk.length; n++) {
        let v = got[String(n + 1)];
        if (!v) { // the model skipped this one: ask for it on its own, once
          try { v = (await askBatch(base, [q[n]]))["1"]; } catch (e) { fail(e); }
        }
        if (v) { out[chunk[n].key] = v; remember(level, chunk[n], v); }
      }
    }
  }

  async function classify(items, levelIn, pageLang, peek) {
    if (typeof LanguageModel === "undefined") return { state: "unsupported", detail: "LanguageModel is missing in this context" };
    const level = S.clampLevel(levelIn);
    const out = {};
    let usable = false;
    lastError = "";
    const groups = new Map();
    for (const it of items) {
      if (!it || typeof it.key !== "string" || typeof it.word !== "string" || typeof it.context !== "string") continue;
      const hit = memo.get(level + "|" + it.key) || (!it.context && isoGet(level, it.word));
      if (hit) { out[it.key] = hit; usable = true; continue; }
      if (peek) continue; // peek = only what is already known, never run the model
      const lang = it.context ? await detectLang(it.context, pageLang) : baseLang(pageLang) || "en";
      if (!groups.has(lang)) groups.set(lang, []);
      groups.get(lang).push(it);
    }
    for (const [lang, list] of groups) {
      try { await runGroup(list, level, lang, out); } catch (e) { fail(e); }
    }
    if (peek) return { state: "ok", results: out }; // unknown items are simply absent
    for (const it of items) if (it && typeof it.key === "string") { if (out[it.key]) usable = true; else if (!(it.key in out)) out[it.key] = null; } // null = no answer: keep the bar
    return usable ? { state: "ok", results: out } : { state: "unavailable", results: out, detail: lastError || "no answer" };
  }
  const run = (items, level, lang, peek) => (peek ? classify(items, level, lang, true) : (chain = chain.then(() => classify(items, level, lang), () => classify(items, level, lang))));

  const selftest = async () => {
    const r = await run([{ key: "selftest|w", word: "cock", token: "cock", context: "The cock crowed at dawn on the farm." }], S.DEFAULT_LEVEL, "en");
    return r.state === "ok" && r.results["selftest|w"] ? { state: "ok" } : { state: "error", detail: r.detail || r.state };
  };

  return { run, selftest };
})();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== "offscreen") return;

  if (msg.type === "make-backup") {
    (async () => {
      let fonts = [];
      try {
        fonts = (await FontDB.getAll()).map((f) => ({ name: f.name, mime: f.mime, data: FontDB.bufToB64(f.data) }));
      } catch (e) { /* no fonts stored */ }
      const out = {
        app: "blockerpro",
        kind: "full-backup",
        version: 3,
        savedAt: new Date().toISOString(),
        sync: msg.sync,
        local: msg.local,
        fonts,
      };
      const blob = new Blob([JSON.stringify(out)], { type: "application/json" });
      sendResponse({ url: URL.createObjectURL(blob) });
    })();
    return true;
  }

  if (msg.type === "selftest") {
    AI.selftest().then(sendResponse, (e) => sendResponse({ state: "error", detail: String((e && e.message) || e) }));
    return true;
  }
  if (msg.type === "classify") {
    AI.run(msg.items || [], msg.level, msg.lang || "", !!msg.peek).then(sendResponse, () => sendResponse({ state: "error" }));
    return true;
  }
  if (msg.type === "revoke") {
    URL.revokeObjectURL(msg.url);
    sendResponse({ ok: true });
  }
});
