// src/storage/notification-preferences.ts
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@shifpay/notification-preferences-v1';

export type ReminderCategory = 'work' | 'income' | 'bill' | 'note';
export type ReminderSettings = {
  enabled: Record<ReminderCategory, boolean>;
  leadMinutes: Record<ReminderCategory, number>;
};

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: { work: false, income: false, bill: false, note: false },
  leadMinutes: { work: 30, income: 0, bill: 1440, note: 0 },
};

// Shifpay requires an explicit choice before turning reminders on.
export async function loadReminderSettings(): Promise<ReminderSettings> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return {
    enabled: { ...DEFAULT_REMINDER_SETTINGS.enabled },
    leadMinutes: { ...DEFAULT_REMINDER_SETTINGS.leadMinutes },
  };

  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') {
    return {
      enabled: { ...DEFAULT_REMINDER_SETTINGS.enabled },
      leadMinutes: { ...DEFAULT_REMINDER_SETTINGS.leadMinutes },
    };
  }
  const stored = value as Partial<ReminderSettings>;
  const result: ReminderSettings = {
    enabled: { ...DEFAULT_REMINDER_SETTINGS.enabled },
    leadMinutes: { ...DEFAULT_REMINDER_SETTINGS.leadMinutes },
  };
  for (const kind of ['work', 'income', 'bill', 'note'] as const) {
    if (typeof stored.enabled?.[kind] === 'boolean') {
      result.enabled[kind] = stored.enabled[kind];
    }
    const lead = stored.leadMinutes?.[kind];
    if (typeof lead === 'number' && Number.isFinite(lead) && lead >= 0 && lead <= 10080) {
      result.leadMinutes[kind] = lead;
    }
  }
  return result;
}

export async function saveReminderSettings(settings: ReminderSettings): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
