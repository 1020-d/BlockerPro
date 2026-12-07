// BlockerPro "Aw, Snap!" lock screen. There is deliberately NO visible input box on this page.
// Type your PIN or password anywhere on the page: a PIN of known length unlocks as soon as the last digit
// is typed, a password (or a PIN of unknown length) unlocks when you press Enter.
// Typing goes into an invisible, always-focused field, so every character the keyboard can produce works
// (Shift, Caps Lock, AltGr / dead keys such as @ # € on international layouts, input methods, paste).
const q = new URLSearchParams(location.search);
const entry = q.get("e") || "", url = q.get("u") || "";
let host = url;
try { const u = new URL(url); host = u.protocol.startsWith("http") ? u.hostname : url; } catch (e) { /* keep raw */ }

document.title = host; // like a crashed tab, the title stays the address of the page
document.getElementById("reload").onclick = () => location.reload();
document.getElementById("learn").onclick = (e) => e.preventDefault(); // nothing to open

const cap = document.getElementById("cap");
let timer = 0, busy = false;
let info = { hasCred: false };
const infoReady = chrome.runtime.sendMessage({ type: "wb-lockinfo" }).then((r) => { if (r) info = r; }).catch(() => {});

const focusCap = () => { try { cap.focus({ preventScroll: true }); } catch (e) { /* ignore */ } };
focusCap();
cap.addEventListener("blur", () => setTimeout(focusCap, 0));
window.addEventListener("focus", focusCap);
document.addEventListener("pointerdown", () => setTimeout(focusCap, 0), true);
document.addEventListener("visibilitychange", () => { if (!document.hidden) focusCap(); });

async function tryUnlock() {
  if (busy) return;
  const text = cap.value;
  cap.value = "";
  clearTimeout(timer);
  if (!text) return;
  busy = true;
  try {
    // right credential: this site opens (the background also reloads this tab onto the real page)
    await chrome.runtime.sendMessage({ type: "wb-unblock", entry, url, text });
  } catch (e) { /* wrong or unreachable: stay silent, like a crashed tab */ }
  busy = false;
  focusCap();
}

cap.addEventListener("input", async () => {
  clearTimeout(timer);
  timer = setTimeout(() => { cap.value = ""; }, 15000); // typed text never lingers
  await infoReady;
  if (info.lockType === "pin" && info.pinLen > 0 && cap.value.length >= info.pinLen) tryUnlock();
});
cap.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); tryUnlock(); }
  else if (e.key === "Escape") { cap.value = ""; }
});
