package md.grin.projector

import android.os.SystemClock
import android.system.Os
import android.system.OsConstants
import android.view.InputDevice
import android.view.InputEvent
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.view.MotionEvent
import java.io.FileDescriptor
import java.lang.reflect.Method
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Runs on the projector as a shell-level process (started once through ADB with app_process,
 * the same trick scrcpy uses). It reads key codes from stdin and injects them straight into Android's
 * input system, so a phone swipe turns into a key press in a few milliseconds instead of starting
 * the slow `input` tool for every press.
 *
 * Lines it understands:
 *  - `<code>`            press and release one key
 *  - `t <urlencoded>`    type text into the focused field
 *  - `p <bits> <x> <y>`  the phone gamepad's full state (see [Pad])
 *  - `m <dx> <dy>`       move the mouse pointer (see [Mouse])
 *  - `b <buttons>`       mouse buttons held: 1 left, 2 right
 *  - `w <n>`             mouse wheel: positive scrolls up
 */
object KeyServer {
    private lateinit var im: Any
    private lateinit var inject: Method

    @JvmStatic
    fun main(args: Array<String>) {
        try {
            val imClass = Class.forName("android.hardware.input.InputManager")
            im = imClass.getMethod("getInstance").invoke(null)!!
            inject = imClass.getMethod("injectInputEvent", InputEvent::class.java, Int::class.javaPrimitiveType)
            println("keyserver ready")
            System.out.flush()
            val reader = System.`in`.bufferedReader()
            while (true) {
                val line = reader.readLine() ?: break
                if (line.startsWith("t ")) {
                    // Text line: deliver the characters directly to the focused field.
                    val text = java.net.URLDecoder.decode(line.substring(2), "UTF-8")
                    val ev = KeyEvent(SystemClock.uptimeMillis(), text, KeyCharacterMap.VIRTUAL_KEYBOARD, 0)
                    ev.source = InputDevice.SOURCE_KEYBOARD
                    inject.invoke(im, ev, 0)
                    continue
                }
                if (line.startsWith("p ")) {
                    val parts = line.split(' ')
                    Pad.set(
                        parts.getOrNull(1)?.toIntOrNull() ?: 0,
                        parts.getOrNull(2)?.toIntOrNull() ?: 0,
                        parts.getOrNull(3)?.toIntOrNull() ?: 0,
                    )
                    continue
                }
                if (line.startsWith("m ") || line.startsWith("b ") || line.startsWith("w ")) {
                    val parts = line.split(' ')
                    val a = parts.getOrNull(1)?.toIntOrNull() ?: 0
                    when (line[0]) {
                        'm' -> Mouse.move(a, parts.getOrNull(2)?.toIntOrNull() ?: 0)
                        'b' -> Mouse.buttons(a)
                        else -> Mouse.wheel(a)
                    }
                    continue
                }
                val code = line.trim().toIntOrNull() ?: continue
                key(KeyEvent.ACTION_DOWN, code)
                key(KeyEvent.ACTION_UP, code)
            }
        } catch (e: Throwable) {
            System.err.println("keyserver failed: $e")
            System.exit(1)
        }
    }

    internal fun key(action: Int, code: Int) {
        val now = SystemClock.uptimeMillis()
        val ev = KeyEvent(now, now, action, code, 0, 0, KeyCharacterMap.VIRTUAL_KEYBOARD, 0, 0, InputDevice.SOURCE_KEYBOARD)
        inject.invoke(im, ev, 0)
    }

    /**
     * The phone gamepad. It shows up on the projector as a real USB-style gamepad ("Projector Pad") made with
     * Linux UHID, so emulators and Android games see an ordinary controller, with buttons held as long as the
     * finger stays on them. If this firmware has no UHID, the same buttons are sent as keyboard keys instead
     * (RetroArch's default keyboard layout).
     *
     * State bits, in the order of the HID report:
     *  0 ✕ (south)  1 ○ (east)  2 —  3 □ (west)  4 △ (north)  5 —  6 L1  7 R1  8 L2  9 R2
     *  10 Select  11 Start  12 Mode  13 Up  14 Down  15 Right  16 Left
     */
    object Pad {
        private const val UHID_DESTROY = 1
        private const val UHID_CREATE2 = 11
        private const val UHID_INPUT2 = 12
        private const val BUS_VIRTUAL = 0x06

