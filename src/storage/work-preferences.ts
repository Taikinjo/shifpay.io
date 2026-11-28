
import AsyncStorage from '@react-native-async-storage/async-storage';

// -----------------------------------
// TYPES
// -----------------------------------

export type WorkPreferences = {
  defaultBreakMinutes: number;
  defaultBreakPaid: boolean;
};

// -----------------------------------
// DEFAULT SETTINGS
// -----------------------------------

export const DEFAULT_WORK_PREFERENCES: WorkPreferences = {
  defaultBreakMinutes: 30,
  defaultBreakPaid: false,
};

// Available break durations in minutes
export const BREAK_OPTIONS = [
  { minutes: 0, label: 'No break' },
  { minutes: 15, label: '15 minutes' },
  { minutes: 30, label: '30 minutes' },
  { minutes: 45, label: '45 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 90, label: '1 hour 30 minutes' },
  { minutes: 120, label: '2 hours' },
] as const;

// -----------------------------------
// STORAGE
// -----------------------------------

const STORAGE_KEY = '@shift-and-pay/work-preferences-v1';

// Load saved work preferences
export async function loadWorkPreferences(): Promise<WorkPreferences> {
  const saved = await AsyncStorage.getItem(STORAGE_KEY);

  if (saved === null) {
    return { ...DEFAULT_WORK_PREFERENCES };
  }

  try {
    const parsed: unknown = JSON.parse(saved);

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return { ...DEFAULT_WORK_PREFERENCES };
    }

    const data = parsed as Partial<WorkPreferences>;

    const validMinutes =
      typeof data.defaultBreakMinutes === 'number' &&
      BREAK_OPTIONS.some(
        (option) => option.minutes === data.defaultBreakMinutes
      );

    return {
      defaultBreakMinutes: validMinutes
        ? data.defaultBreakMinutes!
        : DEFAULT_WORK_PREFERENCES.defaultBreakMinutes,

      defaultBreakPaid:
        typeof data.defaultBreakPaid === 'boolean'
          ? data.defaultBreakPaid
          : DEFAULT_WORK_PREFERENCES.defaultBreakPaid,
    };
  } catch {
    return { ...DEFAULT_WORK_PREFERENCES };
  }
}

// Save work preferences
export async function saveWorkPreferences(
  preferences: WorkPreferences
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(preferences)
  );
}

// -----------------------------------
// DISPLAY HELPERS
// -----------------------------------

export function formatBreakDuration(
  minutes: number,
  language: 'en' | 'ja' = 'en'
): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (language === 'ja') {
    if (minutes === 0) return '休憩なし';
    if (minutes < 60) return `${minutes}分`;
    return remainingMinutes === 0
      ? `${hours}時間`
      : `${hours}時間${remainingMinutes}分`;
  }

  if (minutes === 0) {
    return 'No break';
  }

  if (minutes < 60) {
    return `${minutes} minutes`;
  }

  if (remainingMinutes === 0) {
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }

  return `${hours}h ${remainingMinutes}m`;
}

// -----------------------------------
// WORK HOURS CALCULATION
// -----------------------------------

export function calculateNetShiftHours(
  startTime: string,
  endTime: string,
  breakMinutes: number,
  breakPaid: boolean
): number {
  const [startHour, startMinute] =
    startTime.split(':').map(Number);

  const [endHour, endMinute] =
    endTime.split(':').map(Number);

  const start = startHour * 60 + startMinute;
  let end = endHour * 60 + endMinute;

  // Handle shifts that cross midnight
  if (end <= start) {
    end += 24 * 60;
  }

  const shiftMinutes = end - start;

  const unpaidBreakMinutes = breakPaid
    ? 0
    : breakMinutes;

  const countedMinutes = Math.max(
    0,
    shiftMinutes - unpaidBreakMinutes
  );

  return countedMinutes / 60;
}
