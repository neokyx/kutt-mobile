import { api, copy, haptic } from "../native.js";
import { h, icon, iconButton, toast } from "../dom.js";
import { explain, plural, t } from "../i18n.js";
import { bareUrl, parseDate, relative, splitShort } from "../format.js";
import { cachedLinks, cacheLinks, shortHost, state } from "../state.js";
import { createDock } from "../dock.js";
import { qrSheet } from "../qr.js";

const PAGE = 30;

export function homeScreen({ onopen, ondomains, onsettings, onsignedout }) {
  let links = [];
  let total = 0;
  let query = "";
  let run = 0; // seule la dernière recherche lancée compte
  let loading = false;
  let complete = false;

  const count = h("span.count");
  const searchInput = h("input", {
    type: "search", placeholder: t("search_placeholder"), "aria-label": t("search"), enterKeyHint: "search",
    autocapitalize: "off", autocomplete: "off", spellcheck: false,
  });
  const titleRow = h("div.title-row", h("h1", "Kutt Mobile"), h("div.spacer"),
    iconButton("search", t("search"), openSearch),
    iconButton("globe", t("domains"), ondomains),
    iconButton("settings", t("settings"), onsettings));
  const searchRow = h("div.search-row", { hidden: true },
    iconButton("back", t("search_close"), closeSearch), searchInput);
  const listHead = h("div.list-head", h("h2", t("links")), count);
  const list = h("ul.links");
  const message = h("div.message", { hidden: true });
  const notice = h("div.notice", { hidden: true, role: "status" });
  const sentinel = h("div.sentinel", { hidden: true }, h("span.spinner"));
  const pull = h("div.pull", { "aria-hidden": "true" }, icon("refresh"));
  const scroll = h("div.scroll", pull, listHead, notice, list, message, sentinel);
  const dock = createDock({ oncreated: added });
  const el = h("section.screen.home", h("header.top", titleRow, searchRow), dock, scroll);

  // --- Liste ---------------------------------------------------------------

  function row(link) {
    const { host, slug } = splitShort(link);
    const created = parseDate(link.created_at);
    const expires = parseDate(link.expire_in);
    const copyButton = iconButton("copy", t("copy") + " " + host + "/" + slug, async () => {
      await copy(link.link).catch(() => {});
      haptic();
      copyButton.replaceChildren(icon("check"));
      setTimeout(() => copyButton.replaceChildren(icon("copy")), 1600);
    }, ".tint.green");
    const li = h("li",
      h("button.link", { type: "button", onclick: () => onopen(link) },
        h("span.slug-line", h("span.slug", slug), host !== shortHost() && h("span.host", host)),
        h("span.target", bareUrl(link.target)),
        link.description && h("span.description", link.description),
        h("span.meta",
          h("span", plural("visits", link.visit_count || 0)),
          created && h("span", relative(created)),
          link.password && h("span.tag", icon("lock"), t("protected")),
          expires && h("span.tag", icon("clock"), expires > Date.now() ? t("expires", { when: relative(expires) }) : t("expired")),
          link.banned && h("span.tag.bad", icon("warning"), t("banned")))),
      iconButton("qr", t("qr") + " " + host + "/" + slug, () => qrSheet(link), ".tint"),
      copyButton);
    li.dataset.id = link.id;
    return li;
  }

  function learnHost() {
    const plain = links.find(l => !l.domain);
    if (plain) state.shortHost = splitShort(plain).host;
  }

  function render() {
    learnHost();
    list.replaceChildren(...links.map(row));
    updateCount();
    message.hidden = links.length > 0 || loading;
    if (!links.length && !loading) {
      message.replaceChildren(...(query
        ? [h("p", t("search_none", { q: query }))]
        : [h("h2", t("empty_title")), h("p", t("empty_text"))]));
    }
  }

  function updateCount() {
    const known = links.length > 0 || complete;
    count.textContent = known && total ? String(total) : "";
    count.setAttribute("aria-label", plural("links_count", total));
  }

  async function load(more) {
    const mine = more ? run : ++run;
    if (more && (loading || complete)) return;
    loading = true;
    sentinel.hidden = !more && links.length > 0;
    try {
      const skip = more ? links.length : 0;
      const q = query ? "&search=" + encodeURIComponent(query) : "";
      const page = await api("GET", `/links?limit=${PAGE}&skip=${skip}${q}`);
      if (mine !== run) return;
      const known = new Set(more ? links.map(l => l.id) : []);
      const fresh = page.data.filter(l => !known.has(l.id));
      links = more ? links.concat(fresh) : fresh;
      total = page.total;
      complete = links.length >= total || page.data.length < PAGE;
      loading = false;
      showNotice(null);
      if (more) {
        list.append(...fresh.map(row));
        updateCount();
      } else {
        render();
      }
      if (!query) cacheLinks(links, total);
    } catch (e) {
      if (mine !== run) return;
      loading = false;
      if (e.code === "unauthorized" || e.code === "signed_out") return onsignedout(explain(e).text);
      complete = complete || !more;
      showNotice(e);
      if (!links.length) message.hidden = true;
    } finally {
      if (mine === run) sentinel.hidden = complete || !links.length || !notice.hidden;
    }
  }

  function showNotice(error) {
    notice.hidden = !error;
    if (!error) return;
    const offline = ["dns", "network", "timeout", "refused"].includes(error.code) && links.length > 0;
    notice.replaceChildren(h("span", offline ? t("offline") : explain(error).text),
      h("button.text", { type: "button", onclick: () => { complete = false; load(false); } }, t("retry")));
  }

  function refreshDomains() {
    api("GET", "/users").then(user => { state.domains = user.domains || []; }, () => {});
  }

  new IntersectionObserver(entries => {
    if (entries[0].isIntersecting && links.length) load(true);
  }, { root: scroll, rootMargin: "400px" }).observe(sentinel);

  // --- Changements venus des autres écrans --------------------------------

  function added(link) {
    const isNew = !links.some(l => l.id === link.id);
    links = [link, ...links.filter(l => l.id !== link.id)];
    if (isNew) total++;
    if (query) closeSearch(); else render();
    const first = list.firstElementChild;
    if (first) first.classList.add("fresh");
    scroll.scrollTop = 0;
    cacheLinks(links, total);
  }

  function updated(link) {
    links = links.map(l => (l.id === link.id ? link : l));
    const old = list.querySelector(`[data-id="${CSS.escape(link.id)}"]`);
    if (old) old.replaceWith(row(link));
    if (!query) cacheLinks(links, total);
  }

  function removed(link) {
    links = links.filter(l => l.id !== link.id);
    total = Math.max(0, total - 1);
    render();
    if (!query) cacheLinks(links, total);
  }

  // --- Recherche -----------------------------------------------------------

  let searchTimer;
  function openSearch() {
    titleRow.hidden = true;
    searchRow.hidden = false;
    searchInput.focus();
  }
  function closeSearch() {
    titleRow.hidden = false;
    searchRow.hidden = true;
    searchInput.value = "";
    clearTimeout(searchTimer);
    if (query) { query = ""; load(false); }
  }
  function search() {
    clearTimeout(searchTimer);
    const next = searchInput.value.trim();
    if (next === query) return;
    query = next;
    scroll.scrollTop = 0;
    load(false);
  }
  searchInput.addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 300); });
  searchInput.addEventListener("keydown", e => { if (e.key === "Enter") { search(); searchInput.blur(); } });

  // --- Tirer pour actualiser ----------------------------------------------

  let startY = null;
  let distance = 0;
  scroll.addEventListener("touchstart", e => { startY = scroll.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  scroll.addEventListener("touchmove", e => {
    if (startY === null) return;
    distance = scroll.scrollTop > 0 ? 0 : Math.max(0, Math.min(90, (e.touches[0].clientY - startY) * 0.45));
    pull.style.height = distance + "px";
    pull.classList.toggle("armed", distance > 56);
  }, { passive: true });
  const release = async () => {
    if (startY === null) return;
    startY = null;
    const go = distance > 56;
    distance = 0;
    if (go) {
      haptic();
      pull.classList.add("spinning");
      pull.style.height = "52px";
      complete = false;
      refreshDomains();
      await load(false);
      pull.classList.remove("spinning");
    }
    pull.classList.remove("armed");
    pull.style.height = "0";
  };
  scroll.addEventListener("touchend", release);
  scroll.addEventListener("touchcancel", release);

  // --- Démarrage -----------------------------------------------------------

  const cache = cachedLinks();
  if (cache) {
    links = cache.links;
    total = cache.total;
    render();
  }
  load(false);
  refreshDomains();

  return {
    el,
    canBack: () => dock.canBack() || !searchRow.hidden,
    updated,
    removed,
    receive(url) { dock.fill(url); },
    focusInput: () => dock.focusInput(),
    back() {
      if (dock.back()) return true;
      if (!searchRow.hidden) { closeSearch(); return true; }
      return false;
    },
  };
}