        private val DESCRIPTOR = byteArrayOf(
            0x05, 0x01,                   // Usage Page (Generic Desktop)
            0x09, 0x05,                   // Usage (Game Pad)
            0xA1.toByte(), 0x01,          // Collection (Application)
            0x05, 0x09,                   //   Usage Page (Button)
            0x19, 0x01, 0x29, 0x0D,       //   Usage 1..13 → BTN_A … BTN_MODE
            0x15, 0x00, 0x25, 0x01,       //   0..1
            0x75, 0x01, 0x95.toByte(), 0x0D,
            0x81.toByte(), 0x02,          //   Input (Data, Var, Abs)
            0x05, 0x01,                   //   Usage Page (Generic Desktop)
            0x09, 0x90.toByte(), 0x09, 0x91.toByte(), 0x09, 0x92.toByte(), 0x09, 0x93.toByte(), // D-pad Up, Down, Right, Left
            0x15, 0x00, 0x25, 0x01,
            0x75, 0x01, 0x95.toByte(), 0x04,
            0x81.toByte(), 0x02,
            0x75, 0x01, 0x95.toByte(), 0x07,
            0x81.toByte(), 0x03,          //   7 bits of padding
            0x09, 0x30, 0x09, 0x31,       //   X, Y (left stick)
            0x15, 0x81.toByte(), 0x25, 0x7F, // -127..127
            0x75, 0x08, 0x95.toByte(), 0x02,
            0x81.toByte(), 0x02,
            0xC0.toByte(),                // End Collection
        )

        private var fd: FileDescriptor? = null
        private var noUhid = false
        private var lastBits = 0

        // Keyboard fallback: RetroArch's default keys (✕=Z, ○=X, □=A, △=S, L/R=Q/W, L2/R2=E/R, Start=Enter, Select=Right Shift).
        private val KEYS = mapOf(
            0 to KeyEvent.KEYCODE_Z, 1 to KeyEvent.KEYCODE_X, 3 to KeyEvent.KEYCODE_A, 4 to KeyEvent.KEYCODE_S,
            6 to KeyEvent.KEYCODE_Q, 7 to KeyEvent.KEYCODE_W, 8 to KeyEvent.KEYCODE_E, 9 to KeyEvent.KEYCODE_R,
            10 to KeyEvent.KEYCODE_SHIFT_RIGHT, 11 to KeyEvent.KEYCODE_ENTER, 12 to KeyEvent.KEYCODE_F1,
            13 to KeyEvent.KEYCODE_DPAD_UP, 14 to KeyEvent.KEYCODE_DPAD_DOWN, 15 to KeyEvent.KEYCODE_DPAD_RIGHT, 16 to KeyEvent.KEYCODE_DPAD_LEFT,
        )

        fun set(bits: Int, x: Int, y: Int) {
            if (open()) {
                try {
                    val b = ByteBuffer.allocate(4 + 2 + 5).order(ByteOrder.LITTLE_ENDIAN)
                    b.putInt(UHID_INPUT2)
                    b.putShort(5)
                    b.put((bits and 0xFF).toByte())
                    b.put(((bits shr 8) and 0xFF).toByte())
                    b.put(((bits shr 16) and 0x01).toByte())
                    b.put(x.coerceIn(-127, 127).toByte())
                    b.put(y.coerceIn(-127, 127).toByte())
                    write(b.array())
                    lastBits = bits
                    return
                } catch (e: Throwable) {
                    System.err.println("uhid input failed: $e")
                    close()
                    noUhid = true
                }
            }
            keys(bits)
        }

        private fun keys(bits: Int) {
            val changed = bits xor lastBits
            if (changed == 0) return
            for ((bit, code) in KEYS) {
                if (changed and (1 shl bit) == 0) continue
                KeyServer.key(if (bits and (1 shl bit) != 0) KeyEvent.ACTION_DOWN else KeyEvent.ACTION_UP, code)
            }
            lastBits = bits
        }

