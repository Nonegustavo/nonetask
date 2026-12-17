package io.github.nonegustavo.nonetask

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * The phone's calendar (where Google Agenda syncs to) on NoneTask's side: which calendars count, their
 * events, and the reminders each event has there, rung by NoneTask (CalendarAlarmReceiver) even with the
 * app closed. Kept in step by a job that runs when the calendar changes, another every few hours, at boot
 * and after each reminder rings. Only reads: nothing is ever written to the calendar.
 */
object CalendarReminders {
    private const val PREFS = "nonetask.calendar"
    private const val KEY_ON = "on"
    private const val KEY_CALENDARS = "calendars"
    private const val KEY_QUIET = "quiet"
    private const val KEY_SET = "set"

    /** The same channels as the bullets' reminders (src/features/reminders/native.ts). */
    const val CHANNEL = "lembretes"
    const val QUIET_CHANNEL = "lembretes-sem-vibrar"
    const val ACTION_ALERT = "io.github.nonegustavo.nonetask.CALENDAR_ALERT"

    /** How far ahead reminders are set: the jobs set the next ones well before. */
    private const val WINDOW_MS = 48L * 60 * 60 * 1000
    /** Events up to this far ahead are read, for reminders set days before them. */
    private const val LOOKAHEAD_MS = 15L * 24 * 60 * 60 * 1000
    private const val MAX_ALARMS = 60
    private const val REFRESH_JOB = 7301
    private const val CHANGE_JOB = 7302

    class Instance(
        val eventId: Long,
        val title: String,
        val begin: Long,
        val end: Long,
        val allDay: Boolean,
        val calendarId: Long,
        val location: String?,
    ) {
        /** The local midnight of an all-day event's day (Android keeps those at UTC midnight). */
        val start: Long get() = if (allDay) localMidnight(begin) else begin
        val day: String get() = if (allDay) utcDay(begin) else localDay(begin)
    }

    class Alert(val id: Int, val at: Long, val title: String, val body: String, val day: String)

    private fun prefs(context: Context): SharedPreferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun hasPermission(context: Context): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED

    fun isOn(context: Context): Boolean = prefs(context).getBoolean(KEY_ON, false)
    fun isQuiet(context: Context): Boolean = prefs(context).getBoolean(KEY_QUIET, false)
    /** The calendars chosen in Ajustes; null until a choice is made (then the default ones count). */
    fun chosen(context: Context): Set<String>? = prefs(context).getStringSet(KEY_CALENDARS, null)

    fun save(context: Context, on: Boolean?, calendars: Set<String>?, clearCalendars: Boolean, quiet: Boolean?) {
        val edit = prefs(context).edit()
        if (on != null) edit.putBoolean(KEY_ON, on)
        if (quiet != null) edit.putBoolean(KEY_QUIET, quiet)
        if (clearCalendars) edit.remove(KEY_CALENDARS) else if (calendars != null) edit.putStringSet(KEY_CALENDARS, calendars)
        edit.apply()
    }

    class PhoneCalendar(val id: Long, val name: String, val account: String, val owner: String, val color: Int, val visible: Boolean)

    /** Holidays (NoneTask has its own), birthdays and week numbers start off. */
    fun offByDefault(calendar: PhoneCalendar): Boolean =
        listOf("#holiday@", "#contacts@", "#weeknum@").any { calendar.owner.contains(it) || calendar.account.contains(it) }

    fun calendars(context: Context): List<PhoneCalendar> {
        if (!hasPermission(context)) return emptyList()
        val projection = arrayOf(
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.OWNER_ACCOUNT,
            CalendarContract.Calendars.CALENDAR_COLOR,
            CalendarContract.Calendars.VISIBLE,
        )
        val list = mutableListOf<PhoneCalendar>()
        context.contentResolver.query(CalendarContract.Calendars.CONTENT_URI, projection, null, null, null)?.use { c ->
            while (c.moveToNext()) {
                list.add(
                    PhoneCalendar(
                        c.getLong(0),
                        c.getString(1) ?: "",
                        c.getString(2) ?: "",
                        c.getString(3) ?: "",
                        c.getInt(4),
                        c.getInt(5) == 1,
                    ),
                )
            }
        }
        return list
    }

