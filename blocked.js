const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const entry = q.get("e") || "", url = q.get("u") || "";

WB.hydrateIcons();
WB.initTheme();

let label = url;
try { const u = new URL(url); if (u.protocol.startsWith("http")) label = u.hostname; } catch (e) { /* keep the raw address */ }
$("target").textContent = label;

(async () => {
  const cfg = await WB.getPinCfg();
  if (!WB.hasCredential(cfg)) { // nothing to unlock with: just explain
    $("lockPrompt").textContent = "This page is blocked. Remove it from the blocked pages in settings to open it.";
    $("openSettings").classList.remove("hidden");
    $("openSettings").onclick = () => chrome.runtime.openOptionsPage();
    return;
  }
  const noun = cfg.lockType === "pin" ? "PIN" : "password";
  $("lockPrompt").textContent = `Enter your ${noun} to unlock BlockerPro and open this page`;
  const widget = WB.buildLockInput(cfg, async (text) => {
    const r = await chrome.runtime.sendMessage({ type: "wb-unblock", entry, url, text });
    if (r && r.ok) return true;
    $("err").textContent = "Wrong " + noun;
    return false;
  });
  $("lockInput").append(widget.el);
  widget.focus();
})();
WB.initLockShortcut();
