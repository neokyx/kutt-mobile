import { api } from "../native.js";
import { busy, confirm, field, h, iconButton, sheet, toast } from "../dom.js";
import { explain, t } from "../i18n.js";
import { bareUrl } from "../format.js";
import { shortHost, state } from "../state.js";
import { textInput } from "../linkform.js";
import { pop } from "../nav.js";

export function domainsScreen({ onsignedout }) {
  const list = h("div");
  const error = h("p.form-error", { hidden: true, role: "alert" });
  const el = h("section.screen",
    h("header.top", iconButton("back", t("back"), () => pop()), h("h1", t("domains"))),
    h("div.scroll.page", error, list,
      h("button.primary.wide", { type: "button", onclick: addSheet }, t("domain_add"))));

  function render() {
    if (!state.domains.length) {
      list.replaceChildren(h("div.message", h("h2", t("domains_empty_title")), h("p", t("domains_empty_text", { host: shortHost() }))));
      return;
    }
    list.replaceChildren(h("ul.rows", state.domains.map(d => h("li",
      h("div.row-text", h("b", d.address), h("span", t("domain_homepage_is", { url: bareUrl(d.homepage || shortHost()) })),
        d.banned && h("span.bad", t("banned"))),
      iconButton("trash", t("delete") + " " + d.address, () => remove(d), ".tint.red")))));
  }

  async function load() {
    try {
      state.domains = (await api("GET", "/users")).domains || [];
      error.hidden = true;
      render();
    } catch (e) {
      if (e.code === "unauthorized" || e.code === "signed_out") return onsignedout(explain(e).text);
      error.textContent = explain(e).text;
      error.hidden = false;
    }
  }

  function addSheet() {
    const address = textInput({ inputMode: "url", placeholder: "go.exemple.fr", maxLength: 64 });
    const homepage = textInput({ inputMode: "url", placeholder: "https://" });
    const fields = {
      address: field(t("domain_address"), address),
      homepage: field(t("domain_homepage"), homepage, { hint: t("domain_homepage_hint") }),
    };
    const failure = h("p.form-error", { hidden: true, role: "alert" });
    const submit = h("button.primary.wide", { type: "submit" }, t("domain_add"));
    const form = h("form.stack", { noValidate: true, onsubmit: async e => {
      e.preventDefault();
      failure.hidden = true;
      if (!address.value.trim()) return fields.address.setError(t("e_need_domain"));
      const done = busy(submit, t("domain_adding"));
      try {
        const body = { address: address.value.trim() };
        if (homepage.value.trim()) body.homepage = homepage.value.trim();
        const domain = await api("POST", "/domains", body);
        state.domains = [...state.domains.filter(d => d.id !== domain.id), domain];
        render();
        close();
        toast(t("domain_added"));
      } catch (err) {
        const { field: name, text } = explain(err);
        if (fields[name]) fields[name].setError(text);
        else { failure.textContent = text; failure.hidden = false; }
        done();
      }
    } }, fields.address, fields.homepage, failure, submit);
    const close = sheet(t("domain_add"), form);
  }

  function remove(domain) {
    confirm({
      title: t("delete_domain_title", { domain: domain.address }),
      text: t("delete_domain_text"),
      action: t("delete"),
      explain,
      run: async () => {
        await api("DELETE", `/domains/${encodeURIComponent(domain.id)}`);
        state.domains = state.domains.filter(d => d.id !== domain.id);
        render();
        toast(t("domain_deleted"));
      },
    });
  }

  render();
  load();
  return { el };
}
