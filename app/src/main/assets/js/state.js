// Préférences, session et dernière liste connue.

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* espace plein : sans gravité */ }
};

export const prefs = Object.assign({ theme: "auto", lang: "auto", autocopy: true }, read("prefs", {}));
export function setPref(key, value) {
  prefs[key] = value;
  write("prefs", prefs);
}

export const state = {
  session: { connected: false, baseUrl: null, email: null },
  domains: [],
  shortHost: "",
};

const cacheId = () => state.session.baseUrl + " " + state.session.email;
export function cachedLinks() {
  const cache = read("links", null);
  return cache && cache.id === cacheId() ? cache : null;
}
export function cacheLinks(links, total) {
  write("links", { id: cacheId(), links: links.slice(0, 30), total });
}
export const clearCache = () => localStorage.removeItem("links");

/** Domaine des liens courts : celui du serveur, sauf si un lien connu montre qu'il en utilise un autre. */
export const shortHost = () => state.shortHost || (state.session.baseUrl || "").replace(/^https?:\/\//, "");
