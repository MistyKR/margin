package com.margin.writer;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html?unfold=ink#/home";
    private static final int IMPORT = 610, EXPORT = 611, LIMIT = 8 * 1024 * 1024;
    private WebView web;
    private ValueCallback<Uri[]> importCallback;
    private byte[] pendingExport;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xff181219);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // Only the system file chooser can grant a document URI.
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setBlockNetworkLoads(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        WebView.setWebContentsDebuggingEnabled(false);
        web.addJavascriptInterface(new Exports(), "MarginFiles");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                return !request.isForMainFrame() || !trustedPage(request.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                return localResponse(request);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> pick, FileChooserParams params) {
                if (importCallback != null) importCallback.onReceiveValue(null);
                importCallback = pick;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivityForResult(i, IMPORT); }
                catch (ActivityNotFoundException ex) {
                    importCallback = null; pick.onReceiveValue(null); toast("手机上没有可打开文件的应用。");
                }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(HOME);
    }

    private static boolean trusted(Uri u) {
        return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getEncodedAuthority());
    }
    private static boolean trustedPage(Uri u) {
        return trusted(u) && ("/".equals(u.getPath()) || "/index.html".equals(u.getPath()));
    }
    private WebResourceResponse localResponse(WebResourceRequest request) {
        Uri u = request.getUrl();
        if (!trusted(u) || !"GET".equals(request.getMethod())) return denied();
        String path = u.getEncodedPath();
        if (path == null) return denied();
        String asset, type;
        switch (path) {
            case "/": case "/index.html": asset = "index.html"; type = "text/html"; break;
            case "/app.js": asset = "app.js"; type = "text/javascript"; break;
            case "/style.css": asset = "style.css"; type = "text/css"; break;
            case "/mark.svg": asset = "mark.svg"; type = "image/svg+xml"; break;
            case "/compass-art.png": asset = "compass-art.png"; type = "image/png"; break;
            default: return denied();
        }
        try {
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'; form-action 'none'");
            InputStream stream = getAssets().open("www/" + asset);
            return new WebResourceResponse(type, type.endsWith("png") ? null : "UTF-8", 200, "OK", headers, stream);
        } catch (java.io.IOException ex) { return denied(); }
    }
    private WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    public final class Exports {
        @JavascriptInterface public void save(String proposed, String type, String text) {
            if (text == null || text.length() > LIMIT) { runOnUiThread(() -> toast("文件太大，未导出。")); return; }
            final byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            if (bytes.length > LIMIT) { runOnUiThread(() -> toast("文件超过 8 MiB，未导出。")); return; }
            final boolean json = "application/json".equals(type);
            if (!json && !"text/plain".equals(type)) return;
            final String suffix = json ? ".json" : ".txt";
            final String clean = proposed == null ? "" : proposed.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            final String filename = clean.startsWith("MARGIN-") && clean.endsWith(suffix) && clean.length() <= 150 ? clean : "MARGIN" + suffix;
            runOnUiThread(() -> {
                if (isFinishing() || !trustedPage(Uri.parse(web.getUrl() == null ? "" : web.getUrl())) || pendingExport != null) return;
                pendingExport = bytes;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(type).putExtra(Intent.EXTRA_TITLE, filename).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                try { startActivityForResult(i, EXPORT); }
                catch (ActivityNotFoundException ex) { pendingExport = null; toast("找不到保存文件的应用。"); }
            });
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (code == IMPORT) {
            ValueCallback<Uri[]> cb = importCallback; importCallback = null;
            if (cb != null) cb.onReceiveValue(uri == null ? null : new Uri[]{uri});
        } else if (code == EXPORT) {
            final byte[] bytes = pendingExport; pendingExport = null;
            if (uri == null || bytes == null) return;
            final Uri target = uri;
            new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(target, "wt")) {
                    if (out == null) throw new java.io.IOException("No output stream");
                    out.write(bytes);
                } catch (Exception ex) { runOnUiThread(() -> toast("未能保存文件，请换个位置再试。")); return; }
                runOnUiThread(() -> toast("文件已保存。"));
            }, "margin-file-export").start();
        }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){var ds=document.querySelectorAll('dialog[open]');if(ds.length){ds[ds.length-1].close();return true;}if(location.hash!=='#/home'){location.hash='#/home';return true;}return false;})()",
            result -> { if (!"true".equals(result)) super.onBackPressed(); });
    }
    private void toast(String text) { Toast.makeText(this,text,Toast.LENGTH_SHORT).show(); }
    @Override protected void onDestroy() {
        if (importCallback != null) { importCallback.onReceiveValue(null); importCallback = null; }
        if (web != null) { web.removeJavascriptInterface("MarginFiles"); web.destroy(); }
        super.onDestroy();
    }
}
