package com.darulquranacademy.parent;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Locale;

public class MainActivity extends Activity {

    private static final int FILE_CHOOSER_REQUEST_CODE = 1001;

    private FrameLayout rootContainer;
    private WebView webView;
    private FrameLayout splashOverlay;
    private LinearLayout errorOverlay;
    private FrameLayout popupContainer;
    private WebView popupWebView;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean splashDismissed = false;
    private boolean hadLoadError = false;
    private String launchUrl;
    private String allowedHost;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        launchUrl = getString(R.string.launch_url);
        allowedHost = getString(R.string.host_name);

        Intent incoming = getIntent();
        if (incoming != null && incoming.getData() != null) {
            String dataUrl = incoming.getData().toString();
            if (dataUrl.startsWith("https://") || dataUrl.startsWith("http://")) {
                launchUrl = dataUrl;
            }
        }

        configureSystemBars();

        rootContainer = new FrameLayout(this);
        rootContainer.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        rootContainer.setBackgroundColor(Color.WHITE);

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        configureWebView(webView);
        webView.addJavascriptInterface(new AndroidDownloader(this), "DqaAndroidDownloader");

        setupErrorOverlay();
        setupSplashOverlay();

        rootContainer.addView(webView);
        rootContainer.addView(errorOverlay);
        rootContainer.addView(splashOverlay);
        setContentView(rootContainer);

