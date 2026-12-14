package md.grin.projector

import android.content.Context
import android.util.Log
import dadb.AdbKeyPair
import dadb.Dadb
import java.io.File

/** Shared state about the running home screen. */
object App {
    @Volatile var isForeground = false
}

/**
 * Connects to the projector's own ADB over localhost. That gives the phone remote the same
 * powers as a USB cable: pressing any key in any app, typing text, opening apps, granting
 * this app's permissions. The first connection makes the projector ask "Allow USB debugging?"
 * once — press "Always allow".
 */
object Adb {
    private const val TAG = "Adb"
    private val ports = listOf(5555)
    @Volatile private var dadb: Dadb? = null
    @Volatile var lastError: String? = null
        private set
    @Volatile var connected = false
        private set

    /**
     * One shared connection. Only connecting is locked: commands run side by side over it,
     * so a slow command never holds up a key press from the phone.
     */
    private fun conn(ctx: Context): Dadb? = dadb ?: synchronized(this) { dadb ?: connect(ctx) }

    private fun drop(d: Dadb?) {
        synchronized(this) {
            if (d != null && dadb !== d) return
            try { dadb?.close() } catch (_: Throwable) {}
            dadb = null
            connected = false
        }
    }

    fun shell(ctx: Context, cmd: String): Boolean {
        repeat(2) {
            var d: Dadb? = null
            try {
                d = conn(ctx) ?: return false
                val r = d.shell(cmd)
                connected = true
                if (r.exitCode != 0) Log.w(TAG, "$cmd -> ${r.exitCode} ${r.allOutput}")
                return r.exitCode == 0
            } catch (e: Throwable) {
                lastError = e.message ?: e.javaClass.simpleName
                Log.w(TAG, "shell failed: $lastError")
                drop(d)
            }
        }
        return false
    }

    /** Runs a command and returns what it printed (null if ADB isn't available). */
    fun run(ctx: Context, cmd: String): String? = try {
        conn(ctx)?.shell(cmd)?.allOutput
    } catch (e: Throwable) {
        lastError = e.message
        null
    }

    private var live: dadb.AdbShellStream? = null

    /**
     * Key presses go through one shell that stays open, and we don't wait for each command to finish.
     * That removes the per-press connection setup, so the phone touchpad feels much quicker.
     */
    fun key(ctx: Context, code: Int): Boolean =
        writeLive(ctx, "$code") || shell(ctx, "input keyevent $code")

    /** Types text straight into the focused field (any language), through the live injector. */
    fun chars(ctx: Context, text: String): Boolean =
        writeLive(ctx, "t " + java.net.URLEncoder.encode(text, "UTF-8"))

    /** The phone touchpad as a mouse: `m dx dy`, `b buttons` or `w n`, see [KeyServer.Mouse]. */
    fun mouse(ctx: Context, line: String): Boolean = writeLive(ctx, line)

    @Volatile private var padUsedAt = 0L

    /** The phone gamepad's whole state (buttons as bits, stick x/y), see [KeyServer.Pad]. */
    fun pad(ctx: Context, bits: Int, x: Int = 0, y: Int = 0): Boolean {
        padUsedAt = android.os.SystemClock.elapsedRealtime()
        return writeLive(ctx, "p $bits $x $y")
    }

    private val liveLock = Any()
    @Volatile private var liveUsedAt = 0L

    /**
     * The key injector holds ~40 MB of memory on a 1 GB projector: after 5 minutes without presses it's closed
     * (it ends by itself when its input closes); the next press starts it again in about a second.
     */
    fun closeIdleKeys() {
        val now = android.os.SystemClock.elapsedRealtime()
        // While a game is on, the gamepad lives in this process: keep it for half an hour of pause.
        if (live == null || now - liveUsedAt < 5 * 60_000L || now - padUsedAt < 30 * 60_000L) return
        synchronized(liveLock) {
            try { live?.close() } catch (_: Throwable) {}
            live = null
        }
    }

