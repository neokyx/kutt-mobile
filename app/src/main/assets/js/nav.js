import { call } from "./native.js";
import { closeAllSheets, closeTopSheet, sheetIsOpen } from "./dom.js";

// Pile d'écrans. Un écran est { el, back?(), canBack?(), shown?() }.

const stack = [];
const container = () => document.getElementById("app");
let isDark = () => false;
export const setDarkProbe = fn => { isDark = fn; };

export function refreshBars() {
  call("bars", { light: !isDark() }).catch(() => {});
}

// Android 13 et plus : le système doit savoir d'avance si l'app veut le geste Retour.
// Sinon il montre l'aperçu de l'écran d'accueil et ferme l'app lui-même.
let backWanted = null;
function announceBack() {
  const current = stack[stack.length - 1];
  const wanted = stack.length > 1 || sheetIsOpen() || !!(current && current.canBack && current.canBack());
  if (wanted === backWanted) return;
  backWanted = wanted;
  call("backWanted", { on: wanted }).catch(() => {});
}

export function watchBack() {
  const observer = new MutationObserver(announceBack);
  const what = { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden"] };
  observer.observe(container(), what);
  observer.observe(document.getElementById("sheets"), what);
  document.addEventListener("input", announceBack);
  announceBack();
}

export function reset(screen) {
  closeAllSheets();
  stack.length = 0;
  stack.push(screen);
  container().replaceChildren(screen.el);
  refreshBars();
  if (screen.shown) screen.shown();
}

export function push(screen) {
  const below = stack[stack.length - 1];
  if (below.el.contains(document.activeElement)) document.activeElement.blur();
  below.el.inert = true;
  stack.push(screen);
  screen.el.classList.add("entering");
  container().append(screen.el);
  screen.el.offsetHeight;
  screen.el.classList.remove("entering");
  refreshBars();
  if (screen.shown) screen.shown();
}

export function pop() {
  if (stack.length < 2) return false;
  const top = stack.pop();
  const below = stack[stack.length - 1];
  below.el.inert = false;
  top.el.classList.add("entering");
  setTimeout(() => top.el.remove(), 220);
  refreshBars();
  if (below.shown) below.shown();
  return true;
}

/** Bouton Retour d'Android. Renvoie false s'il faut quitter l'app. */
export function back() {
  if (closeTopSheet()) return true;
  const current = stack[stack.length - 1];
  if (current && current.back && current.back()) return true;
  return pop();
}

export const current = () => stack[stack.length - 1];