    /** The calendars that count now: the chosen ones, or the visible ones but the default-off. */
    fun included(context: Context, all: List<PhoneCalendar> = calendars(context)): Set<Long> {
        val chosen = chosen(context)
        return all.filter { if (chosen != null) chosen.contains(it.id.toString()) else it.visible && !offByDefault(it) }.map { it.id }.toSet()
    }

    /** The events between two moments, of the calendars that count: not cancelled, not declined. */
    fun instances(context: Context, from: Long, to: Long, calendars: Set<Long> = included(context)): List<Instance> {
        if (!hasPermission(context) || calendars.isEmpty()) return emptyList()
        val uri = CalendarContract.Instances.CONTENT_URI.buildUpon().also {
            android.content.ContentUris.appendId(it, from)
            android.content.ContentUris.appendId(it, to)
        }.build()
        val projection = arrayOf(
            CalendarContract.Instances.EVENT_ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY,
            CalendarContract.Instances.CALENDAR_ID,
            CalendarContract.Instances.EVENT_LOCATION,
            CalendarContract.Instances.STATUS,
            CalendarContract.Instances.SELF_ATTENDEE_STATUS,
        )
        val list = mutableListOf<Instance>()
        context.contentResolver.query(uri, projection, null, null, CalendarContract.Instances.BEGIN)?.use { c ->
            while (c.moveToNext()) {
                if (!calendars.contains(c.getLong(5))) continue
                if (!c.isNull(7) && c.getInt(7) == CalendarContract.Events.STATUS_CANCELED) continue
                if (!c.isNull(8) && c.getInt(8) == CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED) continue
                list.add(
                    Instance(
                        c.getLong(0),
                        c.getString(1)?.trim().orEmpty().ifEmpty { "(sem título)" },
                        c.getLong(2),
                        c.getLong(3),
                        c.getInt(4) == 1,
                        c.getLong(5),
                        c.getString(6)?.trim()?.ifEmpty { null },
                    ),
                )
            }
        }
        return list
    }

    /** Each event's reminders, in minutes before it (the ones that ring on the phone). */
    private fun reminderMinutes(context: Context, eventIds: Collection<Long>): Map<Long, List<Int>> {
        if (eventIds.isEmpty()) return emptyMap()
        val map = HashMap<Long, MutableList<Int>>()
        for (chunk in eventIds.distinct().chunked(200)) {
            val where = "${CalendarContract.Reminders.EVENT_ID} IN (${chunk.joinToString(",")}) AND " +
                "${CalendarContract.Reminders.METHOD} IN (${CalendarContract.Reminders.METHOD_ALERT},${CalendarContract.Reminders.METHOD_DEFAULT})"
            val projection = arrayOf(CalendarContract.Reminders.EVENT_ID, CalendarContract.Reminders.MINUTES)
            context.contentResolver.query(CalendarContract.Reminders.CONTENT_URI, projection, where, null, null)?.use { c ->
                while (c.moveToNext()) {
                    val minutes = c.getInt(1)
                    if (minutes >= 0) map.getOrPut(c.getLong(0)) { mutableListOf() }.add(minutes)
                }
            }
        }
        return map
    }

    /** The reminders to have set now, nearest first. */
    fun alerts(context: Context, now: Long = System.currentTimeMillis()): List<Alert> {
        val events = instances(context, now - 24L * 60 * 60 * 1000, now + LOOKAHEAD_MS)
        val minutes = reminderMinutes(context, events.map { it.eventId })
        val alerts = mutableListOf<Alert>()
        for (event in events) {
            for (before in minutes[event.eventId].orEmpty().distinct()) {
                val at = event.start - before * 60_000L
                if (at <= now || at > now + WINDOW_MS) continue
                alerts.add(Alert(notificationId("cal:${event.eventId}:${event.begin}:$before"), at, event.title, body(event, before), event.day))
            }
        }
        return alerts.sortedBy { it.at }.take(MAX_ALARMS)
    }

    /** "14:30 · compromisso, daqui a 10 min · Sala 3". */
    private fun body(event: Instance, before: Int): String {
        val time = if (event.allDay) "dia todo" else SimpleDateFormat("HH:mm", Locale.US).format(Date(event.begin))
        val ahead = when {
            before == 0 -> ""
            before % 1440 == 0 -> ", ${if (event.allDay) "em" else "daqui a"} ${before / 1440} ${if (before == 1440) "dia" else "dias"}"
            before % 60 == 0 -> ", daqui a ${before / 60} h"
            else -> ", daqui a $before min"
        }
        return listOfNotNull("$time · compromisso$ahead", event.location).joinToString(" · ")
    }

