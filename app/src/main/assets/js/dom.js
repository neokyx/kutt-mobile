import icons from "./icons.js";
import { t } from "./i18n.js";

/** h("button.primary", { onclick }, "Texte") — tout texte passe par textContent, jamais par du HTML. */
export function h(selector, props, ...children) {
  const [tag, ...classes] = selector.split(".");
  const el = document.createElement(tag || "div");
  if (classes.length) el.className = classes.join(" ");
  if (props && (props instanceof Node || typeof props !== "object" || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key in el && !key.startsWith("aria") && key !== "list") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else el.append(child);
  }
}

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = icons[name];
  return svg;
}

export function iconButton(name, label, onclick, extra = "") {
  return h("button.icon-button" + extra, { type: "button", "aria-label": label, onclick }, icon(name));
}

let fieldSeq = 0;
/** Champ avec libellé, aide et emplacement d'erreur. `control` est un input, select ou textarea. */
export function field(label, control, { hint, before } = {}) {
  const id = "f" + ++fieldSeq;
  control.id = id;
  const error = h("p.field-error", { id: id + "e", hidden: true });
  const help = hint && h("p.field-hint", { id: id + "h" }, hint);
  if (help) control.setAttribute("aria-describedby", id + "h");
  const el = h("div.field",
    h("label", { htmlFor: id }, label),
    h("div.control", before, control),
    error, help);
  el.setError = text => {
    error.textContent = text || "";
    error.hidden = !text;
    if (help) help.hidden = !!text;
    el.classList.toggle("invalid", !!text);
    control.setAttribute("aria-invalid", text ? "true" : "false");
    control.setAttribute("aria-describedby", text ? id + "e" : id + "h");
  };
  control.addEventListener("input", () => el.setError(""));
  return el;
}

/** Choix exclusif sous forme de boutons côte à côte. */
export function choice(options, value, onchange, label, extra = "") {
  const buttons = options.map(([key, text]) =>
    h("button", { type: "button", role: "radio", onclick: () => select(key, true) }, text));
  const el = h("div.choice" + extra, { role: "radiogroup", "aria-label": label }, buttons);
  function select(key, notify) {
    el.value = key;
    options.forEach(([k], i) => buttons[i].setAttribute("aria-checked", k === key ? "true" : "false"));
    if (notify) onchange(key);
  }
  select(value, false);
  el.select = key => select(key, false);
  return el;
}

export function toggle(text, checked, onchange) {
  return h("label.toggle", h("span", text),
    h("input", { type: "checkbox", role: "switch", checked, onchange: e => onchange && onchange(e.target.checked) }));
}

/** Bouton qui montre l'attente et ne peut pas être envoyé deux fois. */
export function busy(button, text) {
  const before = [...button.childNodes];
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.replaceChildren(text);
  return () => {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.replaceChildren(...before);
  };
}

let toastTimer;
export function toast(text) {
  const el = document.getElementById("toast");
  el.textContent = text;
  el.classList.add("shown");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("shown"), 3200);
}

// --- Panneaux ---------------------------------------------------------------

const openSheets = [];

export function sheet(title, content, { onclose } = {}) {
  const heading = h("h2", title);
  heading.id = "s" + ++fieldSeq;
  const panel = h("div.sheet", { role: "dialog", "aria-modal": "true", "aria-labelledby": heading.id, tabIndex: -1 },
    h("div.sheet-head", heading, iconButton("close", t("close"), () => close())),
    h("div.sheet-body", content));
  const layer = h("div.layer", { onclick: e => e.target === layer && close() }, panel);
  const previous = document.activeElement;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    openSheets.splice(openSheets.indexOf(close), 1);
    layer.classList.remove("shown");
    setTimeout(() => layer.remove(), 220);
    if (!openSheets.length) document.getElementById("app").inert = false;
    if (previous && previous.isConnected) previous.focus({ preventScroll: true });
    if (onclose) onclose();
  }

  if (previous && previous.blur) previous.blur();
  document.getElementById("sheets").append(layer);
  document.getElementById("app").inert = true;
  openSheets.push(close);
  layer.offsetHeight; // force le point de départ de la transition
  layer.classList.add("shown");
  panel.focus({ preventScroll: true });
  return close;
}

export const sheetIsOpen = () => openSheets.length > 0;

export function closeTopSheet() {
  const close = openSheets[openSheets.length - 1];
  if (!close) return false;
  close();
  return true;
}

export function closeAllSheets() {
  while (closeTopSheet());
}

/** Demande de confirmation ; `run` peut échouer, l'erreur s'affiche dans le panneau. */
export function confirm({ title, text, action, busyText, run, explain }) {
  const error = h("p.form-error", { hidden: true, role: "alert" });
  const button = h("button.danger", { type: "button" }, action);
  const close = sheet(title, [
    h("p.lead", text), error,
    h("div.sheet-actions", h("button.plain", { type: "button", onclick: () => close() }, t("cancel")), button),
  ]);
  button.addEventListener("click", async () => {
    const done = busy(button, busyText || action);
    try {
      await run();
      close();
    } catch (e) {
      error.textContent = explain(e).text;
      error.hidden = false;
      done();
    }
  });
}
