import { api, copy, haptic, openUrl, paste, share } from "./native.js";
import { busy, h, icon, iconButton, toast } from "./dom.js";
import { explain, number, t } from "./i18n.js";
import { findUrl, splitShort } from "./format.js";
import { createOptions } from "./linkform.js";
import { prefs } from "./state.js";
import { qrSheet } from "./qr.js";

const lengthNote = (short, long) =>
  long > short ? t("chars_saved", { short: number(short), long: number(long) }) : t("chars_plain", { short: number(short) });

/** Raccourcisseur en haut de l'écran : on y colle une adresse, elle en ressort raccourcie. */
export function createDock({ oncreated }) {
  const input = h("textarea", {
    rows: 1, placeholder: t("long_url_placeholder"), "aria-label": t("long_url"), inputMode: "url",
    enterKeyHint: "go", autocapitalize: "off", autocomplete: "off", spellcheck: false, maxLength: 2040,
  });
  const pasteButton = h("button.strip-button", { type: "button", onclick: pasteUrl }, icon("clipboard"), t("paste"));
  const clearButton = iconButton("close", t("clear"), () => { reset(); input.focus(); }, ".strip-clear");
  const strip = h("div.strip", input, pasteButton, clearButton);
  const error = h("p.dock-error", { hidden: true, role: "alert" });
  const optionsButton = h("button.dock-button", { type: "button", "aria-expanded": "false", onclick: toggleOptions },
    icon("options"), t("options"));
  const submit = h("button.primary", { type: "submit" }, icon("scissors"), t("shorten"));
  const optionsSlot = h("div.options-slot");
  const row = h("div.dock-row", optionsButton, submit);
  const form = h("form", { noValidate: true, onsubmit: e => { e.preventDefault(); send(); } }, strip, optionsSlot, error, row);
  const result = h("div.result", { hidden: true });
  const el = h("div.dock", h("div.dock-body", form, result));
  let options = null;

  function changed() {
    const single = input.value.replace(/\s*\n\s*/g, "");
    if (single !== input.value) input.value = single;
    el.classList.toggle("filled", input.value !== "");
    fitHeight();
    showError("");
  }
  input.addEventListener("input", changed);
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); form.requestSubmit(); }
  });

  function showError(text) {
    error.textContent = text;
    error.hidden = !text;
  }

  function toggleOptions() {
    const open = !el.classList.contains("open");
    if (open && !options) {
      options = createOptions();
      optionsSlot.append(options);
    }
    setOpen(open);
  }

  function setOpen(open) {
    el.classList.toggle("open", open);
    const screen = el.closest(".screen");
    if (screen) screen.classList.toggle("composing", open);
    optionsButton.setAttribute("aria-expanded", String(open));
    fitHeight();
  }

  /** Le champ grandit avec l'adresse, moins quand les options sont ouvertes. */
  function fitHeight() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, el.classList.contains("open") ? 76 : 172) + "px";
  }

  async function pasteUrl() {
    const text = await paste().catch(() => "");
    const url = findUrl(text);
    if (!url) return toast(t("paste_empty"));
    fill(url);
  }

  function fill(url) {
    showForm();
    input.value = url;
    changed();
  }

  function reset() {
    input.value = "";
    if (options) options.remove();
    options = null;
    setOpen(false);
    changed();
  }

  function showForm() {
    result.hidden = true;
    form.hidden = false;
  }

  async function send() {
    const target = input.value.trim();
    if (!target) return showError(t("e_need_url"));
    const extra = options ? options.value() : {};
    if (!extra) return;
    showError("");
    const done = busy(submit, t("shortening"));
    input.readOnly = true;
    try {
      const link = await api("POST", "/links", { target, ...extra });
      // Lors d'une réutilisation, Kutt ne précise pas le domaine.
      if (!link.domain && extra.domain) link.domain = extra.domain;
      await showResult(link, target.length);
      reset();
      oncreated(link);
    } catch (e) {
      const { field, text } = explain(e);
      if (field && field !== "target") {
        if (!el.classList.contains("open")) toggleOptions();
        const target = options.fields[field];
        if (target) {
          target.setError(text);
          target.scrollIntoView({ block: "center" });
          return;
        }
      }
      showError(text);
    } finally {
      input.readOnly = false;
      done();
    }
  }

  async function showResult(link, longLength) {
    const { host, slug, bare } = splitShort(link);
    let copied = false;
    if (prefs.autocopy) copied = await copy(link.link).then(() => true, () => false);
    haptic();
    const copyButton = h("button.primary", { type: "button", onclick: () => copy(link.link).then(() => mark()) }, icon("copy"), t("copy"));
    const mark = () => copyButton.replaceChildren(icon("check"), t("copied"));
    if (copied) mark();
    if (document.activeElement) document.activeElement.blur();
    result.replaceChildren(
      h("p.short", { onclick: () => openUrl(link.link) }, h("span.host", host + "/"), h("span.slug", slug)),
      h("p.note", { role: "status" }, lengthNote(link.link.length, longLength)),
      h("div.dock-row",
        copyButton,
        iconButton("share", t("share"), () => share(link.link), ".tint.sky"),
        iconButton("qr", t("qr"), () => qrSheet(link), ".tint"),
        iconButton("plus", t("new_link"), () => { showForm(); input.focus(); }, ".tint.violet.push")));
    result.querySelector(".slug").classList.toggle("long", bare.length > 26 || slug.length > 14);
    form.hidden = true;
    result.hidden = false;
  }

  el.fill = fill;
  el.focusInput = () => { showForm(); input.focus(); };
  el.back = () => {
    if (!result.hidden) { showForm(); return true; }
    if (el.classList.contains("open")) { toggleOptions(); return true; }
    if (input.value) { reset(); return true; }
    return false;
  };
  /** Vrai si le bouton Retour a quelque chose à fermer ici. */
  el.canBack = () => !result.hidden || el.classList.contains("open") || input.value !== "";
  return el;
}
