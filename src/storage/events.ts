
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
};

// -----------------------------------
// STORAGE
// -----------------------------------

// Keep the existing key so we do not
// erase previously saved events.
const STORAGE_KEY =
  '@shift-and-pay/calendar-events-v1';

export async function loadEvents():
  Promise<CalendarEvent[]> {
  const storedData =
    await AsyncStorage.getItem(STORAGE_KEY);

  if (storedData === null) {
    return [];
  }

  const parsedData: unknown =
    JSON.parse(storedData);

  if (!Array.isArray(parsedData)) {
    throw new Error(
      'Saved calendar data is not an array.'
    );
  }

  return parsedData as CalendarEvent[];
}

export async function saveEvents(
  events: CalendarEvent[]
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(events)
  );
}
