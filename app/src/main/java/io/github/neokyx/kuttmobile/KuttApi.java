package io.github.neokyx.kuttmobile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.NoRouteToHostException;
import java.net.ProtocolException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

import javax.net.ssl.SSLException;

import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Client de l'API v2 de Kutt. N'utilise aucune classe Android, ce qui permet
 * de l'exécuter tel quel sur un PC (voir tools/DevServer.java).
 *
 * La clé API reste de ce côté : elle n'est jamais renvoyée à l'interface.
 */
public class KuttApi {

    /** Où sont conservés l'adresse du serveur et la clé. */
    public interface Store {
        String baseUrl();
        String apiKey();
        String email();
        void save(String baseUrl, String apiKey, String email) throws Failure;
        void clear();
    }

    /** Erreur prévue, avec un code stable que l'interface sait traduire. */
    public static final class Failure extends Exception {
        public final String code;

        public Failure(String code, String message) {
            super(message);
            this.code = code;
        }
    }

    private static final class Response {
        int status;
        String location;
        String body;
    }

    private static final String API = "/api/v2";
    private static final String HEALTH = API + "/health";
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 25000;
    private static final int MAX_BODY_BYTES = 8 * 1024 * 1024;
    private static final List<String> METHODS = Arrays.asList("GET", "POST", "PATCH", "DELETE");

    private final Store store;
    private final String userAgent;

    public KuttApi(Store store, String version) {
        this.store = store;
        this.userAgent = "KuttMobile/" + version + " (Android)";
    }

    /** Exécute une commande de l'interface, ou renvoie null si elle n'est pas pour cette classe. */
    public JSONObject handle(String cmd, JSONObject args) throws Failure, JSONException {
        if ("session".equals(cmd)) return session();
        if ("connect".equals(cmd)) return connect(args);
        if ("logout".equals(cmd)) {
            store.clear();
            return session();
        }
        if ("api".equals(cmd)) {
            return api(args.getString("method"), args.getString("path"), args.optJSONObject("body"));
        }
        return null;
    }

    private JSONObject session() throws JSONException {
        String base = store.baseUrl();
        boolean connected = base != null && store.apiKey() != null;
        JSONObject out = new JSONObject();
        out.put("connected", connected);
        out.put("baseUrl", base == null ? JSONObject.NULL : base);
        out.put("email", store.email() == null ? JSONObject.NULL : store.email());
        return out;
    }

    // --- Connexion ---------------------------------------------------------

    private JSONObject connect(JSONObject args) throws Failure, JSONException {
        String base = probe(normalize(args.getString("url")));
        String key = args.optString("apiKey", "").trim();
        JSONObject user;

        if (key.length() > 0) {
            if (!isHeaderSafe(key)) throw new Failure("bad_key", "Invalid API key");
            user = expectObject(request(base, "GET", "/users", null, "X-API-KEY", key), "wrong_key");
        } else {
            JSONObject credentials = new JSONObject();
            credentials.put("email", args.getString("email").trim());
            credentials.put("password", args.getString("password"));
            JSONObject login = expectObject(request(base, "POST", "/auth/login", credentials, null, null), "wrong_credentials");
            String token = login.optString("token", "");
            if (token.length() == 0 || !isHeaderSafe(token)) throw new Failure("not_kutt", "No token in login response");
            String cookie = "token=" + token;
            user = expectObject(request(base, "GET", "/users", null, "Cookie", cookie), "wrong_credentials");
            key = user.isNull("apikey") ? "" : user.optString("apikey", "");
            // Créer une clé remplace l'ancienne : on ne le fait que s'il n'y en a pas.
            if (key.length() == 0) {
                key = expectObject(request(base, "POST", "/auth/apikey", new JSONObject(), "Cookie", cookie), "wrong_credentials")
                        .optString("apikey", "");
            }
            if (key.length() == 0 || !isHeaderSafe(key)) throw new Failure("not_kutt", "No API key in response");
        }

        if (!user.has("email")) throw new Failure("not_kutt", "Unexpected /users response");
        store.save(base, key, user.optString("email", ""));
        return session();
    }

    /** Accepte ce que les gens collent vraiment : « kutt.to », « https://kutt.to/settings », etc. */
    static String normalize(String input) throws Failure {
        String text = input.trim();
        if (text.length() == 0) throw new Failure("bad_url", "Empty address");
        if (!text.matches("(?i)^[a-z][a-z0-9+.-]*://.*")) text = "https://" + text;
        try {
            URL url = new URL(text);
            String scheme = url.getProtocol().toLowerCase(java.util.Locale.ROOT);
            if (!scheme.equals("http") && !scheme.equals("https")) throw new Failure("bad_url", "Unsupported scheme");
            // Lettres (accents compris), chiffres, points, tirets ; ou une adresse IPv6 entre crochets.
            boolean host = url.getHost().matches("[\\p{L}\\p{N}_-]+(\\.[\\p{L}\\p{N}_-]+)*\\.?|\\[[0-9A-Fa-f:.]+\\]");
            if (!host || url.getUserInfo() != null) {
                throw new Failure("bad_url", "Invalid host");
            }
            String path = url.getPath();
            path = path.replaceAll("/+$", "");
            path = path.replaceAll("(?i)/(api(/v2)?|login|settings|stats|admin|signup)$", "");
            path = path.replaceAll("/+$", "");
            String port = url.getPort() == -1 ? "" : ":" + url.getPort();
            return scheme + "://" + url.getHost().toLowerCase(java.util.Locale.ROOT) + port + path;
        } catch (java.net.MalformedURLException e) {
            throw new Failure("bad_url", "Invalid address");
        }
    }

