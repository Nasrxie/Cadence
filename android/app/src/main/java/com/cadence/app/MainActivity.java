package com.cadence.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CadenceBackgroundPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        CadencePrefs.setAppInForeground(this, true);
    }

    @Override
    public void onPause() {
        CadencePrefs.setAppInForeground(this, false);
        super.onPause();
    }
}
