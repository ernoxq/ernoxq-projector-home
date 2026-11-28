package md.grin.projector

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.Drawable
import android.provider.Settings

data class AppEntry(val label: String, val pkg: String, val component: ComponentName)

data class TileSpec(
    val key: String,
    val label: String,
    val hint: String,
    val candidates: List<String>,
    val keywords: List<String> = emptyList(),
    val dark: Boolean = false,
    val fallbackIcon: Int = R.drawable.ic_grid,
)

/** Finding and opening apps. Works the same for the home screen and the phone remote. */
object Apps {
    /** Our own AirPlay receiver (built from airplay/ in this repository) and the stock one it replaces. */
    const val AIRPLAY_OWN = "md.grin.airplay"
    const val AIRPLAY_STOCK = "io.github.jqssun.airplay"
    /** The receiver version this build of Projector Home brings along (airplay/VERSION). */
    const val AIRPLAY_BUILD = 1004L
    /** Which receiver is on the projector right now. */
    @Volatile var AIRPLAY = AIRPLAY_STOCK
        private set

    fun detectAirplay(ctx: Context): String {
        val own = try { ctx.packageManager.getPackageInfo(AIRPLAY_OWN, 0); true } catch (_: Exception) { false }
        AIRPLAY = if (own) AIRPLAY_OWN else AIRPLAY_STOCK
        return AIRPLAY
    }

    /** When each app was last used (from Android's usage records), for ordering the app switcher. */
    fun lastUsed(ctx: Context): Map<String, Long> = try {
        val usm = ctx.getSystemService(android.app.usage.UsageStatsManager::class.java)
        val now = System.currentTimeMillis()
        usm.queryUsageStats(android.app.usage.UsageStatsManager.INTERVAL_DAILY, now - 3 * 24 * 3600_000L, now)
            .groupBy { it.packageName }.mapValues { e -> e.value.maxOf { it.lastTimeUsed } }
    } catch (_: Exception) { emptyMap() }

    fun installedVersion(ctx: Context, pkg: String): Long =
        try { ctx.packageManager.getPackageInfo(pkg, 0).longVersionCode } catch (_: Exception) { -1L }

    val tiles = listOf(
        TileSpec("youtube", "YouTube", "Видео", listOf("com.google.android.youtube.tv", "com.google.android.youtube", "com.liskovsoft.smarttubetv.beta", "com.teamsmart.videomanager.tv"), listOf("youtube"), fallbackIcon = R.drawable.ic_video),
        TileSpec("netflix", "Netflix", "Фильмы и сериалы", listOf("com.netflix.ninja", "com.netflix.mediaclient"), listOf("netflix"), fallbackIcon = R.drawable.ic_film),
        TileSpec("spotify", "Spotify", "Музыка", listOf("com.spotify.tv.android", "com.spotify.music"), listOf("spotify"), fallbackIcon = R.drawable.ic_music),
        TileSpec("cast", "Трансляция", "iPhone и Mac", listOf(AIRPLAY_OWN, AIRPLAY_STOCK, "com.ionitech.airscreen"), listOf("airplay", "airscreen", "mirror", "cast"), dark = true, fallbackIcon = R.drawable.ic_cast),
        TileSpec("hdmi", "HDMI", "Внешний вход", emptyList(), listOf("hdmi", "source", "signal", "input", "tvinput"), fallbackIcon = R.drawable.ic_hdmi),
        TileSpec("browser", "Браузер", "Сайты и поиск", listOf("com.phlox.tvwebbrowser", "com.android.chrome", "org.mozilla.firefox", "com.opera.browser", "com.android.browser", "com.cloudmosa.puffinTV"), listOf("browser", "браузер", "chrome", "firefox"), fallbackIcon = R.drawable.ic_globe),
    )

    private var cache: List<AppEntry>? = null

    private val icons = HashMap<String, Drawable?>()

    /** Called only when an app is installed, removed or updated, not on every return to the home screen. */
    fun invalidate() {
        cache = null
        icons.clear()
    }

