package com.grandline.binder;

import android.Manifest;
import android.content.ClipData;
import android.provider.MediaStore;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Grand Line Binder: wraps the same index.html used by the web page.
 * Card data, prices, the banned list and tournament decks are fetched live,
 * so new sets appear without updating the app.
 */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 11, REQ_CAMERA = 12;
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingCamera;
    private Uri cameraUri;   // where the camera app saves a photo taken from a file picker

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B1630);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebChromeClient(new WebChromeClient() {
            // Card scanner: let the page use the camera once the user allows it
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean camera = false;
                    for (String r : request.getResources())
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) camera = true;
                    if (!camera) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        pendingCamera = request;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                    }
                });
            }

            // "Choose file" buttons (backup files, CSV import, scanning a photo)
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    Intent i = params.createIntent();
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    Intent cam = cameraIntent(params);
                    if (cam != null && params.isCaptureEnabled()) { startActivityForResult(cam, REQ_FILE); return true; } // "Take a photo"
                    Intent chooser = Intent.createChooser(i, "Choose a file");
                    if (cam != null) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam});           // offer the camera too
                    startActivityForResult(chooser, REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("file".equals(u.getScheme())) return false;
                // open outside links (TCGplayer, Limitless TCG...) in the phone's browser
                startActivity(new Intent(Intent.ACTION_VIEW, u));
                return true;
            }
        });

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else loadPage();
    }

    /** Camera app intent that saves a full-size photo for a picture file picker (null if not possible). */
    private Intent cameraIntent(WebChromeClient.FileChooserParams params) {
        boolean images = false;
        for (String t : params.getAcceptTypes()) if (t == null || t.isEmpty() || t.startsWith("image")) images = true;
        if (!images || checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return null;
        try {
            File dir = new File(getCacheDir(), "shared");
            dir.mkdirs();
            File f = new File(dir, "capture-" + System.currentTimeMillis() + ".jpg");
            f.createNewFile();
            cameraUri = Uri.parse("content://" + SharedFiles.AUTHORITY + "/" + f.getName());
            Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
            cam.setClipData(ClipData.newRawUri("", cameraUri));
            cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            return cam.resolveActivity(getPackageManager()) != null ? cam : null;
        } catch (Exception e) { return null; }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == REQ_CAMERA && pendingCamera != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED)
                pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingCamera.deny();
            pendingCamera = null;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == REQ_FILE && fileCallback != null) {
            Uri[] picked = WebChromeClient.FileChooserParams.parseResult(result, data);
            if (result == RESULT_OK && (picked == null || picked.length == 0) && cameraUri != null) {
                File shot = new File(new File(getCacheDir(), "shared"), cameraUri.getLastPathSegment());
                if (shot.length() > 0) picked = new Uri[]{cameraUri};   // a photo taken with the camera app
            }
            cameraUri = null;
            fileCallback.onReceiveValue(picked);
            fileCallback = null;
            return;
        }
        super.onActivityResult(code, result, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        // Back steps through the app: closes a window or the side menu, then goes to the previous page.
        // Only when there is nothing left to go back to does it leave the app.
        web.evaluateJavascript(
            "(function(){try{if(window.glbBack)return window.glbBack()?1:0;" +
            "var d=document.getElementById('dlg');if(d&&d.open){d.close();return 1}" +
            "var a=document.getElementById('side');if(a&&a.classList.contains('open')){a.classList.remove('open');return 1}}catch(e){}return 0})()",
            v -> { if (!"1".equals(v)) MainActivity.super.onBackPressed(); });
    }

    /* ---------- updates without reinstalling ----------
       The page can download the newest index.html from GitHub and save it here (Update button).
       The saved copy is used only while it's newer than the one built into the app, so installing
       a newer APK always takes over again. Relative files (music) still come from the app. */
    private static final String SAVED = "page.html";
    private static final Pattern VER = Pattern.compile("APP_VERSION='(\\d+)\\.(\\d+)\\.(\\d+)'");

    private static int versionOf(String html) {
        Matcher m = VER.matcher(html);
        return m.find() ? Integer.parseInt(m.group(1)) * 10000 + Integer.parseInt(m.group(2)) * 100 + Integer.parseInt(m.group(3)) : 0;
    }

    private String read(InputStream in) throws Exception {
        try (InputStream i = in; ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            byte[] b = new byte[65536]; int n;
            while ((n = i.read(b)) > 0) o.write(b, 0, n);
            return new String(o.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private void loadPage() {
        try {
            File f = new File(getFilesDir(), SAVED);
            if (f.exists()) {
                String html = read(new java.io.FileInputStream(f));
                int builtIn = versionOf(read(getAssets().open("index.html")));
                if (versionOf(html) > builtIn) {
                    web.loadDataWithBaseURL("file:///android_asset/index.html", html, "text/html", "utf-8", null);
                    return;
                }
                f.delete(); // the app itself is newer now
            }
        } catch (Exception e) { /* fall back to the built-in page */ }
        web.loadUrl("file:///android_asset/index.html");
    }

    private class Bridge {
        /** Saves a newer index.html downloaded from GitHub. Returns false if it doesn't look like the app. */
        @JavascriptInterface
        public boolean savePage(String html) {
            if (html == null || html.length() < 100000 || !html.contains("Grand Line Binder") || versionOf(html) == 0) return false;
            try {
                File tmp = new File(getFilesDir(), SAVED + ".tmp");
                try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(html.getBytes(StandardCharsets.UTF_8)); }
                return tmp.renameTo(new File(getFilesDir(), SAVED));
            } catch (Exception e) { return false; }
        }

        /** Opens the newest page (after savePage). */
        @JavascriptInterface
        public void reloadPage() { runOnUiThread(MainActivity.this::loadPage); }

        /** Goes back to the page built into the app. */
        @JavascriptInterface
        public void resetPage() { new File(getFilesDir(), SAVED).delete(); runOnUiThread(MainActivity.this::loadPage); }

        /** Lets the page know this app can update itself. */
        @JavascriptInterface
        public int updater() { return 1; }

        @JavascriptInterface
        public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("application/json");
            i.putExtra(Intent.EXTRA_SUBJECT, "Grand Line Binder backup");
            i.putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(i, "Save backup")));
        }

        /** Shares a deck picture (PNG, base64) through the phone's share sheet. */
        @JavascriptInterface
        public void shareImage(String base64, String name) {
            try {
                File dir = new File(getCacheDir(), "shared");
                dir.mkdirs();
                String safe = name.replaceAll("[^A-Za-z0-9 ._-]", "").trim();
                File f = new File(dir, safe.isEmpty() ? "deck.png" : safe);
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(Base64.decode(base64, Base64.DEFAULT)); }
                Uri uri = Uri.parse("content://" + SharedFiles.AUTHORITY + "/" + Uri.encode(f.getName()));
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("image/png");
                i.putExtra(Intent.EXTRA_STREAM, uri);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(i, "Share deck")));
            } catch (Exception e) {
                runOnUiThread(() -> web.evaluateJavascript("glbToast('Could not share the picture')", null));
            }
        }
    }
}