    /** Vérifie que l'adresse répond comme un Kutt et suit une éventuelle redirection, sans envoyer de secret. */
    private String probe(String base) throws Failure {
        String current = base;
        for (int hop = 0; hop < 5; hop++) {
            Response r = send(current + HEALTH, "GET", null, null, null);
            if (r.status >= 300 && r.status < 400 && r.location != null) {
                String next;
                try {
                    next = new URL(new URL(current + HEALTH), r.location).toString();
                } catch (java.net.MalformedURLException e) {
                    throw new Failure("not_kutt", "Invalid redirect");
                }
                if (!next.endsWith(HEALTH)) throw new Failure("not_kutt", "Redirected to " + next);
                if (current.startsWith("https://") && !next.startsWith("https://")) {
                    throw new Failure("insecure_redirect", "Redirected to plain HTTP");
                }
                current = normalize(next.substring(0, next.length() - HEALTH.length()));
                continue;
            }
            if (r.status >= 500) throw new Failure("server_down", "HTTP " + r.status);
            if (r.status != 200 || !r.body.replace("\"", "").trim().equals("OK")) {
                throw new Failure("not_kutt", "HTTP " + r.status);
            }
            return current;
        }
        throw new Failure("not_kutt", "Too many redirects");
    }

    // --- Appels API --------------------------------------------------------

    private JSONObject api(String method, String path, JSONObject body) throws Failure, JSONException {
        String base = store.baseUrl();
        String key = store.apiKey();
        if (base == null || key == null) throw new Failure("signed_out", "Not connected");
        if (!METHODS.contains(method) || !path.startsWith("/") || path.contains("..")) {
            throw new Failure("bad_request", "Invalid call");
        }

        Response r = request(base, method, path, body, "X-API-KEY", key);
        Object data = parse(r.body);
        if (path.equals("/users") && data instanceof JSONObject) ((JSONObject) data).remove("apikey");

        JSONObject out = new JSONObject();
        out.put("status", r.status);
        out.put("data", data == null ? JSONObject.NULL : data);
        return out;
    }

    private Response request(String base, String method, String path, JSONObject body, String header, String value)
            throws Failure {
        Response r = send(base + API + path, method, body == null ? null : body.toString(), header, value);
        // Suivre une redirection enverrait la clé à une autre adresse.
        if (r.status >= 300 && r.status < 400) throw new Failure("redirected", "Redirected to " + r.location);
        return r;
    }

    /** Objet JSON d'une réponse réussie ; `refused` est le code d'erreur à employer pour un 401. */
    private static JSONObject expectObject(Response r, String refused) throws Failure {
        if (r.status == 401) throw new Failure(refused, "HTTP 401");
        Object data = parse(r.body);
        if (r.status >= 200 && r.status < 300 && data instanceof JSONObject) return (JSONObject) data;
        if (data instanceof JSONObject && ((JSONObject) data).has("error")) {
            throw new Failure("server", ((JSONObject) data).optString("error"));
        }
        throw new Failure(r.status >= 500 ? "server_down" : "not_kutt", "HTTP " + r.status);
    }

    private static Object parse(String body) {
        if (body == null || body.trim().length() == 0) return null;
        try {
            return new JSONTokener(body).nextValue();
        } catch (JSONException e) {
            return null;
        }
    }

    private static boolean isHeaderSafe(String value) {
        return value.matches("[\\x21-\\x7e]{1,4096}");
    }

    // --- HTTP --------------------------------------------------------------

    private Response send(String address, String method, String body, String header, String value) throws Failure {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(address).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(CONNECT_TIMEOUT_MS);
            c.setReadTimeout(READ_TIMEOUT_MS);
            c.setUseCaches(false);
            setMethod(c, method);
            // Kutt renvoie du HTML si on ne demande pas explicitement du JSON.
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("User-Agent", userAgent);
            if (header != null) c.setRequestProperty(header, value);
            if (body != null) {
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                c.setDoOutput(true);
                // Longueur fixe : empêche Android de rejouer en silence une création de lien.
                c.setFixedLengthStreamingMode(bytes.length);
                OutputStream out = c.getOutputStream();
                try {
                    out.write(bytes);
                } finally {
                    out.close();
                }
            }

            Response r = new Response();
            r.status = c.getResponseCode();
            r.location = c.getHeaderField("Location");
            r.body = read(r.status >= 400 ? c.getErrorStream() : c.getInputStream());
            return r;
        } catch (UnknownHostException e) {
            throw new Failure("dns", String.valueOf(e.getMessage()));
        } catch (SocketTimeoutException e) {
            throw new Failure("timeout", String.valueOf(e.getMessage()));
        } catch (SSLException e) {
            throw new Failure("tls", String.valueOf(e.getMessage()));
        } catch (ConnectException e) {
            throw new Failure("refused", String.valueOf(e.getMessage()));
        } catch (NoRouteToHostException e) {
            throw new Failure("refused", String.valueOf(e.getMessage()));
        } catch (IOException e) {
            throw new Failure("network", String.valueOf(e.getMessage()));
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Android accepte PATCH ; le JDK de bureau non, d'où ce point d'extension pour DevServer. */
    protected void setMethod(HttpURLConnection c, String method) throws ProtocolException {
        c.setRequestMethod(method);
    }

    private static String read(InputStream in) throws IOException {
        if (in == null) return "";
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int n;
            while ((n = in.read(buffer)) != -1) {
                out.write(buffer, 0, n);
                if (out.size() > MAX_BODY_BYTES) throw new IOException("Response too large");
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            in.close();
        }
    }
}
