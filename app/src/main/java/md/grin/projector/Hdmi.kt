package md.grin.projector

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.media.tv.TvContract
import android.media.tv.TvInputInfo
import android.media.tv.TvInputManager
import android.util.Log

/**
 * The HDMI input (laptop, console, TV stick on the projector's HDMI port).
 *
 * The firmware has no app called "HDMI" in the app list: the input lives either in Android's TV input
 * framework (an HDMI TvInputService) or in a firmware activity tucked inside the stock home or a
 * "source" app. Both are looked for here, and our own clean-ups (firmware extras off, the update-nag
 * killer) never switch off the apps that hold it. Anything that was switched off before is turned back on.
 */
object Hdmi {
    private const val TAG = "Hdmi"

    /** Activity names that open an input picture. Strict on purpose: "source" alone matches too much. */
    private val ACTIVITY = Regex("hdmi|tvinput|inputsource|sourceselect|signalsource|sourceactivity|sourcemenu|livetv|tvplayer|passthrough|signal", RegexOption.IGNORE_CASE)

    /** Package names that suggest a TV / input app. */
    private val PACKAGE = Regex("hdmi|tvinput|\\.tv\\.|livetv|source|signal|\\.tvd|tvserver|tvservice", RegexOption.IGNORE_CASE)

    /** Factory test tools also have "HDMI test" screens: those are never what the HDMI button means. */
    private val FACTORY = Regex("test|dragon|aging|factory", RegexOption.IGNORE_CASE)

    private const val TV_INPUT_SERVICE = "android.media.tv.TvInputService"

    @Volatile private var found: ComponentName? = null
    @Volatile private var scanned = false

    /** HDMI inputs Android knows of. */
    fun inputs(ctx: Context): List<TvInputInfo> = try {
        val tim = ctx.getSystemService(Context.TV_INPUT_SERVICE) as? TvInputManager
        tim?.tvInputList.orEmpty().filter { it.type == TvInputInfo.TYPE_HDMI && !it.isHidden(ctx) }
    } catch (e: Throwable) {
        Log.w(TAG, "tv inputs: ${e.message}")
        emptyList()
    }

    /** Whether something is plugged into this input and sending a picture. */
    fun state(ctx: Context, id: String): Int = try {
        (ctx.getSystemService(Context.TV_INPUT_SERVICE) as TvInputManager).getInputState(id)
    } catch (_: Throwable) { -1 }

    private fun stateName(s: Int) = when (s) {
        TvInputManager.INPUT_STATE_CONNECTED -> "есть сигнал"
        TvInputManager.INPUT_STATE_CONNECTED_STANDBY -> "подключено, спит"
        TvInputManager.INPUT_STATE_DISCONNECTED -> "пусто"
        else -> "?"
    }

