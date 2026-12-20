package com.benvika.wekalaos;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.view.View;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int CAMERA = 10, PHOTO = 11, PICK = 12, CSV = 13;
    private WebView web;
    private PermissionRequest scan;
    private ValueCallback<Uri[]> chooser;
    private Uri capture;
    private String export;

    private volatile String liveHost;
    private boolean trusted(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && (HOST.equals(uri.getAuthority()) || (liveHost != null && liveHost.equals(uri.getAuthority())));
    }

    private WebResourceResponse asset(Uri uri) {
        String path = uri.getPath();
        try {
            if (path == null || path.contains("..") || !path.startsWith("/")) throw new IOException();
            path = path.substring(1);
            if (path.isEmpty() || path.endsWith("/")) path += "index.html";
            else if (!path.contains(".")) path += "/index.html";
            String mime = path.endsWith(".js") || path.endsWith(".mjs") ? "text/javascript"
                : path.endsWith(".css") ? "text/css" : path.endsWith(".html") ? "text/html"
                : path.endsWith(".wasm") ? "application/wasm" : path.endsWith(".png") ? "image/png"
                : path.endsWith(".txt") ? "text/plain" : path.endsWith(".svg") ? "image/svg+xml"
                : path.endsWith(".webmanifest") ? "application/manifest+json" : "application/octet-stream";
            return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                getAssets().open("web/" + path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null,
                new ByteArrayInputStream(new byte[0]));
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        clearPhotos();
        web = new WebView(this);
        setContentView(web);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public android.view.WindowInsets onApplyWindowInsets(View v, android.view.WindowInsets insets) {
                android.graphics.Insets safe = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return insets;
                }
            });
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " WekalaAndroid/2");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return !trusted(req.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (req.isForMainFrame() && !trusted(uri))
                    return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
                return trusted(uri) && HOST.equals(uri.getAuthority()) ? asset(uri) : null;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError error) {
                if (req.isForMainFrame()) fallback(req.getUrl());
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest req, WebResourceResponse error) {
                if (req.isForMainFrame()) fallback(req.getUrl());
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (initial && trusted(Uri.parse(url)) && url.endsWith("/mobile/")) { v.clearHistory(); initial=false; }

            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (!trusted(Uri.parse(v.getUrl())) || chooser != null || scan != null) {
                    result.onReceiveValue(null);
                    return true;
                }
                chooser = result;
                if (params.isCaptureEnabled()) requestCamera();
                else {
                    try {
                        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), PICK);
                    } catch (RuntimeException e) { completePhoto(null); }
                }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest req) {
                if (!trusted(req.getOrigin()) || chooser != null || scan != null ||
                    !Arrays.asList(req.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                    req.deny();
                    return;
                }
                scan = req;
                requestCamera();
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req) {
                if (scan == req) scan = null;
            }
            @Override public boolean onJsPrompt(WebView v, String url, String msg, String value, JsPromptResult result) {
                if (!trusted(Uri.parse(url))) return false;
                if ("wekala-print".equals(msg)) {
                    result.confirm("");
                    PrintManager printer = (PrintManager) getSystemService(PRINT_SERVICE);
                    printer.print("Wekala label", web.createPrintDocumentAdapter("Wekala label"),
                        new PrintAttributes.Builder().setMediaSize(new PrintAttributes.MediaSize(
                            "label","60 × 40 mm",2362,1575)).setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
                    return true;
                }
                if ("wekala-csv".equals(msg) && export == null && value != null) {
                    export = value;
                    result.confirm("");
                    try {
                        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("text/csv")
                            .putExtra(Intent.EXTRA_TITLE,"wekala-sales.csv"), CSV);
                    } catch (RuntimeException e) { export = null; }
                    return true;
                }
                return false;
            }
        });
        // Resolve the admin-managed origin once per cold start. Never redirect
        // a running checkout, and never accept an origin from a link or intent.
        android.widget.ProgressBar spinner = new android.widget.ProgressBar(this);
        addContentView(spinner, new android.widget.FrameLayout.LayoutParams(100,100,android.view.Gravity.CENTER));
        new Thread(new Runnable() { public void run() {
            String host = resolveHost();
            runOnUiThread(new Runnable() { public void run() {
                if (isFinishing() || isDestroyed()) return;
                spinner.setVisibility(View.GONE);
                liveHost = host;
                if (host == null) bundled();
                else web.loadUrl("https://" + host + "/mobile/");
            }});
        }}).start();
    }

    private boolean initial = true;

    private void bundled() {
        Toast.makeText(this,"Using the installed version. Updates will retry next launch.",Toast.LENGTH_LONG).show();
        web.loadUrl("https://" + HOST + "/mobile/");
    }

    private void fallback(Uri url) {
        if (!initial || liveHost == null || !liveHost.equals(url.getAuthority())) return;
        liveHost = null;
        web.post(new Runnable() { public void run() { bundled(); } });
    }

    private String resolveHost() {
        java.net.HttpURLConnection connection = null;
        try {
            connection = (java.net.HttpURLConnection)new java.net.URL(Endpoint.URL).openConnection();
            connection.setConnectTimeout(3500);
            connection.setReadTimeout(3500);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("apikey",Endpoint.KEY);
            connection.setRequestProperty("Cache-Control","no-cache");
            if (connection.getResponseCode() != 200) return null;
            try (android.util.JsonReader json = new android.util.JsonReader(
                    new InputStreamReader(connection.getInputStream(),"UTF-8"))) {
                String origin = json.nextString();
                if (origin.matches("https://[a-z0-9][a-z0-9-]{0,62}\\.pages\\.dev"))
                    return Uri.parse(origin).getHost();
            }
        } catch (Exception unavailable) { /* Use the packaged build. */ }
        finally { if (connection != null) connection.disconnect(); }
        return null;
    }

    private void requestCamera() {
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) cameraAllowed(true);
        else requestPermissions(new String[]{ Manifest.permission.CAMERA }, CAMERA);
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == CAMERA) cameraAllowed(results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED);
    }
    private void cameraAllowed(boolean allowed) {
        if (scan != null) {
            if (allowed) scan.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else scan.deny();
            scan = null;
        } else if (chooser != null) {
            if (!allowed) { completePhoto(null); return; }
            try {
                clearPhotos();
                capture = Uri.parse("content://" + PhotoProvider.AUTHORITY + "/shot-" + UUID.randomUUID() + ".jpg");
                Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                intent.putExtra(MediaStore.EXTRA_OUTPUT, capture);
                intent.setClipData(ClipData.newRawUri("photo", capture));
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                startActivityForResult(intent, PHOTO);
            } catch (RuntimeException e) {
                completePhoto(null);
                Toast.makeText(this, "Camera unavailable. Choose a photo instead.", Toast.LENGTH_LONG).show();
            }
        }
    }
    private void completePhoto(Uri uri) {
        if (capture != null) revokeUriPermission(capture, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        capture = null;
        if (chooser != null) chooser.onReceiveValue(uri == null ? null : new Uri[]{uri});
        chooser = null;
    }
    @Override protected void onActivityResult(int code, int status, Intent data) {
        super.onActivityResult(code,status,data);
        Uri selected = status == RESULT_OK && data != null ? data.getData() : null;
        if (selected != null && !"content".equals(selected.getScheme())) selected = null;
        if (code == PHOTO) completePhoto(status == RESULT_OK ? capture : null);
        if (code == PICK) completePhoto(selected);
        if (code == CSV && export != null) {
            if (selected != null) {
                try (OutputStream out = getContentResolver().openOutputStream(selected)) {
                    out.write(export.getBytes("UTF-8"));
                } catch (IOException | RuntimeException e) {
                    Toast.makeText(this,"Could not save CSV",Toast.LENGTH_LONG).show();
                }
            }
            export = null;
        }
    }
    private void clearPhotos() {
        File[] files = getCacheDir().listFiles();
        if (files != null) for (File file : files) if (file.getName().startsWith("shot-")) file.delete();
    }
    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); clearPhotos(); super.onDestroy(); }
}