    /** Every app that can be opened, from both the TV and the phone-style launcher lists. */
    fun all(ctx: Context): List<AppEntry> {
        cache?.let { return it }
        val pm = ctx.packageManager
        val seen = HashSet<String>()
        val out = ArrayList<AppEntry>()
        for (cat in listOf(Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER)) {
            val q = Intent(Intent.ACTION_MAIN).addCategory(cat)
            for (ri in pm.queryIntentActivities(q, 0)) {
                val pkg = ri.activityInfo.packageName
                if (pkg == ctx.packageName || !seen.add(pkg)) continue
                out += AppEntry(ri.loadLabel(pm).toString(), pkg, ComponentName(pkg, ri.activityInfo.name))
            }
        }
        out.sortBy { it.label.lowercase() }
        cache = out
        return out
    }

    fun isInstalled(ctx: Context, pkg: String): Boolean = all(ctx).any { it.pkg == pkg }

    /** Which app a tile opens: the user's own choice first, then known packages, then a name match. */
    fun resolve(ctx: Context, spec: TileSpec): AppEntry? {
        val prefs = ctx.getSharedPreferences("home", Context.MODE_PRIVATE)
        val apps = all(ctx)
        prefs.getString("tile_${spec.key}", null)?.let { chosen -> apps.firstOrNull { it.pkg == chosen }?.let { return it } }
        for (c in spec.candidates) apps.firstOrNull { it.pkg == c }?.let { return it }
        for (k in spec.keywords) {
            apps.firstOrNull { it.label.lowercase().contains(k) || it.pkg.lowercase().contains(k) }?.let { return it }
        }
        return null
    }

    fun choose(ctx: Context, spec: TileSpec, pkg: String) {
        ctx.getSharedPreferences("home", Context.MODE_PRIVATE).edit().putString("tile_${spec.key}", pkg).apply()
    }

    fun icon(ctx: Context, entry: AppEntry): Drawable? {
        val k = entry.component.flattenToShortString()
        if (icons.containsKey(k)) return icons[k]?.constantState?.newDrawable()?.mutate() ?: icons[k]
        val d = try {
            ctx.packageManager.getActivityIcon(entry.component)
        } catch (e: PackageManager.NameNotFoundException) {
            null
        }
        icons[k] = d
        return d
    }

    fun banner(ctx: Context, entry: AppEntry): Drawable? = try {
        ctx.packageManager.getActivityBanner(entry.component) ?: ctx.packageManager.getApplicationBanner(entry.pkg)
    } catch (e: Exception) {
        null
    }

    /** The app's own icon at the highest resolution it ships, so it stays sharp on a big tile. */
    fun hiResIcon(ctx: Context, entry: AppEntry): Drawable? = try {
        val pm = ctx.packageManager
        val ai = pm.getActivityInfo(entry.component, 0)
        val id = if (ai.icon != 0) ai.icon else ai.applicationInfo.icon
        pm.getResourcesForApplication(entry.pkg).getDrawableForDensity(id, android.util.DisplayMetrics.DENSITY_XXXHIGH, null)
    } catch (e: Exception) {
        null
    } ?: icon(ctx, entry)

