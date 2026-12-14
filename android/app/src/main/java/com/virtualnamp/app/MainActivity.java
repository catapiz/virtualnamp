package com.virtualnamp.app;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NampMediaPlugin.class);
        super.onCreate(savedInstanceState);

        // "Atrás" no cierra la app (cortaría la música): la web cierra diálogos o la deja en segundo plano.
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (bridge != null && bridge.getWebView() != null) {
                        bridge.triggerDocumentJSEvent("nampBackButton");
                    } else {
                        moveTaskToBack(true);
                    }
                }
            }
        );
    }
}
