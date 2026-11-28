// Turns saved events + reminder settings into scheduled local notifications.
//
// Strategy: every time events or reminder settings change (and whenever the
// app opens), cancel all Shifpay reminders and schedule the upcoming ones
// again. This keeps the schedule correct after edits, deletions and
// recurring-series changes without tracking individual notification IDs.
import * as Notifications from 'expo-notifications';

import { loadEvents, saveEvents, type CalendarEvent } from '@/storage/events';
import { loadReminderSettings } from '@/storage/notification-preferences';
import { getOccurrencesOnDate, makeEventDateKey } from '@/storage/recurring-events';
import {
  cancelAllShifpayReminders,
  scheduleShifpayReminder,
  type ReminderLanguage,
} from '@/notifications/shifpay-notifications';

/** Bills, paydays and notes have no time of day, so they are reminded at this time. */
export const DEFAULT_REMINDER_TIME = '09:00';

/** How far ahead reminders are scheduled. The window moves forward every time the app opens. */
const SCHEDULE_WINDOW_DAYS = 30;

/** iOS allows at most 64 pending local notifications per app, so stay under that. */
const MAX_SCHEDULED = 60;

/** Longest lead time the settings allow (7 days), in days. */
const MAX_LEAD_DAYS = 7;

function atTime(dateKey: string, time: string | undefined): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  const [hour, minute] = match
    ? [Number(match[1]), Number(match[2])]
    : DEFAULT_REMINDER_TIME.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

type PlannedReminder = {
  remindAt: Date;
  kind: CalendarEvent['category'];
  title: string;
  eventId: string;
};

async function doReschedule(
  language: ReminderLanguage,
  providedEvents?: CalendarEvent[]
): Promise<number> {
  await cancelAllShifpayReminders();

  const settings = await loadReminderSettings();
  const anyEnabled = Object.values(settings.enabled).some(Boolean);
  if (!anyEnabled) return 0;

  // Never prompt from here: permission is only requested after a user action.
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return 0;

  const events = providedEvents ?? (await loadEvents());
  const now = Date.now();
  const windowEnd = now + SCHEDULE_WINDOW_DAYS * 86400000;

  const planned: PlannedReminder[] = [];
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);

  // Look a week past the window so long lead times are still caught.
  for (let i = 0; i <= SCHEDULE_WINDOW_DAYS + MAX_LEAD_DAYS; i++) {
    const dateKey = makeEventDateKey(cursor);

    for (const occurrence of getOccurrencesOnDate(events, dateKey)) {
      const kind = occurrence.category;
      if (!settings.enabled[kind]) continue;

      const eventTime = atTime(
        dateKey,
        kind === 'work' ? occurrence.startTime : undefined
      );
      const remindAt = new Date(
        eventTime.getTime() - settings.leadMinutes[kind] * 60000
      );

      if (remindAt.getTime() <= now || remindAt.getTime() > windowEnd) continue;

      planned.push({
        remindAt,
        kind,
        title: occurrence.title,
        eventId: `${occurrence.sourceId}:${dateKey}`,
      });
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  planned.sort((a, b) => a.remindAt.getTime() - b.remindAt.getTime());

  let count = 0;
  for (const reminder of planned.slice(0, MAX_SCHEDULED)) {
    const id = await scheduleShifpayReminder({ ...reminder, language });
    if (id) count++;
  }
  return count;
}

// Runs are queued so two quick changes can't interleave their
// cancel/schedule steps and leave duplicate notifications behind.
let queue: Promise<unknown> = Promise.resolve();

/**
 * Cancel and rebuild all upcoming Shifpay reminders.
 * Pass `events` when you already have the latest list; otherwise it is loaded from storage.
 * Never throws: a reminder failure must not look like a failed save.
 */
export function rescheduleAllReminders(
  language: ReminderLanguage,
  events?: CalendarEvent[]
): Promise<number> {
  const run = queue
    .catch(() => {})
    .then(() => doReschedule(language, events))
    .catch((error) => {
      console.warn('Could not update Shifpay reminders:', error);
      return 0;
    });
  queue = run;
  return run;
}

/**
 * The one place screens should save events from:
 * saves the list, then brings the reminders up to date.
 */
export async function saveEventsAndReminders(
  events: CalendarEvent[],
  language: ReminderLanguage
): Promise<void> {
  await saveEvents(events);
  void rescheduleAllReminders(language, events);
}
