package io.github.neokyx.kuttmobile;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Unique écran natif. Il affiche l'interface embarquée (assets/), parle au
 * serveur Kutt par KuttApi et relaie ce que seul Android sait faire :
 * partage, presse-papiers, vibration, barres système.
 */
public final class MainActivity extends Activity {

    /** Adresse réservée par Google aux fichiers embarqués ; rien n'y est jamais demandé au réseau. */
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String ACTION_NEW_LINK = "io.github.neokyx.kuttmobile.NEW_LINK";

    private final ExecutorService worker = Executors.newFixedThreadPool(3);
    private FrameLayout root;
    private WebView web;
    private KuttApi api;

    private volatile boolean pageReady;
    private volatile boolean dark;
    private volatile int insetTop;
    private volatile int insetBottom;
    /** Texte partagé reçu avant que l'interface soit prête. */
    private volatile String pendingIntent;
    /** Rappel enregistré auprès d'Android 13 et plus, ou null. */
    private Object backGesture;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        api = new KuttApi(new KeyVault(getApplicationContext()), versionName());
        dark = isNight(getResources().getConfiguration());

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        root = new FrameLayout(this);
        web = createWebView();
        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                return applyInsets(insets);
            }
        });
        setContentView(root);
        setBars(!dark);

        // Après une recréation, l'intention d'origine a déjà été traitée.
        if (state == null) pendingIntent = describe(getIntent());
        web.loadUrl(ORIGIN + "/index.html");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String message = describe(intent);
        if (message == null) return;
        if (pageReady) emit("receive", message);
        else pendingIntent = message;
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        dark = isNight(config);
        emit("nightChanged", dark ? "1" : "");
        emit("languageChanged", config.getLocales().get(0).toLanguageTag());
    }

    @Override
    protected void onDestroy() {
        worker.shutdown();
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // --- Interface embarquée ----------------------------------------------

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private WebView createWebView() {
        WebView view = new WebView(this);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        view.addJavascriptInterface(new Bridge(), "KuttNative");
        view.setWebViewClient(new LocalClient());
        return view;
    }

    /** Sert les fichiers de l'APK et refuse tout le reste : la page n'a aucun accès au réseau. */
    private final class LocalClient extends WebViewClient {

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if (uri.toString().startsWith(ORIGIN + "/") && path != null && !path.contains("..")) {
                try {
                    InputStream in = getAssets().open(path.substring(1));
                    return new WebResourceResponse(mimeType(path), "utf-8", 200, "OK",
                            Collections.singletonMap("Cache-Control", "no-store"), in);
                } catch (IOException e) {
                    // Fichier absent : réponse 404 ci-dessous.
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                    Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            open(url);
            return true;
        }
    }

    private static String mimeType(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "text/plain";
    }

    /** Appelle KuttApp.<fonction>("<message>") dans la page. */
    private void emit(final String function, final String message) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web == null || !pageReady) return;
                web.evaluateJavascript("KuttApp." + function + "(" + JSONObject.quote(message) + ")", null);
            }
        });
    }

    // --- Pont JavaScript ---------------------------------------------------

    public final class Bridge {

        /** État initial, lu de façon synchrone avant le premier affichage. */
        @JavascriptInterface
        public String env() {
            try {
                JSONObject out = new JSONObject();
                out.put("version", versionName());
                out.put("sdk", Build.VERSION.SDK_INT);
                out.put("dark", dark);
                out.put("lang", Locale.getDefault().toLanguageTag());
                out.put("insetTop", insetTop);
                out.put("insetBottom", insetBottom);
                return out.toString();
            } catch (JSONException e) {
                return "{}";
            }
        }

        /** L'interface est prête à recevoir des messages ; renvoie le partage en attente, s'il y en a un. */
        @JavascriptInterface
        public String ready() {
            pageReady = true;
            String message = pendingIntent;
            pendingIntent = null;
            emit("insets", insetTop + "," + insetBottom);
            return message == null ? "" : message;
        }

        @JavascriptInterface
        public void post(final String message) {
            if (worker.isShutdown()) return;
            worker.execute(new Runnable() {
                @Override
                public void run() {
                    process(message);
                }
            });
        }
    }

    private void process(String message) {
        JSONObject reply = new JSONObject();
        try {
            JSONObject call = new JSONObject(message);
            reply.put("id", call.getInt("id"));
            String cmd = call.getString("cmd");
            JSONObject args = call.optJSONObject("args");
            if (args == null) args = new JSONObject();
            try {
                JSONObject result = api.handle(cmd, args);
                if (result == null) {
                    local(cmd, args, reply);
                    return;
                }
                if ("logout".equals(cmd)) ImageProvider.clear(this);
                reply.put("ok", true);
                reply.put("result", result);
            } catch (KuttApi.Failure e) {
                reply.put("ok", false);
                reply.put("code", e.code);
                reply.put("message", e.getMessage());
            }
        } catch (JSONException e) {
            try {
                reply.put("ok", false);
                reply.put("code", "bad_request");
                reply.put("message", e.getMessage());
            } catch (JSONException ignored) {
                return;
            }
        }
        emit("reply", reply.toString());
    }

    /** Commandes qui touchent au téléphone : elles s'exécutent sur le fil principal. */
    private void local(final String cmd, final JSONObject args, final JSONObject reply) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web == null) return;
                try {
                    JSONObject result = new JSONObject();
                    boolean ok = true;
                    if ("copy".equals(cmd)) copy(args.getString("text"));
                    else if ("paste".equals(cmd)) result.put("text", paste());
                    else if ("share".equals(cmd)) share(args.getString("text"));
                    else if ("shareImage".equals(cmd)) ok = shareImage(args);
                    else if ("open".equals(cmd)) ok = open(args.getString("url"));
                    else if ("bars".equals(cmd)) setBars(args.optBoolean("light"));
                    else if ("backWanted".equals(cmd)) setBackWanted(args.optBoolean("on"));
                    else if ("haptic".equals(cmd)) {
                        web.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                    } else ok = false;
                    reply.put("ok", ok);
                    if (ok) reply.put("result", result);
                    else reply.put("code", "unavailable");
                } catch (JSONException e) {
                    return;
                }
                emit("reply", reply.toString());
            }
        });
    }

    // --- Fonctions du téléphone -------------------------------------------

    private void copy(String text) {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        clipboard.setPrimaryClip(ClipData.newPlainText("Kutt", text));
    }

    private String paste() {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = clipboard.getPrimaryClip();
        if (clip == null || clip.getItemCount() == 0) return "";
        CharSequence text = clip.getItemAt(0).coerceToText(this);
        return text == null ? "" : text.toString();
    }

    private void share(String text) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        startActivity(Intent.createChooser(send, null));
    }

    private boolean shareImage(JSONObject args) throws JSONException {
        try {
            byte[] png = Base64.decode(args.getString("png"), Base64.DEFAULT);
            Uri uri = ImageProvider.store(this, png, args.optString("name"));
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_TEXT, args.optString("text"));
            send.setClipData(ClipData.newRawUri(null, uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(send, null));
            return true;
        } catch (IOException e) {
            return false;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private boolean open(String url) {
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        }
    }

    /** Traduit l'intention reçue en message pour l'interface, ou null s'il n'y a rien à faire. */
    private static String describe(Intent intent) {
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return null;
        try {
            JSONObject out = new JSONObject();
            String action = intent.getAction();
            if (ACTION_NEW_LINK.equals(action)) return out.put("text", "").toString();
            CharSequence text = null;
            if (Intent.ACTION_SEND.equals(action)) text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            else if (Intent.ACTION_PROCESS_TEXT.equals(action)) {
                text = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            }
            if (text == null) return null;
            String value = text.toString();
            out.put("text", value.length() > 8000 ? value.substring(0, 8000) : value);
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (subject != null) out.put("subject", subject.length() > 500 ? subject.substring(0, 500) : subject);
            return out.toString();
        } catch (JSONException e) {
            return null;
        }
    }

    // --- Bouton Retour ------------------------------------------------------

    private void goBack() {
        if (!pageReady || web == null) {
            finish();
            return;
        }
        web.evaluateJavascript("KuttApp.back()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) finish();
            }
        });
    }

    /** Android 8 à 12. Ensuite, c'est BackGesture qui reçoit le geste. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        goBack();
    }

    /** Android 13 et plus : on n'intercepte Retour que si l'interface a quelque chose à fermer. */
    private void setBackWanted(boolean wanted) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return;
        if (wanted && backGesture == null) {
            backGesture = BackGesture.register(this, new Runnable() {
                @Override
                public void run() {
                    goBack();
                }
            });
        } else if (!wanted && backGesture != null) {
            BackGesture.unregister(this, backGesture);
            backGesture = null;
        }
    }

    /** À part, pour qu'Android 12 et moins ne charge jamais ces classes. */
    @TargetApi(Build.VERSION_CODES.TIRAMISU)
    private static final class BackGesture {
        static Object register(Activity activity, final Runnable action) {
            OnBackInvokedCallback callback = new OnBackInvokedCallback() {
                @Override
                public void onBackInvoked() {
                    action.run();
                }
            };
            activity.getOnBackInvokedDispatcher()
                    .registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return callback;
        }

        static void unregister(Activity activity, Object callback) {
            activity.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) callback);
        }
    }

    // --- Barres système et clavier ----------------------------------------

    /**
     * L'interface dessine sous les barres système, ce qu'Android 15 impose à toutes les apps.
     * Quand le clavier est ouvert, on réduit la page.
     */
    @SuppressWarnings("deprecation")
    private WindowInsets applyInsets(WindowInsets insets) {
        float density = getResources().getDisplayMetrics().density;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            int keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
            placeWeb(bars.left, bars.top, bars.right, bars.bottom, keyboard, density);
            return WindowInsets.CONSUMED;
        }
        int bottom = insets.getSystemWindowInsetBottom();
        boolean keyboard = bottom > insets.getStableInsetBottom() + 80 * density;
        placeWeb(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), keyboard ? 0 : bottom, keyboard ? bottom : 0, density);
        return insets.consumeSystemWindowInsets();
    }

    private void placeWeb(int left, int top, int right, int bottom, int keyboard, float density) {
        root.setPadding(left, 0, right, keyboard);
        insetTop = Math.round(top / density);
        insetBottom = keyboard > 0 ? 0 : Math.round(bottom / density);
        emit("insets", insetTop + "," + insetBottom);
    }

    /** light = fond clair derrière les barres, donc icônes sombres. */
    @SuppressWarnings("deprecation")
    private void setBars(boolean light) {
        int background = light ? 0xFFF0F4F6 : 0xFF10181E; // --ground dans app.css
        root.setBackgroundColor(background);
        web.setBackgroundColor(background);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (controller != null) controller.setSystemBarsAppearance(light ? mask : 0, mask);
            return;
        }
        int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (light) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }

    private static boolean isNight(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }
}
