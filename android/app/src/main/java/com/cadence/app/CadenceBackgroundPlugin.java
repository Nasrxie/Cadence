package com.cadence.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CadenceBackground")
public class CadenceBackgroundPlugin extends Plugin {

    @PluginMethod
    public void configure(PluginCall call) {
        Context ctx = getContext();
        Boolean enabledOpt = call.getBoolean("enabled");
        if (enabledOpt != null) {
            CadencePrefs.setEnabled(ctx, enabledOpt);
        }

        Boolean fgOpt = call.getBoolean("appInForeground");
        if (fgOpt != null) {
            CadencePrefs.setAppInForeground(ctx, fgOpt);
        }

        boolean clearSession = Boolean.TRUE.equals(call.getBoolean("clearSession", false));
        if (clearSession) {
            CadencePrefs.clearSession(ctx);
            CadencePulseService.stopService(ctx);
            call.resolve(buildStatusObject(ctx));
            return;
        }

        String supabaseUrl = call.getString("supabaseUrl", "");
        String supabaseKey = call.getString("supabaseKey", "");
        String accessToken = call.getString("accessToken", "");
        String refreshToken = call.getString("refreshToken", "");
        String userId = call.getString("userId", "");
        long expiresAt = call.getData() != null ? call.getData().optLong("expiresAt", 0L) : 0L;

        if (
            supabaseUrl != null && !supabaseUrl.isEmpty()
                && supabaseKey != null && !supabaseKey.isEmpty()
                && accessToken != null && !accessToken.isEmpty()
                && userId != null && !userId.isEmpty()
        ) {
            CadencePrefs.saveSession(
                ctx,
                supabaseUrl,
                supabaseKey,
                accessToken,
                refreshToken,
                expiresAt,
                userId
            );
        }

        if (CadencePrefs.isEnabled(ctx) && CadencePrefs.hasValidCredentials(ctx)) {
            CadencePulseService.startIfPermitted(ctx);
        } else {
            CadencePulseService.stopService(ctx);
        }

        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        Context ctx = getContext();
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        CadencePrefs.setEnabled(ctx, enabled);

        if (enabled && CadencePrefs.hasValidCredentials(ctx)) {
            CadencePulseService.startIfPermitted(ctx);
        } else {
            CadencePulseService.stopService(ctx);
        }
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void setAppForeground(PluginCall call) {
        Context ctx = getContext();
        boolean fg = Boolean.TRUE.equals(call.getBoolean("foreground", true));
        CadencePrefs.setAppInForeground(ctx, fg);
        call.resolve();
    }

    @PluginMethod
    public void cachePeerNames(PluginCall call) {
        Context ctx = getContext();
        JSObject peers = call.getObject("peers");
        if (peers != null) {
            java.util.Iterator<String> keys = peers.keys();
            while (keys.hasNext()) {
                String peerId = keys.next();
                String name = peers.optString(peerId, "");
                CadencePrefs.cachePeerName(ctx, peerId, name);
            }
        }
        JSObject avatars = call.getObject("avatars");
        if (avatars != null) {
            java.util.Iterator<String> keys = avatars.keys();
            while (keys.hasNext()) {
                String peerId = keys.next();
                String avatarUrl = avatars.optString(peerId, "");
                CadencePrefs.cachePeerAvatar(ctx, peerId, avatarUrl);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildStatusObject(getContext()));
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context ctx = getContext();
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            boolean ignoring = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
            if (!ignoring) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            call.resolve(buildStatusObject(ctx));
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
                call.resolve(buildStatusObject(ctx));
            } catch (Exception err) {
                call.reject(err.getMessage());
            }
        }
    }

    private JSObject buildStatusObject(Context ctx) {
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        boolean ignoring = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        JSObject res = new JSObject();
        res.put("enabled", CadencePrefs.isEnabled(ctx));
        res.put("serviceRunning", CadencePulseService.IS_RUNNING.get());
        res.put("ignoringBatteryOptimizations", ignoring);
        return res;
    }
}
