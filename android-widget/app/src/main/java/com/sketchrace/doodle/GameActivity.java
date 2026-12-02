package com.sketchrace.doodle;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class GameActivity extends Activity {
    private static final String GAME_URL = "https://sketch-race.onrender.com/";
    private WebView game;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout screen = new LinearLayout(this);
        screen.setOrientation(LinearLayout.VERTICAL);

        Button back = new Button(this);
        back.setAllCaps(false);
        back.setText("Back to doodles");
        back.setTextColor(Color.rgb(71, 33, 55));
        back.setBackgroundTintList(ColorStateList.valueOf(Color.rgb(252, 229, 239)));
        back.setOnClickListener(view -> finish());
        screen.addView(back);

        TextView status = new TextView(this);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        screen.addView(status);

        Button retry = new Button(this);
        retry.setAllCaps(false);
        retry.setText("Try again");
        screen.addView(retry);

        game = new WebView(this);
        game.getSettings().setJavaScriptEnabled(true);
        game.getSettings().setAllowFileAccess(false);
        game.getSettings().setAllowContentAccess(false);
        screen.addView(game, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(screen);

        game.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                return !"https".equals(target.getScheme()) || !"sketch-race.onrender.com".equals(target.getHost())
                    || (target.getPort() != -1 && target.getPort() != 443);
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (retry.getVisibility() != View.VISIBLE) status.setVisibility(View.GONE);
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                status.setText("Sketch Race couldn’t load. Check your connection and try again.");
                status.setVisibility(View.VISIBLE);
                retry.setVisibility(View.VISIBLE);
            }
        });
        Runnable load = () -> {
            retry.setVisibility(View.GONE);
            status.setText("Opening Sketch Race. The server may take about a minute to wake up.");
            status.setVisibility(View.VISIBLE);
            game.loadUrl(GAME_URL);
        };
        retry.setOnClickListener(view -> load.run());
        load.run();
    }

    @Override protected void onDestroy() {
        if (game != null) {
            ((LinearLayout) game.getParent()).removeView(game);
            game.destroy();
        }
        super.onDestroy();
    }
}