    /**
     * Opens the HDMI picture. False only when the projector has no way in at all.
     * This firmware lists three HDMI inputs (HW1–HW3) though the projector has one port, so the one
     * with a picture is chosen; with nothing plugged in, the firmware's own source screen opens instead
     * of an empty input (which only showed a bare "Close" box).
     */
    fun open(ctx: Context): Boolean {
        val all = inputs(ctx).sortedBy { it.id }
        val live = all.filter { state(ctx, it.id) == TvInputManager.INPUT_STATE_CONNECTED }
        val firmware = activity(ctx)
        val targets = when {
            live.isNotEmpty() -> live
            firmware != null -> emptyList()
            else -> all.take(1)
        }
        // 1. Android's TV input framework: the standard way, the system picks the app that shows it.
        for (info in targets) {
            val uri = TvContract.buildChannelUriForPassthroughInput(info.id)
            val i = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val ok = try { ctx.startActivity(i); true } catch (_: Exception) { false }
            if (ok && App.isForeground) return true
            if (Adb.shell(ctx, "am start -a android.intent.action.VIEW -d '$uri'")) return true
            if (ok) return true
        }
        // 2. The firmware's own input screen.
        val cn = firmware ?: return false
        val ok = try {
            ctx.startActivity(Intent(Intent.ACTION_MAIN).setComponent(cn).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true
        } catch (_: Exception) { false }
        if (!ok || !App.isForeground) Thread { Adb.shell(ctx, "am start -n ${cn.flattenToShortString()}") }.start()
        return true
    }

    /** The firmware activity that shows the HDMI input, looked up once. */
    fun activity(ctx: Context): ComponentName? {
        if (scanned) return found
        val pm = ctx.packageManager
        var best: ComponentName? = null
        var bestScore = 0
        for (ai in systemApps(ctx)) {
            if (FACTORY.containsMatchIn(ai.packageName)) continue
            val acts = try { pm.getPackageInfo(ai.packageName, PackageManager.GET_ACTIVITIES).activities } catch (_: Throwable) { null } ?: continue
            for (a in acts) {
                if (!a.exported || !a.enabled) continue
                val simple = a.name.substringAfterLast('.')
                if (!ACTIVITY.containsMatchIn(simple) || FACTORY.containsMatchIn(simple)) continue
                var score = 1
                if (simple.contains("hdmi", true)) score += 4
                if (simple.contains("source", true) || simple.contains("input", true)) score += 2
                if (simple.contains("setting", true)) score -= 3
                if (score > bestScore) { bestScore = score; best = ComponentName(ai.packageName, a.name) }
            }
        }
        found = best
        scanned = true
        Log.i(TAG, "hdmi activity: ${best?.flattenToShortString()}")
        return best
    }

    /** Forget the lookup (after apps were switched back on or installed). */
    fun invalidate() { scanned = false; found = null }

    private fun systemApps(ctx: Context): List<ApplicationInfo> = try {
        ctx.packageManager.getInstalledApplications(0)
            .filter { it.flags and ApplicationInfo.FLAG_SYSTEM != 0 && it.packageName != ctx.packageName }
    } catch (_: Throwable) { emptyList() }

    /**
     * Apps our clean-ups must never switch off: anything with an HDMI/TV input service or an input
     * screen, and any home screen (on these projectors the stock home often runs the input switching).
     */
    fun isProtected(ctx: Context, pkg: String): Boolean {
        if (pkg == ctx.packageName || FACTORY.containsMatchIn(pkg)) return false
        if (PACKAGE.containsMatchIn(pkg)) return true
        val pm = ctx.packageManager
        val flags = PackageManager.GET_SERVICES or PackageManager.GET_ACTIVITIES or PackageManager.MATCH_DISABLED_COMPONENTS
        val info = try { pm.getPackageInfo(pkg, flags) } catch (_: Throwable) { return false }
        if (info.services?.any { it.permission == "android.permission.BIND_TV_INPUT" } == true) return true
        if (info.activities?.any { a -> ACTIVITY.containsMatchIn(a.name.substringAfterLast('.')) && !FACTORY.containsMatchIn(a.name) } == true) return true
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setPackage(pkg)
        return try { pm.queryIntentActivities(home, PackageManager.MATCH_DISABLED_COMPONENTS).isNotEmpty() } catch (_: Throwable) { false }
    }

    /**
     * Turns back on any app holding the HDMI input that an earlier version switched off
     * (the update-nag killer could take the whole stock home with it, and the HDMI input went too).
     */
    fun restore(ctx: Context, keepOff: Collection<String>) {
        val out = Adb.run(ctx, "pm list packages -d") ?: return
        val disabled = out.lines().map { it.removePrefix("package:").trim() }.filter { it.isNotEmpty() }
        var changed = false
        for (p in disabled) {
            if (p in keepOff || !isProtected(ctx, p)) continue
            if (Adb.shell(ctx, "pm enable $p")) {
                Log.w(TAG, "switched back on: $p")
                changed = true
            }
        }
        if (changed) {
            val prefs = ctx.getSharedPreferences("home", Context.MODE_PRIVATE)
            val q = prefs.getStringSet("quieted", emptySet())!!.toMutableSet()
            q.removeAll { isProtected(ctx, it) && it !in keepOff }
            prefs.edit().putStringSet("quieted", q).apply()
            Apps.invalidate()
            invalidate()
        }
    }

    /** Opens the firmware's own home screen (not ours), to compare how it opens HDMI. */
    fun openStockHome(ctx: Context): Boolean {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val ri = ctx.packageManager.queryIntentActivities(home, 0)
            .firstOrNull { it.activityInfo.packageName != ctx.packageName && !it.activityInfo.packageName.contains("settings", true) }
            ?: return false
        return Adb.shell(ctx, "am start -n ${ri.activityInfo.packageName}/${ri.activityInfo.name}")
    }

    /** For /api/diag: what the projector offers for HDMI. */
    fun describe(ctx: Context): String = buildString {
        val ins = inputs(ctx)
        append("Входы Android TV (HDMI): ").append(if (ins.isEmpty()) "нет" else ins.joinToString { "${it.id} (${stateName(state(ctx, it.id))})" }).append("\n")
        ins.firstOrNull()?.let { first ->
            val who = try {
                ctx.packageManager.resolveActivity(Intent(Intent.ACTION_VIEW, TvContract.buildChannelUriForPassthroughInput(first.id)), 0)
                    ?.activityInfo?.let { "${it.packageName}/${it.name}" }
            } catch (_: Throwable) { null }
            append("Кто показывает вход: ").append(who ?: "никто").append("\n")
        }
        append("Экран входа прошивки: ").append(activity(ctx)?.flattenToShortString() ?: "не найден").append("\n")
        val pm = ctx.packageManager
        val tv = try {
            pm.queryIntentServices(Intent(TV_INPUT_SERVICE), PackageManager.MATCH_DISABLED_COMPONENTS).map { it.serviceInfo.packageName }.distinct()
        } catch (_: Throwable) { emptyList() }
        append("Службы ТВ-входа: ").append(if (tv.isEmpty()) "нет" else tv.joinToString()).append("\n")
    }
}
