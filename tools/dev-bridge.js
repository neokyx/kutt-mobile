// Remplace MainActivity quand l'interface tourne dans un navigateur de bureau.
(() => {
  const params = new URLSearchParams(location.search);
  const local = window.devLog = { copied: [], shared: [], opened: [], images: [], bars: null, backWanted: null, clipboard: "" };
  const handlers = {
    copy: a => { local.copied.push(a.text); local.clipboard = a.text; },
    paste: () => ({ text: local.clipboard }),
    share: a => { local.shared.push(a.text); },
    shareImage: a => { local.images.push(a); },
    open: a => { local.opened.push(a.url); },
    bars: a => { local.bars = a; },
    backWanted: a => { local.backWanted = a.on; },
    haptic: () => {},
  };
  window.KuttNative = {
    env: () => JSON.stringify({
      version: "dev", sdk: 35, dark: params.get("dark") === "1", lang: params.get("lang") || navigator.language,
      insetTop: Number(params.get("top") || 0), insetBottom: Number(params.get("bottom") || 0),
    }),
    ready: () => params.get("share") || "",
    post: async message => {
      const { id, cmd, args } = JSON.parse(message);
      const reply = handlers[cmd]
        ? { id, ok: true, result: handlers[cmd](args) || {} }
        : await (await fetch("/bridge", { method: "POST", body: message })).json();
      setTimeout(() => window.KuttApp.reply(JSON.stringify(reply)), 0);
    },
  };
})();
