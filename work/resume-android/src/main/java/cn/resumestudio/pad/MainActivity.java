package cn.resumestudio.pad;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JsPromptResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOME = "https://resume.660304.xyz/";
    private static final int OPEN = 10, SAVE = 11;
    private WebView editor;
    private ValueCallback<Uri[]> fileSelection;
    private File pending;
    private FileOutputStream staging;
    private String suggestedName;
    private boolean choosingDestination;
    private AppUpdates updates;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        updates = new AppUpdates(this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(245, 245, 247));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return insets;
            });
        }
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        editor = new WebView(this);
        WebSettings settings = editor.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100);
        editor.setWebViewClient(new SiteClient());
        editor.setWebChromeClient(new EditorChrome());
        editor.setBackgroundColor(Color.rgb(245, 245, 247));
        root.addView(editor);
        setContentView(root);
        if (state != null && state.containsKey("export")) {
            pending = new File(getCacheDir(), state.getString("export"));
            choosingDestination = pending.isFile();
        }
        editor.loadUrl(HOME);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
    }

    private final class SiteClient extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String address = uri.toString();
            if (address.equals(HOME + "api/vault")) return null;
            String asset = null;
            if (HOME.equals(address)) asset = "index.html";
            else if (address.equals(HOME + "pad.css")) asset = "pad.css";
            else if (address.equals(HOME + "gate.js")) asset = "gate.js";
            else if (address.equals(HOME + "pad.js")) asset = "pad.js";
            if (asset != null) {
                String type = asset.endsWith(".js") ? "application/javascript"
                        : asset.endsWith(".css") ? "text/css" : "text/html";
                try {
                    String policy = "default-src 'none'; script-src 'self' 'unsafe-inline'; "
                            + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                            + "font-src 'self' data:; connect-src 'self' blob:; frame-src 'none'; "
                            + "object-src 'none'; base-uri 'none'; form-action 'none'";
                    return new WebResourceResponse(type, "UTF-8", 200, "OK",
                            Collections.singletonMap("Content-Security-Policy", policy), getAssets().open(asset));
                } catch (IOException ignored) { }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (HOME.equals(uri.toString()) && request.isForMainFrame()) return false;
            if (request.isForMainFrame() && request.hasGesture() && "https".equals(uri.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                catch (ActivityNotFoundException e) { notice("没有可用的浏览器"); }
            }
            return true;
        }
    }

    private final class EditorChrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                                                   FileChooserParams params) {
            if (fileSelection != null) fileSelection.onReceiveValue(null);
            fileSelection = result;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
            String accepts = String.join(",", params.getAcceptTypes());
            intent.setType(accepts.contains("image") ? "image/*" : "*/*");
            try { startActivityForResult(intent, OPEN); }
            catch (ActivityNotFoundException e) {
                fileSelection = null;
                result.onReceiveValue(null);
                notice("没有可用的文件选择器");
            }
            return true;
        }

        @Override public boolean onJsPrompt(WebView view, String url, String message,
                                             String value, JsPromptResult result) {
            if (!message.startsWith("pad:")) return super.onJsPrompt(view, url, message, value, result);
            if (!HOME.equals(url)) { result.cancel(); return true; }
            try {
                switch (message) {
                    case "pad:update":
                        updates.check(true);
                        break;
                    case "pad:print":
                        PrintManager printer = (PrintManager) getSystemService(PRINT_SERVICE);
                        String title = view.getTitle() == null ? "简历" : view.getTitle();
                        printer.print(title, view.createPrintDocumentAdapter(title),
                                new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                        .setColorMode(PrintAttributes.COLOR_MODE_COLOR).build());
                        break;
                    case "pad:begin":
                        if (choosingDestination) { result.cancel(); return true; }
                        discard();
                        suggestedName = new File(value).getName();
                        if (!(suggestedName.endsWith(".json") || suggestedName.endsWith(".html")))
                            throw new IOException("文件格式无效");
                        pending = File.createTempFile("resume-export-", ".tmp", getCacheDir());
                        staging = new FileOutputStream(pending);
                        break;
                    case "pad:chunk":
                        if (staging == null || value.length() > 45000) throw new IOException("无效的数据块");
                        staging.write(Base64.decode(value, Base64.NO_WRAP));
                        break;
                    case "pad:save":
                        if (staging == null) throw new IOException("缺少导出文件");
                        staging.close();
                        staging = null;
                        String mime = suggestedName.endsWith(".json") ? "application/json" : "text/html";
                        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime)
                                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, suggestedName);
                        startActivityForResult(save, SAVE);
                        choosingDestination = true;
                        break;
                    case "pad:abort": if (!choosingDestination) discard(); break;
                    default: result.cancel(); return true;
                }
                result.confirm("ok");
            } catch (IOException | RuntimeException error) {
                if (!choosingDestination) discard();
                notice("操作失败，请检查可用空间和系统服务");
                result.cancel();
            }
            return true;
        }
    }

    @Override protected void onActivityResult(int request, int code, Intent data) {
        super.onActivityResult(request, code, data);
        Uri uri = code == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (request == OPEN && fileSelection != null) {
            fileSelection.onReceiveValue(uri == null ? null : new Uri[]{uri});
            fileSelection = null;
        } else if (request == SAVE) {
            choosingDestination = false;
            File file = pending;
            pending = null;
            if (file == null) return;
            if (uri == null) { file.delete(); return; }
            Uri destination = uri;
            new Thread(() -> {
                try (FileInputStream source = new FileInputStream(file);
                     OutputStream target = getContentResolver().openOutputStream(destination, "wt")) {
                    if (target == null) throw new IOException("无法写入目标");
                    byte[] buffer = new byte[65536];
                    int count;
                    while ((count = source.read(buffer)) != -1) target.write(buffer, 0, count);
                    target.flush();
                    runOnUiThread(() -> notice("文件已保存"));
                } catch (IOException | RuntimeException error) {
                    runOnUiThread(() -> notice("未能保存文件，请重新导出"));
                } finally { file.delete(); }
            }, "resume-export").start();
        }
    }

    private void discard() {
        if (staging != null) try { staging.close(); } catch (IOException ignored) { }
        staging = null;
        if (pending != null) pending.delete();
        pending = null;
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (choosingDestination && pending != null) out.putString("export", pending.getName());
    }

    private void handleBack() {
        editor.evaluateJavascript("Boolean(window.padBack && window.padBack())", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }
    @Override public void onBackPressed() { handleBack(); }

    @Override protected void onResume() {
        super.onResume();
        updates.resume();
    }

    @Override protected void onPause() {
        updates.pause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        updates.close();
        if (!choosingDestination || isFinishing()) discard();
        if (fileSelection != null) fileSelection.onReceiveValue(null);
        editor.destroy();
        super.onDestroy();
    }
    private void notice(String text) { Toast.makeText(this, text, Toast.LENGTH_SHORT).show(); }
}

