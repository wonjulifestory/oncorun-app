package com.oncorun.pace;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TrackerPlugin.class); // local plugin: lock-screen GPS via foreground service
        super.onCreate(savedInstanceState);
    }
}
