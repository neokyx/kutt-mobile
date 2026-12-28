import qrcode from "./qrcode.js";
import { call } from "./native.js";
import { h, icon, sheet, toast } from "./dom.js";
import { explain, t } from "./i18n.js";
import { splitShort } from "./format.js";

function draw(text, cell) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const margin = 4; // zone blanche exigée par la norme
  const canvas = h("canvas");
  canvas.width = canvas.height = (n + margin * 2) * cell;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (qr.isDark(y, x)) ctx.fillRect((x + margin) * cell, (y + margin) * cell, cell, cell);
    }
  }
  return canvas;
}

export function qrSheet(link) {
  const { bare, slug } = splitShort(link);
  const canvas = draw(link.link, 24);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", t("qr") + " " + bare);
  sheet(t("qr"), h("div.qr", canvas, h("p.qr-link", bare),
    h("button.primary.wide", {
      type: "button",
      onclick: () => call("shareImage", {
        png: canvas.toDataURL("image/png").split(",")[1], name: slug, text: link.link,
      }).catch(e => toast(explain(e).text)),
    }, icon("share"), t("qr_share"))));
}
