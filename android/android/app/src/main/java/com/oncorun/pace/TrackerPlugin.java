package com.oncorun.pace;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** JS bridge for TrackerService: start/stop, buffered fixes (replay after the WebView was throttled), notification status. */
@CapacitorPlugin(name = "OncorunTracker", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class TrackerPlugin extends Plugin {

    @Override public void load() {
        TrackerService.listener = (f) -> notifyListeners("fix", toJs(f));
    }
    @Override protected void handleOnResume() { notifyListeners("sync", new JSObject()); }

    static JSObject toJs(TrackerService.Fix f) {
        JSObject o = new JSObject();
        o.put("seq", f.seq); o.put("time", f.time); o.put("lat", f.lat); o.put("lon", f.lon); o.put("acc", f.acc);
        if (f.hasAlt) o.put("alt", f.alt); if (f.hasAltAcc) o.put("altAcc", f.altAcc);
        if (f.hasSpeed) o.put("speed", f.speed); if (f.hasHeading) o.put("heading", f.heading);
        return o;
    }

    private boolean hasLocation() {
        Context c = getContext();
        return ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod public void notificationPermission(PluginCall call) {
        JSObject r = new JSObject();
        r.put("display", Build.VERSION.SDK_INT < 33 ? "granted" : getPermissionState("notifications").toString());
        call.resolve(r);
    }
    @PluginMethod public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) { notificationPermission(call); return; }
        requestPermissionForAlias("notifications", call, "notifCallback");
    }
    @PermissionCallback private void notifCallback(PluginCall call) { notificationPermission(call); }

    @PluginMethod public void start(PluginCall call) {
        if (!hasLocation()) { call.reject("location permission not granted", "PERMISSION_DENIED"); return; }
        try {
            if (!TrackerService.isRunning()) TrackerService.reset();
            TrackerService.setStatus(getContext(), false, call.getLong("elapsedMs", 0L));
            ContextCompat.startForegroundService(getContext(), new Intent(getContext(), TrackerService.class));
            JSObject r = new JSObject(); r.put("seq", TrackerService.currentSeq()); call.resolve(r);
        } catch (Exception e) { // e.g. ForegroundServiceStartNotAllowedException if not started from the visible app
            call.reject("could not start tracking: " + e.getMessage(), "START_FAILED");
        }
    }
    @PluginMethod public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), TrackerService.class));
        call.resolve();
    }
    @PluginMethod public void getFixes(PluginCall call) {
        long since = call.getLong("since", 0L);
        JSArray arr = new JSArray(); for (TrackerService.Fix f : TrackerService.since(since)) arr.put(toJs(f));
        JSObject r = new JSObject(); r.put("fixes", arr); r.put("seq", TrackerService.currentSeq()); r.put("running", TrackerService.isRunning());
        call.resolve(r);
    }
    @PluginMethod public void setStatus(PluginCall call) {
        TrackerService.setStatus(getContext(), Boolean.TRUE.equals(call.getBoolean("paused", false)), call.getLong("elapsedMs", 0L));
        call.resolve();
    }
}
