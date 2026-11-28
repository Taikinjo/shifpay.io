// Shifpay local notification foundation (no server or push tokens needed).
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const CHANNEL_ID = 'shifpay-reminders';

// Show a banner even when Shifpay is open in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type ReminderKind = 'work' | 'income' | 'bill' | 'note';
export type ReminderLanguage = 'en' | 'ja';

export type ReminderInput = {
  kind: ReminderKind;
  title: string;
  /** Local date and time when the notification should appear. */
  remindAt: Date;
  language: ReminderLanguage;
  /** Optional stable reference to the original calendar event. */
  eventId?: string;
};

export async function setupNotificationChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Shifpay Reminders / シフペイ通知',
      description: 'Work shifts, paydays, bills and notes',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    });
  }
}

/** Call following an explicit user action, such as turning reminders on. */
export async function requestReminderPermission(): Promise<boolean> {
  await setupNotificationChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const result = await Notifications.requestPermissionsAsync();
  return result.granted;
}

function notificationCopy(input: ReminderInput): { title: string; body: string } {
  const { kind, title, language } = input;
  if (language === 'ja') {
    switch (kind) {
      case 'work': return { title: '勤務シフトのお知らせ', body: `${title} の勤務予定があります。` };
      case 'income': return { title: '入金予定のお知らせ', body: `${title} の予定があります。` };
      case 'bill': return { title: '支払いのお知らせ', body: `${title} の支払い予定があります。` };
      case 'note': return { title: '予定のリマインダー', body: title };
    }
  }
  switch (kind) {
    case 'work': return { title: 'Upcoming shift', body: `You have a shift: ${title}` };
    case 'income': return { title: 'Payday reminder', body: `Expected income: ${title}` };
    case 'bill': return { title: 'Bill reminder', body: `Upcoming payment: ${title}` };
    case 'note': return { title: 'Note reminder', body: title };
  }
}

/** Returns the native notification ID, or null for a past date. */
export async function scheduleShifpayReminder(input: ReminderInput): Promise<string | null> {
  if (!Number.isFinite(input.remindAt.getTime()) || input.remindAt.getTime() <= Date.now()) {
    return null;
  }
  await setupNotificationChannel();
  const copy = notificationCopy(input);
  return Notifications.scheduleNotificationAsync({
    content: {
      title: copy.title,
      body: copy.body,
      sound: 'default',
      data: { shifpayReminder: true, kind: input.kind, eventId: input.eventId ?? '' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: input.remindAt,
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
    },
  });
}

/** Test notification arrives in 10 seconds. Call from a button after permission is granted. */
export async function sendTestReminder(language: ReminderLanguage): Promise<string> {
  const copy = language === 'ja'
    ? { title: 'シフペイのテスト通知', body: '通知の設定ができました！' }
    : { title: 'Shifpay test notification', body: 'Your reminders are ready!' };
  await setupNotificationChannel();
  return Notifications.scheduleNotificationAsync({
    content: { ...copy, sound: 'default', data: { shifpayReminder: true, test: true } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 10,
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
    },
  });
}

/** Removes scheduled Shifpay event reminders (but not a pending test notification). */
export async function cancelAllShifpayReminders(): Promise<number> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const owned = scheduled.filter(
    item => item.content.data?.shifpayReminder === true && item.content.data?.test !== true
  );
  await Promise.all(owned.map(item => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  return owned.length;
}
