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
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.Icon;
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
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

public class CadencePulseService extends Service {
    static final String ACTION_START_OR_SYNC = "com.cadence.app.action.START_OR_SYNC";
    static final String ACTION_STOP = "com.cadence.app.action.STOP";
    static final String ACTION_MARK_SEEN = "com.cadence.app.action.MARK_SEEN";
    static final String ACTION_PULSE_BACK = "com.cadence.app.action.PULSE_BACK";

    private static final String EXTRA_NUDGE_ID = "extra_nudge_id";
    private static final String EXTRA_NOTIF_ID = "extra_notif_id";
    private static final String EXTRA_PEER_ID = "extra_peer_id";
    private static final String EXTRA_PEER_NAME = "extra_peer_name";

    private static final String MINIMAL_CHANNEL_ID = "cadence-bg-minimal";
    private static final String PULSE_CHANNEL_ID = "cadence-pulses";
    private static final String GROUP_CIRCLE = "cadence_circle_group";

    private static final int FOREGROUND_NOTIF_ID = 920001;
    private static final long ACTIVE_POLL_MS = 15_000L;
    private static final long IDLE_POLL_MS = 28_000L;
    private static final long ERROR_BACKOFF_MS = 45_000L;

    private static final int COLOR_TERRACOTTA = Color.parseColor("#C85A32");
    private static final int COLOR_SAGE = Color.parseColor("#4A6B5D");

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

        if (ACTION_MARK_SEEN.equals(action) && intent != null) {
            final String nudgeId = intent.getStringExtra(EXTRA_NUDGE_ID);
            final int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
            if (notifId > 0) {
                cancelNotification(notifId);
            }
            if (workerHandler != null && nudgeId != null && !nudgeId.isEmpty()) {
                workerHandler.post(() -> markNudgeRead(nudgeId));
            }
            return START_STICKY;
        }

        if (ACTION_PULSE_BACK.equals(action) && intent != null) {
            final String nudgeId = intent.getStringExtra(EXTRA_NUDGE_ID);
            final String peerId = intent.getStringExtra(EXTRA_PEER_ID);
            final String peerName = intent.getStringExtra(EXTRA_PEER_NAME);
            final int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
            if (workerHandler != null) {
                workerHandler.post(() -> handlePulseBackAction(nudgeId, peerId, peerName, notifId));
            }
            return START_STICKY;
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

    private void cancelNotification(int notifId) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(notifId);
        }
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
        pulse.setDescription("Quiet nudges, celebrations, and notes from accountability partners");
        pulse.enableVibration(true);
        pulse.setVibrationPattern(new long[]{0L, 110L, 70L, 160L});
        pulse.enableLights(true);
        pulse.setLightColor(COLOR_TERRACOTTA);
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
            .setSmallIcon(R.drawable.ic_stat_cadence)
            .setColor(COLOR_SAGE)
            .setSubText("Circle active")
            .setContentTitle("Cadence")
            .setContentText("Listening quietly for partner pulses")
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

