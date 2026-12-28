import { env, openUrl } from "../native.js";
import { choice, confirm, h, iconButton, toggle } from "../dom.js";
import { explain, t } from "../i18n.js";
import { prefs, setPref, state } from "../state.js";
import { pop } from "../nav.js";

export function settingsScreen({ ontheme, onlanguage, onlogout, onprivacy }) {
  const { session } = state;
  const el = h("section.screen",
    h("header.top", iconButton("back", t("back"), () => pop()), h("h1", t("settings"))),
    h("div.scroll.page.cards",
      h("section", h("h2", t("account")),
        h("dl",
          h("div", h("dt", t("server")), h("dd", session.baseUrl)),
          h("div", h("dt", t("connect_email")), h("dd", session.email || ""))),
        h("button.outline", { type: "button", onclick: () => confirm({
          title: t("logout_title"), text: t("logout_text"), action: t("logout"), explain, run: onlogout,
        }) }, t("logout"))),
      h("section", h("h2", t("appearance")),
        choice([["auto", t("auto")], ["light", t("light")], ["dark", t("dark")]], prefs.theme,
          value => { setPref("theme", value); ontheme(); }, t("appearance"))),
      h("section", h("h2", t("language")),
        choice([["auto", t("auto")], ["fr", "Français"], ["en", "English"]], prefs.lang,
          value => { setPref("lang", value); onlanguage(); }, t("language"))),
      h("section", toggle(t("autocopy"), prefs.autocopy, on => setPref("autocopy", on))),
      h("section", h("h2", t("about")),
        h("p.quiet", t("about_text", { version: env.version })),
        h("div.text-links",
          h("button.text", { type: "button", onclick: onprivacy }, t("privacy_link")),
          h("button.text", { type: "button", onclick: () => openUrl("https://github.com/thedevs-network/kutt").catch(() => {}) }, t("about_source"))))));
  return { el };
}
