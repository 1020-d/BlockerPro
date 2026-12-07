// Fast word matcher that stays quick even with tens of thousands of blocked words.
// Plain words go in a Set (checked token by token); phrases/punctuation use one small regex.
const WB_MATCH = (() => {
  const TOKEN = /[\p{L}\p{N}_]+/gu;
  const SIMPLE = /^[\p{L}\p{N}_]+$/u;
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function build(words, partial) {
    const set = new Set(), phrases = [];
    let maxLen = 0, minLen = 1e9;
    for (const raw of words || []) {
      const w = String(raw).trim().toLowerCase();
      if (!w) continue;
      if (SIMPLE.test(w)) {
        set.add(w);
        if (w.length > maxLen) maxLen = w.length;
        if (w.length < minLen) minLen = w.length;
      } else phrases.push(w);
    }
    let phraseRe = null;
    if (phrases.length) {
      phrases.sort((a, b) => b.length - a.length);
      const body = phrases.map(escapeRe).join("|");
      phraseRe = new RegExp(partial ? body : `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`, "giu");
    }
    return { set, phraseRe, partial: !!partial, maxLen, minLen, empty: !set.size && !phraseRe };
  }

  function find(text, m) {
    if (!m || m.empty || !text) return [];
    const out = [];
    if (m.set.size) {
      for (const t of text.matchAll(TOKEN)) {
        const tok = t[0], base = t.index, low = tok.toLowerCase();
        if (!m.partial || low.length !== tok.length) {
          if (m.set.has(low)) out.push({ start: base, end: base + tok.length, word: tok });
          continue;
        }
        let i = 0; // "also match inside other words": longest blocked word starting at each position
        while (i < low.length) {
          let hit = 0;
          for (let L = Math.min(m.maxLen, low.length - i); L >= m.minLen; L--) {
            if (m.set.has(low.substr(i, L))) { hit = L; break; }
          }
          if (hit) { out.push({ start: base + i, end: base + i + hit, word: tok.substr(i, hit) }); i += hit; } else i++;
        }
      }
    }
    if (m.phraseRe) {
      for (const p of text.matchAll(m.phraseRe)) if (p[0].length) out.push({ start: p.index, end: p.index + p[0].length, word: p[0] });
    }
    out.sort((a, b) => a.start - b.start || b.end - a.end);
    const res = [];
    let last = -1;
    for (const o of out) if (o.start >= last) { res.push(o); last = o.end; }
    return res;
  }
  return { build, find };
})();
if (typeof module !== "undefined") module.exports = WB_MATCH;