        private fun open(): Boolean {
            if (fd != null) return true
            if (noUhid) return false
            return try {
                val f = Os.open("/dev/uhid", OsConstants.O_RDWR, 0)
                val name = "Projector Pad".toByteArray()
                val b = ByteBuffer.allocate(280 + DESCRIPTOR.size).order(ByteOrder.LITTLE_ENDIAN)
                b.putInt(UHID_CREATE2)
                b.put(name.copyOf(128))
                b.put(ByteArray(64))          // phys
                b.put(ByteArray(64))          // uniq
                b.putShort(DESCRIPTOR.size.toShort())
                b.putShort(BUS_VIRTUAL.toShort())
                b.putInt(0x1209)              // vendor: pid.codes (open-source hardware)
                b.putInt(0x0001)              // product
                b.putInt(1)                   // version
                b.putInt(0)                   // country
                b.put(DESCRIPTOR)
                fd = f
                write(b.array())
                // Android needs a moment to register the new controller before its first report.
                Thread.sleep(150)
                true
            } catch (e: Throwable) {
                System.err.println("uhid unavailable: $e")
                close()
                noUhid = true
                false
            }
        }

        private fun write(bytes: ByteArray) {
            var off = 0
            while (off < bytes.size) off += Os.write(fd!!, bytes, off, bytes.size - off)
        }

        private fun close() {
            val f = fd ?: return
            try {
                val b = ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(UHID_DESTROY)
                Os.write(f, b.array(), 0, 4)
            } catch (_: Throwable) {}
            try { Os.close(f) } catch (_: Throwable) {}
            fd = null
        }
    }

    /**
     * The phone touchpad as a real mouse. It is plugged into Android as an ordinary USB-style mouse
     * ("Projector Mouse", Linux UHID, like the gamepad), so the system shows its own arrow and browsers get
     * real hover, clicks and wheel scrolling, as fast as the finger moves. It's unplugged after 3 minutes
     * without use, so the arrow goes away. Without UHID, mouse events are injected at a position kept here.
     */
    object Mouse {
        private val DESCRIPTOR = byteArrayOf(
            0x05, 0x01,                   // Usage Page (Generic Desktop)
            0x09, 0x02,                   // Usage (Mouse)
            0xA1.toByte(), 0x01,          // Collection (Application)
            0x09, 0x01,                   //   Usage (Pointer)
            0xA1.toByte(), 0x00,          //   Collection (Physical)
            0x05, 0x09,                   //     Usage Page (Button)
            0x19, 0x01, 0x29, 0x03,       //     Buttons 1..3
            0x15, 0x00, 0x25, 0x01,
            0x95.toByte(), 0x03, 0x75, 0x01,
            0x81.toByte(), 0x02,          //     Input (Data, Var, Abs)
            0x95.toByte(), 0x01, 0x75, 0x05,
            0x81.toByte(), 0x03,          //     5 bits of padding
            0x05, 0x01,                   //     Usage Page (Generic Desktop)
            0x09, 0x30, 0x09, 0x31, 0x09, 0x38, // X, Y, Wheel
            0x15, 0x81.toByte(), 0x25, 0x7F, // -127..127
            0x75, 0x08, 0x95.toByte(), 0x03,
            0x81.toByte(), 0x06,          //     Input (Data, Var, Rel)
            0xC0.toByte(),
            0xC0.toByte(),
        )

        private var fd: FileDescriptor? = null
        private var noUhid = false
        private var held = 0
        @Volatile private var usedAt = 0L

        // Fallback (no UHID): where the pointer is, in screen pixels.
        private var fx = 0f
        private var fy = 0f
        private var w = 0
        private var h = 0

        @Synchronized
        fun move(dx: Int, dy: Int) {
            var x = dx
            var y = dy
            while (x != 0 || y != 0) {
                val sx = x.coerceIn(-127, 127)
                val sy = y.coerceIn(-127, 127)
                if (!report(sx, sy, 0)) { fallbackMove(dx, dy); return }
                x -= sx
                y -= sy
            }
        }

        @Synchronized
        fun buttons(b: Int) {
            val prev = held
            held = b and 0x07
            if (!report(0, 0, 0)) fallbackButtons(prev, held)
        }

        @Synchronized
        fun wheel(n: Int) {
            if (!report(0, 0, n.coerceIn(-127, 127))) fallbackWheel(n)
        }

        private fun report(dx: Int, dy: Int, wh: Int): Boolean {
            if (!open()) return false
            return try {
                val b = ByteBuffer.allocate(4 + 2 + 4).order(ByteOrder.LITTLE_ENDIAN)
                b.putInt(UHID_INPUT2)
                b.putShort(4)
                b.put(held.toByte())
                b.put(dx.toByte())
                b.put(dy.toByte())
                b.put(wh.toByte())
                write(b.array())
                usedAt = SystemClock.uptimeMillis()
                true
            } catch (e: Throwable) {
                System.err.println("uhid mouse input failed: $e")
                close()
                noUhid = true
                false
            }
        }

