package io.github.nonegustavo.nonetask;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Home-screen widget: today's page as the app last sent it through WidgetPlugin (the app sends a week
 * ahead, so the widget turns the page at midnight on its own), and a button to write on it.
 */
public class DayWidget extends AppWidgetProvider {
    static final String PREFS = "widget";

    private static final int INK = 0xFFF0EFEC;
    private static final int MUTED = 0xFF898781;
    private static final int ACCENT = 0xFFA78BFA;
    private static final String[] WEEKDAYS = {"seg", "ter", "qua", "qui", "sex", "sáb", "dom"};
    private static final String[] MONTHS = {"jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"};
    private static final int[] LINES = {
        R.id.widget_line_0, R.id.widget_line_1, R.id.widget_line_2, R.id.widget_line_3,
        R.id.widget_line_4, R.id.widget_line_5, R.id.widget_line_6, R.id.widget_line_7
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        RemoteViews views = build(context);
        for (int id : widgetIds) manager.updateAppWidget(id, views);
    }

    /** Redraws every copy of the widget on the home screen, after the app sends new pages. */
    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, DayWidget.class));
        if (ids.length == 0) return;
        RemoteViews views = build(context);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    private static RemoteViews build(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.day_widget);
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        LocalDate today = LocalDate.now();
        views.setTextViewText(R.id.widget_date,
            WEEKDAYS[today.getDayOfWeek().getValue() - 1] + ", " + today.getDayOfMonth() + " de " + MONTHS[today.getMonthValue() - 1]);

        JSONArray page = null;
        try {
            page = new JSONObject(prefs.getString("days", "{}")).optJSONArray(today.toString());
        } catch (JSONException e) {
            // Unreadable: as if the app never sent it.
        }

        int shown = 0;
        int open = 0;
        if (page != null) {
            for (int i = 0; i < page.length(); i++) {
                JSONObject line = page.optJSONObject(i);
                if (line == null) continue;
                if (!line.optBoolean("closed") && "•".equals(line.optString("sign"))) open++;
                if (shown < LINES.length) {
                    // The last row says how many more there are, when they don't fit.
                    if (shown == LINES.length - 1 && page.length() > LINES.length) {
                        views.setTextViewText(LINES[shown], "+" + (page.length() - shown) + " na página");
                        views.setTextColor(LINES[shown], MUTED);
                    } else {
                        views.setTextViewText(LINES[shown], line(line));
                        views.setTextColor(LINES[shown], line.optBoolean("closed") ? MUTED : INK);
                    }
                    views.setViewVisibility(LINES[shown], View.VISIBLE);
                    shown++;
                }
            }
        }
        for (int i = shown; i < LINES.length; i++) views.setViewVisibility(LINES[i], View.GONE);

        views.setTextViewText(R.id.widget_count, open == 0 ? "" : open == 1 ? "1 aberta" : open + " abertas");
        if (shown == 0) {
            views.setTextViewText(R.id.widget_empty, page == null ? "Abra o app para mostrar o dia" : "Nada anotado hoje");
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.widget_empty, View.GONE);
        }

        views.setOnClickPendingIntent(R.id.widget_body, open(context, 0, ""));
        views.setOnClickPendingIntent(R.id.widget_add, open(context, 1, "?anotar=1"));
        return views;
    }

    /** "• 14:30 Dentista": the sign in the accent while open, closed lines grey, cancelled ones struck. */
    private static CharSequence line(JSONObject line) {
        SpannableStringBuilder text = new SpannableStringBuilder();
        for (int i = 0; i < line.optInt("depth"); i++) text.append("    ");
        String sign = line.optString("sign", "•");
        boolean closed = line.optBoolean("closed");
        int start = text.length();
        text.append(sign);
        if (!closed && "•".equals(sign)) {
            text.setSpan(new ForegroundColorSpan(ACCENT), start, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        text.append("  ");
        String time = line.optString("time", "");
        if (!time.isEmpty()) {
            int from = text.length();
            text.append(time).append(" ");
            text.setSpan(new ForegroundColorSpan(MUTED), from, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        int body = text.length();
        text.append(line.optString("text", ""));
        // Done tasks keep their text readable; only cancelled ones are struck, as in the app.
        if (line.optBoolean("cancelled")) {
            text.setSpan(new StrikethroughSpan(), body, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return text;
    }

    private static PendingIntent open(Context context, int requestCode, String route) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("nonetask://app/" + route), context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(
            context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
