import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from 'expo-router';

import * as SplashScreen from 'expo-splash-screen';

import { useEffect } from 'react';
import { AppState, StatusBar } from 'react-native';

import {
  AppPreferencesProvider,
  useAppPreferences,
} from '@/storage/app-preferences';

import {
  AnimatedSplashOverlay,
} from '@/components/animated-icon';

import {
  setupNotificationChannel,
} from '@/notifications/shifpay-notifications';
import { rescheduleAllReminders } from '@/notifications/reminder-scheduler';

import AppTabs from '@/components/app-tabs';

void SplashScreen.preventAutoHideAsync();

// -----------------------------------
// THEMED APP
// -----------------------------------

function ThemedApp() {
  const { theme, language, ready } = useAppPreferences();

  // Prepare the Android notification channel on startup.
  // Notification permission is requested later, in Settings.
  useEffect(() => {
    void setupNotificationChannel().catch((error) => {
      console.warn(
        'Could not prepare Shifpay notification channel:',
        error
      );
    });
  }, []);

  // Keep the reminder schedule rolling forward: rebuild it when the app
  // starts, when it comes back to the foreground, and when the language
  // changes (so notification text matches the app language).
  useEffect(() => {
    if (!ready) return;

    void rescheduleAllReminders(language);

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void rescheduleAllReminders(language);
      }
    });

    return () => subscription.remove();
  }, [ready, language]);

  return (
    <ThemeProvider
      value={
        theme === 'dark'
          ? DarkTheme
          : DefaultTheme
      }
    >
      <StatusBar
        barStyle={
          theme === 'dark'
            ? 'light-content'
            : 'dark-content'
        }
      />

      <AnimatedSplashOverlay />

      <AppTabs />
    </ThemeProvider>
  );
}

// -----------------------------------
// ROOT LAYOUT
// -----------------------------------

export default function TabLayout() {
  return (
    <AppPreferencesProvider>
      <ThemedApp />
    </AppPreferencesProvider>
  );
}
