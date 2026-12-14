package com.kasku.financetracker;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NotificationBridgePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        ListenerWatchdogWorker.schedule(this);
        NotificationKeepAliveService.syncState(this);
        if (NotificationQueueStore.INSTANCE.size(this) > 0) {
            WebhookSyncWorker.enqueueNow(this);
        }
    }
}
