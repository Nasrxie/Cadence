package com.cadence.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicBoolean;

public class CadencePulseService extends Service {
    static final String ACTION_START_OR_SYNC = "com.cadence.app.action.START_OR_SYNC";
    static final String ACTION_STOP = "com.cadence.app.action.STOP";

    private static final String MINIMAL_CHANNEL_ID = "cadence-bg-minimal";
    private static final String PULSE_CHANNEL_ID = "cadence-pulses";
    private static final int FOREGROUND_NOTIF_ID = 920001;
    private static final long ACTIVE_POLL_MS = 15_000L;
    private static final long IDLE_POLL_MS = 28_000L;
    private static final long ERROR_BACKOFF_MS = 45_000L;

    static final AtomicBoolean IS_RUNNING = new AtomicBoolean(false);

    private HandlerThread workerThread;
    private Handler workerHandler;

    private final Runnable pollRunnable = new Runnable() {
        @Override
        public void run() {
            long nextDelay = nextPollIntervalMs();
            try {
                if (!CadencePrefs.isEnabled(CadencePulseService.this) || !CadencePrefs.hasValidCredentials(CadencePulseService.this)) {
                    stopSelfSafely();
                    return;
                }
                if (!CadencePrefs.isAppInForeground(CadencePulseService.this)) {
                    boolean ok = checkIncomingNudges();
                    if (!ok) {
                        nextDelay = ERROR_BACKOFF_MS;
                    }
                }
            } catch (Exception ignored) {
                nextDelay = ERROR_BACKOFF_MS;
            }
            if (workerHandler != null && IS_RUNNING.get()) {
                workerHandler.postDelayed(this, nextDelay);
            }
        }
    };

    static void startIfPermitted(Context ctx) {
        if (!CadencePrefs.isEnabled(ctx) || !CadencePrefs.hasValidCredentials(ctx)) {
            return;
        }
        Intent intent = new Intent(ctx, CadencePulseService.class);
        intent.setAction(ACTION_START_OR_SYNC);
        try {
            ctx.startForegroundService(intent);
        } catch (Exception ignored) {
            // Android 12+ may disallow FGS start from restricted background states
        }
    }

    static void stopService(Context ctx) {
        Intent intent = new Intent(ctx, CadencePulseService.class);
        try {
            ctx.stopService(intent);
        } catch (Exception ignored) {
            // Ignore
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannels();
        workerThread = new HandlerThread("CadencePulseWorker", android.os.Process.THREAD_PRIORITY_BACKGROUND);
        workerThread.start();
        workerHandler = new Handler(workerThread.getLooper());
        IS_RUNNING.set(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START_OR_SYNC;
        if (ACTION_STOP.equals(action) || !CadencePrefs.isEnabled(this) || !CadencePrefs.hasValidCredentials(this)) {
            stopSelfSafely();
            return START_NOT_STICKY;
        }

        Notification minimalNotif = buildMinimalNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(FOREGROUND_NOTIF_ID, minimalNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);
        } else {
            startForeground(FOREGROUND_NOTIF_ID, minimalNotif);
        }

        IS_RUNNING.set(true);
        if (workerHandler != null) {
            workerHandler.removeCallbacks(pollRunnable);
            workerHandler.postDelayed(pollRunnable, 2_500L);
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        // Keep minimal background presence alive when user swipes app from Recents
        if (!CadencePrefs.isEnabled(this) || !CadencePrefs.hasValidCredentials(this)) {
            return;
        }
        CadencePrefs.setAppInForeground(this, false);
        try {
            Intent restartIntent = new Intent(getApplicationContext(), CadencePulseService.class);
            restartIntent.setAction(ACTION_START_OR_SYNC);
            PendingIntent pi = PendingIntent.getForegroundService(
                getApplicationContext(),
                9201,
                restartIntent,
                PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE
            );
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 1_200L, pi);
            }
        } catch (Exception ignored) {
            // Ignore if system restricts background restart
        }
    }