            HttpResponse res = httpRequest("GET", queryUrl, anonKey, token, null);
            if (res.code == 401) {
                if (forceRefreshToken()) {
                    res = httpRequest("GET", queryUrl, anonKey, CadencePrefs.getAccessToken(this), null);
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

                PeerMeta senderMeta = resolveSenderMeta(
                    baseUrl,
                    anonKey,
                    CadencePrefs.getAccessToken(this),
                    senderId
                );
                dispatchPulseNotification(id, senderId, senderMeta.name, senderMeta.avatarUrl, kind, note);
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

    private void markNudgeRead(String nudgeId) {
        if (!ensureFreshAccessToken()) return;
        try {
            String url = CadencePrefs.getSupabaseUrl(this)
                + "/rest/v1/peer_nudges?id=eq." + URLEncoder.encode(nudgeId, "UTF-8");
            JSONObject body = new JSONObject();
            body.put("read_at", Instant.now().toString());
            httpRequest(
                "PATCH",
                url,
                CadencePrefs.getSupabaseKey(this),
                CadencePrefs.getAccessToken(this),
                body.toString()
            );
        } catch (Exception ignored) {
            // Best-effort read receipt update
        }
    }

    private void handlePulseBackAction(String nudgeId, String peerId, String peerName, int notifId) {
        if (nudgeId != null && !nudgeId.isEmpty()) {
            markNudgeRead(nudgeId);
        }
        if (peerId == null || peerId.isEmpty() || !ensureFreshAccessToken()) {
            if (notifId > 0) cancelNotification(notifId);
            return;
        }

        String displayTarget = (peerName != null && !peerName.trim().isEmpty()) ? peerName.trim() : "partner";
        boolean sent = false;
        try {
            String url = CadencePrefs.getSupabaseUrl(this) + "/rest/v1/peer_nudges";
            JSONObject body = new JSONObject();
            body.put("id", UUID.randomUUID().toString());
            body.put("sender_id", CadencePrefs.getUserId(this));
            body.put("recipient_id", peerId);
            body.put("kind", "ping");
            body.put("target_date", LocalDate.now().toString());
            body.put("note", "");

            HttpResponse res = httpRequest(
                "POST",
                url,
                CadencePrefs.getSupabaseKey(this),
                CadencePrefs.getAccessToken(this),
                body.toString()
            );
            sent = res.code >= 200 && res.code < 300;
        } catch (Exception ignored) {
            sent = false;
        }

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (sent) {
            try {
                vibrateLightTick();
            } catch (Exception ignored) {
                // Ignore
            }
            Notification confirm = new Notification.Builder(this, PULSE_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_cadence)
                .setColor(COLOR_SAGE)
                .setSubText("Accountability Circle")
                .setContentTitle("Quiet pulse sent")
                .setContentText("Returned a quiet check-in to " + displayTarget)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setTimeoutAfter(3_600L)
                .build();
            nm.notify(notifId > 0 ? notifId : 599_001, confirm);
        } else if (notifId > 0) {
            cancelNotification(notifId);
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

    private PeerMeta resolveSenderMeta(String baseUrl, String anonKey, String token, String senderId) {
        if (senderId == null || senderId.isEmpty()) return new PeerMeta("Partner", "");
        String cachedName = CadencePrefs.getCachedPeerName(this, senderId);
        String cachedAvatar = CadencePrefs.getCachedPeerAvatar(this, senderId);
        if (!cachedName.isEmpty()) {
            return new PeerMeta(cachedName, cachedAvatar);
        }

        try {
            String url = baseUrl
                + "/rest/v1/profiles?id=eq." + URLEncoder.encode(senderId, "UTF-8")
                + "&select=display_name,avatar_url&limit=1";
            HttpResponse res = httpRequest("GET", url, anonKey, token, null);
            if (res.code >= 200 && res.code < 300) {
                JSONArray arr = new JSONArray(res.body);
                if (arr.length() > 0) {
                    JSONObject obj = arr.getJSONObject(0);
                    String name = obj.optString("display_name", "").trim();
                    String avatarUrl = obj.optString("avatar_url", "").trim();
                    if (!name.isEmpty()) {
                        CadencePrefs.cachePeerName(this, senderId, name);
                    }
                    if (!avatarUrl.isEmpty()) {
                        CadencePrefs.cachePeerAvatar(this, senderId, avatarUrl);
                    }
                    return new PeerMeta(name.isEmpty() ? "Partner" : name, avatarUrl);
                }
            }
        } catch (Exception ignored) {
            // Fall back to generic label
        }
        return new PeerMeta("Partner", cachedAvatar);
    }

    private void dispatchPulseNotification(
        String nudgeId,
        String senderId,
        String senderName,
        String avatarUrl,
        String kind,
        String note
    ) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String cleanNote = note != null ? note.trim() : "";
        boolean isCelebrate = "celebrate".equals(kind);
        boolean hasNote = !cleanNote.isEmpty();

        String subText;
        String title;
        String body;
        String summary;

        if (isCelebrate) {
            subText = "Celebrated Momentum";
            title = senderName + " celebrated your momentum";
            body = hasNote ? "“" + cleanNote + "”" : "Quiet applause from your accountability circle.";
            summary = "Cadence · Celebrated";
        } else if ("checkin".equals(kind) && hasNote) {
            subText = "Circle Message";
            title = senderName;
            body = cleanNote;
            summary = "Accountability Circle";
        } else {
            subText = "Quiet Pulse";
            title = senderName + " sent a quiet pulse";
            body = hasNote ? "“" + cleanNote + "”" : "A quiet tap on your momentum ring.";
            summary = "Cadence · Quiet Pulse";
        }

        int notifId = 500_000 + Math.abs(nudgeId.hashCode() % 400_000);

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            notifId,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent seenIntent = new Intent(this, CadencePulseService.class);
        seenIntent.setAction(ACTION_MARK_SEEN);
        seenIntent.putExtra(EXTRA_NUDGE_ID, nudgeId);
        seenIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        PendingIntent seenPending = PendingIntent.getService(
            this,
            notifId + 1,
            seenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent pulseBackIntent = new Intent(this, CadencePulseService.class);
        pulseBackIntent.setAction(ACTION_PULSE_BACK);
        pulseBackIntent.putExtra(EXTRA_NUDGE_ID, nudgeId);
        pulseBackIntent.putExtra(EXTRA_PEER_ID, senderId);
        pulseBackIntent.putExtra(EXTRA_PEER_NAME, senderName);
        pulseBackIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        PendingIntent pulseBackPending = PendingIntent.getService(
            this,
            notifId + 2,
            pulseBackIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Bitmap largeIcon = CadenceNotifArt.resolvePartnerLargeIcon(this, avatarUrl, senderName, kind);

        Notification.Builder builder = new Notification.Builder(this, PULSE_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_cadence)
            .setColor(isCelebrate ? COLOR_SAGE : COLOR_TERRACOTTA)
            .setSubText(subText)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(
                new Notification.BigTextStyle()
                    .setBigContentTitle(title)
                    .bigText(body)
                    .setSummaryText(summary)
            )
            .setContentIntent(contentIntent)
            .setGroup(GROUP_CIRCLE)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE);

        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon);
        }

        builder.addAction(
            new Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_stat_cadence),
                "Pulse Back",
                pulseBackPending
            ).build()
        );
        builder.addAction(
            new Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_stat_cadence),
                "Mark Seen",
                seenPending
            ).build()
        );

        nm.notify(notifId, builder.build());
        vibrateQuietPulse();
    }

    private void vibrateQuietPulse() {
        try {
            long[] pattern = new long[]{0L, 110L, 70L, 160L};
            VibrationEffect effect = VibrationEffect.createWaveform(pattern, -1);
            triggerVibration(effect);
        } catch (Exception ignored) {
            // Ignore devices without vibrator
        }
    }

    private void vibrateLightTick() {
        try {
            VibrationEffect effect = VibrationEffect.createOneShot(45L, VibrationEffect.DEFAULT_AMPLITUDE);
            triggerVibration(effect);
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private void triggerVibration(VibrationEffect effect) {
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
    }

    private static HttpResponse httpRequest(
        String method,
        String urlStr,
        String anonKey,
        String token,
        String jsonBody
    ) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(10_000);
            conn.setReadTimeout(10_000);
            conn.setRequestProperty("apikey", anonKey);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            if (jsonBody != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("Prefer", "return=minimal");
                byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
            }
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

    private static final class PeerMeta {
        final String name;
        final String avatarUrl;

        PeerMeta(String name, String avatarUrl) {
            this.name = name;
            this.avatarUrl = avatarUrl;
        }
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
