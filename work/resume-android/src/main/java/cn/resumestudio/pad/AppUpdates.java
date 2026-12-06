package cn.resumestudio.pad;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class AppUpdates {
    private static final String BASE = "https://resume.660304.xyz/android/";
    private static final long CHECK_INTERVAL = 30 * 60_000L;
    private final Activity activity;
    private final SharedPreferences prefs;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private long nextCheck;
    private boolean active, busy, manual, awaitingPermission;
    private Release available;
    private File ready;
    private AlertDialog prompt;

    AppUpdates(Activity activity) {
        this.activity = activity;
        prefs = activity.getSharedPreferences("app-updates", Context.MODE_PRIVATE);
    }

    private static final class Release {
        final int code;
        final long bytes;
        final String version, name, sha, notes;
        Release(JSONObject json) throws Exception {
            code = json.getInt("versionCode");
            version = json.getString("versionName");
            name = json.getString("file");
            sha = json.getString("sha256");
            bytes = json.getLong("size");
            notes = json.optString("notes");
            if (code < 1 || !version.matches("[0-9]+(?:\\.[0-9]+){2}")
                    || !name.equals("resume-studio-pad-" + version + ".apk")
                    || !sha.matches("[0-9a-fA-F]{64}") || bytes <= 0 || bytes > 128L * 1024 * 1024)
                throw new IOException("无效的更新清单");
        }
    }

    void resume() {
        active = true;
        if (awaitingPermission) {
            awaitingPermission = false;
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                ready = null;
                message("安装权限未开启，可以稍后在设置中检查更新");
            }
        }
        if (ready != null) install();
        else if (available != null) offer();
        else if (SystemClock.elapsedRealtime() >= nextCheck) check(false);
    }

    void pause() { active = false; }
    void close() {
        active = false;
        if (prompt != null) prompt.dismiss();
        io.shutdownNow();
    }

    void check(boolean requested) {
        manual |= requested;
        if (busy) {
            if (requested) message("正在检查或下载更新");
            return;
        }
        busy = true;
        nextCheck = SystemClock.elapsedRealtime() + CHECK_INTERVAL;
        io.execute(() -> {
            try {
                HttpURLConnection conn = open("latest.json");
                Release release;
                try (InputStream in = conn.getInputStream()) {
                    ByteArrayOutputStream json = new ByteArrayOutputStream();
                    byte[] buffer = new byte[4096];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        if (json.size() + n > 32768) throw new IOException("更新清单过大");
                        json.write(buffer, 0, n);
                    }
                    release = new Release(new JSONObject(json.toString(StandardCharsets.UTF_8.name())));
                } finally { conn.disconnect(); }
                long installed = code(activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0));
                post(() -> {
                    busy = false;
                    if (release.code > installed) {
                        available = release;
                        offer();
                    } else if (manual && active) message("已是最新版本");
                    if (available == null) manual = false;
                });
            } catch (Exception e) {
                post(() -> {
                    busy = false;
                    nextCheck = SystemClock.elapsedRealtime() + 60_000;
                    if (manual && active) message("无法获取更新，请检查网络后重试");
                    manual = false;
                });
            }
        });
    }

    private void offer() {
        if (!active || available == null || prompt != null) return;
        Release r = available;
        available = null;
        boolean snoozed = prefs.getInt("version", 0) == r.code
                && System.currentTimeMillis() < prefs.getLong("later", 0);
        if (snoozed && !manual) return;
        manual = false;
        String details = String.format(Locale.ROOT, "%s\n\n下载大小 %.1f MB", r.notes, r.bytes / 1_000_000d);
        prompt = new AlertDialog.Builder(activity).setTitle("简历编辑器 " + r.version + " 可更新")
                .setMessage(details).setNegativeButton("稍后", (d,w) -> later(r))
                .setPositiveButton("下载并安装", (d,w) -> download(r))
                .setOnCancelListener(d -> later(r)).create();
        prompt.setOnDismissListener(d -> prompt = null);
        prompt.show();
    }

    private void later(Release r) {
        prefs.edit().putInt("version", r.code).putLong("later", System.currentTimeMillis() + 86_400_000L).apply();
    }

    private void download(Release release) {
        busy = true;
        message("正在下载安装包，完成后将打开系统安装器");
        io.execute(() -> {
            File part = null;
            try {
                File dir = new File(activity.getCacheDir(), "updates");
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("无法创建下载目录");
                part = File.createTempFile("incoming-", ".apk", dir);
                MessageDigest hash = MessageDigest.getInstance("SHA-256");
                HttpURLConnection conn = open(release.name);
                long total = 0;
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                    byte[] buffer = new byte[65536];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        total += n;
                        if (total > release.bytes || Thread.currentThread().isInterrupted()) throw new IOException();
                        out.write(buffer, 0, n);
                        hash.update(buffer, 0, n);
                    }
                } finally { conn.disconnect(); }
                StringBuilder hex = new StringBuilder();
                for (byte b : hash.digest()) hex.append(String.format(Locale.ROOT, "%02x", b & 255));
                if (total != release.bytes || !release.sha.equalsIgnoreCase(hex.toString()))
                    throw new IOException("安装包不完整");
                PackageManager pm = activity.getPackageManager();
                PackageInfo local = pm.getPackageInfo(activity.getPackageName(), PackageManager.GET_SIGNATURES);
                PackageInfo apk = pm.getPackageArchiveInfo(part.getAbsolutePath(), PackageManager.GET_SIGNATURES);
                if (apk == null || !local.packageName.equals(apk.packageName) || code(apk) != release.code
                        || code(apk) <= code(local) || local.signatures == null || apk.signatures == null
                        || !Arrays.equals(local.signatures, apk.signatures)) throw new IOException("安装包身份不符");
                File target = new File(dir, release.name);
                java.nio.file.Files.move(part.toPath(), target.toPath(),
                        java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                post(() -> { busy = false; ready = target; if (active) install(); });
            } catch (Exception e) {
                post(() -> { busy = false; if (active) message("安装包下载或校验失败，可在设置中重新检查更新"); });
            } finally { if (part != null && part.exists()) part.delete(); }
        });
    }

    private void install() {
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                awaitingPermission = true;
                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName())));
                return;
            }
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", ready);
            activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            ready = null;
        } catch (RuntimeException e) {
            awaitingPermission = false;
            ready = null;
            message("无法打开系统安装器，请检查安装权限");
        }
    }

    private static long code(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }
    private static HttpURLConnection open(String file) throws IOException {
        HttpURLConnection c = (HttpURLConnection)new URL(BASE + file).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        c.setUseCaches(false);
        if (c.getResponseCode() == 200) return c;
        c.disconnect();
        throw new IOException("服务器暂不可用");
    }
    private void post(Runnable action) {
        activity.runOnUiThread(() -> { if (!activity.isDestroyed() && !activity.isFinishing()) action.run(); });
    }
    private void message(String text) { Toast.makeText(activity, text, Toast.LENGTH_SHORT).show(); }
}
