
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

  // Work shift details
  startTime?: string;
  endTime?: string;

  // New break details
  breakMinutes?: number;
  breakPaid?: boolean;

  // Financial details
  amount?: number;
  currency?: CurrencyCode;

  // Other event details
  recurring: Recurrence;
  notes?: string;
};

// -----------------------------------
// STORAGE
// -----------------------------------

// Keep the original storage key so existing
// calendar events are not intentionally reset.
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
