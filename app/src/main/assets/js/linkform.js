import { choice, field, h, toggle } from "./dom.js";
import { shortHost, state } from "./state.js";
import { t } from "./i18n.js";

/** Choix de la durée. value() renvoie une durée comprise par Kutt, "" pour aucune, ou null si elle est incomplète. */
export function expiryField(keepLabel) {
  const amount = h("input", { type: "text", inputMode: "numeric", value: "2", maxLength: 4, "aria-label": t("expiry_amount") });
  const unit = h("select", { "aria-label": t("expiry_unit") },
    ["minutes", "hours", "days"].map(u => h("option", { value: u }, t("unit_" + u))));
  unit.value = "days";
  const custom = h("div.expiry-custom", { hidden: true }, amount, unit);
  const chips = choice([
    ["", keepLabel || t("expiry_never")], ["1 hour", t("d1h")], ["1 day", t("d1d")],
    ["7 days", t("d7d")], ["30 days", t("d30d")], ["custom", t("expiry_custom")],
  ], "", key => { custom.hidden = key !== "custom"; el.setError(""); if (key === "custom") amount.focus(); }, t("expiry"), ".wrap");
  const error = h("p.field-error", { hidden: true });
  const el = h("div.field", h("span.label", t("expiry")), chips, custom, error);
  el.setError = text => { error.textContent = text || ""; error.hidden = !text; };
  el.value = () => {
    if (chips.value !== "custom") return chips.value;
    const n = parseInt(amount.value, 10);
    return n > 0 ? n + " " + unit.value : null;
  };
  return el;
}

export function domainSelect() {
  const select = h("select", h("option", { value: "" }, shortHost()),
    state.domains.filter(d => !d.banned).map(d => h("option", { value: d.address }, d.address)));
  return select;
}

export const textInput = (props = {}) => h("input", {
  type: "text", autocapitalize: "off", autocomplete: "off", spellcheck: false, ...props,
});

/** Options de création, avec value() pour le corps de la requête. */
export function createOptions() {
  const prefix = h("span.prefix", shortHost() + "/");
  const slug = textInput({ placeholder: t("slug_placeholder"), maxLength: 64 });
  const domain = domainSelect();
  const password = textInput({ placeholder: t("password_placeholder"), maxLength: 64 });
  const description = h("input", { type: "text", placeholder: t("description_placeholder"), maxLength: 2040 });
  const reuse = toggle(t("reuse"), false);
  domain.addEventListener("change", () => { prefix.textContent = (domain.value || shortHost()) + "/"; });

  const fields = {
    slug: field(t("slug"), slug, { before: prefix }),
    domain: state.domains.length ? field(t("domain"), domain) : null,
    expiry: expiryField(),
    password: field(t("password"), password),
    description: field(t("description"), description),
  };
  const el = h("div.options", Object.values(fields), reuse);
  el.fields = fields;
  el.value = () => {
    const body = {};
    if (slug.value.trim()) body.customurl = slug.value.trim();
    if (domain.value) body.domain = domain.value;
    if (password.value) body.password = password.value;
    if (description.value.trim()) body.description = description.value.trim();
    if (reuse.querySelector("input").checked) body.reuse = true;
    const expiry = fields.expiry.value();
    if (expiry === null) {
      fields.expiry.setError(t("e_need_expiry"));
      return null;
    }
    if (expiry) body.expire_in = expiry;
    return body;
  };
  return el;
}
