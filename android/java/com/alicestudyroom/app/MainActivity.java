package com.alicestudyroom.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final String VIRTUAL_HOST = "appassets.androidplatform.net";
    private static final String VIRTUAL_ORIGIN = "https://" + VIRTUAL_HOST;
    private static final String ENTRY_URL = VIRTUAL_ORIGIN + "/index.html";
    private static final int FILE_CHOOSER_REQ = 4102;
    private static final int BG_COLOR = Color.parseColor("#100C14");

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null) {
            window.getDecorView().setBackgroundColor(BG_COLOR);
            window.setStatusBarColor(BG_COLOR);
            window.setNavigationBarColor(BG_COLOR);
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG_COLOR);
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        webView = new WebView(this);
        webView.setBackgroundColor(BG_COLOR);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setWebViewClient(new LocalAssetWebViewClient());
        webView.setWebChromeClient(new StudyRoomChromeClient());

        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);

        if (savedInstanceState == null) {
            webView.loadUrl(ENTRY_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('pagehide'));", null);
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        ioExecutor.shutdownNow();
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){ return (typeof window.__ALICE_HANDLE_BACK__ === 'function' && window.__ALICE_HANDLE_BACK__()) ? '1' : '0'; })()",
                value -> {
                    if (!"\"1\"".equals(value)) {
                        if (webView != null && webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            finish();
                        }
                    }
                }
        );
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQ) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    ClipData clip = data.getClipData();
                    if (clip != null && clip.getItemCount() > 0) {
                        results = new Uri[clip.getItemCount()];
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            results[i] = clip.getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    } else {
                        results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private void notifyNativeSave(boolean ok, String message) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String escaped = message
                    .replace("\\", "\\\\")
                    .replace("'", "\\'")
                    .replace("\n", " ");
            String js = "if (typeof window.__ALICE_ON_NATIVE_SAVE__ === 'function') { "
                    + "window.__ALICE_ON_NATIVE_SAVE__(" + (ok ? "true" : "false") + ", '" + escaped + "'); }";
            webView.evaluateJavascript(js, null);
        });
    }

    private void notifyNativeHttp(String reqId, int status, String retryAfter, String bodyB64, String errMsg) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String safeId = reqId.replaceAll("[^a-zA-Z0-9_-]", "");
            String safeRetry = retryAfter.replaceAll("[^0-9.]", "");
            String errB64 = errMsg.isEmpty()
                    ? ""
                    : Base64.encodeToString(errMsg.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
            String js = "if (typeof window.__ALICE_ON_NATIVE_HTTP__ === 'function') { "
                    + "window.__ALICE_ON_NATIVE_HTTP__('" + safeId + "', " + status + ", '"
                    + safeRetry + "', '" + bodyB64 + "', '" + errB64 + "'); }";
            webView.evaluateJavascript(js, null);
        });
    }

    private static byte[] readBoundedStream(InputStream is, int maxBytes) throws IOException {
        if (is == null) return new byte[0];
        try (InputStream in = is; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) {
                    throw new IOException("Response exceeded size limit");
                }
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        }
    }

    private static final String PREFS_NAME = "alice_study_room_store";

    private final class AndroidBridge {
        @JavascriptInterface
        public String getGeminiApiKey() {
            return ApiConfig.GEMINI_API_KEY != null ? ApiConfig.GEMINI_API_KEY : "";
        }

        @JavascriptInterface
        public String getPersistentItem(String key) {
            if (key == null || key.isEmpty()) return "";
            try {
                String val = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(key, "");
                return val != null ? val : "";
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean setPersistentItem(String key, String value) {
            if (key == null || key.isEmpty()) return false;
            try {
                return getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                        .edit()
                        .putString(key, value != null ? value : "")
                        .commit();
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean removePersistentItem(String key) {
            if (key == null || key.isEmpty()) return false;
            try {
                return getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                        .edit()
                        .remove(key)
                        .commit();
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void httpPostJsonAsync(String reqId, String urlStr, String headersJson, String bodyJson, int timeoutMs) {
            if (reqId == null || reqId.isEmpty()) return;
            ioExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    if (urlStr == null || (!urlStr.startsWith("https://") && !urlStr.startsWith("http://"))) {
                        notifyNativeHttp(reqId, 0, "", "", "Invalid URL scheme (must be http:// or https://)");
                        return;
                    }
                    int clampedTimeout = Math.max(2000, Math.min(timeoutMs > 0 ? timeoutMs : 20000, 60000));
                    URL url = new URL(urlStr);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("POST");
                    conn.setConnectTimeout(clampedTimeout);
                    conn.setReadTimeout(clampedTimeout);
                    conn.setDoOutput(true);
                    conn.setDoInput(true);
                    conn.setUseCaches(false);
                    conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

                    if (headersJson != null && !headersJson.isEmpty()) {
                        JSONObject hdrs = new JSONObject(headersJson);
                        Iterator<String> keys = hdrs.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            String v = hdrs.optString(k, "");
                            if (!k.isEmpty() && !v.isEmpty()) {
                                conn.setRequestProperty(k, v);
                            }
                        }
                    }

                    byte[] payloadBytes = (bodyJson != null ? bodyJson : "{}").getBytes(StandardCharsets.UTF_8);
                    conn.setFixedLengthStreamingMode(payloadBytes.length);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(payloadBytes);
                    }

                    int status = conn.getResponseCode();
                    String retryAfter = conn.getHeaderField("Retry-After");
                    InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    byte[] respBytes = readBoundedStream(is, 12 * 1024 * 1024);
                    String bodyB64 = Base64.encodeToString(respBytes, Base64.NO_WRAP);
                    notifyNativeHttp(reqId, status, retryAfter != null ? retryAfter : "", bodyB64, "");
                } catch (Exception e) {
                    String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                    notifyNativeHttp(reqId, 0, "", "", msg);
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }

        @JavascriptInterface
        public void saveSelfiePng(String base64Png, String filename) {
            if (base64Png == null || base64Png.isEmpty()) {
                notifyNativeSave(false, "⚠️ Empty selfie data");
                return;
            }
            ioExecutor.execute(() -> {
                try {
                    byte[] bytes = Base64.decode(base64Png, Base64.DEFAULT);
                    String safeName = sanitizeFilename(filename);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/AliceStudyRoom");
                        values.put(MediaStore.Images.Media.IS_PENDING, 1);

                        ContentResolver resolver = getContentResolver();
                        Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) {
                            throw new IOException("MediaStore insert returned null");
                        }
                        try (OutputStream out = resolver.openOutputStream(uri)) {
                            if (out == null) {
                                throw new IOException("Could not open output stream");
                            }
                            out.write(bytes);
                        }
                        values.clear();
                        values.put(MediaStore.Images.Media.IS_PENDING, 0);
                        resolver.update(uri, values, null, null);
                        notifyNativeSave(true, "📸 Saved to Pictures/AliceStudyRoom!");
                    } else {
                        File dir = null;
                        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
                            @SuppressWarnings("deprecation")
                            File pub = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES);
                            dir = new File(pub, "AliceStudyRoom");
                        } else {
                            File appPics = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                            dir = appPics != null ? new File(appPics, "AliceStudyRoom") : new File(getFilesDir(), "AliceStudyRoom");
                        }
                        if (!dir.exists() && !dir.mkdirs()) {
                            throw new IOException("Failed to create output directory");
                        }
                        File outFile = new File(dir, safeName);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                        }
                        MediaScannerConnection.scanFile(
                                getApplicationContext(),
                                new String[]{outFile.getAbsolutePath()},
                                new String[]{"image/png"},
                                null
                        );
                        notifyNativeSave(true, "📸 Saved selfie as " + safeName);
                    }
                } catch (Exception e) {
                    notifyNativeSave(false, "⚠️ Could not save selfie");
                }
            });
        }

        @JavascriptInterface
        public void saveBackupJson(String jsonText, String filename) {
            if (jsonText == null || jsonText.trim().isEmpty()) {
                notifyNativeSave(false, "⚠️ Empty backup data");
                return;
            }
            ioExecutor.execute(() -> {
                try {
                    byte[] bytes = jsonText.getBytes(StandardCharsets.UTF_8);
                    String safeName = sanitizeJsonFilename(filename);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/AliceStudyRoom");
                        values.put(MediaStore.Downloads.IS_PENDING, 1);

                        ContentResolver resolver = getContentResolver();
                        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) {
                            throw new IOException("MediaStore.Downloads insert returned null");
                        }
                        try (OutputStream out = resolver.openOutputStream(uri)) {
                            if (out == null) {
                                throw new IOException("Could not open backup output stream");
                            }
                            out.write(bytes);
                        }
                        values.clear();
                        values.put(MediaStore.Downloads.IS_PENDING, 0);
                        resolver.update(uri, values, null, null);
                        notifyNativeSave(true, "💾 Saved backup to Downloads/AliceStudyRoom/" + safeName);
                    } else {
                        File dir;
                        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
                            @SuppressWarnings("deprecation")
                            File pub = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                            dir = new File(pub, "AliceStudyRoom");
                        } else {
                            File appDl = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                            dir = appDl != null ? new File(appDl, "AliceStudyRoom") : new File(getFilesDir(), "AliceStudyRoom");
                        }
                        if (!dir.exists() && !dir.mkdirs()) {
                            throw new IOException("Failed to create backup directory");
                        }
                        File outFile = new File(dir, safeName);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                        }
                        MediaScannerConnection.scanFile(
                                getApplicationContext(),
                                new String[]{outFile.getAbsolutePath()},
                                new String[]{"application/json"},
                                null
                        );
                        notifyNativeSave(true, "💾 Saved backup as " + safeName);
                    }
                } catch (Exception e) {
                    notifyNativeSave(false, "⚠️ Could not save backup JSON");
                }
            });
        }

        @JavascriptInterface
        public void saveZipToDownloads(String base64Zip, String filename) {
            if (base64Zip == null || base64Zip.trim().isEmpty()) {
                notifyNativeSave(false, "⚠️ Empty Portrait Pack data");
                return;
            }
            ioExecutor.execute(() -> {
                try {
                    byte[] bytes = Base64.decode(base64Zip, Base64.DEFAULT);
                    String safeName = sanitizeZipFilename(filename);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Downloads.MIME_TYPE, "application/zip");
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/AliceStudyRoom");
                        values.put(MediaStore.Downloads.IS_PENDING, 1);

                        ContentResolver resolver = getContentResolver();
                        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) {
                            throw new IOException("MediaStore.Downloads insert returned null");
                        }
                        try (OutputStream out = resolver.openOutputStream(uri)) {
                            if (out == null) {
                                throw new IOException("Could not open zip output stream");
                            }
                            out.write(bytes);
                        }
                        values.clear();
                        values.put(MediaStore.Downloads.IS_PENDING, 0);
                        resolver.update(uri, values, null, null);
                        notifyNativeSave(true, "📦 Saved Portrait Pack to Downloads/AliceStudyRoom/" + safeName);
                    } else {
                        File dir;
                        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
                            @SuppressWarnings("deprecation")
                            File pub = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                            dir = new File(pub, "AliceStudyRoom");
                        } else {
                            File appDl = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                            dir = appDl != null ? new File(appDl, "AliceStudyRoom") : new File(getFilesDir(), "AliceStudyRoom");
                        }
                        if (!dir.exists() && !dir.mkdirs()) {
                            throw new IOException("Failed to create Portrait Pack directory");
                        }
                        File outFile = new File(dir, safeName);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                        }
                        MediaScannerConnection.scanFile(
                                getApplicationContext(),
                                new String[]{outFile.getAbsolutePath()},
                                new String[]{"application/zip"},
                                null
                        );
                        notifyNativeSave(true, "📦 Saved Portrait Pack as " + safeName);
                    }
                } catch (Exception e) {
                    notifyNativeSave(false, "⚠️ Could not save Portrait Pack .zip");
                }
            });
        }

        @JavascriptInterface
        public void saveCsvToDownloads(String csvText, String filename) {
            if (csvText == null || csvText.trim().isEmpty()) {
                notifyNativeSave(false, "⚠️ Empty CSV data");
                return;
            }
            ioExecutor.execute(() -> {
                try {
                    byte[] bytes = csvText.getBytes(StandardCharsets.UTF_8);
                    String safeName = sanitizeCsvFilename(filename);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Downloads.MIME_TYPE, "text/csv");
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/AliceStudyRoom");
                        values.put(MediaStore.Downloads.IS_PENDING, 1);

                        ContentResolver resolver = getContentResolver();
                        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) {
                            throw new IOException("MediaStore.Downloads insert returned null");
                        }
                        try (OutputStream out = resolver.openOutputStream(uri)) {
                            if (out == null) {
                                throw new IOException("Could not open CSV output stream");
                            }
                            out.write(bytes);
                        }
                        values.clear();
                        values.put(MediaStore.Downloads.IS_PENDING, 0);
                        resolver.update(uri, values, null, null);
                        notifyNativeSave(true, "📊 Saved Mood CSV to Downloads/AliceStudyRoom/" + safeName);
                    } else {
                        File dir;
                        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
                            @SuppressWarnings("deprecation")
                            File pub = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                            dir = new File(pub, "AliceStudyRoom");
                        } else {
                            File appDl = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                            dir = appDl != null ? new File(appDl, "AliceStudyRoom") : new File(getFilesDir(), "AliceStudyRoom");
                        }
                        if (!dir.exists() && !dir.mkdirs()) {
                            throw new IOException("Failed to create CSV directory");
                        }
                        File outFile = new File(dir, safeName);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                        }
                        MediaScannerConnection.scanFile(
                                getApplicationContext(),
                                new String[]{outFile.getAbsolutePath()},
                                new String[]{"text/csv"},
                                null
                        );
                        notifyNativeSave(true, "📊 Saved Mood CSV as " + safeName);
                    }
                } catch (Exception e) {
                    notifyNativeSave(false, "⚠️ Could not save Mood CSV");
                }
            });
        }

        @JavascriptInterface
        public String getClipboardText() {
            try {
                final java.util.concurrent.FutureTask<String> task = new java.util.concurrent.FutureTask<>(() -> {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm == null || !cm.hasPrimaryClip()) return "";
                    ClipData clip = cm.getPrimaryClip();
                    if (clip == null || clip.getItemCount() == 0) return "";
                    CharSequence text = clip.getItemAt(0).coerceToText(MainActivity.this);
                    return text != null ? text.toString() : "";
                });
                if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) {
                    task.run();
                } else {
                    runOnUiThread(task);
                }
                String res = task.get(1500, java.util.concurrent.TimeUnit.MILLISECONDS);
                return res != null ? res : "";
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean setClipboardText(String label, String text) {
            try {
                final String safeLabel = (label == null || label.trim().isEmpty()) ? "AliceStudyRoom" : label.trim();
                final String safeText = text != null ? text : "";
                final java.util.concurrent.FutureTask<Boolean> task = new java.util.concurrent.FutureTask<>(() -> {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm == null) return false;
                    cm.setPrimaryClip(ClipData.newPlainText(safeLabel, safeText));
                    return true;
                });
                if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) {
                    task.run();
                } else {
                    runOnUiThread(task);
                }
                return Boolean.TRUE.equals(task.get(1500, java.util.concurrent.TimeUnit.MILLISECONDS));
            } catch (Exception e) {
                return false;
            }
        }
    }

    private static String sanitizeFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty())
                ? "alice-selfie-9x16.png"
                : raw.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!base.toLowerCase(Locale.US).endsWith(".png")) {
            base = base + ".png";
        }
        return base;
    }

    private static String sanitizeJsonFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty())
                ? "alice-memory-session.json"
                : raw.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!base.toLowerCase(Locale.US).endsWith(".json")) {
            base = base + ".json";
        }
        return base;
    }

    private static String sanitizeZipFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty())
                ? "alice-portrait-pack.zip"
                : raw.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!base.toLowerCase(Locale.US).endsWith(".zip")) {
            base = base + ".zip";
        }
        return base;
    }

    private static String sanitizeCsvFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty())
                ? "alice-mood-log.csv"
                : raw.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!base.toLowerCase(Locale.US).endsWith(".csv")) {
            base = base + ".csv";
        }
        return base;
    }

    private final class StudyRoomChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> callback,
                FileChooserParams fileChooserParams
        ) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
            }
            filePathCallback = callback;

            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            String pickerTitle = "Choose File";
            String resolvedType = "*/*";
            boolean isMulti = false;
            if (fileChooserParams != null) {
                if (fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    isMulti = true;
                }
                String[] accepts = fileChooserParams.getAcceptTypes();
                if (accepts != null && accepts.length > 0) {
                    String joined = String.join(",", accepts).toLowerCase(Locale.US);
                    if (joined.contains(".zip") || joined.contains("zip")) {
                        resolvedType = "*/*";
                        if (joined.contains("image/")) {
                            intent.putExtra(
                                    Intent.EXTRA_MIME_TYPES,
                                    new String[]{"application/zip", "application/x-zip-compressed", "image/*"}
                            );
                            pickerTitle = "Choose Pack (.zip / Card) or Pose Images";
                        } else {
                            pickerTitle = "Choose Portrait Pack (.zip / .png)";
                        }
                    } else if (joined.contains("image/")) {
                        resolvedType = "image/*";
                        pickerTitle = isMulti ? "Choose Pose Pack Images" : "Choose Reference Photo";
                    } else if (joined.contains("audio/") || joined.contains(".mp3") || joined.contains(".wav") || joined.contains(".ogg")) {
                        resolvedType = "audio/*";
                        pickerTitle = "Choose Voice Clip(s)";
                    } else if (joined.contains("json")) {
                        resolvedType = "*/*";
                        pickerTitle = "Choose Backup JSON";
                    }
                }
            }
            intent.setType(resolvedType);
            try {
                startActivityForResult(Intent.createChooser(intent, pickerTitle), FILE_CHOOSER_REQ);
                return true;
            } catch (ActivityNotFoundException e) {
                filePathCallback = null;
                return false;
            }
        }
    }

    private final class LocalAssetWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())
                    || !VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) {
                return super.shouldInterceptRequest(view, request);
            }

            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }
            String cleanPath = path.startsWith("/") ? path.substring(1) : path;
            if (cleanPath.contains("..") || cleanPath.contains("\\")) {
                return textResponse(403, "Forbidden");
            }

            try {
                InputStream is = getAssets().open("www/" + cleanPath);
                String mime = guessMimeType(cleanPath);
                String encoding = isTextMime(mime) ? "UTF-8" : null;
                Map<String, String> headers = new HashMap<>();
                headers.put("Access-Control-Allow-Origin", VIRTUAL_ORIGIN);
                headers.put("X-Content-Type-Options", "nosniff");
                headers.put("Cache-Control", cleanPath.endsWith(".html")
                        ? "no-cache"
                        : "public, max-age=31536000, immutable");
                return new WebResourceResponse(mime, encoding, 200, "OK", headers, is);
            } catch (IOException e) {
                return textResponse(404, "Not Found");
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) return false;
            if ("https".equalsIgnoreCase(uri.getScheme()) && VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) {
                return false;
            }
            if ("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                } catch (ActivityNotFoundException ignored) {
                    return true;
                }
            }
            return false;
        }

        private WebResourceResponse textResponse(int code, String msg) {
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    code,
                    msg,
                    headers,
                    new ByteArrayInputStream(msg.getBytes(StandardCharsets.UTF_8))
            );
        }
    }

    private static String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".aac")) return "audio/aac";
        if (lower.endsWith(".webm")) return "audio/webm";
        return "application/octet-stream";
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/")
                || "application/javascript".equals(mime)
                || "application/json".equals(mime)
                || "image/svg+xml".equals(mime);
    }
}