    @Override
    public void onDestroy() {
        IS_RUNNING.set(false);
        if (workerHandler != null) {
            workerHandler.removeCallbacks(pollRunnable);
        }
        if (workerThread != null) {
            workerThread.quitSafely();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void stopSelfSafely() {
        IS_RUNNING.set(false);
        try {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {
            // Ignore
        }
        stopSelf();
    }

    private long nextPollIntervalMs() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        boolean interactive = pm != null && pm.isInteractive();
        return interactive ? ACTIVE_POLL_MS : IDLE_POLL_MS;
    }

    private void ensureChannels() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel minimal = new NotificationChannel(
            MINIMAL_CHANNEL_ID,
            "Background Presence",
            NotificationManager.IMPORTANCE_MIN
        );
        minimal.setDescription("Keeps Cadence quietly connected for incoming partner pulses when closed.");
        minimal.setShowBadge(false);
        minimal.enableVibration(false);
        minimal.setSound(null, null);
        minimal.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
        nm.createNotificationChannel(minimal);

        NotificationChannel pulse = new NotificationChannel(
            PULSE_CHANNEL_ID,
            "Partner Pulses",
            NotificationManager.IMPORTANCE_HIGH
        );
        pulse.setDescription("Quiet nudges and celebrations from accountability partners");
        pulse.enableVibration(true);
        pulse.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(pulse);
    }

    private Notification buildMinimalNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new Notification.Builder(this, MINIMAL_CHANNEL_ID)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle("Cadence")
            .setContentText("Quiet presence active")
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .build();
    }

