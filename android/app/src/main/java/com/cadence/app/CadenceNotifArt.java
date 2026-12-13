package com.cadence.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.Typeface;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

final class CadenceNotifArt {
    private static final int ICON_PX = 128;
    private static final int COLOR_TERRACOTTA = Color.parseColor("#C85A32");
    private static final int COLOR_SAGE = Color.parseColor("#4A6B5D");
    private static final int COLOR_ALABASTER = Color.parseColor("#F7F6F2");
    private static final int COLOR_INK = Color.parseColor("#171614");

    private CadenceNotifArt() {}

    static Bitmap resolvePartnerLargeIcon(Context ctx, String avatarUrl, String displayName, String kind) {
        int ringColor = "celebrate".equals(kind) ? COLOR_SAGE : COLOR_TERRACOTTA;

        if (avatarUrl != null && !avatarUrl.trim().isEmpty()) {
            Bitmap loaded = loadCachedOrFetchBitmap(ctx, avatarUrl.trim());
            if (loaded != null) {
                Bitmap circular = renderCircularFramedBitmap(loaded, ringColor);
                loaded.recycle();
                if (circular != null) {
                    return circular;
                }
            }
        }

        return renderMonogramBadge(displayName, ringColor);
    }

    private static Bitmap loadCachedOrFetchBitmap(Context ctx, String urlStr) {
        try {
            File dir = new File(ctx.getCacheDir(), "cadence_avatars");
            if (!dir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
            }
            String fileName = Integer.toHexString(urlStr.hashCode()) + ".png";
            File cachedFile = new File(dir, fileName);

            if (cachedFile.exists() && cachedFile.length() > 0) {
                Bitmap fromDisk = BitmapFactory.decodeFile(cachedFile.getAbsolutePath());
                if (fromDisk != null) return fromDisk;
            }

            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(4_500);
                conn.setReadTimeout(4_500);
                if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
                    try (InputStream is = conn.getInputStream()) {
                        Bitmap decoded = BitmapFactory.decodeStream(is);
                        if (decoded != null) {
                            try (FileOutputStream fos = new FileOutputStream(cachedFile)) {
                                decoded.compress(Bitmap.CompressFormat.PNG, 92, fos);
                            } catch (Exception ignored) {
                                // Cache write best-effort
                            }
                            return decoded;
                        }
                    }
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        } catch (Exception ignored) {
            // Fall back to monogram badge
        }
        return null;
    }

    private static Bitmap renderCircularFramedBitmap(Bitmap source, int ringColor) {
        try {
            Bitmap output = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(output);

            float half = ICON_PX / 2f;
            float ringStroke = 5f;
            float clipRadius = half - ringStroke;

            // Clip inner square center-crop into circle
            Bitmap circleLayer = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888);
            Canvas circleCanvas = new Canvas(circleLayer);

            Paint maskPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            maskPaint.setColor(Color.WHITE);
            circleCanvas.drawCircle(half, half, clipRadius, maskPaint);

            maskPaint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
            int side = Math.min(source.getWidth(), source.getHeight());
            int sx = Math.max(0, (source.getWidth() - side) / 2);
            int sy = Math.max(0, (source.getHeight() - side) / 2);
            Rect srcRect = new Rect(sx, sy, sx + side, sy + side);
            Rect dstRect = new Rect(0, 0, ICON_PX, ICON_PX);
            circleCanvas.drawBitmap(source, srcRect, dstRect, maskPaint);

            canvas.drawBitmap(circleLayer, 0f, 0f, null);
            circleLayer.recycle();

            Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            ringPaint.setStyle(Paint.Style.STROKE);
            ringPaint.setStrokeWidth(ringStroke);
            ringPaint.setColor(ringColor);
            canvas.drawCircle(half, half, half - (ringStroke / 2f), ringPaint);

            return output;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static Bitmap renderMonogramBadge(String displayName, int ringColor) {
        Bitmap output = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(output);
        float half = ICON_PX / 2f;

        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        bgPaint.setColor(COLOR_ALABASTER);
        canvas.drawCircle(half, half, half - 2f, bgPaint);

        Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        ringPaint.setStyle(Paint.Style.STROKE);
        ringPaint.setStrokeWidth(5f);
        ringPaint.setColor(ringColor);
        canvas.drawCircle(half, half, half - 3.5f, ringPaint);

        String initial = "P";
        if (displayName != null && !displayName.trim().isEmpty()) {
            initial = displayName.trim().substring(0, 1).toUpperCase();
        }

        Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        textPaint.setColor(COLOR_INK);
        textPaint.setTypeface(Typeface.create(Typeface.SERIF, Typeface.NORMAL));
        textPaint.setTextSize(54f);
        textPaint.setTextAlign(Paint.Align.CENTER);
        Paint.FontMetrics fm = textPaint.getFontMetrics();
        float textY = half - ((fm.ascent + fm.descent) / 2f);
        canvas.drawText(initial, half, textY, textPaint);

        return output;
    }
}