    private fun writeLive(ctx: Context, line: String): Boolean {
        synchronized(liveLock) {
        try {
            val s = live ?: conn(ctx)?.openShell()?.also {
                live = it
                // Start the fast injector from this app's own APK. If it can't start on this firmware,
                // fall back to a loop that reads the same key codes and uses the standard `input` tool.
                val apk = ctx.applicationInfo.sourceDir
                it.write("CLASSPATH=$apk app_process / ${KeyServer::class.java.name} || while read k; do case \$k in *[!0-9]*) ;; *) input keyevent \$k;; esac; done\n")
            } ?: return false
            s.write("$line\n")
            liveUsedAt = android.os.SystemClock.elapsedRealtime()
            return true
        } catch (e: Throwable) {
            try { live?.close() } catch (_: Throwable) {}
            live = null
        }
        return false
        }
    }

    /**
     * Switches the projector off for real. Pressing the power key only opens the firmware's
     * "Power off / Restart" menu, so ask Android to shut down directly instead.
     */
    fun powerOff(ctx: Context, reason: String = "кнопка"): Boolean {
        val stamp = java.text.SimpleDateFormat("dd.MM HH:mm", java.util.Locale("ru")).apply { timeZone = Clock.zone }.format(Clock.now())
        ctx.getSharedPreferences("home", Context.MODE_PRIVATE).edit().putString("last_off", "$stamp · $reason").commit()
        if (shell(ctx, "svc power shutdown")) return true
        if (shell(ctx, "am start -a com.android.internal.intent.action.REQUEST_SHUTDOWN --ez android.intent.extra.KEY_CONFIRM false --activity-clear-task")) return true
        return shell(ctx, "am broadcast -a android.intent.action.ACTION_REQUEST_SHUTDOWN --ez android.intent.extra.KEY_CONFIRM false")
    }

    /**
     * No more system pop-ups:
     *  - "Use a different app" (which home screen?): Android forgets our choice whenever this app is updated,
     *    so the choice is set again at every start.
     *  - The firmware's "NfxAccessibilityService has detected a new version update" nag: its package is
     *    switched off (not removed). `pm enable <package>` brings it back; the names are kept in "quieted".
     */
    fun quietSystem(ctx: Context) {
        val pkg = ctx.packageName
        if (!shell(ctx, "cmd package set-home-activity $pkg/$pkg.MainActivity")) return
        // The HDMI input first: whatever holds it is switched back on if an earlier clean-up took it.
        Hdmi.restore(ctx, DEBLOAT)
        // Looking through every installed app is heavy: once per version is enough (switched-off apps stay off).
        val prefs0 = ctx.getSharedPreferences("home", Context.MODE_PRIVATE)
        val build = Updater.currentBuild(ctx)
        if (prefs0.getLong("quiet_scan", -1) == build) return
        prefs0.edit().putLong("quiet_scan", build).apply()
        debloat(ctx)
        val pm = ctx.packageManager
        val nags = ArrayList<String>()
        for (ai in pm.getInstalledApplications(0)) {
            if (ai.packageName == pkg || !ai.enabled) continue
            val label = try { pm.getApplicationLabel(ai).toString() } catch (_: Exception) { "" }
            var hit = ai.packageName.contains("nfx", true) || label.contains("nfx", true)
            if (!hit) {
                val services = try { pm.getPackageInfo(ai.packageName, android.content.pm.PackageManager.GET_SERVICES).services } catch (_: Exception) { null }
                hit = services?.any { it.name.contains("NfxAccessibility", true) } == true
            }
            if (!hit) continue
            if (Hdmi.isProtected(ctx, ai.packageName)) {
                // This app also runs the HDMI input (often the stock home): only its nag service goes off.
                val services = try { pm.getPackageInfo(ai.packageName, android.content.pm.PackageManager.GET_SERVICES).services } catch (_: Exception) { null }
                services?.filter { it.name.contains("nfx", true) }?.forEach { si ->
                    shell(ctx, "pm disable --user 0 ${ai.packageName}/${si.name}") ||
                        shell(ctx, "pm disable-user --user 0 ${ai.packageName}/${si.name}")
                }
                continue
            }
            nags += ai.packageName
        }
        val prefs = ctx.getSharedPreferences("home", Context.MODE_PRIVATE)
        val done = prefs.getStringSet("quieted", emptySet())!!.toMutableSet()
        for (p in nags) {
            shell(ctx, "am force-stop $p")
            if (shell(ctx, "pm disable-user --user 0 $p")) done += p
        }
        prefs.edit().putStringSet("quieted", done).apply()
    }