        private fun open(): Boolean {
            if (fd != null) return true
            if (noUhid) return false
            return try {
                val f = Os.open("/dev/uhid", OsConstants.O_RDWR, 0)
                val name = "Projector Mouse".toByteArray()
                val b = ByteBuffer.allocate(280 + DESCRIPTOR.size).order(ByteOrder.LITTLE_ENDIAN)
                b.putInt(UHID_CREATE2)
                b.put(name.copyOf(128))
                b.put(ByteArray(64))
                b.put(ByteArray(64))
                b.putShort(DESCRIPTOR.size.toShort())
                b.putShort(BUS_VIRTUAL.toShort())
                b.putInt(0x1209)
                b.putInt(0x0002)
                b.putInt(1)
                b.putInt(0)
                b.put(DESCRIPTOR)
                fd = f
                write(b.array())
                Thread.sleep(150)
                usedAt = SystemClock.uptimeMillis()
                watchIdle()
                true
            } catch (e: Throwable) {
                System.err.println("uhid mouse unavailable: $e")
                close()
                noUhid = true
                false
            }
        }

        private var watcher: Thread? = null

        private fun watchIdle() {
            if (watcher != null) return
            watcher = Thread {
                while (true) {
                    try { Thread.sleep(20_000) } catch (_: InterruptedException) { break }
                    synchronized(this) {
                        if (fd != null && held == 0 && SystemClock.uptimeMillis() - usedAt > 3 * 60_000L) close()
                    }
                }
            }.apply { isDaemon = true; start() }
        }

        private fun write(bytes: ByteArray) {
            var off = 0
            while (off < bytes.size) off += Os.write(fd!!, bytes, off, bytes.size - off)
        }

        private fun close() {
            val f = fd ?: return
            try {
                val b = ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(UHID_DESTROY)
                Os.write(f, b.array(), 0, 4)
            } catch (_: Throwable) {}
            try { Os.close(f) } catch (_: Throwable) {}
            fd = null
        }

        // ---------- fallback: injected mouse events (no system arrow, but clicks and scrolling still work) ----------

        private fun size() {
            if (w > 0) return
            try {
                val out = Runtime.getRuntime().exec(arrayOf("wm", "size")).inputStream.bufferedReader().readText()
                val m = Regex("(\\d+)x(\\d+)").findAll(out).lastOrNull()
                if (m != null) { w = m.groupValues[1].toInt(); h = m.groupValues[2].toInt() }
            } catch (_: Throwable) {}
            if (w <= 0) { w = 1280; h = 720 }
            fx = w / 2f
            fy = h / 2f
        }

        private fun fallbackMove(dx: Int, dy: Int) {
            size()
            fx = (fx + dx).coerceIn(0f, w - 1f)
            fy = (fy + dy).coerceIn(0f, h - 1f)
            motion(if (held != 0) MotionEvent.ACTION_MOVE else MotionEvent.ACTION_HOVER_MOVE, held)
        }

        private fun fallbackButtons(prev: Int, now: Int) {
            size()
            if (prev == 0 && now != 0) motion(MotionEvent.ACTION_DOWN, now)
            else if (prev != 0 && now == 0) motion(MotionEvent.ACTION_UP, 0)
        }

        private fun fallbackWheel(n: Int) {
            size()
            motion(MotionEvent.ACTION_SCROLL, 0, n.toFloat())
        }

        private fun motion(action: Int, buttons: Int, vscroll: Float = 0f) {
            val now = SystemClock.uptimeMillis()
            val props = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_MOUSE })
            val coords = arrayOf(MotionEvent.PointerCoords().apply {
                x = fx; y = fy; pressure = if (buttons != 0) 1f else 0f; size = 1f
                if (vscroll != 0f) setAxisValue(MotionEvent.AXIS_VSCROLL, vscroll)
            })
            val ev = MotionEvent.obtain(now, now, action, 1, props, coords, 0, buttons, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0)
            try { inject.invoke(im, ev, 0) } catch (_: Throwable) {}
            ev.recycle()
        }

        private const val UHID_DESTROY = 1
        private const val UHID_CREATE2 = 11
        private const val UHID_INPUT2 = 12
        private const val BUS_VIRTUAL = 0x06
    }
}