        new Handler(Looper.getMainLooper()).postDelayed(this::hideSplashSmoothly, 6500);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(launchUrl);
        }
    }

    private void configureSystemBars() {
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(getResources().getColor(R.color.colorPrimaryDark, getTheme()));
        window.setNavigationBarColor(getResources().getColor(R.color.navigationColor, getTheme()));
    }

    private void configureWebView(WebView target) {
        configureWebView(target, false);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView target, boolean isPopupWindow) {
        WebSettings settings = target.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        // Lock zoom & font scaling for a rigid native mobile app feel
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setTextZoom(100);

        // Clean WebView marker and tag native Android app
        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null) {
            String cleanUa = defaultUa.replace("; wv)", ")").replace("; wv ", " ");
            settings.setUserAgentString(cleanUa + " DqaNativeApp/1.2");
        }

        // Disable overscroll bounce and scrollbars
        target.setOverScrollMode(View.OVER_SCROLL_NEVER);
        target.setHorizontalScrollBarEnabled(false);
        target.setVerticalScrollBarEnabled(false);
        target.setHapticFeedbackEnabled(true);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(target, true);

        target.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                hadLoadError = false;
                if (errorOverlay != null) {
                    errorOverlay.setVisibility(View.GONE);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                injectNativeAppLocks(view);
                if (!hadLoadError) {
                    hideSplashSmoothly();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    hadLoadError = true;
                    hideSplashSmoothly();
                    if (errorOverlay != null) {
                        errorOverlay.setVisibility(View.VISIBLE);
                    }
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return false;
                return handleUrlNavigation(view, request.getUrl().toString(), isPopupWindow);
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrlNavigation(view, url, isPopupWindow);
            }
        });

        target.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView mWebView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST_CODE);
                    return true;
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker available on device.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                openPopupWebView(resultMsg);
                return true;
            }

            @Override
            public void onCloseWindow(WebView window) {
                closePopupWebView();
            }
        });

        target.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                handleDownload(url, contentDisposition, mimeType);
            }
        });
    }

    private void injectNativeAppLocks(WebView view) {
        String js = "(function(){"
                + "try{"
                + "var m=document.querySelector('meta[name=viewport]');"
                + "if(!m){m=document.createElement('meta');m.name='viewport';document.head.appendChild(m);}"
                + "m.setAttribute('content','width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, viewport-fit=cover');"
                + "document.documentElement.style.overscrollBehavior='none';"
                + "document.body.style.overscrollBehavior='none';"
                + "}catch(e){}"
                + "})();";
        view.evaluateJavascript(js, null);
    }

    private boolean handleUrlNavigation(WebView targetView, String url, boolean isPopupWindow) {
        if (url == null || url.isEmpty()) return false;
        String lower = url.toLowerCase(Locale.ROOT);

        if (lower.startsWith("intent://")) {
            try {
                Intent intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                if (intent != null) {
                    try {
                        startActivity(intent);
                        return true;
                    } catch (ActivityNotFoundException ignored) {
                        String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                        if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
                            targetView.loadUrl(fallbackUrl);
                            return true;
                        }
                    }
                }
            } catch (Exception ignored) {
                return true;
            }
            return true;
        }

        if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                startActivity(intent);
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "No UPI or payment app installed to handle this action.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        Uri uri = Uri.parse(url);
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";

        // Open Zoom or WhatsApp links in their native Android apps
        if (host.endsWith("zoom.us") || host.equals("wa.me") || host.endsWith("whatsapp.com")) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "Unable to open external app.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        // Keep Razorpay 3DS / bank verification popups inside the checkout popup WebView
        if (isPopupWindow) {
            return false;
        }

        // Keep academy portal, Firebase, and Razorpay flows seamlessly inside the app
        boolean isInternalHost = (allowedHost != null && !allowedHost.isEmpty() && host.equalsIgnoreCase(allowedHost))
                || host.endsWith(".ai.studio")
                || host.endsWith(".run.app")
                || host.endsWith(".web.app")
                || host.endsWith(".firebaseapp.com")
                || host.equals("razorpay.com")
                || host.endsWith(".razorpay.com")
                || host.endsWith(".razorpay.in")
                || host.endsWith(".googleapis.com")
                || host.endsWith(".gstatic.com")
                || host.equals("accounts.google.com");

        if (isInternalHost) {
            return false;
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            return false;
        }
        return true;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openPopupWebView(Message resultMsg) {
        closePopupWebView();

        popupContainer = new FrameLayout(this);
        popupContainer.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        popupContainer.setBackgroundColor(Color.WHITE);

        LinearLayout wrapper = new LinearLayout(this);
        wrapper.setOrientation(LinearLayout.VERTICAL);
        wrapper.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
        topBar.setBackgroundColor(Color.parseColor("#082B6B"));
        int pad = dp(10);
        topBar.setPadding(pad, pad, pad, pad);

        TextView titleTv = new TextView(this);
        titleTv.setText("Secure Checkout / Window");
        titleTv.setTextColor(Color.WHITE);
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        titleTv.setTypeface(null, Typeface.BOLD);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        topBar.addView(titleTv, titleParams);

        Button closeBtn = new Button(this);
        closeBtn.setText("Close");
        closeBtn.setTextColor(Color.parseColor("#082B6B"));
        closeBtn.setBackgroundColor(Color.parseColor("#F6D58E"));
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        closeBtn.setOnClickListener(v -> closePopupWebView());
        topBar.addView(closeBtn);

        popupWebView = new WebView(this);
        configureWebView(popupWebView, true);
        LinearLayout.LayoutParams wvParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
        );

        wrapper.addView(topBar);
        wrapper.addView(popupWebView, wvParams);
        popupContainer.addView(wrapper);
        rootContainer.addView(popupContainer);

        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(popupWebView);
        resultMsg.sendToTarget();
    }

    private void closePopupWebView() {
        if (popupWebView != null) {
            popupWebView.stopLoading();
            popupWebView.destroy();
            popupWebView = null;
        }
        if (popupContainer != null) {
            rootContainer.removeView(popupContainer);
            popupContainer = null;
        }
    }

    private void handleDownload(String url, String contentDisposition, String mimeType) {
        if (url == null || url.isEmpty()) return;
        String cleanMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/octet-stream";
        String fileName = URLUtil.guessFileName(url, contentDisposition, cleanMime);

        if (url.startsWith("data:") || url.startsWith("blob:")) {
            String escapedUrl = url.replace("\\", "\\\\").replace("'", "\\'");
            String escapedName = fileName.replace("\\", "\\\\").replace("'", "\\'");
            String escapedMime = cleanMime.replace("\\", "\\\\").replace("'", "\\'");
            String js = "(function(){"
                    + "fetch('" + escapedUrl + "')"
                    + ".then(function(r){return r.blob();})"
                    + ".then(function(b){"
                    + "var fr=new FileReader();"
                    + "fr.onloadend=function(){if(window.DqaAndroidDownloader){window.DqaAndroidDownloader.saveBase64File(fr.result,'" + escapedName + "',b.type||'" + escapedMime + "');}};"
                    + "fr.readAsDataURL(b);"
                    + "}).catch(function(){});"
                    + "})();";
            webView.evaluateJavascript(js, null);
            return;
        }

        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setMimeType(cleanMime);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) req.addRequestHeader("cookie", cookies);
            req.setTitle(fileName);
            req.setDescription("Downloading from Darul Quran Academy");
            req.allowScanningByMediaScanner();
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(req);
                Toast.makeText(this, "Downloading " + fileName + "...", Toast.LENGTH_SHORT).show();
            }
        } catch (Exception e) {
            Toast.makeText(this, "Unable to start download.", Toast.LENGTH_SHORT).show();
        }
    }

    public static class AndroidDownloader {
        private final Context context;

        AndroidDownloader(Context context) {
            this.context = context;
        }

        @JavascriptInterface
        public void saveBase64File(String dataUrl, String rawFilename, String mimeType) {
            try {
                if (dataUrl == null || dataUrl.isEmpty()) return;
                String base64Part = dataUrl;
                String detectedMime = mimeType;
                int commaIdx = dataUrl.indexOf(',');
                if (commaIdx > 0) {
                    String header = dataUrl.substring(0, commaIdx);
                    base64Part = dataUrl.substring(commaIdx + 1);
                    if (header.contains(":") && header.contains(";")) {
                        detectedMime = header.substring(header.indexOf(':') + 1, header.indexOf(';'));
                    }
                }
                byte[] bytes = Base64.decode(base64Part, Base64.DEFAULT);
                String safeName = (rawFilename != null && !rawFilename.isEmpty())
                        ? rawFilename.replaceAll("[^a-zA-Z0-9._-]", "_")
                        : ("darul_quran_document_" + System.currentTimeMillis());

                if (!safeName.contains(".") && detectedMime != null) {
                    String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(detectedMime);
                    if (ext != null && !ext.isEmpty()) {
                        safeName = safeName + "." + ext;
                    }
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, detectedMime != null ? detectedMime : "application/octet-stream");
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    ContentResolver resolver = context.getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream out = resolver.openOutputStream(uri)) {
                            if (out != null) out.write(bytes);
                        }
                    }
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                    MediaScannerConnection.scanFile(context, new String[]{outFile.getAbsolutePath()}, null, null);
                }

                final String display = safeName;
                new Handler(Looper.getMainLooper()).post(() ->
                        Toast.makeText(context, "Saved to Downloads: " + display, Toast.LENGTH_LONG).show()
                );
            } catch (Exception e) {
                new Handler(Looper.getMainLooper()).post(() ->
                        Toast.makeText(context, "Could not save file.", Toast.LENGTH_SHORT).show()
                );
            }
        }
    }

    private void setupSplashOverlay() {
        splashOverlay = new FrameLayout(this);
        splashOverlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        splashOverlay.setBackgroundColor(Color.WHITE);

        LinearLayout center = new LinearLayout(this);
        center.setOrientation(LinearLayout.VERTICAL);
        center.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams centerParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
        );

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.splash);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(150), dp(150));
        logoParams.bottomMargin = dp(18);
        center.addView(logo, logoParams);

        TextView title = new TextView(this);
        title.setText("DARUL QURAN ACADEMY");
        title.setTextColor(Color.parseColor("#082B6B"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        center.addView(title);

        TextView subtitle = new TextView(this);
        subtitle.setText("Parent & Guardian Portal");
        subtitle.setTextColor(Color.parseColor("#059669"));
        subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        subtitle.setTypeface(null, Typeface.BOLD);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        subParams.topMargin = dp(4);
        subParams.bottomMargin = dp(20);
        center.addView(subtitle, subParams);

        ProgressBar spinner = new ProgressBar(this);
        center.addView(spinner);

        splashOverlay.addView(center, centerParams);
    }

    private void setupErrorOverlay() {
        errorOverlay = new LinearLayout(this);
        errorOverlay.setOrientation(LinearLayout.VERTICAL);
        errorOverlay.setGravity(Gravity.CENTER);
        errorOverlay.setBackgroundColor(Color.WHITE);
        int pad = dp(28);
        errorOverlay.setPadding(pad, pad, pad, pad);
        errorOverlay.setVisibility(View.GONE);
        errorOverlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.splash);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(110), dp(110));
        logoParams.bottomMargin = dp(16);
        errorOverlay.addView(logo, logoParams);

        TextView heading = new TextView(this);
        heading.setText("Connection Unavailable");
        heading.setTextColor(Color.parseColor("#082B6B"));
        heading.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        heading.setTypeface(null, Typeface.BOLD);
        heading.setGravity(Gravity.CENTER);
        errorOverlay.addView(heading);

        TextView desc = new TextView(this);
        desc.setText("Please check your mobile internet or Wi-Fi connection and try again.");
        desc.setTextColor(Color.parseColor("#475569"));
        desc.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        desc.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams descParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        descParams.topMargin = dp(8);
        descParams.bottomMargin = dp(20);
        errorOverlay.addView(desc, descParams);

        Button retryBtn = new Button(this);
        retryBtn.setText("Retry Connection");
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setBackgroundColor(Color.parseColor("#0B4AA2"));
        retryBtn.setPadding(dp(24), dp(12), dp(24), dp(12));
        retryBtn.setOnClickListener(v -> {
            hadLoadError = false;
            errorOverlay.setVisibility(View.GONE);
            webView.loadUrl(launchUrl);
        });
        errorOverlay.addView(retryBtn);
    }

    private void hideSplashSmoothly() {
        if (splashDismissed || splashOverlay == null) return;
        splashDismissed = true;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(250)
                .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                .start();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getData() != null && webView != null) {
            String dataUrl = intent.getData().toString();
            if (dataUrl.startsWith("https://") || dataUrl.startsWith("http://")) {
                webView.loadUrl(dataUrl);
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
            if (filePathCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (popupContainer != null) {
            closePopupWebView();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        closePopupWebView();
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
