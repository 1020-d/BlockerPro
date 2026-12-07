(() => {
  const DEFAULTS = {
    enabled: true, partial: false, blockMode: null, blockIncoming: false, censorOpacity: 1,
    typeAnyway: false, holdSeconds: 5, smartCensor: false, smartLevel: 2, lockKey: "Alt+Q", adblock: false, theme: {}, style: {},
  };
  let settings = { ...DEFAULTS };
  let words = [];
  let matcher = null;
  const RADIUS = 3; // the same subtle rounding for highlights, censor bars and the alert

  const T = () => ({ bg: "#121212", accent: "#a93434", text: "#e6e4ee", highlight: "#e53935", font: "inter", ...(settings.theme || {}) });
  const S = () => ({ highlight: true, underline: true, ...(settings.style || {}) });
  const mode = () => (["self", "others", "both"].includes(settings.blockMode) ? settings.blockMode : settings.blockIncoming ? "both" : "self");
  const blockSelf = () => settings.enabled && (mode() === "self" || mode() === "both");
  const blockOthers = () => settings.enabled && (mode() === "others" || mode() === "both");
  const rgba = (hex, a) => {
    let h = String(hex).replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const esc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^\w-]/g, "\\$&"));
  // The "hold" progress bars (hold Enter to send, hold right click to remove) finish in HALF of the time
  // configured in the existing "holdSeconds" setting. There is no second duration setting.
  const HOLD_FACTOR = 0.5;
  const holdDurationMs = () => Math.max(1, +settings.holdSeconds || 5) * 1000 * HOLD_FACTOR;
  let extraM = null; // smart censor bar: words that are NOT blocked but may be used badly (see smartwords.js)
  const rebuildMatcher = () => {
    matcher = WB_MATCH.build(words, settings.partial);
    extraM = settings.smartCensor ? WB_EXTRA.build(words) : null;
  };
  const matchesIn = (text) => WB_MATCH.find(text, matcher);

  // ---------- helpers ----------
  const EDITABLE_SEL =
    'textarea, input[type="text"], input[type="search"], input:not([type]), [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"]';
  const isTextField = (el) => el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT");
  const getEditable = (el) => (el && el.closest ? el.closest(EDITABLE_SEL) : null);
  function getText(el) {
    if (!el) return "";
    if ("value" in el && typeof el.value === "string") return el.value;
    return el.innerText || el.textContent || "";
  }
  const findMatches = (text) => (blockSelf() ? matchesIn(text) : []);
  const findBadWords = (text) => [...new Set(findMatches(text).map((m) => m.word.toLowerCase()))];
  const clip = (r, f) => {
    const l = Math.max(r.left, f.left), t = Math.max(r.top, f.top);
    const rr = Math.min(r.right, f.right), b = Math.min(r.bottom, f.bottom);
    return rr > l && b > t ? { left: l, top: t, right: rr, bottom: b, width: rr - l, height: b - t } : null;
  };

  // ---------- styles ----------
  const style = document.createElement("style");
  const adStyle = document.createElement("style");
  (document.head || document.documentElement).append(style, adStyle);

  function updateStyle() {
    // only the typed-word colour uses the browser highlight; censor bars are separate overlays, so the
    // text underneath keeps its exact colour (white stays white, black stays black) at any opacity
    style.textContent = `::highlight(blockerpro-color){color:${T().highlight};}`;
  }
  const hasHighlights = () => "highlights" in CSS && typeof Highlight !== "undefined";
  function setHL(name, ranges) {
    if (!hasHighlights()) return;
    if (ranges && ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
    else CSS.highlights.delete(name);
  }

  // ---------- ranges for rich (contenteditable) editors ----------
  function textRanges(root, matcherFn) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let full = "";
    const map = [];
    let prevParent = null;
    let n;
    while ((n = walker.nextNode())) {
      if (prevParent && n.parentNode !== prevParent) full += "\n";
      map.push({ node: n, start: full.length, len: n.data.length });
      full += n.data;
      prevParent = n.parentNode;
    }
    const locate = (pos, isEnd) => {
      for (const e of map) {
        if (isEnd ? pos > e.start && pos <= e.start + e.len : pos >= e.start && pos < e.start + e.len) return [e.node, pos - e.start];
      }
      return null;
    };
    const ranges = [];
    for (const m of matcherFn(full)) {
      const s = locate(m.start, false);
      const e = locate(m.end, true);
      if (!s || !e) continue;
      const r = new Range();
      r.setStart(s[0], s[1]);
      r.setEnd(e[0], e[1]);
      ranges.push(r);
    }
    return ranges;
  }
  const computeRanges = (el) => textRanges(el, findMatches);

  // ---------- paint layer: rounded highlight + underline for typed words, rounded censor bars ----------
  let layerHost = null, layerBox = null, lastTyped = [], fixedRects = [];
  let docHost = null, docBox = null;   // censor bars that live in the page itself, so they scroll with it natively
  function ensureLayer() {
    if (layerHost && layerHost.isConnected) return;
    layerHost = document.createElement("div");
    layerHost.setAttribute("data-wb", "1");
    layerHost.style.cssText =
      "all:initial;display:block;position:fixed;left:0;top:0;right:0;bottom:0;pointer-events:none;z-index:2147483645;overflow:hidden;";
    const root = layerHost.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>.b{position:absolute;border-radius:${RADIUS}px}.u{position:absolute;height:1.5px;border-radius:1px}</style><div id="c"></div>`;
    layerBox = root.getElementById("c");
    document.documentElement.appendChild(layerHost);
  }
  const barOpacity = () => Math.min(1, Math.max(0.05, +settings.censorOpacity || 1));
  function ensureDocLayer() {
    if (docHost && docHost.isConnected) return;
    docHost = document.createElement("div");
    docHost.setAttribute("data-wb", "1");
    docHost.style.cssText = "all:initial;display:block;position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147483645;";
    const root = docHost.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>.b{position:absolute;border-radius:${RADIUS}px}</style><div id="c"></div>`;
    docBox = root.getElementById("c");
    document.documentElement.appendChild(docHost);
  }
  // rects are given in viewport coordinates at this moment; they are stored relative to the layer's own
  // origin, which moves with the document, so scrolling never needs a repaint (and never loses the rounding)
  function paintDocLayer(rects) {
    if (!rects.length) { if (docHost) docHost.style.display = "none"; return; }
    ensureDocLayer();
    docHost.style.display = "block";
    const o = docHost.getBoundingClientRect();
    const bg = rgba(T().highlight, barOpacity());
    const frag = document.createDocumentFragment();
    for (const r of rects) {
      const b = document.createElement("div");
      b.className = "b";
      b.style.cssText = `background:${bg};left:${r.left - 1 - o.left}px;top:${r.top - 1 - o.top}px;width:${r.width + 2}px;height:${r.height + 2}px`;
      frag.append(b);
    }
    docBox.replaceChildren(frag);
  }
  function paintLayer() {
    if (!lastTyped.length && !fixedRects.length) {
      if (layerHost) layerHost.style.display = "none";
      return;
    }
    ensureLayer();
    layerHost.style.display = "block";
    const hl = T().highlight, st = S();
    const op = barOpacity();
    const frag = document.createDocumentFragment();
    const place = (el, l, t, w, h) => { el.style.left = l + "px"; el.style.top = t + "px"; el.style.width = w + "px"; el.style.height = h + "px"; };
    for (const r of fixedRects) { // bars for text in fixed/sticky/inner-scrolling areas (kept in step with every scroll frame)
      const b = document.createElement("div");
      b.className = "b";
      b.style.background = rgba(hl, op);
      place(b, r.left - 1, r.top - 1, r.width + 2, r.height + 2);
      frag.append(b);
    }
    for (const r of lastTyped) {
      if (st.highlight) {
        const b = document.createElement("div");
        b.className = "b";
        b.style.background = rgba(hl, 0.22);
        place(b, r.left, r.top, r.width, r.height);
        frag.append(b);
      }
      if (st.underline) {
        const u = document.createElement("div");
        u.className = "u";
        u.style.background = hl;
        place(u, r.left, r.bottom - 1.5, r.width, 1.5);
        frag.append(u);
      }
    }
    layerBox.replaceChildren(frag);
  }

  // ---------- plain <textarea>/<input>: transparent mirror drawn over the real text ----------
  let mirror = null;
  function removeMirror() { if (mirror) { mirror.remove(); mirror = null; } }
  function drawMirror(el) {
    const text = el.value || "";
    const matches = findMatches(text);
    if (!matches.length) { removeMirror(); return null; }
    if (!mirror) {
      mirror = document.createElement("div");
      mirror.setAttribute("data-wb", "1");
      mirror.style.cssText =
        "position:fixed;pointer-events:none;overflow:hidden;z-index:2147483646;margin:0;color:transparent;" +
        "border-style:solid;border-color:transparent;background:transparent;";
      document.documentElement.appendChild(mirror);
    }
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    [
      "fontFamily","fontSize","fontWeight","fontStyle","letterSpacing","wordSpacing","textTransform",
      "textIndent","lineHeight","paddingTop","paddingLeft","borderTopWidth","borderRightWidth",
      "borderBottomWidth","borderLeftWidth","boxSizing","textAlign","direction","tabSize"
    ].forEach((p) => (mirror.style[p] = cs[p]));
    const borders = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
    const scrollbar = Math.max(0, el.offsetWidth - el.clientWidth - borders);
    mirror.style.paddingRight = (parseFloat(cs.paddingRight) || 0) + scrollbar + "px";
    mirror.style.left = r.left + "px";
    mirror.style.top = r.top + "px";
    mirror.style.width = r.width + "px";
    mirror.style.height = r.height + "px";
    const multi = el.tagName === "TEXTAREA";
    mirror.style.whiteSpace = multi ? "pre-wrap" : "pre";
    mirror.style.overflowWrap = multi ? "break-word" : "normal";

    const hl = T().highlight, st = S();
    // the word is repainted in the highlight color right on top of the original glyphs
    let spanCss = `color:${hl};border-radius:${RADIUS}px;box-decoration-break:clone;-webkit-box-decoration-break:clone;-webkit-text-stroke:0.35px ${hl};`;
    if (st.highlight) spanCss += `background:${rgba(hl, 0.22)};`;
    if (st.underline) {
      spanCss += `text-decoration-line:underline;text-decoration-style:solid;text-decoration-color:${hl};` +
        "text-decoration-thickness:1.5px;text-underline-offset:2px;text-decoration-skip-ink:none;";
    }
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of matches) {
      frag.append(document.createTextNode(text.slice(last, m.start)));
      const span = document.createElement("span");
      span.textContent = text.slice(m.start, m.end);
      span.style.cssText = spanCss;
      frag.append(span);
      last = m.end;
    }
    frag.append(document.createTextNode(text.slice(last)));
    mirror.replaceChildren(frag);
    mirror.scrollTop = el.scrollTop;
    mirror.scrollLeft = el.scrollLeft;
    return { spans: [...mirror.querySelectorAll("span")], cs };
  }

  // ---------- other people's words: censor bars ----------
  let censorEntries = [], hiddenEntries = [], fixedEntries = [], byNode = new Map();
  let scanTimer = 0, lastScan = 0, incomingObs = null, scrollTimer = 0, sizeObs = null, realignRaf = 0, lastRealign = 0;
  function scheduleRealign() { // redraw the bars where the words are now (cheap: one pass over the bars only), at most ~12 times a second
    if (realignRaf || !hiddenEntries.length) return;
    const wait = Math.max(0, 80 - (performance.now() - lastRealign));
    const go = () => { realignRaf = 0; lastRealign = performance.now(); if (hiddenEntries.length) renderCensor(); };
    realignRaf = wait > 4 ? setTimeout(() => { realignRaf = requestAnimationFrame(go); }, wait) : requestAnimationFrame(go);
  }
  const revealed = new WeakMap(); // text node -> Set of start offsets the user revealed
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "TITLE", "CODE", "svg"]);
  const isRevealed = (en) => { const s = revealed.get(en.node); return !!s && s.has(en.start); };

  // ---------- smart censor bar (Chrome's on-device AI; decides whether a censor bar is drawn) ----------
  // A word is still a blocked word either way: typing it is still blocked, and it is still found on the page.
  // For every blocked word the on-device model gives two answers (see smartcore.js): the word on its own ("iso") and this
  // occurrence in its sentence ("ctx"). Together with the strictness slider they decide: bar or no bar.
  // Words that are NOT in the blocked list are looked at too (smartwords.js): a harmful use in context gets a bar, anything
  // unclear or unanswered stays open ("extra" entries). Blocked words keep the old rule: any doubt means a bar.
  // Words are judged just before they scroll into view, nearest first, so by the time you see them the answer is ready:
  //   - far from the screen: nothing is drawn and nothing is asked (it can't be seen anyway)
  //   - inside the look-ahead zone (about a screen and a half around the view): judged now; a bar covers the word until
  //     the answer is in, so a word is never shown by accident
  // Anything unclear, unsupported or failing keeps the normal bar. Page text never leaves this computer.
  const SM = WB_SMART;
  const level = () => SM.clampLevel(settings.smartLevel);
  const isoV = new Map();          // "level|word" -> verdict of the word on its own
  const ctxV = new Map();          // "level|word|sentence" -> verdict of one occurrence in its sentence
  const peeked = new Set();        // answers already asked for without running the model
  const NONE_MS = 45000;           // a question the model could not answer is asked again after this long
  const MAP_MAX = 4000, BATCH = 2, PEEK_MAX = 60; // 2 per call: the nearest word's own meaning + its sentence, so its answer is not held up by others
  let aiBusy = false, aiPausedUntil = 0, aiResume = 0;
  const aiOff = () => Date.now() < aiPausedUntil;
  const memoGet = (m, k) => { const v = m.get(k); return v && v.none && Date.now() - v.t > NONE_MS ? undefined : v; };
  function memoSet(m, k, v) {
    if (m.size >= MAP_MAX) m.delete(m.keys().next().value);
    m.set(k, v || { none: true, t: Date.now() });
  }
  function aiInfo(en) {
    const node = en.node, full = node.data;
    let text = full, off = 0;
    const p = node.parentElement;
    if (full.length < 80 && p) { // a short fragment (a link, a bold word): borrow the sentence around it
      const pt = p.textContent || "";
      const i = pt.length <= 2000 ? pt.indexOf(full) : -1;
      if (i >= 0) { text = pt; off = i; }
    }
    const s0 = off + en.start, e0 = off + en.end;
    let a = s0, b = e0;
    while (a > 0 && /[\p{L}\p{N}_]/u.test(text[a - 1])) a--;
    while (b < text.length && /[\p{L}\p{N}_]/u.test(text[b])) b++;
    const context = text.slice(Math.max(0, s0 - 120), Math.min(text.length, e0 + 120)).replace(/\s+/g, " ").trim();
    return { word: en.word, token: text.slice(a, b), context, ctxKey: context.toLowerCase() };
  }
  // 1 = draw a bar, 0 = leave the word open, -1 = still being judged (a bar if it is inside the look-ahead zone)
  function decisionOf(en) {
    if (!settings.smartCensor || aiOff()) return en.extra ? 0 : 1; // no usable AI: a blocked word keeps its bar, a word that is not blocked stays open
    const info = en.info || (en.info = aiInfo(en)), lv = level();
    const iso = memoGet(isoV, lv + "|" + info.word), ctx = memoGet(ctxV, lv + "|" + info.word + "|" + info.ctxKey);
    const isoOk = iso && !iso.none ? iso : null;
    if (ctx && !ctx.none) return SM.decide(lv, isoOk, ctx).censor ? 1 : 0;
    if (isoOk && !SM.needsContext(isoOk)) return SM.decide(lv, isoOk).censor ? 1 : 0; // plainly ordinary on its own: no sentence needed
    if (ctx && ctx.none) return en.extra ? 0 : 1;   // the sentence could not be judged: a blocked word keeps its bar, any other word stays open
    return -1;
  }

  // ---- how near each unjudged word is to the screen ----
  let undecided = [], zoneCost = 0, lastZone = 0, zoneRaf = 0, zoneTimer = 0;
  const lookahead = () => Math.max(900, innerHeight * 1.5);
  function zoneUpdate() {
    if (!undecided.length) return false;
    const t0 = performance.now(), reach = lookahead();
    let changed = false;
    for (const en of undecided) {
      let dist = Infinity;
      if (en.node.isConnected) {
        const rc = en.range.getBoundingClientRect();
        if (rc.width || rc.height) {
          let box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
          if (en.layer && en.layer !== document.documentElement) { // text inside a scroll box is only "near" where that box shows it
            const s = en.layer.getBoundingClientRect();
            box = { left: Math.max(0, s.left), top: Math.max(0, s.top), right: Math.min(innerWidth, s.right), bottom: Math.min(innerHeight, s.bottom) };
          }
          dist = Math.max(box.left - rc.right, rc.left - box.right, 0) + Math.max(box.top - rc.bottom, rc.top - box.bottom, 0);
        }
      }
      en.dist = dist;
      const armed = dist <= reach;
      if (armed !== !!en.armed) { en.armed = armed; changed = true; }
    }
    zoneCost = performance.now() - t0;
    return changed;
  }
  // scrolling: re-check which words are close, before the next frame is painted (so a jump never shows a word uncovered)
  function scheduleZone() {
    if (zoneRaf || zoneTimer || !undecided.length) return;
    const run = () => {
      zoneRaf = zoneTimer = 0;
      lastZone = performance.now();
      if (zoneUpdate()) { rebuildHidden(); renderCensor(); }
      aiSchedule();
    };
    const wait = lastZone + Math.min(250, zoneCost * 6) - performance.now(); // a huge page never spends more than a slice of each frame on this
    if (wait > 4) zoneTimer = setTimeout(() => { zoneTimer = 0; zoneRaf = requestAnimationFrame(run); }, wait);
    else zoneRaf = requestAnimationFrame(run);
  }
  function refreshCensor() {
    rebuildHidden();
    if (zoneUpdate()) rebuildHidden();
    renderCensor();
    aiSchedule();
  }

  // ---- asking the model: nearest words first, a few at a time ----
  const send = (items, peek) => chrome.runtime.sendMessage({
    type: "wb-ai-classify", lang: document.documentElement.lang || "", peek: !!peek,
    items: items.map(({ key, word, token, context }) => ({ key, word, token, context })),
  });
  function applyAnswers(res, items, lv, final) {
    if (!res || res.state !== "ok" || res.level !== lv || lv !== level()) return false; // the slider moved meanwhile: these answers are for another level
    for (const it of items) {
      const v = res.results && res.results[it.key];
      if (v) memoSet(it.map, it.mk, { cls: v.cls, conf: v.conf });
      else if (final) memoSet(it.map, it.mk, null); // asked for real and got nothing: remember that, so it is not asked in a loop
    }
    return true;
  }
  function pause(ms) {
    aiPausedUntil = Date.now() + ms;
    rebuildHidden(); renderCensor(); // no usable AI: every word that is not judged gets its normal bar straight away, near or far
    clearTimeout(aiResume);
    aiResume = setTimeout(refreshCensor, ms + 50); // when the pause is over, words that were barred "just in case" are judged again
  }
  async function aiSchedule() {
    if (aiBusy || !settings.smartCensor || !blockOthers() || aiOff()) return;
    const near = () => undecided.filter((en) => en.armed && en.node.isConnected && !isRevealed(en)).sort((a, b) => a.dist - b.dist);
    let pend = near();
    if (!pend.length) return;
    aiBusy = true;
    let progress = false;
    const lv = level();
    const item = (en, isoOnly) => {
      const i = en.info;
      return isoOnly
        ? { key: "w|" + i.word, word: i.word, token: i.token, context: "", map: isoV, mk: lv + "|" + i.word }
        : { key: "c|" + i.word + "|" + i.ctxKey, word: i.word, token: i.token, context: i.context, map: ctxV, mk: lv + "|" + i.word + "|" + i.ctxKey };
    };
    try {
      // 1) answers the model gave before (this session, or remembered from earlier ones) come back at once, without running it
      const ask = [], seen = new Set();
      for (const en of pend) {
        for (const it of [item(en, true), item(en, false)]) {
          if (seen.has(it.mk + it.key[0]) || peeked.has(it.mk + it.key[0]) || memoGet(it.map, it.mk)) continue;
          seen.add(it.mk + it.key[0]); ask.push(it);
        }
        if (ask.length >= PEEK_MAX) break;
      }
      if (ask.length) {
        progress = true;
        ask.forEach((it) => peeked.add(it.mk + it.key[0]));
        const res = await send(ask, true);
        if (res && res.state === "off") { pause(30000); return; }
        applyAnswers(res, ask, lv, false);
        rebuildHidden(); if (zoneUpdate()) rebuildHidden(); renderCensor();
        pend = near();
      }
      // 2) the rest goes to the model: the nearest word first, its own meaning and its sentence together
      const batch = [], inBatch = new Set();
      const add = (it) => { if (batch.length < BATCH && !inBatch.has(it.mk + it.key[0]) && !memoGet(it.map, it.mk)) { inBatch.add(it.mk + it.key[0]); batch.push(it); } };
      for (const en of pend) {
        if (batch.length >= BATCH) break;
        const iso = memoGet(isoV, lv + "|" + en.info.word);
        if (!iso) add(item(en, true));
        if (!iso || (!iso.none && SM.needsContext(iso)) || iso.none) add(item(en, false));
      }
      if (batch.length) {
        progress = true;
        const res = await send(batch, false);
        if (!res || res.state === "off" || res.state === "unsupported" || res.state === "unavailable" || res.state === "error") {
          pause(res && (res.state === "unsupported" || res.state === "unavailable") ? 60000 : 30000); // no usable AI: normal bars everywhere
        } else applyAnswers(res, batch, lv, true);
      }
    } catch (e) {
      pause(30000);
    } finally {
      aiBusy = false;
    }
    if (progress && !aiOff()) refreshCensor(); // draws what the answers decided, then carries on with whatever is still unjudged
  }

  const clipVp = (rc) => rc.width && rc.height && rc.bottom > 0 && rc.top < innerHeight && rc.right > 0 && rc.left < innerWidth;
  const copyRect = (rc) => ({ left: rc.left, top: rc.top, width: rc.width, height: rc.height, right: rc.right, bottom: rc.bottom });

  // Where do a text's bars live so that they move together with it?
  //   the page itself      -> the page layer (scrolls with the document, natively)
  //   a scroll box         -> a layer inside that very box, so it scrolls with the text by the browser itself, in the same frame
  //   fixed / sticky area  -> null: the screen layer, kept in step by script (such text does not move while you scroll)
  // The nearest of those going up from the text wins.
  function layerOf(el, memo) {
    if (!el || el === document.documentElement) return document.documentElement;
    if (memo.has(el)) return memo.get(el);
    const cs = getComputedStyle(el);
    let res;
    if (cs.position === "fixed" || cs.position === "sticky") res = null;
    else if ((/(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) ||
             (/(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1)) {
      // ChatGPT only: its message bar is anchored to a parent outside this scroll box, so the box must be left exactly as the site made it
      // (bars there are moved by script instead). Every other site is unchanged.
      res = LEAVE_STYLES_ALONE && cs.position === "static" ? null : el;
    }
    else res = layerOf(el.parentElement, memo);
    memo.set(el, res);
    return res;
  }
  const LEAVE_STYLES_ALONE = /(^|\.)(chatgpt\.com|chat\.openai\.com)$/i.test(location.hostname);
  const scrollLayers = new Map(); // scroll box -> { host, box, relative: did we have to make the box a positioning parent }
  function scrollLayer(sc) {
    let L = scrollLayers.get(sc);
    if (L && L.host.isConnected && L.host.parentNode === sc) return L;
    if (L) L.host.remove();
    L = L || { relative: false, prev: "" };
    const host = document.createElement("div");
    host.setAttribute("data-wb", "1");
    host.style.cssText = "all:initial;display:block;position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147483645;";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>.b{position:absolute;border-radius:${RADIUS}px}</style><div id="c"></div>`;
    L.host = host;
    L.box = root.getElementById("c");
    if (!L.relative && getComputedStyle(sc).position === "static") { // an absolutely placed child only scrolls with the box when the box is a positioning parent
      L.prev = sc.style.getPropertyValue("position");
      sc.style.setProperty("position", "relative");
      L.relative = true;
    }
    sc.appendChild(host);
    scrollLayers.set(sc, L);
    return L;
  }
  function dropScrollLayer(sc, L) {
    L.host.remove();
    if (L.relative && sc.style.getPropertyValue("position") === "relative") { if (L.prev) sc.style.setProperty("position", L.prev); else sc.style.removeProperty("position"); }
    scrollLayers.delete(sc);
  }
  function clearScrollLayers() { for (const [sc, L] of [...scrollLayers]) dropScrollLayer(sc, L); }
  function paintScrollLayers(groups) {
    for (const [sc, L] of [...scrollLayers]) {
      if (!sc.isConnected) dropScrollLayer(sc, L);
      else if (!groups.has(sc)) L.host.style.display = "none";
    }
    const bg = rgba(T().highlight, barOpacity());
    for (const [sc, rects] of groups) {
      const L = scrollLayer(sc);
      L.host.style.display = "block";
      const o = L.host.getBoundingClientRect();
      const frag = document.createDocumentFragment();
      for (const r of rects) {
        const b = document.createElement("div");
        b.className = "b";
        b.style.cssText = `background:${bg};left:${r.left - 1 - o.left}px;top:${r.top - 1 - o.top}px;width:${r.width + 2}px;height:${r.height + 2}px`;
        frag.append(b);
      }
      L.box.replaceChildren(frag);
    }
  }

  // Is the text really visible to the person? Hidden (display/visibility/opacity) or covered by a solid
  // overlay such as a loading screen = no bar. Only an overlay that is clearly opaque counts as covering:
  // see-through or click-catching layers can't be told apart reliably, so there the bar stays (safe side).
  function entryVisible(en, rc, memo) {
    const p = en.node.parentElement;
    if (!p) return false;
    if (p.checkVisibility && !p.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    if (!clipVp(rc)) return true; // off screen: decided again once it scrolls into view
    const x = Math.min(innerWidth - 1, Math.max(0, rc.left + rc.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, rc.top + rc.height / 2));
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit === p || p.contains(hit) || hit.contains(p) || hit === document.documentElement || hit === document.body) return true;
    if (getComputedStyle(p).pointerEvents === "none") return true;
    let solid = memo.get(hit);
    if (solid === undefined) {
      const cs = getComputedStyle(hit);
      const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor || "");
      const alpha = m ? (m[1].split(/[ ,\/]+/).filter(Boolean)[3] ?? "1") : "0";
      solid = /^(IMG|VIDEO|CANVAS|IFRAME|SVG|OBJECT|EMBED)$/i.test(hit.tagName) || +alpha >= 0.85 || (cs.backgroundImage && cs.backgroundImage !== "none");
      if (cs.visibility === "hidden" || +cs.opacity < 0.1) solid = false;
      memo.set(hit, solid);
    }
    return !solid;
  }

  // Full pass: every bar is a rounded overlay (never swapped for the browser highlight, so rounding and the
  // text colour behind it stay the same while scrolling).
  function renderCensor() {
    const docRects = [], groups = new Map(), memo = new Map();
    fixedRects = [];
    for (const en of hiddenEntries) {
      en.shown = false;
      if (!en.node.isConnected) continue;
      const rcs = [];
      for (const rc of en.range.getClientRects()) if (rc.width && rc.height) rcs.push(copyRect(rc));
      if (!rcs.length || !entryVisible(en, rcs[0], memo)) continue;
      en.shown = true;
      if (en.layer === document.documentElement) docRects.push(...rcs);
      else if (en.layer) { let g = groups.get(en.layer); if (!g) groups.set(en.layer, (g = [])); g.push(...rcs); }
      else for (const rc of rcs) if (clipVp(rc)) fixedRects.push(rc);
    }
    paintDocLayer(docRects);
    paintScrollLayers(groups);
    paintLayer();
  }
  // per scroll frame: only the bars on fixed / sticky text need to follow
  function fixedBarRects() {
    const out = [];
    for (const en of fixedEntries) {
      if (!en.shown || !en.node.isConnected) continue;
      for (const rc of en.range.getClientRects()) if (clipVp(rc)) out.push(copyRect(rc));
    }
    return out;
  }
  function rebuildHidden() {
    hiddenEntries = []; undecided = [];
    if (blockOthers()) {
      for (const en of censorEntries) {
        if (isRevealed(en)) continue;
        const d = decisionOf(en);
        if (d === 0) continue;
        if (d === -1) { undecided.push(en); if (!en.armed) continue; } // not judged yet and still far away: nothing to cover yet
        hiddenEntries.push(en);
      }
    }
    fixedEntries = hiddenEntries.filter((e) => !e.layer);
  }

  function scanIncoming() {
    scanTimer = 0;
    lastScan = Date.now();
    censorEntries = [];
    byNode = new Map();
    const ex = blockOthers() && settings.smartCensor ? extraM : null;
    if (blockOthers() && document.body && ((matcher && !matcher.empty) || ex)) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          const p = n.parentElement;
          if (!p || SKIP_TAGS.has(p.tagName) || n.data.length < 2) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let node, count = 0;
      const flowMemo = new Map();
      while ((node = walker.nextNode()) && count < 4000) {
        const ms = matcher && !matcher.empty ? matchesIn(node.data) : [];
        let xs = ex ? WB_MATCH.find(node.data, ex) : [];
        if (xs.length && ms.length) xs = xs.filter((x) => !ms.some((m) => x.start < m.end && x.end > m.start)); // a blocked word wins
        if (!ms.length && !xs.length) continue;
        if (node.parentElement.closest(EDITABLE_SEL + ", [contenteditable]:not([contenteditable=false])")) continue;
        for (const m of [...ms.map((m) => ({ m, extra: false })), ...xs.map((m) => ({ m, extra: true }))]) {
          const { m: mm, extra } = m;
          const r = new Range();
          r.setStart(node, mm.start);
          r.setEnd(node, mm.end);
          const en = { range: r, node, start: mm.start, end: mm.end, word: mm.word.toLowerCase(), extra, shown: false, armed: false, dist: Infinity, info: null, layer: layerOf(node.parentElement, flowMemo) };
          censorEntries.push(en);
          if (!byNode.has(node)) byNode.set(node, []);
          byNode.get(node).push(en);
          count++;
        }
      }
    }
    refreshCensor();
  }
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(scanIncoming, document.readyState === "loading" ? 40 : Math.max(250, 500 - (Date.now() - lastScan))); // while the page is still loading, look again quickly
  }
  function syncIncoming() {
    const on = blockOthers();
    if (on && !incomingObs) {
      incomingObs = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === "childList" && (m.addedNodes.length || m.removedNodes.length) &&
              [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 1 && n.hasAttribute("data-wb"))) continue; // our own bar layers
          const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
          if (el && el.closest && el.closest(EDITABLE_SEL)) continue;
          scheduleScan();
          scheduleRealign(); // the page moved: bars follow within a frame, long before the full re-scan
          return;
        }
      });
      incomingObs.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
      if (window.ResizeObserver && !sizeObs) { // content that changes height (images loading, lists growing) shifts the text under the bars
        sizeObs = new ResizeObserver(scheduleRealign);
        sizeObs.observe(document.documentElement);
        document.addEventListener("DOMContentLoaded", () => { if (sizeObs && document.body) sizeObs.observe(document.body); });
        if (document.body) sizeObs.observe(document.body);
      }
    } else if (!on && incomingObs) {
      incomingObs.disconnect();
      incomingObs = null;
      if (sizeObs) { sizeObs.disconnect(); sizeObs = null; }
    }
    if (on) scheduleScan();
    else { censorEntries = []; byNode = new Map(); hiddenEntries = []; undecided = []; fixedEntries = []; renderCensor(); clearScrollLayers(); setCursor(false); }
  }
  document.addEventListener("DOMContentLoaded", () => { if (incomingObs) { clearTimeout(scanTimer); scanIncoming(); } }); // the page just finished parsing: cover its words right now

  function hitEntry(x, y) {
    let list = censorEntries;
    if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      list = (r && byNode.get(r.startContainer)) || [];
    }
    for (const en of list) {
      if (!en.node.isConnected || !en.shown) continue;
      for (const r of en.range.getClientRects()) {
        if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1) return en;
      }
    }
    return null;
  }

  // pointer ("hand") cursor over censored words
  let curOn = false, moveRaf = 0, lastMove = null;
  function setCursor(on) {
    if (on === curOn) return;
    curOn = on;
    if (on) document.documentElement.style.setProperty("cursor", "pointer", "important");
    else document.documentElement.style.removeProperty("cursor");
  }
  window.addEventListener("mousemove", (e) => {
    if (!censorEntries.length || !blockOthers()) { if (curOn) setCursor(false); return; }
    lastMove = e;
    if (moveRaf) return;
    moveRaf = requestAnimationFrame(() => { moveRaf = 0; setCursor(!!hitEntry(lastMove.clientX, lastMove.clientY)); });
  }, true);

  // click a censor bar to reveal the word (click again to cover it)
  window.addEventListener("click", (e) => {
    if (!censorEntries.length || !blockOthers()) return;
    const en = hitEntry(e.clientX, e.clientY);
    if (!en) return;
    let s = revealed.get(en.node);
    if (!s) { s = new Set(); revealed.set(en.node, s); }
    if (s.has(en.start)) s.delete(en.start); else s.add(en.start);
    rebuildHidden();
    renderCensor();
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }, true);

  // ---------- keeping the typing highlights up to date ----------
  let current = null, raf = 0, mo = null;
  function update() {
    const typed = [];
    let colorRanges = [];
    if (current && current.isConnected && blockSelf()) {
      const f = current.getBoundingClientRect();
      if (isTextField(current)) drawMirror(current);
      else {
        removeMirror();
        const ranges = computeRanges(current);
        for (const rg of ranges) for (const rc of rg.getClientRects()) { const c = clip(rc, f); if (c) typed.push(c); }
        colorRanges = ranges;
      }
    } else removeMirror();
    setHL("blockerpro-color", colorRanges);
    lastTyped = typed;
    if (fixedEntries.length) fixedRects = fixedBarRects();
    paintLayer();
  }
  function scheduleUpdate() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; update(); });
  }
  function setCurrent(el) {
    if (el === current) { scheduleUpdate(); return; }
    current = el;
    if (mo) mo.disconnect();
    if (el && !isTextField(el)) {
      mo = mo || new MutationObserver(scheduleUpdate);
      mo.observe(el, { childList: true, characterData: true, subtree: true });
    }
    scheduleUpdate();
  }
  window.addEventListener("focusin", (e) => setCurrent(getEditable(e.target)), true);
  window.addEventListener("focusout", () => setCurrent(null), true);
  window.addEventListener("input", (e) => { hideToast(); setCurrent(getEditable(e.target)); }, true);
  window.addEventListener("scroll", () => {
    scheduleZone(); // words that are about to come into view get judged / covered first
    if (hiddenEntries.length) { // bars scroll natively with their text; one full re-check when scrolling stops
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(renderCensor, 150);
    }
    scheduleUpdate();
  }, true);
  window.addEventListener("resize", () => { scheduleUpdate(); scheduleZone(); if (hiddenEntries.length) { clearTimeout(scrollTimer); scrollTimer = setTimeout(renderCensor, 150); } });
  // things appearing or disappearing on top of text (a loading screen going away) change nothing in the DOM text,
  // so bars are re-checked about once a second while there are any
  setInterval(() => { if (document.hidden) return; if (hiddenEntries.length) renderCensor(); if (undecided.length) { scheduleZone(); aiSchedule(); } }, 1500);

  // ---------- "Message not sent" card, next to the offending word ----------
  let host, toastEl, hideTimer;
  const hold = { on: false, start: 0, raf: 0, fill: null };
  let bypassUntil = 0, toastPos = null;
  const BAN_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>';

  function anchorRect(field) {
    const f = field.getBoundingClientRect();
    let rect = null;
    if (isTextField(field)) {
      drawMirror(field);
      const s = mirror && mirror.querySelector("span");
      if (s) rect = s.getBoundingClientRect();
    } else {
      const rs = computeRanges(field);
      if (rs.length) rect = rs[0].getBoundingClientRect();
    }
    if (!rect || (!rect.width && !rect.height)) return f;
    if (rect.bottom < f.top || rect.top > f.bottom || rect.right < f.left || rect.left > f.right) return f;
    return rect;
  }
  function hideToast() {
    clearTimeout(hideTimer);
    stopHold(true);
    if (host) host.remove();
  }

  function showToast(badWords, field) {
    const th = T(), st = S();
    if (!host) {
      host = document.createElement("div");
      host.setAttribute("data-wb", "1");
      host.style.cssText = "all:initial;display:block;position:fixed;left:0;top:0;z-index:2147483647;";
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = `
        <style>
          .t{position:relative;overflow:hidden;font-size:14px;line-height:1.4;background:var(--card);color:var(--tx);
             border:1px solid var(--acc);border-radius:16px;padding:10px 14px;
             box-shadow:0 8px 28px rgba(0,0,0,.45);max-width:280px;width:max-content}
          .t.has-bar{padding-bottom:16px}
          .h{display:flex;align-items:center;gap:7px;font-weight:700;margin-bottom:2px}
          .h svg{color:var(--hl);flex:none}
          .w{color:var(--hl);padding:0 2px;border-radius:${RADIUS}px;font-weight:600}
          .hint{font-size:12px;opacity:.75;margin-top:9px}
          .bar{position:absolute;left:0;right:0;bottom:0;height:4px;background:color-mix(in srgb,var(--hl) 35%,transparent)}
          .bar i{display:block;height:100%;width:0;background:var(--hl)}
        </style>
        <div class="t"></div>`;
      toastEl = root.querySelector(".t");
    }
    // same color as the UI cards: the background mixed 5% toward the text color
    toastEl.style.cssText =
      `--card:color-mix(in srgb, ${th.bg} 95%, ${th.text});--tx:${th.text};--acc:${th.accent};--hl:${th.highlight};` +
      `font-family:${WB_FONTS.stack(th.font)}`;
    toastEl.innerHTML = "";
    const head = document.createElement("div");
    head.className = "h";
    head.insertAdjacentHTML("afterbegin", BAN_ICON);
    const title = document.createElement("span");
    title.textContent = "Message not sent";
    head.append(title);
    const body = document.createElement("div");
    body.append("Remove: ");
    badWords.forEach((w, i) => {
      const s = document.createElement("span");
      s.className = "w";
      s.textContent = w;
      if (st.highlight) s.style.background = rgba(th.highlight, 0.22);
      if (st.underline) {
        s.style.textDecoration = "underline solid";
        s.style.textDecorationColor = th.highlight;
        s.style.textDecorationThickness = "1.5px";
        s.style.textUnderlineOffset = "3px";
        s.style.textDecorationSkipInk = "none";
      }
      body.append(s);
      if (i < badWords.length - 1) body.append(", ");
    });
    toastEl.append(head, body);
    hold.fill = null;
    toastEl.classList.toggle("has-bar", !!settings.typeAnyway);
    if (settings.typeAnyway) { // the progress stripe runs along the very bottom edge of the card
      const hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent = "Hold Enter to send anyway";
      const bar = document.createElement("div");
      bar.className = "bar";
      bar.innerHTML = "<i></i>";
      toastEl.append(hint, bar);
      hold.fill = bar.querySelector("i");
    }
    document.documentElement.appendChild(host);

    const a = anchorRect(field);
    const box = toastEl.getBoundingClientRect();
    const left = Math.min(Math.max(8, a.left), window.innerWidth - box.width - 8);
    let top = a.top - box.height - 10;
    if (top < 8) top = Math.min(a.bottom + 10, window.innerHeight - box.height - 8);
    host.style.left = Math.max(8, left) + "px";
    host.style.top = Math.max(8, top) + "px";
    toastPos = a.top - box.height - 10 >= 8 ? a.top : null; // only a card sitting above the word needs to follow it when it shrinks

    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideToast, 5000);
  }

  // hold Enter to send a blocked message anyway
  function startHold() {
    hold.on = true;
    hold.start = performance.now();
    clearTimeout(hideTimer);
    const dur = holdDurationMs();
    const tick = () => {
      if (!hold.on) return;
      const p = Math.min(1, (performance.now() - hold.start) / dur);
      if (hold.fill) { hold.fill.style.transition = "none"; hold.fill.style.width = p * 100 + "%"; }
      if (p >= 1) { // let the held key's repeated Enter presses through so the page sends it
        hold.on = false;
        bypassUntil = Date.now() + 2000;
        hideToast();
        return;
      }
      hold.raf = requestAnimationFrame(tick);
    };
    hold.raf = requestAnimationFrame(tick);
  }
  function stopHold(silent) {
    if (!hold.on) return;
    hold.on = false;
    cancelAnimationFrame(hold.raf);
    if (hold.fill && !silent) { hold.fill.style.transition = "width .35s ease"; hold.fill.style.width = "0%"; }
    if (!silent) { clearTimeout(hideTimer); hideTimer = setTimeout(hideToast, 3000); }
  }
  window.addEventListener("keyup", (e) => { if (e.key === "Enter") stopHold(false); }, true);
  window.addEventListener("keydown", (e) => { // Tab leaves the field, so "Hold Enter to send anyway" no longer applies
    if (e.key !== "Tab" || !host || !host.isConnected || !toastEl) return;
    const hint = toastEl.querySelector(".hint");
    if (!hint) return;
    hint.remove();
    if (toastPos !== null) host.style.top = Math.max(8, toastPos - toastEl.getBoundingClientRect().height - 10) + "px";
  }, true);
  window.addEventListener("blur", () => stopHold(false));

  // ---------- blocking what you type ----------
  function tryBlock(e, target) {
    if (Date.now() < bypassUntil) return false;
    const bad = findBadWords(getText(target));
    if (!bad.length) return false;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    showToast(bad, target);
    setCurrent(target);
    return true;
  }
  function onKey(e) {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    if (Date.now() < bypassUntil) return;
    const target = getEditable(e.target);
    if (!target) return;
    const bad = findBadWords(getText(target));
    if (!bad.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    if (hold.on) return; // auto-repeat while the key is held down
    showToast(bad, target);
    setCurrent(target);
    if (settings.typeAnyway && e.type === "keydown") startHold();
  }
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keypress", onKey, true);
  window.addEventListener("beforeinput", (e) => {
    if (e.inputType !== "insertParagraph") return;
    const target = getEditable(e.target);
    if (target) tryBlock(e, target);
  }, true);
  window.addEventListener("submit", (e) => {
    const field = [...e.target.querySelectorAll("textarea, input")].find((el) => findBadWords(getText(el)).length);
    if (field) tryBlock(e, field);
  }, true);

  // ================= lock shortcut (Alt+Q by default): locks BlockerPro (and every blocked page); when locked it opens the unlock prompt =================
  window.addEventListener("keydown", (e) => {
    if (!settings.lockKey || e.repeat || wbCombo(e) !== settings.lockKey) return;
    e.preventDefault();
    e.stopPropagation();
    chrome.runtime.sendMessage({ type: "wb-toggle" }).catch(() => {});
  }, true);

  // ================= YouTube ads =================
  // Three layers, all only while the ad blocker is on: (1) ytads.js (page world) strips ad data out of YouTube's
  // player responses, (2) ad containers are hidden, (3) a video ad that still starts is skipped or fast-forwarded,
  // and the viewer's own speed / mute setting is restored afterwards. Normal videos are never touched.
  const isYouTube = /(^|\.)(youtube\.com|youtube-nocookie\.com)$/.test(location.hostname);
  const ytStyle = document.createElement("style");
  const yt = { on: false, active: false, rate: 1, muted: false, timer: 0 };
  const YT_CSS = [
    "#masthead-ad", "#player-ads", "ytd-ad-slot-renderer", "ytd-in-feed-ad-layout-renderer", "ytd-banner-promo-renderer",
    "ytd-statement-banner-renderer", "ytd-promoted-sparkles-web-renderer", "ytd-promoted-video-renderer", "ytd-display-ad-renderer",
    "ytd-companion-slot-renderer", "ytd-action-companion-ad-renderer", "ytd-player-legacy-desktop-watch-ads-renderer",
    ".ytp-ad-overlay-container", ".ytp-ad-overlay-slot", ".ytp-ad-image-overlay", ".ytp-ad-text-overlay",
    "ytd-rich-item-renderer:has(> #content > ytd-ad-slot-renderer)", "ytd-rich-section-renderer:has(ytd-statement-banner-renderer)",
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]',
  ].join(",") + "{display:none!important}";
  function ytTick() {
    const p = document.querySelector(".html5-video-player");
    if (!p) return;
    const ad = p.classList.contains("ad-showing") || p.classList.contains("ad-interrupting");
    const v = p.querySelector("video.html5-main-video") || p.querySelector("video");
    if (ad && v) {
      if (!yt.active) { yt.active = true; yt.rate = v.playbackRate || 1; yt.muted = v.muted; }
      v.muted = true;
      const skip = p.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern");
      if (skip) skip.click();
      if (isFinite(v.duration) && v.duration > 0 && v.currentTime < v.duration - 0.25) { try { v.playbackRate = 16; v.currentTime = v.duration - 0.1; } catch (e) { /* not seekable */ } }
    } else if (yt.active) {
      yt.active = false;
      if (v) { v.playbackRate = yt.rate; v.muted = yt.muted; }
    }
    const close = document.querySelector(".ytp-ad-overlay-close-button");
    if (close) close.click();
  }
  function ytApply() {
    if (!isYouTube) return;
    const on = !!(settings.enabled && settings.adblock);
    try { on ? localStorage.setItem("wb-yt-adblock", "1") : localStorage.removeItem("wb-yt-adblock"); } catch (e) { /* storage blocked */ }
    document.documentElement.dataset.wbYtAdblock = on ? "1" : "0";
    document.dispatchEvent(new Event("wb-yt-adblock")); // tells ytads.js (page world) right away
    ytStyle.textContent = on ? YT_CSS : "";
    if (!ytStyle.isConnected) (document.head || document.documentElement).append(ytStyle);
    if (on && !yt.timer) yt.timer = setInterval(ytTick, 350);
    if (!on && yt.timer) { clearInterval(yt.timer); yt.timer = 0; yt.active = false; }
  }

  // ---------- ad blocker: hide ad containers (network blocking happens in the background) ----------
  function requestAdCss() {
    if (!settings.enabled || !settings.adblock) { adStyle.textContent = ""; return; }
    chrome.runtime.sendMessage({ type: "wb-adcss" }).then((css) => { adStyle.textContent = css || ""; }).catch(() => {});
  }

  // ---------- load settings (after everything above is defined) ----------
  function applyAll() {
    rebuildMatcher();
    updateStyle();
    syncIncoming();
    requestAdCss();
    ytApply();
    scheduleUpdate();
  }
  function loadAll() {
    let gotSync = false, gotLocal = false;
    const done = () => { if (gotSync && gotLocal) applyAll(); };
    chrome.storage.sync.get(DEFAULTS, (s) => {
      settings = { ...settings, ...s };
      gotSync = true;
      done();
    });
    chrome.storage.local.get({ words: null }, (l) => {
      if (Array.isArray(l.words)) { words = l.words; gotLocal = true; done(); }
      else chrome.storage.sync.get({ words: [] }, (s) => { words = s.words || []; gotLocal = true; done(); });
    });
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") {
      for (const k in changes) settings[k] = changes[k].newValue;
      applyAll();
      if (changes.smartLevel || changes.smartCensor) refreshCensor(); // the slider moved: every word is judged again at the new level, at once
    } else if (area === "local") {
      if (changes.words) { words = changes.words.newValue || []; applyAll(); }
    }
  });
  loadAll();
})();
