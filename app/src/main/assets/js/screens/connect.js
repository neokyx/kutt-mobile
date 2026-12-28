import { call, openUrl } from "../native.js";
import { busy, choice, field, h, icon } from "../dom.js";
import { explain, t } from "../i18n.js";
import { textInput } from "../linkform.js";
import { state } from "../state.js";

export function connectScreen({ onconnected, onprivacy, notice }) {
  const server = textInput({ value: state.session.baseUrl ? state.session.baseUrl.replace(/^https:\/\//, "") : "kutt.to", inputMode: "url", enterKeyHint: "next" });
  const key = textInput({ type: "password", enterKeyHint: "go" });
  const email = textInput({ type: "email", autocomplete: "username", enterKeyHint: "next" });
  const password = textInput({ type: "password", autocomplete: "current-password", enterKeyHint: "go" });
  let mode = "key";

  const http = h("p.warn", { hidden: true }, icon("warning"), t("connect_http"));
  const checkHttp = () => { http.hidden = !/^\s*http:\/\//i.test(server.value); };
  server.addEventListener("input", checkHttp);
  checkHttp();

  const serverField = field(t("connect_server"), server, { hint: t("connect_server_hint") });
  const keyField = field(t("connect_key"), key);
  const passwordField = field(t("connect_password"), password, { hint: t("connect_password_help") });
  const keyHelp = h("button.text", { type: "button", onclick: () => {
    const typed = server.value.trim().replace(/\/+$/, "");
    if (typed) openUrl((/^https?:\/\//i.test(typed) ? typed : "https://" + typed) + "/settings").catch(() => {});
  } }, t("connect_key_help"));
  const byKey = h("div.group", keyField, keyHelp);
  const byPassword = h("div.group", { hidden: true }, field(t("connect_email"), email), passwordField);
  const tabs = choice([["key", t("connect_with_key")], ["password", t("connect_with_password")]], mode, value => {
    mode = value;
    byKey.hidden = mode !== "key";
    byPassword.hidden = mode !== "password";
    error.hidden = true;
  }, t("connect_title"));

  const error = h("p.form-error", { hidden: true, role: "alert" });
  const submit = h("button.primary.wide", { type: "submit" }, t("connect_action"));
  const form = h("form", { noValidate: true, onsubmit: connect }, serverField, http, tabs, byKey, byPassword, error, submit,
    h("button.text", { type: "button", onclick: onprivacy }, t("privacy_link")));

  async function connect(e) {
    e.preventDefault();
    error.hidden = true;
    const args = { url: server.value.trim() };
    if (!args.url) return serverField.setError(t("e_need_server"));
    if (mode === "key") {
      args.apiKey = key.value.trim();
      if (!args.apiKey) return keyField.setError(t("e_need_key"));
    } else {
      args.email = email.value.trim();
      args.password = password.value;
      if (!args.email || !args.password) return passwordField.setError(t("e_need_credentials"));
    }
    const done = busy(submit, t("connect_busy"));
    try {
      state.session = await call("connect", args);
      password.value = key.value = "";
      if (document.activeElement) document.activeElement.blur();
      onconnected();
    } catch (err) {
      error.textContent = explain(err).text;
      error.hidden = false;
      error.scrollIntoView({ block: "nearest" });
    } finally {
      done();
    }
  }

  return {
    el: h("section.screen.connect",
      h("div.connect-head", h("div.cut-mark", { "aria-hidden": "true" }, h("i"), h("i")), h("h1", t("connect_title")), notice && h("p.lead", notice)),
      form),
  };
}
