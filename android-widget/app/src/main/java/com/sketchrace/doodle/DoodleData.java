package com.sketchrace.doodle;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

final class DoodleData {
    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("partner_doodle", Context.MODE_PRIVATE);
    }

    static JSONObject call(String server, String path, String token, JSONObject body) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(server + "/api/doodles/" + path).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(7000);
            connection.setReadTimeout(75_000);
            if (token != null) connection.setRequestProperty("Authorization", "Bearer " + token);
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (OutputStream sink = connection.getOutputStream()) {
                    sink.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            try (InputStream source = status < 400 ? connection.getInputStream() : connection.getErrorStream()) {
                if (source == null) throw new IllegalStateException("Server returned HTTP " + status);
                byte[] chunk = new byte[4096];
                for (int count; (count = source.read(chunk)) != -1;) {
                    buffer.write(chunk, 0, count);
                    if (buffer.size() > 220_000) throw new IllegalStateException("Doodle response is too large.");
                }
            }
            JSONObject result = new JSONObject(new String(buffer.toByteArray(), StandardCharsets.UTF_8));
            if (status < 200 || status >= 300) {
                throw new IllegalStateException(result.optString("error", "Server returned HTTP " + status));
            }
            return result;
        } finally {
            connection.disconnect();
        }
    }

    static void sync(Context context) throws Exception {
        SharedPreferences settings = prefs(context);
        String token = settings.getString("token", null);
        if (token == null) return;
        JSONObject latest = call(settings.getString("server", ""), "latest", token, null);
        JSONObject doodle = latest.optJSONObject("doodle");
        synchronized (DoodleData.class) {
            if (!token.equals(settings.getString("token", null))) return;
            SharedPreferences.Editor update = settings.edit();
            if (latest.getBoolean("paired")) update.remove("code");
            if (doodle != null && doodle.getLong("sentAt") >= settings.getLong("sentAt", 0)) {
                update.putString("image", doodle.getString("image")).putLong("sentAt", doodle.getLong("sentAt"));
            }
            update.apply();
        }
        DoodleWidget.refresh(context);
    }

    static Bitmap image(Context context) {
        String encoded = prefs(context).getString("image", null);
        if (encoded == null) return null;
        try {
            byte[] data = Base64.decode(encoded, Base64.DEFAULT);
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
            if (bounds.outWidth != 384 || bounds.outHeight != 384) return null;
            return BitmapFactory.decodeByteArray(data, 0, data.length);
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }
}
