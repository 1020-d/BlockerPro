// BlockerPro: YouTube ad data filter. Runs in the page's own world on youtube.com (see manifest "world": "MAIN").
// It only removes the ad entries (adPlacements, playerAds, adSlots...) from YouTube's player data, and only while the
// ad blocker is on. Everything else in the data is passed through unchanged. The content script switches it on/off.
(() => {
  if (window.__wbYtAds) return;
  window.__wbYtAds = true;
  const flag = () => {
    try { if (document.documentElement && document.documentElement.dataset.wbYtAdblock) return document.documentElement.dataset.wbYtAdblock === "1"; } catch (e) { /* ignore */ }
    try { return localStorage.getItem("wb-yt-adblock") === "1"; } catch (e) { return false; }
  };
  const AD_KEYS = ["adPlacements", "playerAds", "adSlots", "adBreakHeartbeatParams"];
  const prune = (o) => {
    if (!o || typeof o !== "object") return o;
    for (const k of AD_KEYS) if (k in o) o[k] = Array.isArray(o[k]) ? [] : undefined;
    if (o.playerResponse && typeof o.playerResponse === "object") prune(o.playerResponse);
    if (o.response && typeof o.response === "object" && o.response.adSlots) o.response.adSlots = [];
    if (Array.isArray(o)) for (const it of o) if (it && typeof it === "object" && it.playerResponse) prune(it.playerResponse);
    return o;
  };
  const hasAds = (t) => typeof t === "string" && (t.includes('"adPlacements"') || t.includes('"playerAds"') || t.includes('"adSlots"'));

  // 1. the player data that is embedded in the page when it loads
  try {
    let v;
    Object.defineProperty(window, "ytInitialPlayerResponse", {
      configurable: true,
      get: () => v,
      set: (x) => { v = flag() ? prune(x) : x; },
    });
  } catch (e) { /* already defined: leave it alone */ }

  // 2. player data fetched while browsing (next video, autoplay...)
  const nativeFetch = window.fetch;
  window.fetch = function (...args) {
    const p = nativeFetch.apply(this, args);
    try {
      const u = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
      if (!flag() || !/\/youtubei\/v1\/(player|next|get_watch)/.test(u)) return p;
      return p.then(async (res) => {
        try {
          const text = await res.clone().text();
          if (!hasAds(text)) return res;
          const out = new Response(JSON.stringify(prune(JSON.parse(text))), { status: res.status, statusText: res.statusText, headers: res.headers });
          return out;
        } catch (e) { return res; } // anything odd: hand YouTube its own, untouched answer
      });
    } catch (e) { return p; }
  };

  // 3. JSON that YouTube parses itself
  const nativeParse = JSON.parse;
  JSON.parse = function (text, reviver) {
    const r = nativeParse.call(this, text, reviver);
    try { if (flag() && r && typeof r === "object" && hasAds(typeof text === "string" && text.length > 2000 ? text.slice(0, 200000) : text)) prune(r); } catch (e) { /* ignore */ }
    return r;
  };
})();
