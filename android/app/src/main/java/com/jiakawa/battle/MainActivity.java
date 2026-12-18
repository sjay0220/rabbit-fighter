package com.jiakawa.battle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onRestart() {
        super.onRestart();
        if (getBridge() != null) {
            getBridge().getWebView().reload();
        }
    }
}
