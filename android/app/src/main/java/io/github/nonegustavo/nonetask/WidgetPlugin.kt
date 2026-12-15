package io.github.nonegustavo.nonetask

import android.content.Context
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Receives the day pages from the web app (src/features/widget/sync.ts), keeps them for the
 * home-screen widget and redraws it.
 */
@CapacitorPlugin(name = "Widget")
class WidgetPlugin : Plugin() {
    @PluginMethod
    fun update(call: PluginCall) {
        context.getSharedPreferences(DayWidget.PREFS, Context.MODE_PRIVATE).edit()
            .putString("date", call.getString("date", ""))
            .putString("days", call.getString("days", "{}"))
            .apply()
        DayWidget.refreshAll(context)
        call.resolve()
    }
}
