package de.taulit.controls

import android.app.AlertDialog
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.os.Build
import android.view.HapticFeedbackConstants
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.roundToInt

@CapacitorPlugin(name = "TaulitControls")
class TaulitControlsPlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()
    private var dialog: AlertDialog? = null

    @PluginMethod
    fun feedback(call: PluginCall) {
        val kind = when (call.getString("kind")) {
            "hold" -> HapticFeedbackConstants.LONG_PRESS
            "confirm" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
            "error" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
            else -> HapticFeedbackConstants.CLOCK_TICK
        }
        activity.runOnUiThread {
            bridge.webView.performHapticFeedback(kind)
            call.resolve()
        }
    }

    @PluginMethod
    fun choose(call: PluginCall) {
        val items = call.getArray("items") ?: return call.reject("Missing options")
        val labels = Array(items.length()) { items.optString(it) }
        activity.runOnUiThread {
            if (dialog != null || activity.isFinishing || activity.isDestroyed) {
                call.reject("Cannot present")
                return@runOnUiThread
            }
            var selection = -1
            dialog = AlertDialog.Builder(activity)
                .setItems(labels) { _, index -> selection = index }
                .setNegativeButton(call.getString("cancel"), null)
                .setOnDismissListener {
                    dialog = null
                    call.resolve(JSObject().put("index", selection))
                }.show()
        }
    }

    // Only the picker's own files. No user-provided destination or arbitrary file reads.
    @PluginMethod
    fun preview(call: PluginCall) {
        if (Build.VERSION.SDK_INT < 28) return call.unavailable("ImageDecoder unavailable")
        val path = call.getString("path") ?: return call.reject("Missing file")
        val side = (call.getInt("side") ?: 400).coerceIn(1, 2048)
        worker.execute {
            try {
                val dir = File(context.cacheDir, "picked").canonicalFile
                val file = File(path).canonicalFile
                require(file.parentFile == dir && file.isFile)
                val image = ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { decoder, info, _ ->
                    val (w, h) = info.size.width to info.size.height
                    val scale = minOf(1.0, side.toDouble() / maxOf(w, h))
                    decoder.setTargetSize(maxOf(1, (w * scale).roundToInt()), maxOf(1, (h * scale).roundToInt()))
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                }
                try {
                    val out = File.createTempFile("preview-", ".jpg", dir)
                    try {
                        out.outputStream().use { check(image.compress(Bitmap.CompressFormat.JPEG, 85, it)) }
                        call.resolve(JSObject().put("path", out.path))
                    } catch (e: Exception) {
                        out.delete()
                        throw e
                    }
                } finally { image.recycle() }
            } catch (e: Exception) { call.reject("Preview unavailable") }
        }
    }

    @PluginMethod
    fun release(call: PluginCall) {
        val path = call.getString("path") ?: return call.reject("Missing file")
        worker.execute {
            try {
                val file = File(path).canonicalFile
                require(file.parentFile == File(context.cacheDir, "picked").canonicalFile && file.name.startsWith("preview-"))
                file.delete()
                call.resolve()
            } catch (e: Exception) { call.reject("Invalid preview") }
        }
    }

    override fun handleOnDestroy() {
        dialog?.dismiss()
        worker.shutdown()
        super.handleOnDestroy()
    }
}
