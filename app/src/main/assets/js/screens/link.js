import { api, copy, haptic, openUrl, share } from "../native.js";
import { busy, choice, confirm, field, h, icon, iconButton, sheet, toast, toggle } from "../dom.js";
import { explain, number, plural, t } from "../i18n.js";
import { bareUrl, countryName, fullDate, parseDate, relative, splitShort } from "../format.js";
import { breakdown, visitsChart, visitsTable } from "../chart.js";
import { expiryField, textInput } from "../linkform.js";
import { qrSheet } from "../qr.js";
import { pop } from "../nav.js";

const PERIODS = ["lastDay", "lastWeek", "lastMonth", "lastYear"];
const NAMES = {
  chrome: "Chrome", edge: "Edge", firefox: "Firefox", ie: "Internet Explorer", opera: "Opera", safari: "Safari",
  android: "Android", ios: "iOS", linux: "Linux", macos: "macOS", windows: "Windows",
};
const appName = key => NAMES[key] || t("other");
const referrerName = key => (key === "direct" ? t("direct") : key.replace(/\[dot\]/g, "."));

export function linkScreen({ link, onupdated, ondeleted, onsignedout }) {
  let period = "lastWeek";
  let stats = null;
  let asTable = false;

  const head = h("div.link-head");
  const statsBox = h("div.stats");
  const details = h("section.details");
  const scroll = h("div.scroll", head, statsBox, details);
  const el = h("section.screen.link-screen",
    h("header.top", iconButton("back", t("back"), () => pop()), h("div.spacer"),
      iconButton("edit", t("edit"), () => editSheet(), ".tint.amber"),
      iconButton("trash", t("delete"), () => remove(), ".tint.red")),
    scroll);

  function renderHead() {
    const { host, slug, bare } = splitShort(link);
    const copyButton = h("button.primary", { type: "button", onclick: async () => {
      await copy(link.link).catch(() => {});
      haptic();
      copyButton.replaceChildren(icon("check"), t("copied"));
      setTimeout(() => copyButton.replaceChildren(icon("copy"), t("copy")), 1600);
    } }, icon("copy"), t("copy"));
    const title = h("h1.short", h("span.host", host + "/"), h("span.slug", slug));
    title.querySelector(".slug").classList.toggle("long", bare.length > 26 || slug.length > 14);
    head.replaceChildren(title,
      h("p.long-target", bareUrl(link.target)),
      h("div.head-actions", copyButton,
        iconButton("share", t("share"), () => share(link.link), ".tint.sky"),
        iconButton("qr", t("qr"), () => qrSheet(link), ".tint"),
        iconButton("open", t("open"), () => openUrl(link.link).catch(e => toast(explain(e).text)), ".tint.violet")));
  }

  function renderDetails() {
    const created = parseDate(link.created_at);
    const updated = parseDate(link.updated_at);
    const expires = parseDate(link.expire_in);
    const item = (name, ...value) => h("div", h("dt", name), h("dd", value));
    details.replaceChildren(h("h2", t("details")), h("dl",
      item(t("target"), h("button.text.wrap", { type: "button", onclick: () => openUrl(link.target).catch(e => toast(explain(e).text)) }, link.target)),
      link.description && item(t("description"), link.description),
      link.password && item(t("password"), t("protected")),
      expires && item(t("expiry"), fullDate(expires)),
      link.banned && item(t("banned"), icon("warning")),
      created && item(t("created"), fullDate(created)),
      updated && created && updated - created > 60000 && item(t("updated"), fullDate(updated))));
  }

  function renderStats() {
    if (!stats) return;
    const data = stats[period];
    const big = h("b");
    const small = h("span");
    const rest = () => { big.textContent = number(data.total); small.textContent = plural("visit_word", data.total) + " " + t("since_" + period); };
    const readout = point => {
      if (!point) return rest();
      big.textContent = number(point.value);
      small.textContent = plural("visit_word", point.value) + ", " + point.when;
    };
    rest();
    const tabs = choice(PERIODS.map(p => [p, t("period_" + p)]), period, p => { period = p; renderStats(); }, t("stats"));
    statsBox.replaceChildren(h("h2", t("stats")), tabs);
    if (!data.total) {
      statsBox.append(h("p.quiet", t("no_visits", { since: t("since_" + period) })));
      return;
    }
    statsBox.append(
      h("p.readout", big, small),
      asTable ? visitsTable(period, data.views) : visitsChart(period, data.views, readout),
      h("button.text", { type: "button", onclick: () => { asTable = !asTable; renderStats(); } }, t(asTable ? "as_chart" : "as_table")),
      ...[
        breakdown(t("referrers"), data.stats.referrer, referrerName),
        breakdown(t("countries"), data.stats.country, countryName),
        breakdown(t("browsers"), data.stats.browser, appName),
        breakdown(t("systems"), data.stats.os, appName),
      ].filter(Boolean));
  }

  async function loadStats() {
    statsBox.replaceChildren(h("h2", t("stats")), h("div.loading", h("span.spinner")));
    try {
      stats = await api("GET", `/links/${encodeURIComponent(link.id)}/stats`);
      if (stats.visit_count !== link.visit_count) {
        link = { ...link, visit_count: stats.visit_count };
        onupdated(link);
      }
      // On ouvre sur la plus courte période qui a quelque chose à montrer.
      period = ["lastWeek", "lastMonth", "lastYear"].find(p => stats[p].total) || "lastWeek";
      renderStats();
    } catch (e) {
      if (e.code === "unauthorized" || e.code === "signed_out") return onsignedout(explain(e).text);
      statsBox.replaceChildren(h("h2", t("stats")), h("p.quiet", explain(e).text),
        h("button.text", { type: "button", onclick: loadStats }, t("retry")));
    }
  }

  function editSheet() {
    const { host } = splitShort(link);
    const expires = parseDate(link.expire_in);
    const target = h("textarea", { rows: 3, value: link.target, inputMode: "url", autocapitalize: "off", spellcheck: false, maxLength: 2040 });
    const slug = textInput({ value: link.address, maxLength: 64 });
    const description = h("textarea", { rows: 2, value: link.description || "", maxLength: 2040, placeholder: t("description_placeholder") });
    const password = textInput({ maxLength: 64, placeholder: link.password ? t("keep_password") : t("password_placeholder") });
    const removePassword = link.password && toggle(t("remove_password"), false, on => { password.disabled = on; });
    const fields = {
      target: field(t("target"), target),
      slug: field(t("slug"), slug, { before: h("span.prefix", host + "/") }),
      expiry: expiryField(expires ? t("expiry_keep") : t("expiry_never")),
      password: field(link.password ? t("new_password") : t("password"), password),
      description: field(t("description"), description),
    };
    const error = h("p.form-error", { hidden: true, role: "alert" });
    const submit = h("button.primary.wide", { type: "submit" }, t("save"));
    const form = h("form.stack", { noValidate: true, onsubmit: save },
      fields.target, fields.slug, fields.expiry, fields.password, removePassword, fields.description, error, submit);
    const close = sheet(t("edit_title"), form);

    async function save(e) {
      e.preventDefault();
      error.hidden = true;
      const body = {};
      const newTarget = target.value.trim();
      const newSlug = slug.value.trim();
      const newDescription = description.value.trim();
      const expiry = fields.expiry.value();
      if (!newTarget) return fields.target.setError(t("e_need_url"));
      if (expiry === null) return fields.expiry.setError(t("e_need_expiry"));
      if (link.description && !newDescription) return fields.description.setError(t("description_keep"));
      if (newTarget !== link.target) body.target = newTarget;
      if (newSlug && newSlug !== link.address) body.address = newSlug;
      if (newDescription && newDescription !== link.description) body.description = newDescription;
      if (expiry) body.expire_in = expiry;
      const removing = removePassword && removePassword.querySelector("input").checked;
      if (password.value && !removing) body.password = password.value;
      if (!Object.keys(body).length && !removing) {
        error.textContent = t("e_nothing_changed");
        error.hidden = false;
        return;
      }
      // Kutt retire le mot de passe quand le champ manque ; des puces signifient « garder ».
      if (link.password && !removing && !password.value) body.password = "••••••••";

      const done = busy(submit, t("saving"));
      try {
        link = { ...link, ...await api("PATCH", `/links/${encodeURIComponent(link.id)}`, body) };
        onupdated(link);
        renderHead();
        renderDetails();
        close();
        toast(t("saved"));
      } catch (err) {
        const { field: name, text } = explain(err);
        if (name && fields[name]) {
          fields[name].setError(text);
          fields[name].scrollIntoView({ block: "center" });
        } else {
          error.textContent = text;
          error.hidden = false;
        }
        done();
      }
    }
  }

  function remove() {
    confirm({
      title: t("delete_link_title", { link: splitShort(link).bare }),
      text: t("delete_link_text"),
      action: t("delete"),
      explain,
      run: async () => {
        await api("DELETE", `/links/${encodeURIComponent(link.id)}`);
        ondeleted(link);
        toast(t("deleted"));
      },
    });
  }

  renderHead();
  renderDetails();
  loadStats();
  return { el };
}