    /** Opens YouTube's search results for [query] (works with the TV version's own keyboard screen too). */
    fun searchYoutube(ctx: Context, query: String): Boolean {
        val spec = tiles.firstOrNull { it.key == "youtube" } ?: return false
        val pkg = resolve(ctx, spec)?.pkg ?: return false
        val url = "https://www.youtube.com/results?search_query=" + java.net.URLEncoder.encode(query, "UTF-8")
        val tries = listOf(
            Intent(Intent.ACTION_SEARCH).setPackage(pkg).putExtra(android.app.SearchManager.QUERY, query),
            Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).setPackage(pkg),
        )
        for (i in tries) {
            try {
                ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true
            } catch (_: Exception) {}
        }
        return Adb.shell(ctx, "am start -a android.intent.action.VIEW -d '$url' $pkg")
    }

    /** Which app is on screen right now (via ADB), or null. */
    @Volatile private var fgPkg: String? = null
    @Volatile private var fgSince = 0L
    @Volatile private var fgDumpAt = 0L

    /**
     * Which app is on screen. Read from Android's own usage records: a cheap in-process call, instead of
     * `dumpsys activity`, which locks the system for a moment and made everything stutter when run every few seconds.
     */
    fun foreground(ctx: Context): String? {
        fromUsage(ctx)?.let { return it }
        // No access to usage records yet: the old way, but at most every 10 seconds.
        val now = android.os.SystemClock.elapsedRealtime()
        if (now - fgDumpAt < 10_000) return fgPkg
        fgDumpAt = now
        val out = Adb.run(ctx, "dumpsys activity activities | grep -m1 -E 'mResumedActivity|topResumedActivity'") ?: return fgPkg
        return Regex("u0 ([A-Za-z0-9_.]+)/").find(out)?.groupValues?.get(1).also { fgPkg = it }
    }

    @Synchronized
    private fun fromUsage(ctx: Context): String? {
        val usm = ctx.getSystemService(android.app.usage.UsageStatsManager::class.java) ?: return null
        val now = System.currentTimeMillis()
        val from = if (fgSince == 0L) now - 6 * 3600_000L else fgSince - 2_000
        val events = try { usm.queryEvents(from, now) } catch (_: Exception) { return null } ?: return null
        val e = android.app.usage.UsageEvents.Event()
        var any = fgSince != 0L
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            any = true
            if (e.eventType == android.app.usage.UsageEvents.Event.ACTIVITY_RESUMED) fgPkg = e.packageName
        }
        // No events at all on the first read means no access was granted.
        if (!any) return null
        fgSince = now
        return fgPkg
    }

    /** Opens an app. Falls back to ADB when Android blocks a start from the background (phone remote). */
    fun launch(ctx: Context, entry: AppEntry): Boolean {
        val pm = ctx.packageManager
        val intent = (pm.getLeanbackLaunchIntentForPackage(entry.pkg)
            ?: pm.getLaunchIntentForPackage(entry.pkg)
            ?: Intent(Intent.ACTION_MAIN).setComponent(entry.component))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        val started = try {
            ctx.startActivity(intent); true
        } catch (e: Exception) {
            false
        }
        if (!started || !App.isForeground) {
            val cn = (intent.component ?: entry.component).flattenToShortString()
            Thread { Adb.shell(ctx, "am start -n $cn") }.start()
        }
        return true
    }

    fun launchKey(ctx: Context, key: String): Boolean {
        if (key == "settings") return openSettings(ctx)
        if (key == "home") return goHome(ctx)
        if (key == "games") return Games.openList(ctx)
        if (key == "apps") {
            ctx.startActivity(Intent(ctx, AllAppsActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return true
        }
        if (key == "hdmi") return openHdmi(ctx)
        val spec = tiles.firstOrNull { it.key == key }
        val entry = if (spec != null) resolve(ctx, spec) else all(ctx).firstOrNull { it.pkg == key }
        if (entry != null) return launch(ctx, entry)
        // Not installed yet: open its page in Google Play so it's one click to install.
        val pkg = spec?.candidates?.firstOrNull() ?: return false
        return try {
            ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: Exception) {
            false
        }
    }

    /**
     * HDMI: the app picked for the tile by hand first, then the real input (Android TV input or the
     * firmware's input screen), then an app whose name looks like one, and Settings only as a last resort.
     */
    fun openHdmi(ctx: Context): Boolean {
        val spec = tiles.first { it.key == "hdmi" }
        val chosen = ctx.getSharedPreferences("home", Context.MODE_PRIVATE).getString("tile_hdmi", null)
        all(ctx).firstOrNull { it.pkg == chosen }?.let { return launch(ctx, it) }
        if (Hdmi.open(ctx)) return true
        resolve(ctx, spec)?.let { return launch(ctx, it) }
        // No app or screen to open: the same key the stock remote's "Source/HDMI" button sends (KEYCODE_TV_INPUT_HDMI_1).
        if (Adb.shell(ctx, "input keyevent 243")) return true
        return openSettings(ctx)
    }

    fun goHome(ctx: Context): Boolean {
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setPackage(ctx.packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { ctx.startActivity(i) } catch (_: Exception) {}
        if (!App.isForeground) Thread { Adb.key(ctx, 3) }.start()
        return true
    }

    fun openSettings(ctx: Context): Boolean {
        val tries = listOf(
            Intent(Settings.ACTION_SETTINGS),
            ctx.packageManager.getLaunchIntentForPackage("com.htc.htcsettings"),
            ctx.packageManager.getLeanbackLaunchIntentForPackage("com.android.tv.settings"),
        )
        for (i in tries) {
            if (i == null) continue
            try {
                ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true
            } catch (_: Exception) {}
        }
        return false
    }
}
