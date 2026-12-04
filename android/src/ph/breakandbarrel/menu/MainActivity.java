package ph.breakandbarrel.menu;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** The table menu, full screen: the tablet stays awake, and guests cannot wander off to other sites. */
public class MainActivity extends Activity {
    private WebView web;
    private String start;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        start = getString(R.string.start_url);
        final String home = Uri.parse(start).getHost();

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // remembers the table number and sync key
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !home.equals(r.getUrl().getHost()); // anything outside the shop's site is blocked
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) offline();
            }
        });
        setContentView(web);
        web.loadUrl(start);
    }

    private void offline() {
        String page = "<html><body style='margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;"
                + "background:#0e0e0f;color:#f4f1ea;font-family:sans-serif;text-align:center;padding:24px'>"
                + "<h1 style='color:#f5a524'>No internet</h1><p>Please tell a staff member your order.</p>"
                + "<a href='" + start + "' style='margin-top:24px;padding:18px 40px;border-radius:16px;background:#f5a524;color:#0e0e0f;"
                + "font-weight:700;text-decoration:none'>Try again</a></body></html>";
        web.loadDataWithBaseURL(start, page, "text/html", "utf-8", null);
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) immersive();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // the back button never closes the menu in a guest's hands
        if (web.canGoBack()) web.goBack();
    }
}
