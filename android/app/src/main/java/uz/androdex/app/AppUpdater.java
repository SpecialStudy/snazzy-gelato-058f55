package uz.androdex.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * In-app updater for the sideloaded (GitHub Releases) APK.
 *
 * Fetches the manifest published with the latest release, compares its
 * version code with the installed build and offers a one-tap update: the APK
 * is downloaded through DownloadManager and handed to the system installer.
 */
final class AppUpdater {

    private static final String TAG = "AndroDexUpdater";
    private static final String MANIFEST_URL =
            "https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/latest/download/latest.json";
    private static final String PREFS_NAME = "androdex_updater";
    private static final String KEY_LAST_CHECK = "last_check";
    private static final String KEY_SKIPPED_VERSION = "skipped_version";
    private static final long CHECK_INTERVAL_MS = 6L * 60L * 60L * 1000L;

    private final Activity activity;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private volatile boolean checking = false;
    private boolean dialogShowing = false;
    private boolean downloadInProgress = false;
    private boolean waitingForInstallPermission = false;
    private long pendingDownloadId = -1L;
    private String pendingFileName = "";
    private String latestApkUrl = "";
    private String latestVersionName = "";
    private BroadcastReceiver downloadReceiver;

    AppUpdater(Activity activity) {
        this.activity = activity;
    }

    /** Called from Activity.onResume(). */
    void onResume() {
        if (waitingForInstallPermission) {
            waitingForInstallPermission = false;
            if (activity.getPackageManager().canRequestPackageInstalls()) {
                startDownload();
            }
            return;
        }
        if (dialogShowing || downloadInProgress || checking) {
            return;
        }
        SharedPreferences prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        if (now - prefs.getLong(KEY_LAST_CHECK, 0L) < CHECK_INTERVAL_MS) {
            return;
        }
        checking = true;
        fetchManifest();
    }

    /** Called from Activity.onDestroy(). */
    void destroy() {
        unregisterDownloadReceiver();
        executor.shutdownNow();
    }

