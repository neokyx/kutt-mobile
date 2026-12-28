import { h } from "./dom.js";
import { language, number, plural, t } from "./i18n.js";

const HOUR = 3600000;
const DAY = 24 * HOUR;

/** Libellé de la tranche i ; la dernière tranche est celle qui se termine maintenant. */
function label(period, i, count, long) {
  const age = count - 1 - i;
  const now = new Date();
  let date;
  let options;
  if (period === "lastDay") {
    date = new Date(now - age * HOUR);
    options = long ? { weekday: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" };
    date.setMinutes(0);
  } else if (period === "lastYear") {
    date = new Date(now.getFullYear(), now.getMonth() - age, 1);
    options = long ? { month: "long", year: "numeric" } : { month: "short" };
  } else {
    date = new Date(now - age * DAY);
    options = long ? { weekday: "short", day: "numeric", month: "long" }
      : period === "lastWeek" ? { weekday: "short" } : { day: "numeric", month: "short" };
  }
  return new Intl.DateTimeFormat(language(), options).format(date);
}

/** Plus petite graduation « ronde » au-dessus du maximum. */
function ceiling(max) {
  if (max <= 4) return 4;
  const power = Math.pow(10, Math.floor(Math.log10(max)));
  return [1, 2, 4, 5, 6, 8, 10].map(m => m * power).find(v => v >= max && Number.isInteger(v / 2));
}

/** Colonnes des visites. `readout(texte)` reçoit la valeur touchée, ou null au relâchement. */
export function visitsChart(period, views, readout) {
  const top = ceiling(Math.max(...views));
  const columns = views.map(value => {
    const bar = h("i");
    bar.style.height = (value / top) * 100 + "%";
    if (value) bar.style.minHeight = "2px";
    return h("span.column", bar);
  });
  const plot = h("div.plot", columns);
  const ticks = [top, top / 2, 0].map(v => h("span", number(v)));
  const n = views.length;
  const marks = period === "lastWeek" ? views.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  const axis = h("div.x-axis", marks.map(i => h("span", label(period, i, n, false))));
  axis.classList.toggle("dense", marks.length > 3);

  let active = -1;
  function point(e) {
    const box = plot.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - box.left) / box.width) * n)));
    if (i === active) return;
    if (active >= 0) columns[active].classList.remove("active");
    active = i;
    columns[i].classList.add("active");
    plot.classList.add("reading");
    readout({ value: views[i], when: label(period, i, n, true) });
  }
  function leave() {
    if (active >= 0) columns[active].classList.remove("active");
    active = -1;
    plot.classList.remove("reading");
    readout(null);
  }
  plot.addEventListener("pointerdown", e => { plot.setPointerCapture(e.pointerId); point(e); });
  plot.addEventListener("pointermove", point);
  plot.addEventListener("pointerup", e => e.pointerType !== "mouse" && leave());
  plot.addEventListener("pointercancel", leave);
  plot.addEventListener("pointerleave", leave);

  return h("div.chart", { role: "img", "aria-label": t("stats") + " " + t("since_" + period) },
    h("div.y-axis", ticks), h("div.plot-area", plot, axis));
}

export function visitsTable(period, views) {
  const rows = views.map((value, i) => h("tr", h("th", { scope: "row" }, label(period, i, views.length, true)), h("td", number(value))));
  return h("table.figures", h("thead", h("tr", h("th", t("when")), h("th", t("stats")))), h("tbody", rows.reverse()));
}

/** Répartition : une barre par valeur, la plus grande d'abord. */
export function breakdown(title, entries, name) {
  const rows = entries.filter(e => e.value > 0).sort((a, b) => b.value - a.value);
  if (!rows.length) return null;
  const total = rows.reduce((sum, e) => sum + e.value, 0);
  const max = rows[0].value;
  const items = rows.map(e => {
    const fill = h("i");
    fill.style.width = (e.value / max) * 100 + "%";
    const share = new Intl.NumberFormat(language(), { style: "percent", maximumFractionDigits: 0 }).format(e.value / total);
    return h("li", h("span.name", name(e.name)),
      h("span.value", { "aria-label": plural("visits", e.value) + ", " + share }, h("b", number(e.value)), h("small", share)),
      h("span.track", fill));
  });
  const list = h("ul", items.slice(0, 5));
  const more = items.length > 5 && h("button.text", {
    type: "button", onclick: () => { list.append(...items.slice(5)); more.remove(); },
  }, t("show_all", { n: items.length }));
  return h("section.breakdown", h("h3", title), list, more);
}
