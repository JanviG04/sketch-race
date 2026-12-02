package com.sketchrace.doodle;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Bundle;
import android.util.Base64;
import android.view.MotionEvent;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private SharedPreferences settings;
    private LinearLayout body;
    private TextView status;
    private boolean busy;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        settings = DoodleData.prefs(this);
        render();
        DoodleMessages.setup(this);
    }

    @Override protected void onResume() {
        super.onResume();
        if (settings.getString("token", null) != null) SyncWorker.request(this);
    }

    private void render() {
        ScrollView scroller = new ScrollView(this);
        scroller.setFillViewport(true);
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(22), dp(28), dp(22), dp(22));
        body.setBackgroundColor(Color.rgb(250, 243, 255));
        scroller.addView(body);
        setContentView(scroller);
        text("Partner Doodles", 30);
        if (settings.getString("token", null) == null) pairing();
        else drawing();
        status = text("", 16);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    }

    private void pairing() {
        text("Pair your phones to share little drawings.", 17);
        EditText server = new EditText(this);
        server.setSingleLine();
        server.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        server.setHint("Server URL");
        body.addView(server);
        EditText code = new EditText(this);
        code.setSingleLine();
        code.setHint("Your partner’s pairing code");
        body.addView(code);
        button("Create pairing code", view -> pair(server, null));
        button("Join your partner", view -> pair(server, code.getText().toString().trim()));
    }

    private void pair(EditText address, String code) {
        if (busy) return;
        String server;
        try {
            URI url = URI.create(address.getText().toString().trim());
            boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            boolean schemeOk = "https".equals(url.getScheme()) || (debug && "http".equals(url.getScheme()));
            if (!schemeOk || url.getHost() == null || url.getRawUserInfo() != null
                || url.getRawQuery() != null || url.getRawFragment() != null
                || !(url.getRawPath().isEmpty() || "/".equals(url.getRawPath()))) {
                throw new IllegalArgumentException();
            }
            server = url.toString().replaceFirst("/$", "");
        } catch (IllegalArgumentException invalid) {
            status.setText("Enter the doodle server’s full address.");
            return;
        }
        if (code != null && !code.matches("(?i)[a-f0-9]{18}")) {
            status.setText("Enter the 18-character pairing code from your partner.");
            return;
        }
        run("Pairing…", () -> {
            JSONObject payload = new JSONObject();
            if (code != null) payload.put("code", code);
            JSONObject result = DoodleData.call(server, code == null ? "create" : "join", null, payload);
            SharedPreferences.Editor edit = settings.edit().putString("server", server)
                .putString("token", result.getString("token"));
            if (result.has("code")) edit.putString("code", result.getString("code"));
            edit.apply();
        }, () -> {
            render();
            DoodleMessages.setup(this);
            SyncWorker.request(this);
        });
    }

    private void drawing() {
        String code = settings.getString("code", null);
        if (code != null) {
            TextView pairCode = text("Pairing code: " + code, 16);
            pairCode.setTextIsSelectable(true);
            button("Share pairing code", view -> {
                Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, "Partner Doodles server: " + settings.getString("server", "")
                        + "\nPairing code: " + code);
                startActivity(Intent.createChooser(share, "Share with your partner"));
            });
        }
        text("Draw something for your partner", 18);
        Sketch sketch = new Sketch();
        body.addView(sketch, new LinearLayout.LayoutParams(-1, -2));
        button("Send doodle", view -> {
            if (busy) return;
            if (!sketch.hasInk) {
                status.setText("Draw something first.");
                return;
            }
            Bitmap uploaded = sketch.bitmap.copy(Bitmap.Config.ARGB_8888, false);
            run("Sending your doodle…", () -> {
                ByteArrayOutputStream png = new ByteArrayOutputStream();
                uploaded.compress(Bitmap.CompressFormat.PNG, 100, png);
                JSONObject payload = new JSONObject().put("image", Base64.encodeToString(png.toByteArray(), Base64.NO_WRAP));
                DoodleData.call(settings.getString("server", ""), "send", settings.getString("token", null), payload);
            }, () -> status.setText("Doodle sent to your partner."));
        });
        button("Clear drawing", view -> sketch.clear());
        button("Refresh partner’s doodle", view ->
            run("Checking for a new doodle…", () -> DoodleData.sync(this), () ->
                status.setText(DoodleData.image(this) == null ? "No doodle received yet." : "Home-screen widget updated.")));
        button("Add home-screen widget", view -> {
            AppWidgetManager manager = AppWidgetManager.getInstance(this);
            if (!manager.isRequestPinAppWidgetSupported()) {
                status.setText("Touch and hold your home screen, choose Widgets, then find Partner Doodles.");
                return;
            }
            manager.requestPinAppWidget(new ComponentName(this, DoodleWidget.class), null, null);
        });
    }

    private interface Work { void execute() throws Exception; }

    private void run(String message, Work work, Runnable complete) {
        if (busy) return;
        busy = true;
        status.setText(message);
        new Thread(() -> {
            try {
                work.execute();
                runOnUiThread(() -> {
                    busy = false;
                    if (!isDestroyed()) complete.run();
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    busy = false;
                    if (!isDestroyed()) status.setText(error instanceof IllegalStateException
                        ? error.getMessage() : "Couldn’t reach the doodle server. Try again.");
                });
            }
        }).start();
    }

    private TextView text(String value, int size) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextSize(size);
        label.setTextColor(Color.rgb(54, 33, 84));
        label.setPadding(0, dp(6), 0, dp(8));
        body.addView(label);
        return label;
    }

    private void button(String label, View.OnClickListener onClick) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setOnClickListener(onClick);
        body.addView(button);
    }

    private int dp(int size) { return Math.round(size * getResources().getDisplayMetrics().density); }

    private final class Sketch extends View {
        final Bitmap bitmap = Bitmap.createBitmap(384, 384, Bitmap.Config.ARGB_8888);
        final Canvas drawing = new Canvas(bitmap);
        final Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
        boolean hasInk;
        float lastX, lastY;

        Sketch() {
            super(MainActivity.this);
            setContentDescription("Drawing area");
            pen.setColor(Color.rgb(99, 43, 142));
            pen.setStrokeWidth(6);
            pen.setStrokeCap(Paint.Cap.ROUND);
            clear();
        }

        void clear() {
            bitmap.eraseColor(Color.WHITE);
            hasInk = false;
            invalidate();
        }

        @Override protected void onMeasure(int width, int height) {
            int side = MeasureSpec.getSize(width);
            setMeasuredDimension(side, side);
        }

        @Override protected void onDraw(Canvas target) {
            target.save();
            target.scale(getWidth() / 384f, getHeight() / 384f);
            target.drawBitmap(bitmap, 0, 0, null);
            target.restore();
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            float x = event.getX() * 384 / getWidth();
            float y = event.getY() * 384 / getHeight();
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    getParent().requestDisallowInterceptTouchEvent(true);
                    drawing.drawCircle(x, y, 3, pen);
                    hasInk = true;
                    break;
                case MotionEvent.ACTION_MOVE:
                    drawing.drawLine(lastX, lastY, x, y, pen);
                    break;
                case MotionEvent.ACTION_UP:
                    drawing.drawLine(lastX, lastY, x, y, pen);
                    performClick();
                    getParent().requestDisallowInterceptTouchEvent(false);
                    break;
                case MotionEvent.ACTION_CANCEL:
                    getParent().requestDisallowInterceptTouchEvent(false);
                    return true;
                default:
                    return true;
            }
            lastX = x;
            lastY = y;
            invalidate();
            return true;
        }

        @Override public boolean performClick() { return super.performClick(); }
    }
}
