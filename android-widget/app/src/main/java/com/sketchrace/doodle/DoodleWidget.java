package com.sketchrace.doodle;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;
import androidx.work.WorkManager;

public final class DoodleWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context);
        SyncWorker.schedule(context);
        SyncWorker.request(context);
    }

    @Override public void onDisabled(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(SyncWorker.PERIODIC);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, DoodleWidget.class));
        if (ids.length == 0) return;
        Bitmap image = DoodleData.image(context);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.doodle_widget);
        views.setViewVisibility(R.id.widget_image, image == null ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.widget_empty, image == null ? View.VISIBLE : View.GONE);
        if (image != null) views.setImageViewBitmap(R.id.widget_image, image);
        views.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 0,
            new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        manager.updateAppWidget(ids, views);
    }
}