    /**
     * Quiet system tweaks that change nothing on screen: the firmware keeps scanning for Wi‑Fi networks and
     * Bluetooth devices "just in case", which costs CPU and takes the radio away from streaming music.
     */
    fun tune(ctx: Context) {
        shell(ctx, "settings put global wifi_scan_always_enabled 0")
        shell(ctx, "settings put global ble_scan_always_enabled 0")
        shell(ctx, "settings put global network_recommendations_enabled 0")
        shell(ctx, "settings put global wifi_networks_available_notification_on 0")
        // Google Play worked in the background (even froze, ANR) and took up to ~80 MB while music played.
        // It still opens and installs normally when you open it; it just doesn't run on its own.
        shell(ctx, "cmd appops set com.android.vending RUN_ANY_IN_BACKGROUND ignore")
        shell(ctx, "am set-standby-bucket com.android.vending restricted")
        shell(ctx, "am force-stop com.android.vending")
    }

    /**
     * Firmware extras that run in the background for nothing on this projector, found with /api/diag
     * (1 GB of memory, the kernel was busy swapping): the HTC app store, usage-statistics uploader, OTA updaters
     * (the "Version update" nag), factory test tools, a demo office suite, the stock screensaver and music player,
     * printing. Switched off, not removed: `pm enable <name>` brings any of them back.
     */
    private val DEBLOAT = listOf(
        "com.htc.storeos", "com.htc.eventuploadservice", "com.htc.htcotaupdate", "android.rockchip.update.service",
        "com.htc.hyk_test", "com.softwinner.agingdragonbox", "com.softwinner.dragonbox", "com.softwinner.dragonatt",
        "com.mobisystems.office", "com.htc.screensaver", "com.android.music", "com.android.printspooler",
        "com.android.bips", "com.android.printservice.recommendation", "com.android.egg", "com.android.dreams.web",
        "com.android.wallpapercropper",
    )

    fun debloat(ctx: Context) {
        val prefs = ctx.getSharedPreferences("home", Context.MODE_PRIVATE)
        val done = prefs.getStringSet("quieted", emptySet())!!.toMutableSet()
        val installed = ctx.packageManager.getInstalledApplications(0).filter { it.enabled }.map { it.packageName }
        for (p in installed) {
            if (p !in DEBLOAT && !p.startsWith("com.softwinner.update")) continue
            if (p !in DEBLOAT && Hdmi.isProtected(ctx, p)) continue
            shell(ctx, "am force-stop $p")
            if (shell(ctx, "pm disable-user --user 0 $p")) done += p
        }
        prefs.edit().putStringSet("quieted", done).apply()
    }

    /** The stock home screen stays in memory for nothing while ours is the home: close it at start. */
    fun closeOtherHomes(ctx: Context) {
        val home = android.content.Intent(android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_HOME)
        val others = ctx.packageManager.queryIntentActivities(home, 0).map { it.activityInfo.packageName }
            .filter { it != ctx.packageName && !it.contains("settings", true) }
            .distinct()
        for (p in others) shell(ctx, "am force-stop $p")
    }

    /**
     * Apps start faster when compiled ahead of time. Android normally does this overnight while "idle",
     * which a projector almost never is. Our own app and AirPlay are compiled fully; the rest by their
     * usage profiles. Runs only when the projector is quiet; takes a few minutes in the background.
     */
    fun optimizeApps(ctx: Context) {
        shell(ctx, "cmd package compile -m speed -f ${ctx.packageName}")
        val air = Apps.detectAirplay(ctx)
        if (Apps.installedVersion(ctx, air) >= 0) shell(ctx, "cmd package compile -m speed -f $air")
        shell(ctx, "cmd package bg-dexopt-job")
        ctx.getSharedPreferences("home", Context.MODE_PRIVATE).edit()
            .putLong("optimized_at", System.currentTimeMillis())
            .putLong("optimized_build", Updater.currentBuild(ctx)).apply()
    }

