package ph.breakandbarrel.menu;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;

/**
 * One app, two builds. Table tablets (kiosk): full screen, awake, guests cannot leave.
 * Staff phones: an ordinary app with the phone's bars and back button.
 */
public class MainActivity extends Activity {
    private WebView web;
    private String start;
    private boolean kiosk;
    private ValueCallback<Uri[]> picking;
    private View loading;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        kiosk = getResources().getBoolean(R.bool.kiosk);
        if (kiosk) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        start = getString(R.string.start_url);
        final String home = Uri.parse(start).getHost();

        web = new WebView(this);
        web.setBackgroundColor(getResources().getColor(R.color.night, null));
        web.setLongClickable(!kiosk);
        web.setHapticFeedbackEnabled(!kiosk);
        // lets staff choose a menu photo or payment QR
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (kiosk) return false;
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                try { startActivityForResult(p.createIntent(), 1); }
                catch (ActivityNotFoundException e) { picking = null; return false; }
                return true;
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // remembers the table number and sync key
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                // pages outside the shop's site are blocked; frames inside a page (the Cloudflare check) are not pages
                return r.isForMainFrame() && !home.equals(r.getUrl().getHost());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                loaded();
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) offline();
            }
        });
        FrameLayout screen = new FrameLayout(this);
        screen.addView(web);
        loading = loadingScreen();
        screen.addView(loading);
        setContentView(screen);
        web.loadUrl(start);
    }

    /** The logo and a spinner, shown until the first page is ready. */
    private View loadingScreen() {
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(getResources().getColor(R.color.night, null));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.loading_logo);
        box.addView(logo, new LinearLayout.LayoutParams((int) (270 * dp), (int) (90 * dp)));
        ProgressBar spin = new ProgressBar(this);
        spin.getIndeterminateDrawable().setTint(Color.parseColor("#F5A524"));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams((int) (36 * dp), (int) (36 * dp));
        p.topMargin = (int) (36 * dp);
        box.addView(spin, p);
        return box;
    }

    private void loaded() {
        if (loading == null) return;
        final View gone = loading;
        loading = null;
        gone.animate().alpha(0).setStartDelay(700).setDuration(300).withEndAction(() -> gone.setVisibility(View.GONE));
    }

    private void offline() {
        String page = "<html><body style='margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;"
                + "background:#0e0e0f;color:#f4f1ea;font-family:sans-serif;text-align:center;padding:24px'>"
                + "<h1 style='color:#f5a524'>No internet</h1><p>" + (kiosk ? "Please tell a staff member your order." : "Check the Wi-Fi or mobile data.") + "</p>"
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
        if (focused && kiosk) immersive();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // on a table tablet the back button never closes the menu in a guest's hands
        if (web.canGoBack()) web.goBack();
        else if (!kiosk) super.onBackPressed();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != 1 || picking == null) return;
        picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picking = null;
    }
}
