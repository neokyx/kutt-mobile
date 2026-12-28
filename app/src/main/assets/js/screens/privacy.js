import { h, iconButton } from "../dom.js";
import { language, t } from "../i18n.js";
import { policies } from "../privacy.js";
import { pop } from "../nav.js";

export function privacyScreen() {
  const policy = policies[language()];
  const block = item => (Array.isArray(item) ? h("ul", item.map(text => h("li", text))) : h("p", item));
  const el = h("section.screen",
    h("header.top", iconButton("back", t("back"), () => pop()), h("h1", t("privacy"))),
    h("div.scroll.page.policy",
      h("section", h("h2", policy.title), h("p.quiet", policy.date), h("p", policy.summary)),
      policy.sections.map(([title, ...content]) => h("section", h("h3", title), content.map(block)))));
  return { el };
}
