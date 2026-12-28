// Génère assets/js/icons.js à partir de lucide-static (licence ISC).
// Usage : node tools/make-icons.mjs <dossier lucide-static/icons>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const names = {
  back: "arrow-left", check: "check", clipboard: "clipboard-paste", clock: "clock", close: "x", copy: "copy",
  edit: "pencil", globe: "globe", lock: "lock", open: "external-link", options: "sliders-horizontal", plus: "plus",
  qr: "qr-code", refresh: "refresh-cw", scissors: "scissors", search: "search", settings: "settings",
  share: "share-2", trash: "trash-2", warning: "triangle-alert",
};
const out = Object.entries(names).map(([key, file]) => {
  const svg = readFileSync(join(process.argv[2], file + ".svg"), "utf8");
  const body = svg.replace(/<!--[\s\S]*?-->/g, "").replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  return `  ${key}: ${JSON.stringify(body.replace(/\s*\n\s*/g, "").trim())},`;
});
writeFileSync(new URL("../app/src/main/assets/js/icons.js", import.meta.url),
  "// Icônes Lucide (https://lucide.dev), licence ISC. Fichier généré par tools/make-icons.mjs.\nexport default {\n" + out.join("\n") + "\n};\n");
