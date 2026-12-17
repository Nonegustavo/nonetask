package io.github.nonegustavo.nonetask

import android.app.job.JobParameters
import android.app.job.JobService
import kotlin.concurrent.thread

/** Sets the calendar's reminders again: every few hours, and a few seconds after the calendar changes. */
class CalendarJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        val change = CalendarReminders.isChangeJob(params.jobId)
        thread(name = "nonetask-calendar-job") {
            try {
                // The job that watches the calendar runs once: it is set again after it finishes.
                CalendarReminders.refresh(applicationContext, keepChangeJob = !change)
            } finally {
                jobFinished(params, false)
                if (change && CalendarReminders.isOn(applicationContext) && CalendarReminders.hasPermission(applicationContext)) {
                    CalendarReminders.scheduleChangeJob(applicationContext)
                }
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean = true
}
