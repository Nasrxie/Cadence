package com.cadence.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

final class CadencePrefs {
    private static final String PREFS_NAME = "cadence_bg_prefs";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_FOREGROUND = "app_in_foreground";
    private static final String KEY_URL = "supabase_url";
    private static final String KEY_ANON_KEY = "supabase_key";
    private static final String KEY_ACCESS_TOKEN = "access_token";
    private static final String KEY_REFRESH_TOKEN = "refresh_token";
    private static final String KEY_EXPIRES_AT = "expires_at";
    private static final String KEY_USER_ID = "user_id";
    private static final String KEY_LAST_CHECKED_ISO = "last_checked_iso";
    private static final String KEY_NOTIFIED_IDS = "notified_ids";
    private static final String KEY_PEER_NAMES = "peer_names_json";
    private static final String KEY_PEER_AVATARS = "peer_avatars_json";
    private static final int MAX_NOTIFIED_IDS = 100;

    private CadencePrefs() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    static boolean isEnabled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_ENABLED, true);
    }

    static void setEnabled(Context ctx, boolean enabled) {
        prefs(ctx).edit().putBoolean(KEY_ENABLED, enabled).apply();
    }

    static boolean isAppInForeground(Context ctx) {
        return prefs(ctx).getBoolean(KEY_FOREGROUND, false);
    }

    static void setAppInForeground(Context ctx, boolean foreground) {
        prefs(ctx).edit().putBoolean(KEY_FOREGROUND, foreground).apply();
    }

    static void saveSession(
        Context ctx,
        String supabaseUrl,
        String supabaseKey,
        String accessToken,
        String refreshToken,
        long expiresAtSec,
        String userId
    ) {
        SharedPreferences sp = prefs(ctx);
        SharedPreferences.Editor ed = sp.edit();
        ed.putString(KEY_URL, supabaseUrl != null ? supabaseUrl.trim() : "");
        ed.putString(KEY_ANON_KEY, supabaseKey != null ? supabaseKey.trim() : "");
        ed.putString(KEY_ACCESS_TOKEN, accessToken != null ? accessToken.trim() : "");
        ed.putString(KEY_REFRESH_TOKEN, refreshToken != null ? refreshToken.trim() : "");
        ed.putLong(KEY_EXPIRES_AT, expiresAtSec);
        ed.putString(KEY_USER_ID, userId != null ? userId.trim() : "");

        if (sp.getString(KEY_LAST_CHECKED_ISO, "").isEmpty()) {
            ed.putString(KEY_LAST_CHECKED_ISO, Instant.now().minusSeconds(30).toString());
        }
        ed.apply();
    }

    static void clearSession(Context ctx) {
        prefs(ctx).edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_EXPIRES_AT)
            .remove(KEY_USER_ID)
            .remove(KEY_LAST_CHECKED_ISO)
            .apply();
    }

    static boolean hasValidCredentials(Context ctx) {
        SharedPreferences sp = prefs(ctx);
        String url = sp.getString(KEY_URL, "");
        String key = sp.getString(KEY_ANON_KEY, "");
        String token = sp.getString(KEY_ACCESS_TOKEN, "");
        String uid = sp.getString(KEY_USER_ID, "");
        return !url.isEmpty() && !key.isEmpty() && !token.isEmpty() && !uid.isEmpty();
    }

    static String getSupabaseUrl(Context ctx) {
        return prefs(ctx).getString(KEY_URL, "");
    }

    static String getSupabaseKey(Context ctx) {
        return prefs(ctx).getString(KEY_ANON_KEY, "");
    }

    static String getAccessToken(Context ctx) {
        return prefs(ctx).getString(KEY_ACCESS_TOKEN, "");
    }

    static String getRefreshToken(Context ctx) {
        return prefs(ctx).getString(KEY_REFRESH_TOKEN, "");
    }

    static long getExpiresAt(Context ctx) {
        return prefs(ctx).getLong(KEY_EXPIRES_AT, 0L);
    }

    static void updateTokens(Context ctx, String accessToken, String refreshToken, long expiresAtSec) {
        prefs(ctx).edit()
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putString(KEY_REFRESH_TOKEN, refreshToken)
            .putLong(KEY_EXPIRES_AT, expiresAtSec)
            .apply();
    }

    static String getUserId(Context ctx) {
        return prefs(ctx).getString(KEY_USER_ID, "");
    }

    static String getLastCheckedIso(Context ctx) {
        String val = prefs(ctx).getString(KEY_LAST_CHECKED_ISO, "");
        if (val == null || val.isEmpty()) {
            val = Instant.now().minusSeconds(30).toString();
            prefs(ctx).edit().putString(KEY_LAST_CHECKED_ISO, val).apply();
        }
        return val;
    }

    static void setLastCheckedIso(Context ctx, String iso) {
        if (iso != null && !iso.isEmpty()) {
            prefs(ctx).edit().putString(KEY_LAST_CHECKED_ISO, iso).apply();
        }
    }

    static synchronized boolean hasNotified(Context ctx, String id) {
        if (id == null || id.isEmpty()) return false;
        String raw = prefs(ctx).getString(KEY_NOTIFIED_IDS, "");
        if (raw == null || raw.isEmpty()) return false;
        return Arrays.asList(raw.split(",")).contains(id);
    }

    static synchronized void markNotified(Context ctx, String id) {
        if (id == null || id.isEmpty()) return;
        String raw = prefs(ctx).getString(KEY_NOTIFIED_IDS, "");
        Set<String> set = new LinkedHashSet<>();
        if (raw != null && !raw.isEmpty()) {
            for (String item : raw.split(",")) {
                if (!item.isEmpty()) set.add(item);
            }
        }
        set.add(id);
        List<String> list = new ArrayList<>(set);
        if (list.size() > MAX_NOTIFIED_IDS) {
            list = list.subList(list.size() - MAX_NOTIFIED_IDS, list.size());
        }
        prefs(ctx).edit().putString(KEY_NOTIFIED_IDS, String.join(",", list)).apply();
    }

    static String getCachedPeerName(Context ctx, String peerId) {
        String raw = prefs(ctx).getString(KEY_PEER_NAMES, "{}");
        try {
            JSONObject obj = new JSONObject(raw != null ? raw : "{}");
            String name = obj.optString(peerId, "");
            return name != null ? name.trim() : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    static void cachePeerName(Context ctx, String peerId, String name) {
        if (peerId == null || peerId.isEmpty() || name == null || name.trim().isEmpty()) return;
        String raw = prefs(ctx).getString(KEY_PEER_NAMES, "{}");
        try {
            JSONObject obj = new JSONObject(raw != null ? raw : "{}");
            obj.put(peerId, name.trim());
            prefs(ctx).edit().putString(KEY_PEER_NAMES, obj.toString()).apply();
        } catch (Exception ignored) {
            // Ignore cache serialization errors
        }
    }

    static String getCachedPeerAvatar(Context ctx, String peerId) {
        String raw = prefs(ctx).getString(KEY_PEER_AVATARS, "{}");
        try {
            JSONObject obj = new JSONObject(raw != null ? raw : "{}");
            String url = obj.optString(peerId, "");
            return url != null ? url.trim() : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    static void cachePeerAvatar(Context ctx, String peerId, String avatarUrl) {
        if (peerId == null || peerId.isEmpty()) return;
        String raw = prefs(ctx).getString(KEY_PEER_AVATARS, "{}");
        try {
            JSONObject obj = new JSONObject(raw != null ? raw : "{}");
            obj.put(peerId, avatarUrl != null ? avatarUrl.trim() : "");
            prefs(ctx).edit().putString(KEY_PEER_AVATARS, obj.toString()).apply();
        } catch (Exception ignored) {
            // Ignore cache serialization errors
        }
    }
}