    /** What takes the projector's memory and processor, for finding heavy firmware apps. */
    fun diagnostics(ctx: Context): String = buildString {
        fun section(title: String, cmd: String) {
            append("== ").append(title).append(" ==\n")
            append(run(ctx, cmd)?.trim() ?: "(нет доступа)").append("\n\n")
        }
        append("Projector Home 1.0.").append(Updater.currentBuild(ctx)).append("\n\n")
        section("Память", "grep -E 'MemTotal|MemAvailable|SwapTotal|SwapFree' /proc/meminfo")
        section("Место", "df -h /data | tail -1")
        section("Время работы и нагрузка", "uptime")
        section("Больше всего памяти (PSS)", "dumpsys meminfo | sed -n '/Total PSS by process/,/Total PSS by OOM/p' | head -30")
        section("Процессор сейчас", "top -b -n 1 -m 15 | tail -17")
        // Who stopped the music and why: low-memory kills, apps taking the sound, Spotify's own notes.
        section("Кто держит звук", "dumpsys audio | grep -A6 'Audio Focus stack'")
        section("Журнал: остановки и нехватка памяти",
            "logcat -d -v time -t 4000 | grep -iE 'lowmemorykiller|lmkd|Killing [0-9]|has died|ANR in|audio.?focus|spotify' | tail -45")
        val prefs = ctx.getSharedPreferences("home", Context.MODE_PRIVATE)
        section("Заставка", "settings get secure screensaver_components; settings get secure screensaver_enabled; " +
            "settings get secure screensaver_activate_on_sleep; settings get system screen_off_timeout; " +
            "dumpsys dreams | grep -iE 'component|dreaming' | head -8")
        append("Заставку сбрасывали: ").append(prefs.getString("saver_reset", "нет")).append("\n")
        append("Чужая заставка на экране: ").append(prefs.getString("saver_foreign", "нет")).append("\n\n")
        append("== HDMI ==\n").append(Hdmi.describe(ctx)).append("\n")
        section("HDMI: что открывалось (журнал)",
            "logcat -d -v time -t 6000 | grep -E 'START u0|Displayed ' | grep -ivE 'md.grin.projector/.Main|spotify' | tail -25")
        for (p in listOf("com.softwinner.awlivetv", "com.softwinner.awsource", "com.htc.htcsettings", "com.softwinner.vis")) {
            section("Экраны $p",
                "dumpsys package $p | sed -n '/Activity Resolver Table/,/Receiver Resolver Table/p' | grep -E '^ +[0-9a-f]+ |Action:|Category:|Scheme:|mPriority' | head -40")
        }
        section("Выключенные приложения", "pm list packages -d | sed 's/package://' | sort")
        section("Включённые приложения прошивки", "pm list packages -s -e | sed 's/package://' | sort")
    }

    /** Makes our Apple TV-style keyboard the one Android uses. */
    fun useOurKeyboard(ctx: Context): Boolean {
        val id = "${ctx.packageName}/.TvKeyboard"
        shell(ctx, "ime enable $id")
        shell(ctx, "ime set $id")
        if (!TvKeyboard.isDefault(ctx)) shell(ctx, "settings put secure default_input_method $id")
        return TvKeyboard.isDefault(ctx)
    }

    /** Replaces the stock photo screensaver with our flights over cities. */
    fun useOurScreensaver(ctx: Context) {
        val id = "${ctx.packageName}/.AerialDream"
        shell(ctx, "settings put secure screensaver_enabled 1")
        shell(ctx, "settings put secure screensaver_components $id")
        shell(ctx, "settings put secure screensaver_default_component $id")
        shell(ctx, "settings put secure screensaver_activate_on_sleep 1")
        disableOtherDreams(ctx)
    }

    /**
     * Every other screensaver on the projector (the firmware's photo slideshow, Android's Photo Table and Colors…)
     * is switched off one by one — only the screensaver part, never the whole app. With nothing else left,
     * Android can't fall back to the photos when it forgets our choice.
     * `pm enable <package>/<class>` brings any of them back.
     */
    private fun disableOtherDreams(ctx: Context) {
        val found = try {
            ctx.packageManager.queryIntentServices(android.content.Intent("android.service.dreams.DreamService"), 0)
        } catch (_: Exception) { emptyList() }
        for (ri in found) {
            val si = ri.serviceInfo ?: continue
            if (si.packageName == ctx.packageName) continue
            shell(ctx, "pm disable --user 0 ${si.packageName}/${si.name}") ||
                shell(ctx, "pm disable-user --user 0 ${si.packageName}/${si.name}")
        }
    }

