package io.github.nonegustavo.nonetask

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlin.concurrent.thread

/**
 * A calendar event's reminder ringing (set by CalendarReminders), and the moments the alarms must be
 * set again: the phone started, the app was updated, the clock or the time zone changed, or the app
 * got (or lost) the right to ring at the exact minute.
 */
class CalendarAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == CalendarReminders.ACTION_ALERT) ring(context, intent)
        val done = goAsync()
        thread(name = "nonetask-calendar") {
            try {
                CalendarReminders.refresh(context)
            } finally {
                done.finish()
            }
        }
    }

    private fun ring(context: Context, intent: Intent) {
        if (!CalendarReminders.isOn(context)) return
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val id = intent.getIntExtra("id", 0).takeIf { it != 0 } ?: return
        val day = intent.getStringExtra("day").orEmpty()
        val today = CalendarReminders.localDay(System.currentTimeMillis())
        // Tapping it opens the event's day.
        val open = Intent(Intent.ACTION_VIEW, Uri.parse(if (day.isEmpty() || day == today) "nonetask://app/" else "nonetask://app/?dia=$day"))
            .setPackage(context.packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val tap = PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, CalendarReminders.channel(context))
            .setSmallIcon(R.drawable.ic_stat_nonetask)
            .setColor(0xFFE3A452.toInt())
            .setContentTitle(intent.getStringExtra("title"))
            .setContentText(intent.getStringExtra("body"))
            .setCategory(NotificationCompat.CATEGORY_EVENT)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(tap)
            .build()
        try {
            manager.notify(id, notification)
        } catch (_: SecurityException) {
            // Notifications were turned off in between.
        }
    }
}
