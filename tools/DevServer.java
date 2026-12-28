import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import io.github.neokyx.kuttmobile.KuttApi;

import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.Field;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.ProtocolException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.concurrent.Executors;

import org.json.JSONObject;

/**
 * Fait tourner l'interface dans un navigateur de bureau, avec le vrai code
 * réseau de l'app (KuttApi.java) et un serveur Kutt réel. Voir tools/dev.sh.
 * Réservé au développement : écoute seulement sur 127.0.0.1.
 */
public final class DevServer {

    private static final class MemoryStore implements KuttApi.Store {
        private String base, key, email;
        public synchronized String baseUrl() { return base; }
        public synchronized String apiKey() { return key; }
        public synchronized String email() { return email; }
        public synchronized void save(String b, String k, String e) { base = b; key = k; email = e; }
        public synchronized void clear() { key = null; email = null; }
    }

    public static void main(String[] args) throws Exception {
        final Path assets = Paths.get(args[0]).toRealPath();
        final Path shim = Paths.get(args[1]);
        int port = args.length > 2 ? Integer.parseInt(args[2]) : 8090;

        final KuttApi api = new KuttApi(new MemoryStore(), "dev") {
            @Override
            protected void setMethod(HttpURLConnection c, String method) throws ProtocolException {
                if (!"PATCH".equals(method)) { super.setMethod(c, method); return; }
                try { // Le JDK refuse PATCH, contrairement à Android.
                    Field f = HttpURLConnection.class.getDeclaredField("method");
                    f.setAccessible(true);
                    f.set(c, method);
                } catch (ReflectiveOperationException e) {
                    throw new ProtocolException(e.toString());
                }
            }
        };

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.setExecutor(Executors.newFixedThreadPool(8));
        server.createContext("/bridge", new HttpHandler() {
            public void handle(HttpExchange x) throws IOException {
                JSONObject reply = new JSONObject();
                try {
                    JSONObject call = new JSONObject(new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                    reply.put("id", call.getInt("id"));
                    try {
                        JSONObject result = api.handle(call.getString("cmd"), call.getJSONObject("args"));
                        reply.put("ok", result != null);
                        if (result != null) reply.put("result", result); else reply.put("code", "unavailable");
                    } catch (KuttApi.Failure e) {
                        reply.put("ok", false).put("code", e.code).put("message", e.getMessage());
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
                respond(x, 200, "application/json", reply.toString().getBytes(StandardCharsets.UTF_8));
            }
        });
        server.createContext("/", new HttpHandler() {
            public void handle(HttpExchange x) throws IOException {
                String path = x.getRequestURI().getPath();
                if (path.equals("/")) path = "/index.html";
                if (path.equals("/dev-bridge.js")) { respond(x, 200, "text/javascript", Files.readAllBytes(shim)); return; }
                Path file = assets.resolve(path.substring(1)).normalize();
                if (!file.startsWith(assets) || !Files.isRegularFile(file)) { respond(x, 404, "text/plain", new byte[0]); return; }
                byte[] body = Files.readAllBytes(file);
                if (path.equals("/index.html")) {
                    body = new String(body, StandardCharsets.UTF_8)
                            .replace("connect-src 'none'", "connect-src 'self'")
                            .replace("<script type=\"module\"", "<script src=\"dev-bridge.js\"></script>\n<script type=\"module\"")
                            .getBytes(StandardCharsets.UTF_8);
                }
                String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css"
                        : path.endsWith(".html") ? "text/html" : path.endsWith(".woff2") ? "font/woff2" : "text/plain";
                respond(x, 200, type + (type.startsWith("text/") ? "; charset=utf-8" : ""), body);
            }
        });
        server.start();
        System.out.println("http://127.0.0.1:" + port);
    }

    private static void respond(HttpExchange x, int status, String type, byte[] body) throws IOException {
        x.getResponseHeaders().set("Content-Type", type);
        x.getResponseHeaders().set("Cache-Control", "no-store");
        x.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
        if (body.length > 0) try (OutputStream out = x.getResponseBody()) { out.write(body); }
        x.close();
    }
}