    private fun pending(context: Context, id: Int, alert: Alert? = null): PendingIntent {
        val intent = Intent(context, CalendarAlarmReceiver::class.java).setAction(ACTION_ALERT)
        if (alert != null) {
            intent.putExtra("id", alert.id).putExtra("title", alert.title).putExtra("body", alert.body).putExtra("day", alert.day)
        }
        return PendingIntent.getBroadcast(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** Makes the phone's alarms match the calendar now. Safe to call from any thread but the main one. */
    @Synchronized
    fun refresh(context: Context, keepChangeJob: Boolean = true) {
        val app = context.applicationContext
        val alarms = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val prefs = prefs(app)
        for (code in prefs.getStringSet(KEY_SET, emptySet()).orEmpty()) {
            code.toIntOrNull()?.let { alarms.cancel(pending(app, it)) }
        }
        if (!isOn(app) || !hasPermission(app)) {
            prefs.edit().putStringSet(KEY_SET, emptySet()).apply()
            cancelJobs(app)
            return
        }
        val list = try {
            alerts(app)
        } catch (e: Exception) {
            emptyList()
        }
        val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
        for (alert in list) {
            val intent = pending(app, alert.id, alert)
            if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alert.at, intent)
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alert.at, intent)
        }
        prefs.edit().putStringSet(KEY_SET, list.map { it.id.toString() }.toSet()).apply()
        ensureJobs(app, keepChangeJob)
    }

    private fun ensureJobs(context: Context, changeJob: Boolean) {
        val jobs = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
        val service = ComponentName(context, CalendarJob::class.java)
        if (jobs.getPendingJob(REFRESH_JOB) == null) {
            jobs.schedule(
                JobInfo.Builder(REFRESH_JOB, service).setPeriodic(4L * 60 * 60 * 1000).setPersisted(true).build(),
            )
        }
        if (changeJob) scheduleChangeJob(context)
    }

    /** Runs when anything in the calendar changes (an event added on the computer, once it syncs). */
    fun scheduleChangeJob(context: Context) {
        val jobs = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
        if (jobs.getPendingJob(CHANGE_JOB) != null) return
        jobs.schedule(
            JobInfo.Builder(CHANGE_JOB, ComponentName(context, CalendarJob::class.java))
                .addTriggerContentUri(JobInfo.TriggerContentUri(CalendarContract.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS))
                .setTriggerContentUpdateDelay(5_000)
                .setTriggerContentMaxDelay(60_000)
                .build(),
        )
    }

    fun isChangeJob(id: Int) = id == CHANGE_JOB

    private fun cancelJobs(context: Context) {
        val jobs = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
        jobs.cancel(REFRESH_JOB)
        jobs.cancel(CHANGE_JOB)
    }

    /** The channel a reminder rings on, created as the app creates it when it isn't there yet. */
    fun channel(context: Context): String {
        val quiet = isQuiet(context)
        val id = if (quiet) QUIET_CHANNEL else CHANNEL
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(id) == null) {
            val channel = NotificationChannel(id, if (quiet) "Lembretes sem vibrar" else "Lembretes", NotificationManager.IMPORTANCE_HIGH)
            channel.enableVibration(!quiet)
            manager.createNotificationChannel(channel)
        }
        return id
    }

    /** A positive 31-bit number from a text (FNV-1a), never 0: as the app numbers its reminders. */
    fun notificationId(key: String): Int {
        var hash = 0x811c9dc5.toInt()
        for (ch in key) {
            hash = hash xor ch.code
            hash *= 0x01000193
        }
        return (hash and 0x7fffffff).let { if (it == 0) 1 else it }
    }

    fun localDay(time: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(time))

    fun utcDay(time: Long): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(time))

    private fun localMidnight(utcMidnight: Long): Long {
        val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = utcMidnight }
        return Calendar.getInstance().apply {
            clear()
            set(utc.get(Calendar.YEAR), utc.get(Calendar.MONTH), utc.get(Calendar.DAY_OF_MONTH), 0, 0, 0)
        }.timeInMillis
    }
}
