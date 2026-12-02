package com.sketchrace.doodle;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.NonNull;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import org.json.JSONObject;

public final class DoodleMessages extends FirebaseMessagingService {
    @Override public void onMessageReceived(@NonNull RemoteMessage message) {
        if ("doodle".equals(message.getData().get("type"))) SyncWorker.request(this);
    }

    @Override public void onNewToken(@NonNull String token) {
        register(this, token);
    }

    static void setup(Context context) {
        if (FirebaseApp.getApps(context).isEmpty()) return;
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(value -> register(context, value));
    }

    private static void register(Context context, String widgetToken) {
        SharedPreferences settings = DoodleData.prefs(context);
        String token = settings.getString("token", null);
        if (token == null) return;
        String server = settings.getString("server", "");
        new Thread(() -> {
            try {
                DoodleData.call(server, "push-token", token, new JSONObject().put("token", widgetToken));
            } catch (Exception error) {
                android.util.Log.w("PartnerDoodles", "Push registration will retry when the app opens.");
            }
        }).start();
    }
}
