
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { CurrencyCode } from '@/storage/currency';

// -----------------------------------
// EVENT TYPES
// -----------------------------------

export type EventCategory =
  | 'work'
  | 'income'
  | 'bill'
  | 'note';

export type Recurrence =
  | 'none'
  | 'weekly'
  | 'biweekly'
  | 'monthly';

export type CalendarEvent = {
  id: string;
  date: string;
  title: string;
  category: EventCategory;

  // Work shifts
  startTime?: string;
  endTime?: string;
  breakMinutes?: number;
  breakPaid?: boolean;

  // Financial information
  amount?: number;
  currency?: CurrencyCode;

  // Scheduling
  recurring: Recurrence;

  // Additional information
  notes?: string;

  // -----------------------------------
  // NEW: RECURRING EVENT EXCEPTIONS
  // -----------------------------------

  // Dates that should no longer use
  // the original recurring event.
  excludedDates?: string[];

  // If this is an individual occurrence
  // override, this identifies its parent.
  seriesId?: string;

  // The date this occurrence originally
  // belonged to in its recurring series.
  originalOccurrenceDate?: string;

  // Last date a recurring series runs (inclusive).
  // Set when a series is split so past occurrences
  // keep their original schedule.
  endDate?: string;
};

// -----------------------------------
// STORAGE
// -----------------------------------

// Keep the existing key so we do not
// erase previously saved events.
const STORAGE_KEY =
  '@shift-and-pay/calendar-events-v1';

const BACKUP_KEY = `${STORAGE_KEY}-unreadable-backup`;

const CATEGORIES: EventCategory[] = ['work', 'income', 'bill', 'note'];
const RECURRENCES: Recurrence[] = ['none', 'weekly', 'biweekly', 'monthly'];

// Keep an entry only if it has what the
// calendar needs to display it safely.
function toCalendarEvent(value: unknown): CalendarEvent | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const item = value as Partial<CalendarEvent>;

  if (
    typeof item.id !== 'string' ||
    typeof item.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
    !CATEGORIES.includes(item.category as EventCategory)
  ) {
    return null;
  }

  return {
    ...(item as CalendarEvent),
    title: typeof item.title === 'string' ? item.title : '',
    recurring: RECURRENCES.includes(item.recurring as Recurrence)
      ? (item.recurring as Recurrence)
      : 'none',
  };
}

// If saved data can't be read, a copy is kept
// under BACKUP_KEY and an error is thrown, so
// the next save can't silently replace the
// user's data with an empty list.
export async function loadEvents():
  Promise<CalendarEvent[]> {
  const storedData =
    await AsyncStorage.getItem(STORAGE_KEY);

  if (storedData === null) {
    return [];
  }

  let parsedData: unknown;

  try {
    parsedData = JSON.parse(storedData);
  } catch {
    parsedData = undefined;
  }

  if (!Array.isArray(parsedData)) {
    await AsyncStorage.setItem(BACKUP_KEY, storedData);

    throw new Error(
      'Saved calendar data could not be read.'
    );
  }

  return parsedData
    .map(toCalendarEvent)
    .filter((event): event is CalendarEvent => event !== null);
}

export async function saveEvents(
  events: CalendarEvent[]
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(events)
  );
}
