
import AsyncStorage from '@react-native-async-storage/async-storage';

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
  startTime?: string;
  endTime?: string;
  amount?: number;
  recurring: Recurrence;
  notes?: string;
};

const STORAGE_KEY = '@shift-and-pay/calendar-events-v1';

export async function loadEvents(): Promise<CalendarEvent[]> {
  const storedData = await AsyncStorage.getItem(STORAGE_KEY);

  if (storedData === null) {
    return [];
  }

  const parsedData: unknown = JSON.parse(storedData);

  if (!Array.isArray(parsedData)) {
    throw new Error('Saved calendar data is not an array.');
  }

  return parsedData as CalendarEvent[];
}

export async function saveEvents(
  events: CalendarEvent[]
): Promise<void> {
  const jsonData = JSON.stringify(events);

  await AsyncStorage.setItem(STORAGE_KEY, jsonData);
}