    /**
     * The firmware (and Android after an update of this app) puts its photo screensaver back now and then.
     * A cheap check: if the system screensaver is not ours any more, it is set again.
     */
    fun guardScreensaver(ctx: Context) {
        val pkg = ctx.packageName
        val out = run(ctx, "settings get secure screensaver_components; settings get secure screensaver_enabled") ?: return
        val lines = out.trim().lines().map { it.trim() }
        val comp = lines.getOrNull(0).orEmpty()
        val on = lines.getOrNull(1).orEmpty()
        val ours = comp == "$pkg/.AerialDream" || comp == "$pkg/$pkg.AerialDream"
        if (!ours || on != "1") {
            Log.w(TAG, "screensaver was '$comp' (enabled=$on): ours again")
            ctx.getSharedPreferences("home", Context.MODE_PRIVATE).edit()
                .putString("saver_reset", "$comp @ ${java.util.Date()}").apply()
            useOurScreensaver(ctx)
        }
    }

    /** A firmware photo screensaver opened as an ordinary app (not through Android's screensaver setting). */
    private val FOREIGN_SAVER = Regex("screensaver|screen_saver|dream|phototable|photoframe|slideshow|daydream", RegexOption.IGNORE_CASE)
    fun isForeignSaver(ctx: Context, pkg: String?): Boolean =
        pkg != null && pkg != ctx.packageName && FOREIGN_SAVER.containsMatchIn(pkg)

    /** Closes the firmware's photo screensaver and switches it off for good. */
    fun killForeignSaver(ctx: Context, pkg: String) {
        Log.w(TAG, "foreign screensaver on screen: $pkg")
        ctx.getSharedPreferences("home", Context.MODE_PRIVATE).edit()
            .putString("saver_foreign", "$pkg @ ${java.util.Date()}").apply()
        shell(ctx, "am force-stop $pkg")
        if (!Hdmi.isProtected(ctx, pkg)) shell(ctx, "pm disable-user --user 0 $pkg")
    }

    /** Silent install (used for updates). The app restarts itself afterwards. */
    fun install(ctx: Context, apk: File): Boolean {
        return try {
            val d = conn(ctx) ?: return false
            d.install(apk, "-r")
            true
        } catch (e: Throwable) {
            lastError = e.message ?: e.javaClass.simpleName
            false
        }
    }

    /** `input text` only types plain Latin text, so spaces and shell characters are escaped. */
    fun text(ctx: Context, s: String): Boolean {
        val safe = s.replace("\\", "").replace("'", "").replace(" ", "%s")
        return shell(ctx, "input text '$safe'")
    }

    private fun connect(ctx: Context): Dadb? {
        val priv = File(ctx.filesDir, "adbkey")
        val pub = File(ctx.filesDir, "adbkey.pub")
        if (!priv.exists() || !pub.exists()) AdbKeyPair.generate(priv, pub)
        val keys = AdbKeyPair.read(priv, pub)
        for (port in ports) {
            try {
                val d = Dadb.create("127.0.0.1", port, keys)
                d.shell("echo ok")
                dadb = d
                connected = true
                lastError = null
                return d
            } catch (e: Throwable) {
                lastError = e.message ?: e.javaClass.simpleName
            }
        }
        return null
    }

