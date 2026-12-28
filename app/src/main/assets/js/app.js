import { call, env, onReply, ready } from "./native.js";
import { setLanguage, t } from "./i18n.js";
import { closeAllSheets, toast } from "./dom.js";
import { findUrl } from "./format.js";
import { clearCache, prefs, state } from "./state.js";
import * as nav from "./nav.js";
import { connectScreen } from "./screens/connect.js";
import { homeScreen } from "./screens/home.js";
import { linkScreen } from "./screens/link.js";
import { domainsScreen } from "./screens/domains.js";
import { settingsScreen } from "./screens/settings.js";
import { privacyScreen } from "./screens/privacy.js";

const page = document.documentElement;
let systemDark = env.dark;
let systemLang = env.lang;
let home = null;
let waitingShare = null;

const isDark = () => (prefs.theme === "auto" ? systemDark : prefs.theme === "dark");
nav.setDarkProbe(isDark);

function applyTheme() {
  page.dataset.theme = isDark() ? "dark" : "light";
  nav.refreshBars();
}

const applyLanguage = () => setLanguage(prefs.lang === "auto" ? systemLang || "en" : prefs.lang);

function applyInsets(top, bottom) {
  page.style.setProperty("--inset-top", top + "px");
  page.style.setProperty("--inset-bottom", bottom + "px");
}

// --- Parcours -----------------------------------------------------------------

const showPrivacy = () => nav.push(privacyScreen());

function showConnect(notice) {
  home = null;
  nav.reset(connectScreen({ onconnected: showHome, onprivacy: showPrivacy, notice }));
}

function showHome() {
  home = homeScreen({
    onopen: openLink,
    ondomains: () => nav.push(domainsScreen({ onsignedout: signedOut })),
    onsettings: openSettings,
    onsignedout: signedOut,
  });
  nav.reset(home);
  if (waitingShare) {
    const message = waitingShare;
    waitingShare = null;
    receive(message);
  }
}

function openLink(link) {
  nav.push(linkScreen({
    link,
    onupdated: changed => home && home.updated(changed),
    ondeleted: gone => { if (home) home.removed(gone); nav.pop(); },
    onsignedout: signedOut,
  }));
}

function openSettings() {
  nav.push(settingsScreen({
    ontheme: applyTheme,
    onprivacy: showPrivacy,
    onlanguage: () => { applyLanguage(); showHome(); openSettings(); },
    onlogout: async () => {
      state.session = await call("logout");
      state.domains = [];
      state.shortHost = "";
      clearCache();
      showConnect();
    },
  }));
}

/** Clé refusée ou effacée : on garde l'adresse du serveur et on redemande la clé. */
async function signedOut(reason) {
  if (!home) return;
  home = null;
  state.session = await call("logout").catch(() => ({ connected: false, baseUrl: state.session.baseUrl }));
  clearCache();
  showConnect([reason, t("connect_again")].filter(Boolean).join(" "));
}

/** Texte partagé depuis une autre app, ou raccourci « Nouveau lien ». */
function receive(message) {
  if (!home) {
    waitingShare = message;
    return;
  }
  closeAllSheets();
  while (nav.current() !== home) nav.pop();
  if (!message.text && !message.subject) return home.focusInput();
  const url = findUrl(message.text || "") || findUrl(message.subject || "");
  if (url) home.receive(url);
  else toast(t("shared_no_url"));
}

// --- Fonctions appelées par MainActivity ----------------------------------------

window.KuttApp = {
  reply: onReply,
  back: () => nav.back(),
  receive: text => receive(JSON.parse(text)),
  nightChanged: value => { systemDark = value === "1"; applyTheme(); },
  languageChanged: value => {
    if (value === systemLang) return;
    systemLang = value;
    if (prefs.lang !== "auto") return;
    applyLanguage();
    if (home) showHome();
    else showConnect();
  },
  insets: value => applyInsets(...value.split(",")),
};

applyInsets(env.insetTop || 0, env.insetBottom || 0);
applyLanguage();
applyTheme();
nav.watchBack();
const pending = ready();
if (pending) waitingShare = JSON.parse(pending);

call("session").then(session => {
  state.session = session;
  if (session.connected) showHome();
  else showConnect();
});
