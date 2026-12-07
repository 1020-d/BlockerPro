const WB_FONTS = (() => {
  // bundled: shipped inside the extension. Others use fonts installed on the PC.
  const CATALOG = [
    { key: "arial", label: "Arial", family: "Arial", stack: "Arial, Helvetica, sans-serif" },
    { key: "comic", label: "Comic Sans", family: "Comic Sans MS", stack: "'Comic Sans MS', 'Comic Sans', cursive" },
    { key: "couriernew", label: "Courier New", family: "Courier New", stack: "'Courier New', Courier, monospace" },
    { key: "georgia", label: "Georgia", family: "Georgia", stack: "Georgia, 'Times New Roman', serif" },
    { key: "graph35", label: "Graph 35+ pix", family: "Graph 35+ pix", stack: "'Graph 35+ pix', 'Graph 35 pix', system-ui, sans-serif" },
    { key: "inter", label: "Inter", family: "Inter", bundled: true, stack: "'Inter', 'Segoe UI', system-ui, sans-serif" },
    { key: "luckiest", label: "Luckiest Guy", family: "Luckiest Guy", bundled: true, stack: "'Luckiest Guy', system-ui, sans-serif" },
    { key: "mcseven", label: "Minecraft Seven", family: "Minecraft Seven", stack: "'Minecraft Seven', system-ui, sans-serif" },
    { key: "mcten", label: "Minecraft Ten", family: "Minecraft Ten", stack: "'Minecraft Ten', system-ui, sans-serif" },
    { key: "monocraft", label: "Monocraft", family: "Monocraft", bundled: true, stack: "'Monocraft', 'Minecraft Ten', monospace" },
    { key: "mono", label: "Monospace", family: "monospace", always: true, stack: "'Cascadia Code', Consolas, 'Courier New', monospace" },
    { key: "opensanscond", label: "Open Sans Condensed", family: "Open Sans Condensed", bundled: true, stack: "'Open Sans Condensed', 'Arial Narrow', sans-serif" },
    { key: "pixelify", label: "Pixelify Sans", family: "Pixelify Sans", bundled: true, stack: "'Pixelify Sans', system-ui, sans-serif" },
    { key: "pixelpurl", label: "PixelPurl", family: "PixelPurl", stack: "'PixelPurl', system-ui, sans-serif" },
    { key: "sansita", label: "Sansita", family: "Sansita", bundled: true, stack: "'Sansita', system-ui, sans-serif" },
    { key: "segoe", label: "Segoe UI", family: "Segoe UI", stack: "'Segoe UI', system-ui, sans-serif" },
    { key: "system", label: "System default", family: "system-ui", always: true, stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
    { key: "trebuchet", label: "Trebuchet MS", family: "Trebuchet MS", stack: "'Trebuchet MS', Tahoma, sans-serif" },
    { key: "verdana", label: "Verdana", family: "Verdana", stack: "Verdana, Geneva, sans-serif" },
    { key: "versa", label: "Versa", family: "Versa", stack: "'Versa', system-ui, sans-serif" },
    { key: "viner", label: "Viner Hand ITC", family: "Viner Hand ITC", stack: "'Viner Hand ITC', 'Segoe Script', cursive" },
  ].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));

  const byKey = Object.fromEntries(CATALOG.map((f) => [f.key, f]));

  // key is either a catalog key ("verdana") or "font:<Family Name>" for loaded / local fonts
  function stack(key) {
    if (byKey[key]) return byKey[key].stack;
    if (typeof key === "string" && key.startsWith("font:")) {
      return `"${key.slice(5).replace(/["\\]/g, "")}", system-ui, sans-serif`;
    }
    return byKey.inter.stack;
  }
  return { CATALOG, byKey, stack };
})();

// Turns a keyboard event into a shortcut string like "Alt+Shift+Z" (null for a bare modifier key).
function wbCombo(e) {
  const mods = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Meta");
  let k = e.key;
  if (["Control", "Alt", "Shift", "Meta", "AltGraph", "OS"].includes(k)) return null;
  if (k === " ") k = "Space";
  else if (e.code && e.code.startsWith("Key")) k = e.code.slice(3);
  else if (e.code && e.code.startsWith("Digit")) k = e.code.slice(5);
  else if (k.length === 1) k = k.toUpperCase();
  return [...mods, k].join("+");
}