    /**
     * One-time setup the projector's stripped settings menu can't do:
     * lets this app see what's playing, open apps from the phone, be the home screen,
     * and makes system animations shorter so everything feels quicker.
     */
    fun setup(ctx: Context): Boolean {
        val pkg = ctx.packageName
        if (!shell(ctx, "echo ok")) return false
        shell(ctx, "cmd notification allow_listener $pkg/$pkg.MediaListener")
        shell(ctx, "appops set $pkg SYSTEM_ALERT_WINDOW allow")
        // Lets the remote know which app is on screen without the heavy `dumpsys`.
        shell(ctx, "appops set $pkg GET_USAGE_STATS allow")
        // Lets Settings › Wi‑Fi show the network's name.
        shell(ctx, "pm grant $pkg android.permission.ACCESS_FINE_LOCATION")
        quietSystem(ctx)
        tune(ctx)
        shell(ctx, "settings put global window_animation_scale 0.5")
        shell(ctx, "settings put global transition_animation_scale 0.5")
        shell(ctx, "settings put global animator_duration_scale 0.5")
        shell(ctx, "dumpsys deviceidle whitelist +$pkg")
        // Lets the phone remote see when a text field is selected on the projector
        shell(ctx, "settings put secure enabled_accessibility_services $pkg/$pkg.FocusWatcher")
        shell(ctx, "settings put secure accessibility_enabled 1")
        // Apple TV-style keyboard instead of the stock one
        useOurKeyboard(ctx)
        // Correct clock: network time on, Chișinău time zone
        shell(ctx, "settings put global auto_time 1")
        shell(ctx, "settings put global auto_time_zone 0")
        shell(ctx, "service call alarm 3 s16 Europe/Chisinau")
        shell(ctx, "setprop persist.sys.timezone Europe/Chisinau")
        useOurScreensaver(ctx)
        // Games folder: our app writes uploads there, RetroArch reads them.
        Games.prepare(ctx)
        nameAirPlay(ctx)
        airplayReady(ctx)
        return true
    }

    /**
     * Makes AirPlay instant: the receiver may jump onto the screen by itself when an iPhone or Mac
     * connects (Android 11 needs the "draw over other apps" permission for that, which the projector's
     * settings menu doesn't offer), keeps running in the background, and is started if it isn't running.
     */
    // The receiver's classes keep their original names in both builds, so components are named in full.
    private const val AIR_CLS = "io.github.jqssun.airplay"
    private fun airSet(air: String, key: String, value: String) =
        "am broadcast -a $AIR_CLS.SET_SETTING -n $air/$AIR_CLS.SettingsReceiver --es key $key --es value '$value'"

    fun airplayReady(ctx: Context) {
        val air = Apps.detectAirplay(ctx)
        if (Apps.installedVersion(ctx, air) < 0) return
        if (!shell(ctx, "appops set $air SYSTEM_ALERT_WINDOW allow")) return
        shell(ctx, "dumpsys deviceidle whitelist +$air")
        for ((k, v) in listOf("auto_start" to "true", "boot_auto_start" to "true", "run_in_background" to "true", "auto_fullscreen" to "true",
                // Music: the steadiest buffer (99th percentile) and auto-sizing, so songs don't skip back.
                "audio_auto_buffer" to "true", "audio_adaptive_step" to "4")) {
            shell(ctx, airSet(air, k, v))
        }
        // AirPlay matters more than apps in the background: never put to sleep, allowed to run in background.
        shell(ctx, "cmd appops set $air RUN_ANY_IN_BACKGROUND allow")
        shell(ctx, "am set-standby-bucket $air active")
        startAirplay(ctx, air)
    }

    /** Starts the receiver's service if it isn't running. Ours starts without any window. */
    fun startAirplay(ctx: Context, air: String = Apps.detectAirplay(ctx)) {
        val running = run(ctx, "pidof $air")?.trim().orEmpty().isNotEmpty()
        if (running) return
        if (air == Apps.AIRPLAY_OWN) {
            shell(ctx, "am broadcast -a md.grin.airplay.START -n $air/$AIR_CLS.BootReceiver")
        } else {
            // The stock receiver needs its window opened once; then straight back home.
            shell(ctx, "am start -n $air/$AIR_CLS.MainActivity")
            Thread.sleep(2500)
            shell(ctx, "input keyevent 3")
        }
    }

    /**
     * Gives the AirPlay receiver a clean name ("AirPlay") in the iPhone/Mac Screen Mirroring list.
     * Done once; the receiver is restarted so the new name shows up right away.
     */
    fun nameAirPlay(ctx: Context, name: String = "AirPlay") {
        val prefs = ctx.getSharedPreferences("home", Context.MODE_PRIVATE)
        val air = Apps.detectAirplay(ctx)
        if (prefs.getString("airplay_name_$air", null) == name) return
        if (Apps.installedVersion(ctx, air) < 0) return
        val ok = shell(ctx, airSet(air, "server_name", name))
        if (!ok) return
        shell(ctx, "am force-stop $air")
        startAirplay(ctx, air)
        prefs.edit().putString("airplay_name_$air", name).apply()
    }
}
