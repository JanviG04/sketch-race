package com.sketchrace.doodle;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;

public final class SyncWorker extends Worker {
    static final String PERIODIC = "partner-doodle-periodic";
    private static final Constraints ONLINE = new Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED).build();

    public SyncWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    static void schedule(Context context) {
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(SyncWorker.class, 15, TimeUnit.MINUTES)
            .setConstraints(ONLINE).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request);
    }

    static void request(Context context) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(SyncWorker.class)
            .setConstraints(ONLINE).build();
        WorkManager.getInstance(context).enqueueUniqueWork("partner-doodle-sync", ExistingWorkPolicy.APPEND_OR_REPLACE, request);
    }

    @NonNull @Override public Result doWork() {
        try {
            DoodleData.sync(getApplicationContext());
            return Result.success();
        } catch (Exception error) {
            return getRunAttemptCount() < 2 ? Result.retry() : Result.failure();
        }
    }
}
