import { language, t } from "./i18n.js";

/** SQLite renvoie « 2026-01-31 12:00:00 » en UTC, les autres bases une date ISO. */
export function parseDate(value) {
  if (!value) return null;
  const text = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.test(value) ? value.replace(" ", "T") + "Z" : value;
  const date = new Date(text);
  return isNaN(date) ? null : date;
}

// [unité, durée en secondes, seuil à partir duquel on l'emploie]
const STEPS = [
  ["year", 31536000], ["month", 2592000, 45 * 86400], ["day", 86400], ["hour", 3600], ["minute", 60],
];

export function relative(date, now = Date.now()) {
  const seconds = Math.round((date - now) / 1000);
  const [unit, size] = STEPS.find(([, length, from = length]) => Math.abs(seconds) >= from) || ["second", Infinity]; // « maintenant »
  return new Intl.RelativeTimeFormat(language(), { numeric: "auto" }).format(Math.round(seconds / size), unit);
}

export const fullDate = date =>
  new Intl.DateTimeFormat(language(), { dateStyle: "medium", timeStyle: "short" }).format(date);

/** « https://www.exemple.com/page/ » devient « exemple.com/page » : le début utile d'abord. */
export function bareUrl(url) {
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

export function splitShort(link) {
  const bare = link.link.replace(/^https?:\/\//i, "");
  const cut = bare.lastIndexOf("/");
  return { host: bare.slice(0, cut), slug: bare.slice(cut + 1), bare };
}

/** Retrouve l'adresse dans un texte partagé (« Regarde ça https://… ! »). */
export function findUrl(text) {
  const explicit = text.match(/https?:\/\/[^\s<>"«»“”]+/i);
  if (explicit) {
    let url = explicit[0].replace(/[.,;:!?'’…]+$/, "");
    while (/[)\]]$/.test(url)) {
      const [open, close] = url.endsWith(")") ? ["(", ")"] : ["[", "]"];
      if (url.split(open).length >= url.split(close).length) break;
      url = url.slice(0, -1).replace(/[.,;:!?'’…]+$/, "");
    }
    return url;
  }
  const bare = text.trim().match(/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i);
  return bare ? bare[0] : null;
}

let regions;
let regionsLang;
export function countryName(code) {
  if (!code || code === "unknown" || !/^[a-z]{2}$/i.test(code)) return t("unknown");
  try {
    if (regionsLang !== language()) {
      regions = new Intl.DisplayNames(language(), { type: "region" });
      regionsLang = language();
    }
    return regions.of(code.toUpperCase());
  } catch (e) {
    return code.toUpperCase();
  }
}
