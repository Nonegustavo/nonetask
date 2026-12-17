package io.github.nonegustavo.nonetask

import android.Manifest
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.CalendarContract
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

/**
 * The phone's calendar for the page (src/features/calendar/device.ts): turning it on (asks to read the
 * calendar), choosing the calendars, the events of some days, and an event when the calendar changes
 * while the app is open. The reminders themselves are set natively (CalendarReminders), so they ring
 * with the app closed.
 */
@CapacitorPlugin(
    name = "DeviceCalendar",
    permissions = [Permission(alias = "calendar", strings = [Manifest.permission.READ_CALENDAR])],
)
class CalendarPlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())
    private var observer: ContentObserver? = null
    private val announce = Runnable { notifyListeners("changed", JSObject()) }

    override fun load() {
        watch()
        // Opening the app sets the reminders again too (after an update, or when a job was missed).
        thread(name = "nonetask-calendar") { CalendarReminders.refresh(context) }
    }

    override fun handleOnDestroy() {
        observer?.let { context.contentResolver.unregisterContentObserver(it) }
        observer = null
    }

    private fun watch() {
        if (observer != null || !CalendarReminders.hasPermission(context)) return
        val watcher = object : ContentObserver(main) {
            override fun onChange(selfChange: Boolean) {
                main.removeCallbacks(announce)
                main.postDelayed(announce, 1_000)
            }
        }
        context.contentResolver.registerContentObserver(CalendarContract.CONTENT_URI, true, watcher)
        observer = watcher
    }

    private fun config(): JSObject {
        val result = JSObject()
        result.put("on", CalendarReminders.isOn(context))
        result.put("quiet", CalendarReminders.isQuiet(context))
        result.put("permission", getPermissionState("calendar").toString())
        val chosen = CalendarReminders.chosen(context)
        result.put("chosen", chosen != null)
        return result
    }

    @PluginMethod
    fun settings(call: PluginCall) = call.resolve(config())

    /** `on`, `quiet`, and `calendars` (ids, or null for the default ones). Turning on asks for the calendar first. */
    @PluginMethod
    fun configure(call: PluginCall) {
        if (call.getBoolean("on") == true && getPermissionState("calendar") != PermissionState.GRANTED) {
            requestPermissionForAlias("calendar", call, "calendarAnswered")
            return
        }
        apply(call)
    }

    @PermissionCallback
    private fun calendarAnswered(call: PluginCall) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) apply(call)
        else call.reject("Sem permissão para ler a agenda.", "denied")
    }

    private fun apply(call: PluginCall) {
        val data = call.data
        val clear = data.has("calendars") && data.isNull("calendars")
        val ids = if (data.has("calendars") && !clear) call.getArray("calendars")?.toList<Any>()?.map { it.toString() }?.toSet() else null
        CalendarReminders.save(context, call.getBoolean("on"), ids, clear, call.getBoolean("quiet"))
        watch()
        thread(name = "nonetask-calendar") {
            CalendarReminders.refresh(context)
            call.resolve(config())
        }
    }

    /** The phone's calendars, with whether each counts now. */
    @PluginMethod
    fun calendars(call: PluginCall) {
        thread(name = "nonetask-calendar") {
            val all = CalendarReminders.calendars(context)
            val included = CalendarReminders.included(context, all)
            val list = JSArray()
            for (calendar in all) {
                val item = JSObject()
                item.put("id", calendar.id.toString())
                item.put("name", calendar.name)
                item.put("account", calendar.account)
                item.put("color", String.format("#%06X", calendar.color and 0xFFFFFF))
                item.put("included", included.contains(calendar.id))
                list.put(item)
            }
            val result = JSObject()
            result.put("calendars", list)
            call.resolve(result)
        }
    }

    /** The events from `from` to `to` (milliseconds) of the calendars that count. */
    @PluginMethod
    fun events(call: PluginCall) {
        val from = call.getDouble("from")?.toLong()
        val to = call.getDouble("to")?.toLong()
        if (from == null || to == null || to <= from) {
            call.reject("Intervalo inválido.")
            return
        }
        thread(name = "nonetask-calendar") {
            val list = JSArray()
            val clock = SimpleDateFormat("HH:mm", Locale.US)
            for (event in CalendarReminders.instances(context, from, to)) {
                val item = JSObject()
                item.put("id", "${event.eventId}:${event.begin}")
                item.put("title", event.title)
                item.put("day", event.day)
                item.put("allDay", event.allDay)
                if (!event.allDay) {
                    item.put("time", clock.format(Date(event.begin)))
                    item.put("endDay", CalendarReminders.localDay(event.end))
                    item.put("end", clock.format(Date(event.end)))
                }
                event.location?.let { item.put("location", it) }
                list.put(item)
            }
            val result = JSObject()
            result.put("events", list)
            call.resolve(result)
        }
    }
}
