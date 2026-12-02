package com.sketchrace.doodle;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int INK = Color.rgb(71, 33, 55);
    private static final int BERRY = Color.rgb(158, 56, 96);
    private static final int BLUSH = Color.rgb(252, 229, 239);
    private static final int LAVENDER = Color.rgb(238, 229, 252);
    private static final String[] COLOR_NAMES = { "Black", "Cool white", "Red", "Hot pink",
        "Baby pink", "Purple", "Blue", "Ice blue", "Turquoise", "Warm white", "Yellow", "Orange", "Gold" };
    private static final int[] COLORS = { 0xff21182c, 0xfff0f8ff, 0xfff02b45, 0xfff52adc,
        0xffff9ac8, 0xff982cdb, 0xff2962ef, 0xff50dfff, 0xff10cfac, 0xfffff2d9, 0xffffe352, 0xffff8a29, 0xffffb000 };
    private SharedPreferences settings;
    private LinearLayout body;
    private TextView status;
    private boolean busy;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        settings = DoodleData.prefs(this);
        render();
        DoodleWidget.refresh(this);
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
        body.setPadding(dp(20), dp(12), dp(20), dp(24));
        body.setBackgroundColor(Color.rgb(255, 247, 250));
        scroller.addView(body);
        setContentView(scroller);
        TextView heart = text("♡", 28);
        heart.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        heart.setGravity(Gravity.CENTER);
        heart.setTextColor(BERRY);
        heart.setPadding(0, 0, 0, 0);
        TextView title = text("Partner Doodles", 34);
        title.setTypeface(Typeface.create("serif", Typeface.BOLD));
        title.setGravity(Gravity.CENTER);
        if (Build.VERSION.SDK_INT >= 28) title.setAccessibilityHeading(true);
        button("Play Together", LAVENDER, INK, view -> startActivity(new Intent(this, GameActivity.class)));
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
        styleInput(server);
        EditText code = new EditText(this);
        code.setSingleLine();
        code.setHint("Your partner’s pairing code");
        styleInput(code);
        button("Create pairing code", BERRY, Color.WHITE, view -> pair(server, null));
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
        TextView drawingTitle = text("Draw something for your partner", 19);
        drawingTitle.setTypeface(Typeface.create("serif", Typeface.BOLD));
        if (Build.VERSION.SDK_INT >= 28) drawingTitle.setAccessibilityHeading(true);
        Sketch sketch = new Sketch();
        drawingTools(sketch);
        LinearLayout frame = new LinearLayout(this);
        frame.setPadding(dp(7), dp(7), dp(7), dp(7));
        GradientDrawable paper = rounded(Color.rgb(255, 252, 253), 18);
        paper.setStroke(dp(1), Color.rgb(219, 160, 189), dp(4), dp(3));
        frame.setBackground(paper);
        frame.addView(sketch, new LinearLayout.LayoutParams(-1, -2));
        body.addView(frame, new LinearLayout.LayoutParams(-1, -2));
        button("Send doodle", BERRY, Color.WHITE, view -> {
            if (busy) return;
            if (!sketch.hasInk) {
                status.setText("Draw something first.");
                return;
            }
            Bitmap uploaded = sketch.snapshot();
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

    private void drawingTools(Sketch sketch) {
        LinearLayout toolbar = new LinearLayout(this);
        Spinner background = addPicker(toolbar, "Canvas", new String[] { "White", "Black" });
        Spinner color = addPicker(toolbar, "Pen color", COLOR_NAMES);
        color.setSelection(5);
        background.setOnItemSelectedListener(new Selection() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                sketch.background = position == 0 ? Color.WHITE : Color.BLACK;
                int currentColor = color.getSelectedItemPosition();
                if (position == 1 && currentColor == 0) color.setSelection(1);
                if (position == 0 && (currentColor == 1 || currentColor == 9)) color.setSelection(0);
                sketch.invalidate();
            }
        });
        color.setOnItemSelectedListener(new Selection() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                sketch.color = COLORS[position];
            }
        });
        body.addView(toolbar);
    }

    private Spinner addPicker(LinearLayout toolbar, String name, String[] choices) {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(0, 0, dp(8), dp(8));
        toolbar.addView(column, new LinearLayout.LayoutParams(0, -2, 1));
        TextView label = new TextView(this);
        label.setText(name);
        label.setTextColor(INK);
        label.setTextSize(14);
        column.addView(label);
        Spinner picker = new Spinner(this);
        picker.setId(View.generateViewId());
        label.setLabelFor(picker.getId());
        picker.setMinimumHeight(dp(44));
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, choices);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        picker.setAdapter(adapter);
        column.addView(picker, new LinearLayout.LayoutParams(-1, -2));
        return picker;
    }

    private abstract static class Selection implements AdapterView.OnItemSelectedListener {
        @Override public void onNothingSelected(AdapterView<?> parent) {}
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
        label.setTextColor(INK);
        label.setPadding(0, dp(6), 0, dp(8));
        body.addView(label);
        return label;
    }

    private void button(String label, View.OnClickListener onClick) {
        button(label, BLUSH, INK, onClick);
    }

    private void button(String label, int background, int foreground, View.OnClickListener onClick) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextColor(foreground);
        button.setTextSize(16);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        button.setMinHeight(dp(48));
        button.setPadding(dp(16), dp(8), dp(16), dp(8));
        button.setStateListAnimator(null);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x28B95C89), rounded(background, 24), null));
        button.setOnClickListener(onClick);
        addSpaced(button);
    }

    private void styleInput(EditText field) {
        field.setTextColor(INK);
        field.setHintTextColor(Color.rgb(113, 72, 94));
        field.setMinHeight(dp(48));
        field.setPadding(dp(14), 0, dp(14), 0);
        field.setDefaultFocusHighlightEnabled(false);
        GradientDrawable normal = rounded(Color.WHITE, 14);
        normal.setStroke(dp(1), Color.rgb(223, 171, 195));
        GradientDrawable focused = rounded(Color.WHITE, 14);
        focused.setStroke(dp(2), BERRY);
        android.graphics.drawable.StateListDrawable background = new android.graphics.drawable.StateListDrawable();
        background.addState(new int[] { android.R.attr.state_focused }, focused);
        background.addState(new int[0], normal);
        field.setBackground(background);
        addSpaced(field);
    }

    private GradientDrawable rounded(int fill, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(dp(radius));
        return drawable;
    }

    private void addSpaced(View view) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(8);
        body.addView(view, params);
    }

    private int dp(int size) { return Math.round(size * getResources().getDisplayMetrics().density); }

    private final class Sketch extends View {
        final Bitmap bitmap = Bitmap.createBitmap(384, 384, Bitmap.Config.ARGB_8888);
        final Canvas drawing = new Canvas(bitmap);
        final Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
        int background = Color.WHITE;
        int color = COLORS[5];
        boolean hasInk;
        float lastX, lastY;

        Sketch() {
            super(MainActivity.this);
            setContentDescription("Drawing area");
            pen.setStrokeWidth(6);
            pen.setStrokeCap(Paint.Cap.ROUND);
            clear();
        }

        void clear() {
            bitmap.eraseColor(Color.TRANSPARENT);
            hasInk = false;
            invalidate();
        }

        Bitmap snapshot() {
            Bitmap result = Bitmap.createBitmap(384, 384, Bitmap.Config.ARGB_8888);
            Canvas copy = new Canvas(result);
            copy.drawColor(background);
            copy.drawBitmap(bitmap, 0, 0, null);
            return result;
        }

        @Override protected void onMeasure(int width, int height) {
            int side = MeasureSpec.getSize(width);
            setMeasuredDimension(side, side);
        }

        @Override protected void onDraw(Canvas target) {
            target.drawColor(background);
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
                    pen.setColor(color);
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
