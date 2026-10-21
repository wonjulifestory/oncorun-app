package com.oncorun.pace;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import java.util.ArrayList;
import java.util.List;

/**
 * Foreground service (type=location) that keeps GPS running while the screen is locked.
 * Started only from the visible app when the user taps 시작; stopped on 완주/취소 or when the task is removed.
 * Fixes are kept IN MEMORY ONLY (ring buffer, cleared on stop) so the WebView can replay them after it was
 * throttled in the background. Nothing is written to disk or sent anywhere.
 */
public class TrackerService extends Service {
    public static final String CHANNEL = "oncorun_tracking";
    public static final int NOTIF_ID = 1885;
    private static final int MAX_FIXES = 6 * 60 * 60; // 6 h at 1 Hz

    public static final class Fix {
        public final long seq, time;
        public final double lat, lon, acc, alt, altAcc, speed, heading;
        public final boolean hasAlt, hasAltAcc, hasSpeed, hasHeading;
        Fix(long seq, Location l) {
            this.seq = seq; this.time = l.getTime(); this.lat = l.getLatitude(); this.lon = l.getLongitude();
            this.acc = l.hasAccuracy() ? l.getAccuracy() : 9999;
            this.hasAlt = l.hasAltitude(); this.alt = l.getAltitude();
            this.hasAltAcc = Build.VERSION.SDK_INT >= 26 && l.hasVerticalAccuracy(); this.altAcc = hasAltAcc ? l.getVerticalAccuracyMeters() : 0;
            this.hasSpeed = l.hasSpeed(); this.speed = l.getSpeed();
            this.hasHeading = l.hasBearing(); this.heading = l.getBearing();
        }
    }
    public interface Listener { void onFix(Fix f); }

    private static final Object LOCK = new Object();
    private static final ArrayList<Fix> BUF = new ArrayList<>();
    private static long seq = 0;
    private static volatile boolean running = false;
    static volatile Listener listener;
    // notification state (set from JS via setStatus)
    private static volatile long whenMs = 0;
    private static volatile boolean paused = false;

    private FusedLocationProviderClient fused;
    private LocationCallback callback;

    public static boolean isRunning() { return running; }
    public static long currentSeq() { synchronized (LOCK) { return seq; } }
    public static List<Fix> since(long s) {
        synchronized (LOCK) { ArrayList<Fix> out = new ArrayList<>(); for (Fix f : BUF) if (f.seq > s) out.add(f); return out; }
    }
    static void reset() { synchronized (LOCK) { BUF.clear(); } }

    public static void setStatus(Context ctx, boolean p, long elapsedMs) {
        paused = p; whenMs = System.currentTimeMillis() - Math.max(0, elapsedMs);
        if (running) {
            try { NotificationManagerCompat.from(ctx).notify(NOTIF_ID, build(ctx)); } catch (SecurityException ignored) { /* notifications not allowed: service still runs */ }
        }
    }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "운동 측정 중", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("화면이 잠겨도 GPS 측정이 계속되는 동안 보여요. 소리는 나지 않아요.");
            ch.setShowBadge(false);
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }

    static Notification build(Context ctx) {
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_oncorun)
            .setContentTitle(paused ? "온코런 운동강도 · 일시정지" : "온코런 운동강도 · 측정 중")
            .setContentText(paused ? "‘계속’을 누르면 다시 재요" : "화면이 잠겨도 측정이 계속돼요 · 위치는 휴대폰 안에서만 써요")
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(pi);
        if (!paused && whenMs > 0) b.setWhen(whenMs).setShowWhen(true).setUsesChronometer(true);
        else b.setShowWhen(false);
        return b.build();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        ensureChannel(this);
        if (whenMs == 0) whenMs = System.currentTimeMillis();
        int type = Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0;
        ServiceCompat.startForeground(this, NOTIF_ID, build(this), type);
        if (!running) startUpdates();
        return START_NOT_STICKY; // never restarted by the system on its own
    }

    @SuppressWarnings("MissingPermission") // checked by TrackerPlugin.start before the service is started
    private void startUpdates() {
        fused = LocationServices.getFusedLocationProviderClient(this);
        LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1000)
            .setMinUpdateIntervalMillis(1000).setWaitForAccurateLocation(false).build();
        callback = new LocationCallback() {
            @Override public void onLocationResult(@NonNull LocationResult r) {
                for (Location l : r.getLocations()) {
                    Fix f;
                    synchronized (LOCK) { f = new Fix(++seq, l); BUF.add(f); if (BUF.size() > MAX_FIXES) BUF.subList(0, BUF.size() - MAX_FIXES).clear(); }
                    Listener li = listener; if (li != null) li.onFix(f);
                }
            }
        };
        try { fused.requestLocationUpdates(req, callback, Looper.getMainLooper()); running = true; }
        catch (SecurityException e) { stopSelf(); }
    }

    @Override public void onTaskRemoved(Intent rootIntent) { stopSelf(); } // app swiped away → stop measuring
    @Override public void onDestroy() {
        if (fused != null && callback != null) fused.removeLocationUpdates(callback);
        running = false; whenMs = 0; paused = false; reset();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i) { return null; }
}
