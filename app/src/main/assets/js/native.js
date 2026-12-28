// Pont avec MainActivity.java. Toutes les fonctions renvoient une promesse.

const native = window.KuttNative;
const waiting = new Map();
let sequence = 0;

export const env = JSON.parse(native.env());

export class AppError extends Error {
  constructor(code, message, status) {
    super(message || code);
    this.code = code;
    this.status = status;
  }
}

export function call(cmd, args = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    waiting.set(id, { resolve, reject });
    native.post(JSON.stringify({ id, cmd, args }));
  });
}

export function onReply(text) {
  const reply = JSON.parse(text);
  const entry = waiting.get(reply.id);
  if (!entry) return;
  waiting.delete(reply.id);
  if (reply.ok) entry.resolve(reply.result);
  else entry.reject(new AppError(reply.code, reply.message));
}

export const ready = () => native.ready();

/** Appel à l'API Kutt. Rejette avec le message du serveur si le statut n'est pas 2xx. */
export async function api(method, path, body) {
  const { status, data } = await call("api", { method, path, ...(body && { body }) });
  if (status >= 200 && status < 300) return data;
  if (status === 401) throw new AppError("unauthorized", data && data.error, status);
  if (data && data.error) throw new AppError("server", String(data.error), status);
  throw new AppError(status >= 500 ? "server_down" : "http", "HTTP " + status, status);
}

export const haptic = () => call("haptic").catch(() => {});
export const copy = text => call("copy", { text });
export const share = text => call("share", { text });
export const openUrl = url => call("open", { url });
export const paste = async () => (await call("paste")).text;
