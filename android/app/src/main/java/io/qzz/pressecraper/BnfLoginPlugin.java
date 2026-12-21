package io.qzz.pressecraper;

import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKeys;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "BnfLogin")
public class BnfLoginPlugin extends Plugin {

    private static final String TAG = "BnfLoginPlugin";
    private static final String BNF_AUTH_URL = "https://bnf.idm.oclc.org/login?url=https://nouveau.europresse.com/access/ip/default.aspx?un=D000067U_1";
    private static final String EUROPRESSE_DOMAIN = "nouveau-europresse-com.bnf.idm.oclc.org";

    private int currentUrlIndex = 0;
    private WebView webView;
    private PluginCall pendingCall;
    private Handler timeoutHandler;
    private Runnable timeoutRunnable;

    @Override
    public void load() {
        super.load();
        try {
            java.net.CookieManager cookieManager = new java.net.CookieManager(null, java.net.CookiePolicy.ACCEPT_ALL) {
                @Override
                public Map<String, List<String>> get(java.net.URI uri, Map<String, List<String>> requestHeaders) throws java.io.IOException {
                    Map<String, List<String>> cookies = new HashMap<>();
                    String url = uri.toString();
                    String cookieVal = android.webkit.CookieManager.getInstance().getCookie(url);
                    if (cookieVal != null && !cookieVal.isEmpty()) {
                        List<String> list = new ArrayList<>();
                        list.add(cookieVal);
                        cookies.put("Cookie", list);
                    }
                    return cookies;
                }

                @Override
                public void put(java.net.URI uri, Map<String, List<String>> responseHeaders) throws java.io.IOException {
                    String url = uri.toString();
                    List<String> setCookieHeaders = responseHeaders.get("Set-Cookie");
                    if (setCookieHeaders != null) {
                        for (String header : setCookieHeaders) {
                            android.webkit.CookieManager.getInstance().setCookie(url, header);
                        }
                        android.webkit.CookieManager.getInstance().flush();
                    }
                }
            };
            java.net.CookieHandler.setDefault(cookieManager);
            Log.d(TAG, "WebView-backed CookieHandler initialized successfully");
        } catch (Exception e) {
            Log.e(TAG, "Failed to initialize CookieHandler", e);
        }
    }