    private void fetchManifest() {
        executor.execute(() -> {
            HttpURLConnection connection = null;
            try {
                URL url = new URL(MANIFEST_URL);
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(10000);
                connection.setRequestProperty("Accept", "application/json");
                connection.setInstanceFollowRedirects(true);

                int code = connection.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    Log.w(TAG, "Update manifest returned HTTP " + code);
                    return;
                }

                StringBuilder body = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        body.append(line);
                    }
                }

                JSONObject json = new JSONObject(body.toString());
                final long remoteCode = json.optLong("versionCode", -1L);
                final String remoteName = json.optString("versionName", "");
                final String apkUrl = json.optString("apkUrl", "");
                if (remoteCode <= 0L || apkUrl.isEmpty()) {
                    Log.w(TAG, "Update manifest is incomplete");
                    return;
                }

                SharedPreferences prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply();

                if (remoteCode <= currentVersionCode()) {
                    return;
                }
                if (prefs.getLong(KEY_SKIPPED_VERSION, -1L) == remoteCode) {
                    return;
                }

                mainHandler.post(() -> {
                    if (activity.isFinishing() || activity.isDestroyed()) {
                        return;
                    }
                    showUpdateDialog(remoteName, remoteCode, apkUrl);
                });
            } catch (Exception e) {
                Log.w(TAG, "Update check failed", e);
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
                checking = false;
            }
        });
    }

    private long currentVersionCode() {
        try {
            PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return PackageInfoCompat.getLongVersionCode(info);
        } catch (Exception e) {
            Log.w(TAG, "Unable to read installed version", e);
            return 0L;
        }
    }

    private void showUpdateDialog(final String versionName, final long versionCode, final String apkUrl) {
        dialogShowing = true;
        latestApkUrl = apkUrl;
        latestVersionName = versionName;
        new AlertDialog.Builder(activity)
                .setTitle(R.string.update_title)
                .setMessage(activity.getString(R.string.update_message, versionName))
                .setPositiveButton(R.string.update_now, (dialog, which) -> {
                    dialogShowing = false;
                    startUpdate();
                })
                .setNegativeButton(R.string.update_later, (dialog, which) -> {
                    dialogShowing = false;
                    activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                            .edit()
                            .putLong(KEY_SKIPPED_VERSION, versionCode)
                            .apply();
                })
                .setOnCancelListener(dialog -> dialogShowing = false)
                .show();
    }

    private void startUpdate() {
        if (latestApkUrl.isEmpty() || downloadInProgress) {
            return;
        }
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            waitingForInstallPermission = true;
            showInstallPermissionDialog();
            return;
        }
        startDownload();
    }

    private void showInstallPermissionDialog() {
        new AlertDialog.Builder(activity)
                .setTitle(R.string.update_permission_title)
                .setMessage(R.string.update_permission_message)
                .setPositiveButton(R.string.update_permission_ok, (dialog, which) -> {
                    try {
                        Intent intent = new Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + activity.getPackageName()));
                        activity.startActivity(intent);
                    } catch (Exception e) {
                        waitingForInstallPermission = false;
                        Log.w(TAG, "Unable to open install permission settings", e);
                    }
                })
                .setNegativeButton(R.string.update_later, (dialog, which) -> waitingForInstallPermission = false)
                .setOnCancelListener(dialog -> waitingForInstallPermission = false)
                .show();
    }

    private void startDownload() {
        if (downloadInProgress) {
            return;
        }
        try {
            DownloadManager manager = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) {
                showDownloadFailed();
                return;
            }
            String fileName = "androdex-" + sanitizeFileName(latestVersionName) + ".apk";
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(latestApkUrl));
            request.setTitle("AndroDex " + latestVersionName);
            request.setDescription(activity.getString(R.string.update_downloading));
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, fileName);

            pendingFileName = fileName;
            downloadInProgress = true;
            registerDownloadReceiver();
            pendingDownloadId = manager.enqueue(request);
        } catch (Exception e) {
            downloadInProgress = false;
            unregisterDownloadReceiver();
            Log.w(TAG, "Failed to start update download", e);
            showDownloadFailed();
        }
    }

    private String sanitizeFileName(String raw) {
        return raw.replaceAll("[^0-9A-Za-z._-]", "_");
    }

    private void registerDownloadReceiver() {
        if (downloadReceiver != null) {
            return;
        }
        downloadReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                if (id != pendingDownloadId) {
                    return;
                }
                downloadInProgress = false;
                unregisterDownloadReceiver();

                DownloadManager manager = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
                if (manager == null) {
                    showDownloadFailed();
                    return;
                }
                DownloadManager.Query query = new DownloadManager.Query().setFilterById(id);
                try (Cursor cursor = manager.query(query)) {
                    if (cursor == null || !cursor.moveToFirst()) {
                        showDownloadFailed();
                        return;
                    }
                    int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    if (status != DownloadManager.STATUS_SUCCESSFUL) {
                        showDownloadFailed();
                        return;
                    }
                }

                File directory = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                File apkFile = directory != null ? new File(directory, pendingFileName) : null;
                if (apkFile == null || !apkFile.exists()) {
                    showDownloadFailed();
                    return;
                }
                try {
                    Uri apkUri = FileProvider.getUriForFile(
                            activity,
                            activity.getPackageName() + ".fileprovider",
                            apkFile);
                    Intent install = new Intent(Intent.ACTION_VIEW);
                    install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    install.setClipData(ClipData.newRawUri("apk", apkUri));
                    install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(install);
                } catch (Exception e) {
                    Log.w(TAG, "Failed to launch package installer", e);
                    showDownloadFailed();
                }
            }
        };
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        ContextCompat.registerReceiver(activity, downloadReceiver, filter, ContextCompat.RECEIVER_EXPORTED);
    }

    private void unregisterDownloadReceiver() {
        if (downloadReceiver == null) {
            return;
        }
        try {
            activity.unregisterReceiver(downloadReceiver);
        } catch (IllegalArgumentException ignored) {
            // Already unregistered.
        }
        downloadReceiver = null;
    }

    private void showDownloadFailed() {
        if (activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        Toast.makeText(activity, R.string.update_download_failed, Toast.LENGTH_LONG).show();
    }
}
