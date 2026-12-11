package uz.bolajon

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ProgressBar

/**
 * Bolajon ota-ona ilovasi: serverdagi veb-ilovani (xarita, QR, paketlar, taymer)
 * WebView ichida ochadi va unga telefon imkoniyatlarini beradi:
 *  - kamera (QR skaner, getUserMedia),
 *  - joylashuv (yaqin mashinalar, "mashina yonidaman" tekshiruvi),
 *  - telefon kamerasi bilan QR skanerlansa havola (https://sayt/?s=BM-0001) shu ilovada ochiladi.
 */
class AsosiyActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var yuklanish: ProgressBar

    // Ilova ochilganda server (Render) uyg'onguncha ko'rinadigan lokal ekran (assets/yuklash.html)
    private var parda: WebView? = null
    private val server = Uri.parse(BuildConfig.SERVER_URL)

    // Ruxsat so'ralayotganda kutib turgan so'rovlar
    private var kameraSorovi: PermissionRequest? = null
    private var joySorovi: Pair<String, GeolocationPermissions.Callback>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        web = WebView(this)
        yuklanish = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            visibility = View.GONE
        }
        val ildiz = FrameLayout(this).apply {
            addView(web, FrameLayout.LayoutParams(-1, -1))
            addView(yuklanish, FrameLayout.LayoutParams(-1, 12))
        }
        if (savedInstanceState == null) {
            parda = WebView(this).apply {
                settings.javaScriptEnabled = true
                setBackgroundColor(0xFFFFD9B8.toInt())
                loadUrl("file:///android_asset/yuklash.html")
            }
            ildiz.addView(parda, FrameLayout.LayoutParams(-1, -1))
        }
        setContentView(ildiz)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            setGeolocationEnabled(true)
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            userAgentString = "$userAgentString BolajonApp/${BuildConfig.VERSION_NAME}"
        }
        web.webViewClient = Mijoz()
        web.webChromeClient = Xrom()

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState)
        } else {
            web.loadUrl(ochiladiganManzil(intent))
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Ilova ochiq turganda yangi QR havolasi kelsa
        intent.data?.let { if (bizniki(it)) web.loadUrl(it.toString()) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Activity API")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    // Asosiy sahifa (yoki xato sahifasi) tayyor bo'lgach yuklanish ekranini silliq yo'qotamiz
    private fun pardaniOl() {
        val p = parda ?: return
        parda = null
        p.animate().alpha(0f).setDuration(350).withEndAction {
            (p.parent as? FrameLayout)?.removeView(p)
            p.destroy()
        }.start()
    }

    override fun onDestroy() {
        parda?.destroy()
        web.destroy()
        super.onDestroy()
    }

    private fun bizniki(uri: Uri) = uri.scheme == "https" && uri.host == server.host

    private fun ochiladiganManzil(intent: Intent?): String {
        val data = intent?.data
        return if (data != null && bizniki(data)) data.toString() else BuildConfig.SERVER_URL + "/"
    }

    // ---- Ruxsatlar ----

    private fun bor(ruxsat: String) =
        checkSelfPermission(ruxsat) == PackageManager.PERMISSION_GRANTED

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        super.onRequestPermissionsResult(code, perms, res)
        val berildi = res.isNotEmpty() && res.any { it == PackageManager.PERMISSION_GRANTED }
        when (code) {
            KAMERA -> {
                kameraSorovi?.let {
                    if (berildi) it.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else it.deny()
                }
                kameraSorovi = null
            }
            JOY -> {
                joySorovi?.let { (origin, cb) -> cb.invoke(origin, berildi, false) }
                joySorovi = null
            }
        }
    }

    private inner class Xrom : WebChromeClient() {
        // Sahifa kamerani so'radi (QR skaner)
        override fun onPermissionRequest(request: PermissionRequest) {
            runOnUiThread {
                val faqatKamera = request.resources.all { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }
                if (!faqatKamera || Uri.parse(request.origin.toString()).host != server.host) {
                    request.deny()
                    return@runOnUiThread
                }
                if (bor(Manifest.permission.CAMERA)) {
                    request.grant(request.resources)
                } else {
                    kameraSorovi = request
                    requestPermissions(arrayOf(Manifest.permission.CAMERA), KAMERA)
                }
            }
        }

        // Sahifa joylashuvni so'radi
        override fun onGeolocationPermissionsShowPrompt(
            origin: String,
            callback: GeolocationPermissions.Callback,
        ) {
            if (Uri.parse(origin).host != server.host) {
                callback.invoke(origin, false, false)
                return
            }
            if (bor(Manifest.permission.ACCESS_FINE_LOCATION) || bor(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                callback.invoke(origin, true, false)
            } else {
                joySorovi = origin to callback
                requestPermissions(
                    arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                    JOY,
                )
            }
        }

        override fun onProgressChanged(view: WebView, progress: Int) {
            yuklanish.visibility = if (progress < 100) View.VISIBLE else View.GONE
        }
    }

    private inner class Mijoz : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            // Sayt va to'lov sahifalari (Uzum va h.k.) ilova ichida ochiladi
            if (uri.scheme == "https" || uri.scheme == "http") return false
            // tel:, mailto:, intent: — telefonning o'z ilovasida
            return try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
                true
            } catch (_: ActivityNotFoundException) {
                true
            }
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            yuklanish.visibility = View.VISIBLE
        }

        override fun onPageFinished(view: WebView, url: String?) {
            yuklanish.visibility = View.GONE
            // Sayt sahifasi o'zining yuklanish ekranini ko'rsatadi, shuning uchun ilovaniki endi kerak emas
            if (url != null && url != "about:blank") pardaniOl()
        }

        // Internet yo'q yoki server uxlab qolgan: o'zimizning sahifa, "Qayta urinish" tugmasi bilan
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            val qayta = request.url.toString()
            view.loadUrl("file:///android_asset/xato.html?u=" + Uri.encode(qayta))
        }
    }

    companion object {
        private const val KAMERA = 1
        private const val JOY = 2
    }
}