    private boolean checkIncomingNudges() {
        if (!ensureFreshAccessToken()) {
            return false;
        }

        String baseUrl = CadencePrefs.getSupabaseUrl(this);
        String anonKey = CadencePrefs.getSupabaseKey(this);
        String token = CadencePrefs.getAccessToken(this);
        String userId = CadencePrefs.getUserId(this);
        String sinceIso = CadencePrefs.getLastCheckedIso(this);

        try {
            String queryUrl = baseUrl
                + "/rest/v1/peer_nudges?recipient_id=eq." + URLEncoder.encode(userId, "UTF-8")
                + "&read_at=is.null"
                + "&created_at=gt." + URLEncoder.encode(sinceIso, "UTF-8")
                + "&select=id,sender_id,kind,note,created_at"
                + "&order=created_at.asc&limit=10";

            HttpResponse res = httpGet(queryUrl, anonKey, token);
            if (res.code == 401) {
                if (forceRefreshToken()) {
                    res = httpGet(queryUrl, anonKey, CadencePrefs.getAccessToken(this));
                } else {
                    return false;
                }
            }
            if (res.code < 200 || res.code >= 300) {
                return false;
            }

            JSONArray arr = new JSONArray(res.body);
            String newestIso = sinceIso;

            for (int i = 0; i < arr.length(); i++) {
                JSONObject row = arr.getJSONObject(i);
                String id = row.optString("id", "");
                String senderId = row.optString("sender_id", "");
                String kind = row.optString("kind", "ping");
                String note = row.optString("note", "");
                String createdAt = row.optString("created_at", "");

                if (!createdAt.isEmpty() && createdAt.compareTo(newestIso) > 0) {
                    newestIso = createdAt;
                }
                if (id.isEmpty() || CadencePrefs.hasNotified(this, id)) {
                    continue;
                }

                String senderName = resolveSenderName(baseUrl, anonKey, CadencePrefs.getAccessToken(this), senderId);
                dispatchPulseNotification(senderName, kind, note);
                CadencePrefs.markNotified(this, id);
            }

            if (!newestIso.equals(sinceIso)) {
                CadencePrefs.setLastCheckedIso(this, newestIso);
            }
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean ensureFreshAccessToken() {
        long nowSec = Instant.now().getEpochSecond();
        long expiresAt = CadencePrefs.getExpiresAt(this);
        if (expiresAt > 0 && nowSec < expiresAt - 120L) {
            return true;
        }
        return forceRefreshToken();
    }

    private boolean forceRefreshToken() {
        String baseUrl = CadencePrefs.getSupabaseUrl(this);
        String anonKey = CadencePrefs.getSupabaseKey(this);
        String refreshToken = CadencePrefs.getRefreshToken(this);
        if (baseUrl.isEmpty() || anonKey.isEmpty() || refreshToken.isEmpty()) {
            return false;
        }

        HttpURLConnection conn = null;
        try {
            URL url = new URL(baseUrl + "/auth/v1/token?grant_type=refresh_token");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(10_000);
            conn.setReadTimeout(10_000);
            conn.setDoOutput(true);
            conn.setRequestProperty("apikey", anonKey);
            conn.setRequestProperty("Content-Type", "application/json");

            JSONObject body = new JSONObject();
            body.put("refresh_token", refreshToken);
            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                return false;
            }
            String respText = readStream(conn.getInputStream());
            JSONObject json = new JSONObject(respText);
            String newAccess = json.optString("access_token", "");
            String newRefresh = json.optString("refresh_token", refreshToken);
            long expiresIn = json.optLong("expires_in", 3600L);
            if (newAccess.isEmpty()) {
                return false;
            }
            long newExpiresAt = Instant.now().getEpochSecond() + expiresIn;
            CadencePrefs.updateTokens(this, newAccess, newRefresh, newExpiresAt);
            return true;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String resolveSenderName(String baseUrl, String anonKey, String token, String senderId) {
        if (senderId == null || senderId.isEmpty()) return "Partner";
        String cached = CadencePrefs.getCachedPeerName(this, senderId);
        if (!cached.isEmpty()) return cached;

        try {
            String url = baseUrl
                + "/rest/v1/profiles?id=eq." + URLEncoder.encode(senderId, "UTF-8")
                + "&select=display_name&limit=1";
            HttpResponse res = httpGet(url, anonKey, token);
            if (res.code >= 200 && res.code < 300) {
                JSONArray arr = new JSONArray(res.body);
                if (arr.length() > 0) {
                    String name = arr.getJSONObject(0).optString("display_name", "").trim();
                    if (!name.isEmpty()) {
                        CadencePrefs.cachePeerName(this, senderId, name);
                        return name;
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to generic label
        }
        return "Partner";
    }

    private void dispatchPulseNotification(String senderName, String kind, String note) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String title = "celebrate".equals(kind)
            ? senderName + " celebrated your momentum"
            : "checkin".equals(kind) && note != null && !note.trim().isEmpty()
            ? senderName
            : senderName + " sent a quiet pulse";

        String body = note != null && !note.trim().isEmpty()
            ? note.trim()
            : "Silent accountability check-in";

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            1,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notif = new Notification.Builder(this, PULSE_CHANNEL_ID)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(contentIntent)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .build();

        int notifId = 500_000 + (int) (System.currentTimeMillis() % 400_000);
        nm.notify(notifId, notif);
        vibrateQuietPulse();
    }

    private void vibrateQuietPulse() {
        try {
            long[] pattern = new long[]{0L, 110L, 70L, 160L};
            VibrationEffect effect = VibrationEffect.createWaveform(pattern, -1);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) {
                    vm.getDefaultVibrator().vibrate(effect);
                }
            } else {
                @SuppressWarnings("deprecation")
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    v.vibrate(effect);
                }
            }
        } catch (Exception ignored) {
            // Ignore devices without vibrator permissions
        }
    }

    private static HttpResponse httpGet(String urlStr, String anonKey, String token) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10_000);
            conn.setReadTimeout(10_000);
            conn.setRequestProperty("apikey", anonKey);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            InputStream stream = code >= 200 && code < 400 ? conn.getInputStream() : conn.getErrorStream();
            String body = stream != null ? readStream(stream) : "";
            return new HttpResponse(code, body);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String readStream(InputStream is) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }

    private static final class HttpResponse {
        final int code;
        final String body;

        HttpResponse(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }
}