    @PluginMethod()
    public void login(PluginCall call) {
        String username = call.getString("username", "");
        String password = call.getString("password", "");

        if (username.isEmpty() || password.isEmpty()) {
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("error", "Username and password required");
            call.resolve(result);
            return;
        }

        this.pendingCall = call;

        // Set timeout (60 seconds)
        timeoutHandler = new Handler(Looper.getMainLooper());
        timeoutRunnable = () -> {
            if (pendingCall != null) {
                cleanup();
                JSObject result = new JSObject();
                result.put("success", false);
                result.put("error", "Login timeout");
                pendingCall.resolve(result);
                pendingCall = null;
            }
        };
        timeoutHandler.postDelayed(timeoutRunnable, 60000);

        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                performLogin(username, password);
            } catch (Exception e) {
                Log.e(TAG, "Login error", e);
                cleanup();
                JSObject result = new JSObject();
                result.put("success", false);
                result.put("error", e.getMessage());
                call.resolve(result);
            }
        });
    }

    private void performLogin(String username, String password) {
        // Clean up any existing WebView
        if (webView != null) {
            webView.destroy();
            webView = null;
        }

        currentUrlIndex = 0;
        webView = new WebView(getContext());
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setLoadWithOverviewMode(true);
        webView.getSettings().setUseWideViewPort(true);

        // Enable cookies
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        // Escape credentials for JS injection
        String safeUsername = escapeJs(username);
        String safePassword = escapeJs(password);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                Log.d(TAG, "Page finished (index " + currentUrlIndex + "): " + url);

                // If index 0 (Europresse login)
                if (currentUrlIndex == 0) {
                    if (url.contains(EUROPRESSE_DOMAIN) && !url.contains("login")) {
                        Log.d(TAG, "Europresse login success, loading Mediapart licence...");
                        currentUrlIndex = 1;
                        view.loadUrl("https://bnf.idm.oclc.org/login?url=https://www.mediapart.fr/licence");
                        return;
                    }

                    // Check for login errors only during primary login
                    view.evaluateJavascript(
                        "(function() {" +
                        "  var errors = document.querySelectorAll('.erreur, .error, [class*=\"error\"], .alert-danger, #error');" +
                        "  for (var i = 0; i < errors.length; i++) {" +
                        "    var t = errors[i].textContent.trim();" +
                        "    if (t && errors[i].offsetParent !== null) return t;" +
                        "  }" +
                        "  return null;" +
                        "})()",
                        errorResult -> {
                            if (errorResult != null && !errorResult.equals("null") && !errorResult.isEmpty()) {
                                String error = errorResult.replace("\"", "").trim();
                                Log.w(TAG, "Login error: " + error);
                                handleLoginFailure(error);
                                return;
                            }
                        }
                    );

                    // If on login page, auto-fill and submit
                    if (url.contains("bnf.idm.oclc.org") || url.contains("login") || url.contains("idm.oclc.org")) {
                        String jsCode =
                            "(function() {" +
                            "  var u = document.querySelector(\"input[type='text'], input[id*='user'], input[name*='user'], input[name='username'], input[name='j_username']\");" +
                            "  var p = document.querySelector(\"input[type='password'], input[name='j_password']\");" +
                            "  if (u && p) {" +
                            "    u.value = '" + safeUsername + "';" +
                            "    u.dispatchEvent(new Event('input', {bubbles: true}));" +
                            "    u.dispatchEvent(new Event('change', {bubbles: true}));" +
                            "    p.value = '" + safePassword + "';" +
                            "    p.dispatchEvent(new Event('input', {bubbles: true}));" +
                            "    p.dispatchEvent(new Event('change', {bubbles: true}));" +
                            "    var btn = document.querySelector(\"input[type='submit'], button[type='submit'], button.submit, .btn-primary\");" +
                            "    if (btn) { btn.click(); return 'submitted'; }" +
                            "    var form = document.querySelector('form');" +
                            "    if (form) { form.submit(); return 'submitted'; }" +
                            "    return 'no_submit';" +
                            "  }" +
                            "  return 'no_fields';" +
                            "})()";

                        view.evaluateJavascript(jsCode, fillResult -> {
                            Log.d(TAG, "Form fill: " + fillResult);
                        });
                    }
                } else if (currentUrlIndex == 1) {
                    if (url.contains("mediapart") && !url.contains("login")) {
                        Log.d(TAG, "Mediapart licence loaded successfully, loading ASI autologin...");
                        currentUrlIndex = 2;
                        view.loadUrl("https://www-arretsurimages-net.bnf.idm.oclc.org/autologin.php");
                        return;
                    }
                    if (url.contains("login") || url.contains("error")) {
                        Log.w(TAG, "Mediapart licence failed (login/error detected), skipping to ASI...");
                        currentUrlIndex = 2;
                        view.loadUrl("https://www-arretsurimages-net.bnf.idm.oclc.org/autologin.php");
                        return;
                    }
                } else if (currentUrlIndex == 2) {
                    if (url.contains("arretsurimages") && !url.contains("login")) {
                        Log.d(TAG, "ASI autologin loaded successfully, completing login...");
                        handleLoginSuccess(url);
                        return;
                    }
                    if (url.contains("login") || url.contains("error")) {
                        Log.w(TAG, "ASI autologin failed (login/error detected), completing login anyway...");
                        handleLoginSuccess(url);
                        return;
                    }
                }
            }
        });

        webView.loadUrl(BNF_AUTH_URL);
    }

    private void parseCookiesToMap(String cookiesStr, String domain, Map<String, JSONObject> cookieMap) {
        if (cookiesStr == null || cookiesStr.isEmpty()) return;
        String[] pairs = cookiesStr.split(";");
        for (String pair : pairs) {
            String[] parts = pair.trim().split("=", 2);
            if (parts.length == 2) {
                String name = parts[0].trim();
                String value = parts[1].trim();
                try {
                    JSONObject cookieObj = new JSONObject();
                    cookieObj.put("name", name);
                    cookieObj.put("value", value);
                    cookieObj.put("domain", domain);
                    cookieObj.put("path", "/");
                    cookieMap.put(name, cookieObj);
                } catch (JSONException e) {
                    Log.e(TAG, "Error building cookie JSON", e);
                }
            }
        }
    }

    private void handleLoginSuccess(String url) {
        if (timeoutHandler != null && timeoutRunnable != null) {
            timeoutHandler.removeCallbacks(timeoutRunnable);
        }

        CookieManager cookieManager = CookieManager.getInstance();

        // Merge cookies from Europresse, Mediapart and ASI to ensure all licences/sessions are passed to Javascript
        Map<String, JSONObject> cookieMap = new HashMap<>();
        parseCookiesToMap(cookieManager.getCookie("https://nouveau-europresse-com.bnf.idm.oclc.org"), EUROPRESSE_DOMAIN, cookieMap);
        parseCookiesToMap(cookieManager.getCookie("https://www-mediapart-fr.bnf.idm.oclc.org"), "www-mediapart-fr.bnf.idm.oclc.org", cookieMap);
        parseCookiesToMap(cookieManager.getCookie("https://www-arretsurimages-net.bnf.idm.oclc.org"), "www-arretsurimages-net.bnf.idm.oclc.org", cookieMap);

        Log.d(TAG, "Merged cookies count: " + cookieMap.size());

        JSObject result = new JSObject();

        if (!cookieMap.isEmpty()) {
            try {
                JSONArray cookieArray = new JSONArray();
                StringBuilder sb = new StringBuilder();

                for (Map.Entry<String, JSONObject> entry : cookieMap.entrySet()) {
                    String name = entry.getKey();
                    JSONObject cookieObj = entry.getValue();
                    cookieArray.put(cookieObj);

                    if (sb.length() > 0) {
                        sb.append("; ");
                    }
                    sb.append(name).append("=").append(cookieObj.getString("value"));
                }

                String mergedCookiesStr = sb.toString();
                result.put("success", true);
                result.put("cookies", cookieArray);
                result.put("cookieHeader", mergedCookiesStr);
            } catch (JSONException e) {
                result.put("success", false);
                result.put("error", "Cookie parsing error: " + e.getMessage());
            }
        } else {
            result.put("success", false);
            result.put("error", "No cookies found after login");
        }

        cleanup();

        if (pendingCall != null) {
            pendingCall.resolve(result);
            pendingCall = null;
        }
    }

    private void handleLoginFailure(String error) {
        if (timeoutHandler != null && timeoutRunnable != null) {
            timeoutHandler.removeCallbacks(timeoutRunnable);
        }

        cleanup();

        if (pendingCall != null) {
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("error", error);
            pendingCall.resolve(result);
            pendingCall = null;
        }
    }

    private void cleanup() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
    }

    private String escapeJs(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("'", "\\'").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "\\r");
    }

    @PluginMethod()
    public void httpRequest(PluginCall call) {
        String urlStr = call.getString("url", "");
        String method = call.getString("method", "GET");
        JSObject bodyObj = call.getObject("body", null);
        JSObject headersObj = call.getObject("headers", null);

        if (urlStr.isEmpty()) {
            JSObject result = new JSObject();
            result.put("error", "URL required");
            call.resolve(result);
            return;
        }

        Log.i(TAG, "HTTP Request: " + method.toUpperCase() + " " + urlStr);

        // Run on background thread
        new Thread(() -> {
            try {
                URL url = new URL(urlStr);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setRequestMethod(method.toUpperCase());
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(30000);

                // Set headers
                // Set headers
                String jsCookie = null;
                if (headersObj != null) {
                    java.util.Iterator<String> keys = headersObj.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        String val = headersObj.getString(key);
                        if (key.equalsIgnoreCase("Cookie")) {
                            jsCookie = val;
                        } else {
                            conn.setRequestProperty(key, val);
                        }
                    }
                }

                // Merge JS Cookie header with WebView cookies for this URL
                StringBuilder mergedCookies = new StringBuilder();
                if (jsCookie != null && !jsCookie.isEmpty()) {
                    mergedCookies.append(jsCookie);
                }
                try {
                    String webViewCookie = android.webkit.CookieManager.getInstance().getCookie(urlStr);
                    if (webViewCookie != null && !webViewCookie.isEmpty()) {
                        String[] pairs = webViewCookie.split(";");
                        for (String pair : pairs) {
                            String trimmedPair = pair.trim();
                            if (!trimmedPair.isEmpty() && mergedCookies.indexOf(trimmedPair) == -1) {
                                if (mergedCookies.length() > 0) {
                                    mergedCookies.append("; ");
                                }
                                mergedCookies.append(trimmedPair);
                            }
                        }
                    }
                } catch (Exception ce) {
                    Log.w(TAG, "   Error retrieving WebView cookies: " + ce.getMessage());
                }


                if (mergedCookies.length() > 0) {
                    String finalCookies = mergedCookies.toString();
                    conn.setRequestProperty("Cookie", finalCookies);
                    Log.i(TAG, "   Merged Cookie Header: " + finalCookies);
                }

                // Set body for POST/PUT
                String bodyStr = call.getString("body", null);
                if (bodyStr != null && (method.equalsIgnoreCase("POST") || method.equalsIgnoreCase("PUT"))) {
                    conn.setDoOutput(true);
                    OutputStream os = conn.getOutputStream();
                    os.write(bodyStr.getBytes("UTF-8"));
                    os.flush();
                    os.close();
                    Log.i(TAG, "   Request Body size: " + bodyStr.length() + " chars");
                }

                int status = conn.getResponseCode();
                Log.i(TAG, "   Response Status Code: " + status);

                int redirectCount = 0;
                String finalCookies = mergedCookies.toString();
                while ((status == 301 || status == 302 || status == 303 || status == 307 || status == 308) && redirectCount < 5) {
                    redirectCount++;
                    String location = conn.getHeaderField("Location");
                    if (location == null || location.isEmpty()) {
                        break;
                    }

                    // Resolve redirect URL
                    URL base = conn.getURL();
                    URL next = new URL(base, location);

                    Log.i(TAG, "   Redirecting (" + redirectCount + ") to: " + next.toExternalForm());

                    // Store cookies from redirect response
                    try {
                        java.util.Map<String, java.util.List<String>> redirectHeaders = conn.getHeaderFields();
                        String redirectSourceUrl = conn.getURL().toExternalForm();
                        for (java.util.Map.Entry<String, java.util.List<String>> entry : redirectHeaders.entrySet()) {
                            String key = entry.getKey();
                            if (key != null && key.equalsIgnoreCase("Set-Cookie")) {
                                for (String cookieVal : entry.getValue()) {
                                    android.webkit.CookieManager.getInstance().setCookie(redirectSourceUrl, cookieVal);
                                }
                            }
                        }
                        android.webkit.CookieManager.getInstance().flush();
                    } catch (Exception ce) {
                        Log.w(TAG, "   Error storing intermediate redirect cookies: " + ce.getMessage());
                    }

                    conn = (HttpURLConnection) next.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestMethod("GET"); // POST redirects are followed as GET
                    conn.setConnectTimeout(30000);
                    conn.setReadTimeout(30000);

                    // Update finalCookies with newly stored cookies in CookieManager
                    StringBuilder newCookies = new StringBuilder(finalCookies);
                    try {
                        String redirectUrl = next.toExternalForm();
                        String webViewCookie = android.webkit.CookieManager.getInstance().getCookie(redirectUrl);
                        if (webViewCookie != null && !webViewCookie.isEmpty()) {
                            String[] pairs = webViewCookie.split(";");
                            for (String pair : pairs) {
                                String trimmedPair = pair.trim();
                                if (!trimmedPair.isEmpty() && newCookies.indexOf(trimmedPair) == -1) {
                                    if (newCookies.length() > 0) {
                                        newCookies.append("; ");
                                    }
                                    newCookies.append(trimmedPair);
                                }
                            }
                        }
                    } catch (Exception ce) {
                        Log.w(TAG, "   Error merging redirect WebView cookies: " + ce.getMessage());
                    }
                    finalCookies = newCookies.toString();

                    if (!finalCookies.isEmpty()) {
                        conn.setRequestProperty("Cookie", finalCookies);
                    }

                    if (headersObj != null) {
                        java.util.Iterator<String> keys = headersObj.keys();
                        while (keys.hasNext()) {
                            String key = keys.next();
                            if (!key.equalsIgnoreCase("Cookie") && !key.equalsIgnoreCase("Content-Type")) {
                                conn.setRequestProperty(key, headersObj.getString(key));
                            }
                        }
                    }

                    status = conn.getResponseCode();
                    Log.i(TAG, "   Redirect Response Status Code: " + status);
                }

                // Log final response headers (especially Set-Cookie) and store them in WebView CookieManager
                java.util.Map<String, java.util.List<String>> headerFields = conn.getHeaderFields();
                String currentUrl = conn.getURL().toExternalForm();
                for (java.util.Map.Entry<String, java.util.List<String>> entry : headerFields.entrySet()) {
                    String key = entry.getKey();
                    if (key != null && key.equalsIgnoreCase("Set-Cookie")) {
                        for (String cookieVal : entry.getValue()) {
                            Log.i(TAG, "   Response Set-Cookie: " + cookieVal);
                            try {
                                android.webkit.CookieManager.getInstance().setCookie(currentUrl, cookieVal);
                            } catch (Exception ce) {
                                Log.w(TAG, "   Error storing response cookie: " + ce.getMessage());
                            }
                        }
                        try {
                            android.webkit.CookieManager.getInstance().flush();
                        } catch (Exception ce) {}
                    }
                }

                // Read response
                BufferedReader br;
                if (status >= 400) {
                    br = new BufferedReader(new InputStreamReader(conn.getErrorStream()));
                } else {
                    br = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                }
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
                br.close();

                Log.i(TAG, "   Response Body size: " + sb.length() + " chars");

                JSObject result = new JSObject();
                result.put("status", status);
                result.put("data", sb.toString());
                call.resolve(result);

            } catch (Exception e) {
                Log.e(TAG, "   HTTP request failed", e);
                JSObject result = new JSObject();
                result.put("error", e.getMessage());
                call.resolve(result);
            }
        }).start();
    }

    @PluginMethod()
    public void downloadFile(PluginCall call) {
        String urlStr = call.getString("url", "");
        String filename = call.getString("filename", "download.pdf");

        if (urlStr.isEmpty()) {
            JSObject result = new JSObject();
            result.put("error", "URL required");
            call.resolve(result);
            return;
        }

        new Thread(() -> {
            try {
                URL url = new URL(urlStr);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(60000);

                int status = conn.getResponseCode();
                if (status != 200) {
                    JSObject result = new JSObject();
                    result.put("error", "HTTP " + status);
                    call.resolve(result);
                    return;
                }

                // Sauvegarder dans le dossier Downloads de l'app
                java.io.File downloadsDir = android.os.Environment.getExternalStoragePublicDirectory(
                    android.os.Environment.DIRECTORY_DOCUMENTS);
                if (!downloadsDir.exists()) downloadsDir.mkdirs();
                java.io.File outFile = new java.io.File(downloadsDir, filename);

                java.io.InputStream is = conn.getInputStream();
                java.io.FileOutputStream fos = new java.io.FileOutputStream(outFile);
                byte[] buffer = new byte[8192];
                int len;
                while ((len = is.read(buffer)) != -1) {
                    fos.write(buffer, 0, len);
                }
                fos.close();
                is.close();

                JSObject result = new JSObject();
                result.put("success", true);
                result.put("path", outFile.getAbsolutePath());
                call.resolve(result);

            } catch (Exception e) {
                Log.e(TAG, "downloadFile error", e);
                JSObject result = new JSObject();
                result.put("error", e.getMessage());
                call.resolve(result);
            }
        }).start();
    }

    @PluginMethod()
    public void showNotification(PluginCall call) {
        String title = call.getString("title", "Presse Scraper");
        String body = call.getString("body", "");
        String articleId = call.getString("articleId", "");

        try {
            android.app.NotificationManager notificationManager =
                (android.app.NotificationManager) getContext().getSystemService(android.content.Context.NOTIFICATION_SERVICE);

            // Create notification channel for Android O+
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                android.app.NotificationChannel channel = new android.app.NotificationChannel(
                    "presse_scraper", "Articles", android.app.NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("Notifications d'articles téléchargés");
                notificationManager.createNotificationChannel(channel);
            }

            // Build intent to open the app
            android.content.Intent intent = new android.content.Intent(getContext(), MainActivity.class);
            intent.setFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (articleId != null && !articleId.isEmpty()) {
                intent.putExtra("openArticleId", articleId);
            }

            android.app.PendingIntent pendingIntent = android.app.PendingIntent.getActivity(
                getContext(), 0, intent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);

            // Build notification
            androidx.core.app.NotificationCompat.Builder builder =
                new androidx.core.app.NotificationCompat.Builder(getContext(), "presse_scraper")
                    .setSmallIcon(android.R.drawable.ic_menu_info_details)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setPriority(androidx.core.app.NotificationCompat.PRIORITY_DEFAULT)
                    .setContentIntent(pendingIntent)
                    .setAutoCancel(true);

            notificationManager.notify((int) System.currentTimeMillis(), builder.build());

            JSObject result = new JSObject();
            result.put("success", true);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "showNotification error", e);
            JSObject result = new JSObject();
            result.put("error", e.getMessage());
            call.resolve(result);
        }
    }

    @PluginMethod()
    public void requestNotificationPermission(PluginCall call) {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
            // Android 13+ needs runtime permission
            if (getContext().checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                // Request permission via activity
                getActivity().requestPermissions(
                    new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 1001);
            }
        }
        JSObject result = new JSObject();
        result.put("success", true);
        call.resolve(result);
    }

    // ===== CLIENT-SIDE PDF GENERATION =====

    /**
     * Generates a PDF silently from an HTML string using Android's native print framework.
     * The PDF is saved to the app's cache directory (no extra permissions needed).
     */
    @PluginMethod()
    public void printHtmlToPdf(PluginCall call) {
        String html = call.getString("html", "");
        String filename = call.getString("filename", "article_" + System.currentTimeMillis() + ".pdf");

        if (html.isEmpty()) {
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("error", "Le contenu HTML est vide");
            call.resolve(result);
            return;
        }

        this.pendingCall = call;

        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                WebView printWebView = new WebView(getContext());
                printWebView.getSettings().setJavaScriptEnabled(true);

                // Premium CSS template for the PDF
                String styledHtml = "<html><head><meta charset='UTF-8'>" +
                    "<style>" +
                    "body { font-family: 'Georgia', serif; padding: 40px; color: #111; line-height: 1.8; font-size: 16px; }" +
                    "h1 { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 26px; font-weight: 700; color: #000; margin-bottom: 25px; line-height: 1.25; }" +
                    "p { margin-bottom: 16px; text-align: justify; }" +
                    "img { max-width: 100%; height: auto; display: block; margin: 20px auto; }" +
                    ".source { font-style: italic; color: #666; margin-bottom: 20px; font-size: 14px; }" +
                    "</style></head><body>" + html + "</body></html>";

                printWebView.loadDataWithBaseURL("file:///android_asset/", styledHtml, "text/html", "UTF-8", null);
                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        Log.d(TAG, "printHtmlToPdf: WebView page loaded, starting PDF generation");

                        PrintAttributes attributes = new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .setResolution(new PrintAttributes.Resolution("pdf", "pdf", 600, 600))
                            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                            .build();

                        PrintDocumentAdapter printAdapter = printWebView.createPrintDocumentAdapter(filename);

                        File pdfFile = new File(getContext().getCacheDir(), filename);
                        try {
                            String htmlFilename = filename.endsWith(".pdf") ? filename.substring(0, filename.length() - 4) + ".html" : filename + ".html";
                            File htmlFile = new File(getContext().getCacheDir(), htmlFilename);
                            java.io.FileOutputStream fos = new java.io.FileOutputStream(htmlFile);
                            fos.write(styledHtml.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                            fos.close();
                        } catch (Exception eHtml) {
                            Log.w(TAG, "printHtmlToPdf: failed to save HTML cache file", eHtml);
                        }

                        android.print.PDFPrintHelper.print(printAdapter, attributes, pdfFile, new android.print.PDFPrintHelper.PDFPrintCallback() {
                            @Override
                            public void onSuccess(String path) {
                                Log.d(TAG, "printHtmlToPdf: PDF saved to " + path);
                                JSObject ret = new JSObject();
                                ret.put("success", true);
                                ret.put("path", path);
                                call.resolve(ret);
                                printWebView.destroy();
                            }

                            @Override
                            public void onError(String error) {
                                Log.e(TAG, "printHtmlToPdf failed: " + error);
                                JSObject ret = new JSObject();
                                ret.put("success", false);
                                ret.put("error", error);
                                call.resolve(ret);
                                printWebView.destroy();
                            }
                        });
                    }
                });
            } catch (Exception e) {
                Log.e(TAG, "printHtmlToPdf: exception", e);
                JSObject ret = new JSObject();
                ret.put("success", false);
                ret.put("error", "Exception: " + e.getMessage());
                call.resolve(ret);
            }
        });
    }

    /**
     * Opens a local PDF file using the system's default PDF viewer via FileProvider.
     */
    @PluginMethod()
    public void openPdfFile(PluginCall call) {
        String path = call.getString("path", "");
        if (path.isEmpty()) {
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("error", "Chemin d'accès obligatoire");
            call.resolve(result);
            return;
        }

        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                File file = new File(path);
                if (!file.exists()) {
                    JSObject result = new JSObject();
                    result.put("success", false);
                    result.put("error", "Fichier PDF inexistant: " + path);
                    call.resolve(result);
                    return;
                }

                Uri fileUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    file
                );

                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(fileUri, "application/pdf");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                getContext().startActivity(intent);

                JSObject result = new JSObject();
                result.put("success", true);
                call.resolve(result);
            } catch (Exception e) {
                Log.e(TAG, "openPdfFile error", e);
                JSObject result = new JSObject();
                result.put("success", false);
                result.put("error", "Erreur ouverture PDF: " + e.getMessage());
                call.resolve(result);
            }
        });
    }

    /**
     * Retourne le User-Agent réel de la WebView Android de l'appareil.
     * Permet au JS d'utiliser un UA dynamique et authentique plutôt qu'une chaîne statique,
     * ce qui réduit le risque d'être détecté comme bot par Europresse.
     */
    @PluginMethod()
    public void getWebViewUserAgent(PluginCall call) {
        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                String ua = android.webkit.WebSettings.getDefaultUserAgent(getContext());
                JSObject result = new JSObject();
                result.put("userAgent", ua);
                call.resolve(result);
            } catch (Exception e) {
                Log.e(TAG, "getWebViewUserAgent error", e);
                // Fallback graceful — le JS utilisera son UA statique de secours
                JSObject result = new JSObject();
                result.put("userAgent", "");
                call.resolve(result);
            }
        });
    }

    // ===== STOCKAGE SÉCURISÉ DES IDENTIFIANTS =====

    private static final String CREDS_PREFS_FILE = "bnf_secure_prefs";
    private static final String KEY_USERNAME = "bnf_username";
    private static final String KEY_PASSWORD = "bnf_password";

    /**
     * Retourne une instance de SharedPreferences chiffrées via Android Keystore.
     * Le fichier de préférences est chiffré avec AES-256-GCM pour les valeurs
     * et AES-256-SIV pour les clés.
     */
    private SharedPreferences getEncryptedPrefs() {
        try {
            String masterKeyAlias = MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC);
            return EncryptedSharedPreferences.create(
                CREDS_PREFS_FILE,
                masterKeyAlias,
                getContext(),
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
        } catch (Throwable t) {
            Log.e(TAG, "Failed to initialize EncryptedSharedPreferences, using standard fallback", t);
            return getContext().getSharedPreferences("bnf_unsecure_prefs", android.content.Context.MODE_PRIVATE);
        }
    }

    /**
     * Enregistre les identifiants BnF de manière chiffrée dans le Keystore Android.
     * Appelé depuis JS : BnfLogin.saveCredentials({ username, password })
     */
    @PluginMethod()
    public void saveCredentials(PluginCall call) {
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        try {
            SharedPreferences prefs = getEncryptedPrefs();
            prefs.edit()
                .putString(KEY_USERNAME, username)
                .putString(KEY_PASSWORD, password)
                .apply();
            Log.d(TAG, "saveCredentials: identifiants enregistrés de manière sécurisée");
            JSObject result = new JSObject();
            result.put("success", true);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "saveCredentials error", e);
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("error", e.getMessage());
            call.resolve(result);
        }
    }

    /**
     * Récupère les identifiants BnF chiffrés depuis le Keystore Android.
     * Appelé depuis JS : BnfLogin.getCredentials()
     */
    @PluginMethod()
    public void getCredentials(PluginCall call) {
        try {
            SharedPreferences prefs = getEncryptedPrefs();
            String username = prefs.getString(KEY_USERNAME, "");
            String password = prefs.getString(KEY_PASSWORD, "");
            Log.d(TAG, "getCredentials: lecture OK, username=" + (username.isEmpty() ? "(vide)" : "(présent)"));
            JSObject result = new JSObject();
            result.put("username", username);
            result.put("password", password);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "getCredentials error", e);
            JSObject result = new JSObject();
            result.put("username", "");
            result.put("password", "");
            call.resolve(result);
        }
    }

    @PluginMethod()
    public void clearCredentials(PluginCall call) {
        try {
            SharedPreferences prefs = getEncryptedPrefs();
            prefs.edit()
                .remove(KEY_USERNAME)
                .remove(KEY_PASSWORD)
                .apply();
            Log.d(TAG, "clearCredentials: identifiants supprimés");
            JSObject result = new JSObject();
            result.put("success", true);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "clearCredentials error", e);
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("error", e.getMessage());
            call.resolve(result);
        }
    }

    @PluginMethod()
    public void downloadAndExtractBpcRules(PluginCall call) {
        String zipUrlStr = "https://gitflic.ru/project/magnolia1234/bpc_uploads/blob/raw?file=bypass-paywalls-chrome-clean-master.zip";
        Log.d(TAG, "downloadAndExtractBpcRules: starting download from " + zipUrlStr);

        new Thread(() -> {
            try {
                java.net.URL url = new java.net.URL(zipUrlStr);
                java.net.HttpURLConnection conn = (java.net.HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                conn.setInstanceFollowRedirects(true);

                int status = conn.getResponseCode();
                int redirects = 0;
                while ((status == 301 || status == 302 || status == 303 || status == 307 || status == 308) && redirects < 5) {
                    redirects++;
                    String location = conn.getHeaderField("Location");
                    url = new java.net.URL(url, location);
                    conn = (java.net.HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(30000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                    conn.setInstanceFollowRedirects(true);
                    status = conn.getResponseCode();
                }

                Log.d(TAG, "downloadAndExtractBpcRules: HTTP status=" + status);

                if (status != 200) {
                    JSObject result = new JSObject();
                    result.put("success", false);
                    result.put("error", "HTTP error " + status + " during zip download");
                    call.resolve(result);
                    return;
                }

                java.io.InputStream is = conn.getInputStream();
                java.util.zip.ZipInputStream zis = new java.util.zip.ZipInputStream(is);
                java.util.zip.ZipEntry entry;

                String sitesJs = null;
                String contentScriptJs = null;
                String contentScriptFrJs = null;

                byte[] buffer = new byte[8192];

                while ((entry = zis.getNextEntry()) != null) {
                    String name = entry.getName();
                    if (name.endsWith("sites.js")) {
                        sitesJs = readEntryToString(zis, buffer);
                        Log.d(TAG, "Extracted sites.js: " + sitesJs.length() + " chars");
                    } else if (name.endsWith("contentScript.js")) {
                        contentScriptJs = readEntryToString(zis, buffer);
                        Log.d(TAG, "Extracted contentScript.js: " + contentScriptJs.length() + " chars");
                    } else if (name.endsWith("cs_local/contentScript_fr.js") || name.endsWith("contentScript_fr.js")) {
                        contentScriptFrJs = readEntryToString(zis, buffer);
                        Log.d(TAG, "Extracted contentScript_fr.js: " + contentScriptFrJs.length() + " chars");
                    }
                    zis.closeEntry();
                }
                zis.close();
                is.close();

                if (sitesJs == null || contentScriptJs == null || contentScriptFrJs == null) {
                    JSObject result = new JSObject();
                    result.put("success", false);
                    result.put("error", "Could not find all required files in the zip");
                    call.resolve(result);
                    return;
                }

                JSObject result = new JSObject();
                result.put("success", true);
                result.put("sites_js", sitesJs);
                result.put("script_js", contentScriptJs);
                result.put("script_fr_js", contentScriptFrJs);
                call.resolve(result);

            } catch (Exception e) {
                Log.e(TAG, "downloadAndExtractBpcRules error", e);
                JSObject result = new JSObject();
                result.put("success", false);
                result.put("error", e.getMessage());
                call.resolve(result);
            }
        }).start();
    }

    // ===== AUTO-UPDATE =====

    @PluginMethod()
    public void getAppVersion(PluginCall call) {
        try {
            String versionName = getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0).versionName;
            int versionCode = getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0).versionCode;
            JSObject result = new JSObject();
            result.put("versionName", versionName);
            result.put("versionCode", versionCode);
            call.resolve(result);
        } catch (Exception e) {
            JSObject result = new JSObject();
            result.put("error", e.getMessage());
            call.resolve(result);
        }
    }

    @PluginMethod()
    public void downloadApk(PluginCall call) {
        String urlStr = call.getString("url", "");
        if (urlStr.isEmpty()) {
            JSObject result = new JSObject();
            result.put("error", "URL required");
            call.resolve(result);
            return;
        }

        new Thread(() -> {
            try {
                URL url = new URL(urlStr);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(120000);

                int status = conn.getResponseCode();
                if (status != 200) {
                    JSObject result = new JSObject();
                    result.put("error", "HTTP " + status);
                    call.resolve(result);
                    return;
                }

                // Download to app cache
                java.io.File updatesDir = new java.io.File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists()) updatesDir.mkdirs();
                java.io.File apkFile = new java.io.File(updatesDir, "presse-scraper-update.apk");
                if (apkFile.exists()) apkFile.delete();

                java.io.InputStream is = conn.getInputStream();
                java.io.FileOutputStream fos = new java.io.FileOutputStream(apkFile);
                byte[] buffer = new byte[8192];
                int len;
                while ((len = is.read(buffer)) != -1) {
                    fos.write(buffer, 0, len);
                }
                fos.close();
                is.close();

                JSObject result = new JSObject();
                result.put("success", true);
                result.put("path", apkFile.getAbsolutePath());
                call.resolve(result);

            } catch (Exception e) {
                Log.e(TAG, "downloadApk error", e);
                JSObject result = new JSObject();
                result.put("error", e.getMessage());
                call.resolve(result);
            }
        }).start();
    }

    @PluginMethod()
    public void installApk(PluginCall call) {
        String filePath = call.getString("path", "");
        if (filePath.isEmpty()) {
            JSObject result = new JSObject();
            result.put("error", "Path required");
            call.resolve(result);
            return;
        }

        try {
            java.io.File updatesDir = new java.io.File(getContext().getCacheDir(), "updates");
            java.io.File apkFile = new java.io.File(filePath);
            if (!apkFile.exists() || !apkFile.getCanonicalPath().startsWith(updatesDir.getCanonicalPath()) || !apkFile.getName().endsWith(".apk")) {
                JSObject result = new JSObject();
                result.put("error", "Fichier APK invalide ou introuvable");
                call.resolve(result);
                return;
            }

            Uri apkUri = FileProvider.getUriForFile(getContext(),
                getContext().getPackageName() + ".fileprovider", apkFile);

            Intent intent = new Intent(Intent.ACTION_INSTALL_PACKAGE);
            intent.setData(apkUri);
            intent.setFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);

            JSObject result = new JSObject();
            result.put("success", true);
            call.resolve(result);

        } catch (Exception e) {
            Log.e(TAG, "installApk error", e);
            JSObject result = new JSObject();
            result.put("error", e.getMessage());
            call.resolve(result);
        }
    }

    @PluginMethod()
    public void fetchHtmlViaWebView(PluginCall call) {
        String url = call.getString("url", "");
        String userAgent = call.getString("userAgent", null);

        if (url.isEmpty()) {
            call.reject("URL is required");
            return;
        }

        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                WebView tempWebView = new WebView(getContext());
                tempWebView.getSettings().setJavaScriptEnabled(true);
                tempWebView.getSettings().setDomStorageEnabled(true);
                tempWebView.getSettings().setDatabaseEnabled(true);
                try {
                    android.webkit.CookieManager.getInstance().setAcceptCookie(true);
                    android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(tempWebView, true);
                } catch (Exception ignored) {}
                
                // Emulate realistic viewport so anti-bot challenges don't reject 0x0 headless views
                tempWebView.layout(0, 0, 1080, 2400);

                if (userAgent != null && !userAgent.isEmpty()) {
                    tempWebView.getSettings().setUserAgentString(userAgent);
                }

                // Add a timeout of 15 seconds
                Handler timeoutHandler = new Handler(Looper.getMainLooper());
                final boolean[] resolved = {false};
                final int[] challengeAttempts = {0};
                
                Runnable timeoutRunnable = new Runnable() {
                    @Override
                    public void run() {
                        if (resolved[0]) return;
                        resolved[0] = true;
                        Log.w(TAG, "fetchHtmlViaWebView: Timeout reached for " + url);
                        
                        // Try to get what's loaded so far
                        tempWebView.evaluateJavascript(
                            "(function() { return document.documentElement.outerHTML; })()",
                            value -> {
                                JSObject result = new JSObject();
                                try {
                                    String html = "";
                                    if (value != null && !value.equals("null")) {
                                        html = new org.json.JSONTokener(value).nextValue().toString();
                                    }
                                    result.put("status", 200);
                                    result.put("data", html);
                                    result.put("timeout", true);
                                    call.resolve(result);
                                } catch (Exception ex) {
                                    result.put("status", 500);
                                    result.put("error", "Timeout occurred and extraction failed: " + ex.getMessage());
                                    call.resolve(result);
                                }
                                tempWebView.destroy();
                            }
                        );
                    }
                };
                timeoutHandler.postDelayed(timeoutRunnable, 15000);

                tempWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String loadedUrl) {
                        super.onPageFinished(view, loadedUrl);
                        Log.d(TAG, "fetchHtmlViaWebView: finished loading " + loadedUrl);
                        
                        if (resolved[0]) return;

                        // Check if the page is currently displaying an Akamai / Cloudflare / DataDome challenge
                        view.evaluateJavascript(
                            "(function() { " +
                            "  var body = document.body ? document.body.innerHTML : '';" +
                            "  var title = document.title ? document.title.toLowerCase() : '';" +
                            "  var isChallenge = !!document.getElementById('sec-if-cpt-container') || " +
                            "                    body.indexOf('sec-if-cpt') !== -1 || " +
                            "                    body.indexOf('sec-cpt') !== -1 || " +
                            "                    body.indexOf('captcha-delivery') !== -1 || " +
                            "                    body.indexOf('geo.captcha-delivery.com') !== -1 || " +
                            "                    !!document.getElementById('cmsg') || " +
                            "                    title.indexOf('just a moment') !== -1;" +
                            "  return JSON.stringify({ isChallenge: isChallenge, html: document.documentElement.outerHTML });" +
                            "})()",
                            value -> {
                                try {
                                    String jsonStr = "";
                                    if (value != null && !value.equals("null")) {
                                        jsonStr = new org.json.JSONTokener(value).nextValue().toString();
                                    }
                                    org.json.JSONObject obj = new org.json.JSONObject(jsonStr);
                                    boolean isChallenge = obj.optBoolean("isChallenge", false);
                                    String html = obj.optString("html", "");

                                    // If anti-bot challenge is running, wait for it to solve and reload (up to 4 times)
                                    if (isChallenge && challengeAttempts[0] < 4) {
                                        challengeAttempts[0]++;
                                        Log.d(TAG, "fetchHtmlViaWebView: Security challenge running, waiting for reload... attempt " + challengeAttempts[0]);
                                        timeoutHandler.postDelayed(() -> {
                                            if (!resolved[0]) {
                                                view.evaluateJavascript(
                                                    "(function() { " +
                                                    "  var body = document.body ? document.body.innerHTML : '';" +
                                                    "  var title = document.title ? document.title.toLowerCase() : '';" +
                                                    "  var isChallenge = !!document.getElementById('sec-if-cpt-container') || " +
                                                    "                    body.indexOf('sec-if-cpt') !== -1 || " +
                                                    "                    body.indexOf('sec-cpt') !== -1 || " +
                                                    "                    body.indexOf('captcha-delivery') !== -1 || " +
                                                    "                    body.indexOf('geo.captcha-delivery.com') !== -1 || " +
                                                    "                    !!document.getElementById('cmsg') || " +
                                                    "                    title.indexOf('just a moment') !== -1;" +
                                                    "  return JSON.stringify({ isChallenge: isChallenge, html: document.documentElement.outerHTML });" +
                                                    "})()",
                                                    v -> {
                                                        try {
                                                            String s = (v != null && !v.equals("null")) ? new org.json.JSONTokener(v).nextValue().toString() : "";
                                                            org.json.JSONObject o = new org.json.JSONObject(s);
                                                            if (!o.optBoolean("isChallenge", true) && !resolved[0]) {
                                                                resolved[0] = true;
                                                                timeoutHandler.removeCallbacks(timeoutRunnable);
                                                                JSObject res = new JSObject();
                                                                res.put("status", 200);
                                                                res.put("data", o.optString("html", ""));
                                                                call.resolve(res);
                                                                view.destroy();
                                                            }
                                                        } catch (Exception ignored) {}
                                                    }
                                                );
                                            }
                                        }, 2500);
                                        return;
                                    }

                                    if (resolved[0]) return;
                                    timeoutHandler.removeCallbacks(timeoutRunnable);
                                    resolved[0] = true;

                                    try {
                                        File dbg = new File(getContext().getCacheDir(), "debug_raw.html");
                                        java.io.FileOutputStream fos = new java.io.FileOutputStream(dbg);
                                        fos.write(html.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                                        fos.close();
                                    } catch (Exception ignored) {}

                                    JSObject result = new JSObject();
                                    result.put("status", 200);
                                    result.put("data", html);
                                    call.resolve(result);
                                    view.destroy();
                                } catch (Exception e) {
                                    Log.e(TAG, "fetchHtmlViaWebView eval error", e);
                                    if (!resolved[0]) {
                                        timeoutHandler.removeCallbacks(timeoutRunnable);
                                        resolved[0] = true;
                                        call.reject(e.getMessage());
                                        view.destroy();
                                    }
                                }
                            }
                        );
                    }

                    @Override
                    public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                        super.onReceivedError(view, errorCode, description, failingUrl);
                        Log.e(TAG, "fetchHtmlViaWebView error: " + description + " for " + failingUrl);
                        if (resolved[0]) return;
                        timeoutHandler.removeCallbacks(timeoutRunnable);
                        resolved[0] = true;
                        
                        JSObject result = new JSObject();
                        result.put("status", errorCode);
                        result.put("error", description);
                        call.resolve(result);
                        view.destroy();
                    }
                });

                Log.d(TAG, "fetchHtmlViaWebView: loading " + url);
                tempWebView.loadUrl(url);

            } catch (Exception e) {
                Log.e(TAG, "fetchHtmlViaWebView initialization error", e);
                call.reject(e.getMessage());
            }
        });
    }

    private String readEntryToString(java.util.zip.ZipInputStream zis, byte[] buffer) throws java.io.IOException {
        java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
        int len;
        while ((len = zis.read(buffer)) != -1) {
            baos.write(buffer, 0, len);
        }
        return baos.toString("UTF-8");
    }
}
