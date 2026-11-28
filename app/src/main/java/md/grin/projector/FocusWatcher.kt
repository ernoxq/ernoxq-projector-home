package md.grin.projector

import android.accessibilityservice.AccessibilityService
import android.view.KeyEvent
import android.view.accessibility.AccessibilityEvent

/**
 * Catches the projector remote's volume keys so our Apple TV-style volume capsule shows
 * instead of the stock panel. It asks for no other events, so apps don't do extra work for it.
 */
class FocusWatcher : AccessibilityService() {
    private var lastHome = 0L

    override fun onKeyEvent(event: KeyEvent): Boolean {
        SleepTimer.touch()
        // Home pressed twice quickly: open apps, like on Apple TV.
        if (event.keyCode == KeyEvent.KEYCODE_HOME && event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            val now = android.os.SystemClock.uptimeMillis()
            if (now - lastHome < 450) { lastHome = 0; SwitcherActivity.show(this); return true }
            lastHome = now
        }
        val dir = when (event.keyCode) {
            KeyEvent.KEYCODE_VOLUME_UP -> "up"
            KeyEvent.KEYCODE_VOLUME_DOWN -> "down"
            KeyEvent.KEYCODE_VOLUME_MUTE -> "mute"
            else -> return false
        }
        if (!VolumeHud.available(this)) return false
        if (event.action == KeyEvent.ACTION_DOWN) Control.volume(this, dir)
        return true
    }

    /**
     * The firmware's "Version update — NfxAccessibilityService has detected a new version update" nag:
     * its package is switched off, and should it (or a look-alike from another app) still pop up,
     * it's closed right away with its own Cancel button, and that app is switched off too.
     */
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val e = event ?: return
        if (e.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = e.packageName?.toString() ?: return
        if (pkg == packageName) return
        // Only the event's own text is read (no access to other apps' screens, which made every app slower).
        val text = e.text.joinToString(" ")
        val nag = text.contains("detected a new version", true) || text.contains("Version update", true)
        if (!nag) return
        performGlobalAction(GLOBAL_ACTION_BACK)
        if (pkg !in KEEP && !Hdmi.isProtected(this, pkg)) {
            val prefs = getSharedPreferences("home", MODE_PRIVATE)
            val set = prefs.getStringSet("quieted", emptySet())!!.toMutableSet()
            if (set.add(pkg)) {
                prefs.edit().putStringSet("quieted", set).apply()
                val app = applicationContext
                Thread { Adb.shell(app, "pm disable-user --user 0 $pkg") }.start()
            }
        }
    }

    private companion object {
        /** Never switched off, whatever they show. */
        val KEEP = setOf("android", "com.android.systemui", "com.android.settings", "com.android.tv.settings", "com.android.packageinstaller", "com.google.android.packageinstaller")
    }
    override fun onInterrupt() {}
}
