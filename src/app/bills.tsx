
import {
  useCallback,
  useMemo,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useFocusEffect } from 'expo-router';

import {
  SafeAreaView,
} from 'react-native-safe-area-context';

import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  loadCurrency,
  saveCurrency,
  type CurrencyCode,
} from '@/storage/currency';

import {
  BREAK_OPTIONS,
  DEFAULT_WORK_PREFERENCES,
  calculateNetShiftHours,
  formatBreakDuration,
  loadWorkPreferences,
  saveWorkPreferences,
  type WorkPreferences,
} from '@/storage/work-preferences';

import {
  useAppPreferences,
  type AppColors,
  type LanguagePreference,
  type ThemePreference,
} from '@/storage/app-preferences';

import {
  DEFAULT_REMINDER_SETTINGS,
  loadReminderSettings,
  saveReminderSettings,
  type ReminderCategory,
  type ReminderSettings,
} from '@/storage/notification-preferences';
import {
  requestReminderPermission,
  sendTestReminder,
} from '@/notifications/shifpay-notifications';
import { rescheduleAllReminders } from '@/notifications/reminder-scheduler';
import { Alert } from 'react-native';

// -----------------------------------
// SETTINGS SCREEN
// -----------------------------------

export default function SettingsScreen() {
  const {
    languagePreference,
    themePreference,
    setLanguagePreference,
    setThemePreference,
    colors,
    language,
    t,
  } = useAppPreferences();

  const styles = useMemo(
    () => createStyles(colors),
    [colors]
  );

  // Existing currency preference
  const [currency, setCurrency] =
    useState<CurrencyCode>(
      DEFAULT_CURRENCY
    );

  // Existing work preferences
  const [
    workPreferences,
    setWorkPreferences,
  ] = useState<WorkPreferences>({
    ...DEFAULT_WORK_PREFERENCES,
  });

  // Dropdowns
  const [currencyOpen, setCurrencyOpen] =
    useState(false);

  const [breakOpen, setBreakOpen] =
    useState(false);

  // Loading / saving
  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState('');


  // Notification settings are stored separately from language and work preferences.
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>({
    enabled: { ...DEFAULT_REMINDER_SETTINGS.enabled },
    leadMinutes: { ...DEFAULT_REMINDER_SETTINGS.leadMinutes },
  });
  const [reminderLoading, setReminderLoading] = useState(true);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [reminderMessage, setReminderMessage] = useState('');
  const [expandedReminder, setExpandedReminder] = useState<ReminderCategory | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setReminderLoading(true);
      void loadReminderSettings()
        .then((result) => { if (active) setReminderSettings(result); })
        .catch((err) => {
          console.error('Failed loading notifications:', err);
          if (active) setReminderMessage(language === 'ja' ? '通知設定を読み込めませんでした。' : 'Unable to load notification settings.');
        })
        .finally(() => { if (active) setReminderLoading(false); });
      return () => { active = false; };
    }, [language])
  );

  async function updateReminderSettings(next: ReminderSettings) {
    setReminderBusy(true);
    setReminderMessage('');
    try {
      await saveReminderSettings(next);
      setReminderSettings(next);
      // Turning a category on/off or changing its timing rebuilds the schedule.
      void rescheduleAllReminders(language);
    } catch (err) {
      console.error('Failed saving notifications:', err);
      setReminderMessage(language === 'ja' ? '通知設定を保存できませんでした。' : 'Could not save notification settings.');
    } finally {
      setReminderBusy(false);
    }
  }

  async function toggleReminder(kind: ReminderCategory) {
    if (reminderBusy || reminderLoading) return;
    const nextEnabled = !reminderSettings.enabled[kind];
    if (nextEnabled) {
      setReminderBusy(true);
      let granted = false;
      try {
        granted = await requestReminderPermission();
      } catch (err) {
        console.error('Notification permission request failed:', err);
      } finally {
        setReminderBusy(false);
      }
      if (!granted) {
        Alert.alert(
          language === 'ja' ? '通知の許可が必要です' : 'Notification permission needed',
          language === 'ja'
            ? 'スマートフォンの設定でシフペイの通知を許可してください。'
            : 'Allow Shifpay notifications in your phone settings to receive reminders.'
        );
        return;
      }
    }
    await updateReminderSettings({
      ...reminderSettings,
      enabled: { ...reminderSettings.enabled, [kind]: nextEnabled },
    });
  }

  async function chooseReminderLead(kind: ReminderCategory, minutes: number) {
    if (reminderBusy || reminderLoading) return;
    await updateReminderSettings({
      ...reminderSettings,
      leadMinutes: { ...reminderSettings.leadMinutes, [kind]: minutes },
    });
    setExpandedReminder(null);
  }

  async function testReminder() {
    if (reminderBusy) return;
    setReminderBusy(true);
    setReminderMessage('');
    try {
      const granted = await requestReminderPermission();
      if (!granted) {
        Alert.alert(
          language === 'ja' ? '通知を許可してください' : 'Notifications are disabled',
          language === 'ja'
            ? 'スマートフォンの設定で通知を許可してからお試しください。'
            : 'Please allow notifications for Shifpay in your phone settings.'
        );
        return;
      }
      await sendTestReminder(language);
      setReminderMessage(language === 'ja'
        ? '10秒後にテスト通知を送信します。'
        : 'Test notification scheduled for 10 seconds from now.');
    } catch (err) {
      console.error('Test notification failed:', err);
      setReminderMessage(language === 'ja' ? 'テスト通知を送信できませんでした。' : 'Could not schedule the test notification.');
    } finally {
      setReminderBusy(false);
    }
  }

  const notificationOptions: { kind: ReminderCategory; en: string; ja: string; subtitleEn: string; subtitleJa: string }[] = [
    { kind: 'work', en: 'Work shifts', ja: '勤務シフト', subtitleEn: 'Before your shift begins', subtitleJa: '勤務開始前にお知らせ' },
    { kind: 'income', en: 'Paydays', ja: '給料日・入金', subtitleEn: 'Expected income dates', subtitleJa: '入金予定日をお知らせ' },
    { kind: 'bill', en: 'Bills & expenses', ja: '請求・支出', subtitleEn: 'Before bills are due', subtitleJa: '支払期限前にお知らせ' },
    { kind: 'note', en: 'Dated notes', ja: 'メモ', subtitleEn: 'Notes saved on a date', subtitleJa: '日付付きメモをお知らせ' },
  ];
  const leadOptions = [0, 15, 30, 60, 1440];
  function leadLabel(minutes: number): string {
    if (language === 'ja') {
      if (minutes === 0) return '当日・予定時刻';
      if (minutes === 1440) return '1日前';
      return minutes === 60 ? '1時間前' : `${minutes}分前`;
    }
    if (minutes === 0) return 'At event time';
    if (minutes === 1440) return '1 day before';
    return minutes === 60 ? '1 hour before' : `${minutes} min before`;
  }

  // -----------------------------------
  // LOAD EXISTING SETTINGS
  // -----------------------------------

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadSettings() {
        setLoading(true);
        setError('');

        try {
          const [
            savedCurrency,
            savedPreferences,
          ] = await Promise.all([
            loadCurrency(),
            loadWorkPreferences(),
          ]);

          if (active) {
            setCurrency(savedCurrency);
            setWorkPreferences(
              savedPreferences
            );
          }
        } catch (err) {
          console.error(
            'Failed to load Settings:',
            err
          );

          if (active) {
            setError(
              'Unable to load saved settings.'
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void loadSettings();

      return () => {
        active = false;
      };
    }, [])
  );

  // -----------------------------------
  // SAVE CURRENCY
  // -----------------------------------

  async function changeCurrency(
    selectedCurrency: CurrencyCode
  ) {
    if (saving) {
      return;
    }

    setSaving(true);
    setError('');

    try {
      await saveCurrency(selectedCurrency);

      setCurrency(selectedCurrency);
      setCurrencyOpen(false);
    } catch (err) {
      console.error(
        'Failed to save currency:',
        err
      );

      setError(
        'Could not save your currency setting.'
      );
    } finally {
      setSaving(false);
    }
  }

  // -----------------------------------
  // SAVE WORK PREFERENCES
  // -----------------------------------

  async function updateWorkPreferences(
    changes: Partial<WorkPreferences>
  ) {
    if (saving) {
      return;
    }

    const updatedPreferences = {
      ...workPreferences,
      ...changes,
    };

    setSaving(true);
    setError('');

    try {
      await saveWorkPreferences(
        updatedPreferences
      );

      setWorkPreferences(
        updatedPreferences
      );

      setBreakOpen(false);
    } catch (err) {
      console.error(
        'Failed to save work preferences:',
        err
      );

      setError(
        'Could not save your work preferences.'
      );
    } finally {
      setSaving(false);
    }
  }

  // -----------------------------------
  // SAVE LANGUAGE
  // -----------------------------------

  async function changeLanguage(
    selected: LanguagePreference
  ) {
    if (saving) {
      return;
    }

    setSaving(true);
    setError('');

    try {
      await setLanguagePreference(
        selected
      );
    } catch (err) {
      console.error(
        'Failed to save language:',
        err
      );

      setError(t('errorSave'));
    } finally {
      setSaving(false);
    }
  }

  // -----------------------------------
  // SAVE THEME
  // -----------------------------------

  async function changeTheme(
    selected: ThemePreference
  ) {
    if (saving) {
      return;
    }

    setSaving(true);
    setError('');

    try {
      await setThemePreference(
        selected
      );
    } catch (err) {
      console.error(
        'Failed to save appearance:',
        err
      );

      setError(t('errorSave'));
    } finally {
      setSaving(false);
    }
  }

  // -----------------------------------
  // EXAMPLE SHIFT
  // -----------------------------------

  const shiftHours = 8.5;

  const countedHours =
    calculateNetShiftHours(
      '08:00',
      '16:30',
      workPreferences
        .defaultBreakMinutes,
      workPreferences
        .defaultBreakPaid
    );

  const unpaidBreak =
    workPreferences.defaultBreakPaid
      ? 0
      : workPreferences
          .defaultBreakMinutes;

  function displayHours(
    hours: number
  ): string {
    const totalMinutes =
      Math.round(hours * 60);

    const wholeHours =
      Math.floor(
        totalMinutes / 60
      );

    const minutes =
      totalMinutes % 60;

    return `${wholeHours}h ${minutes}m`;
  }

  // -----------------------------------
  // LOADING
  // -----------------------------------

  if (loading) {
    return (
      <SafeAreaView
        style={styles.container}
      >
        <View style={styles.centered}>
          <ActivityIndicator
            size="large"
            color={colors.accent}
          />

          <Text
            style={styles.loadingText}
          >
            {t('loading')}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // -----------------------------------
  // SETTINGS UI
  // -----------------------------------

  return (
    <SafeAreaView
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={
          styles.content
        }
        keyboardShouldPersistTaps="handled"
      >
        {/* HEADER */}

        <View style={styles.header}>
          <Text style={styles.title}>
            {t('settings')}
          </Text>

          <Text style={styles.subtitle}>
            {t('settingsSubtitle')}
          </Text>
        </View>

        {/* SAVE INDICATOR */}

        {saving && (
          <View
            style={styles.messageRow}
          >
            <ActivityIndicator
              size="small"
              color={colors.accent}
            />

            <Text
              style={styles.messageText}
            >
              {t('saving')}
            </Text>
          </View>
        )}

        {error !== '' && (
          <Text
            style={styles.errorText}
          >
            {error}
          </Text>
        )}

        {/* --------------------------
            LANGUAGE
        -------------------------- */}

        <View
          style={styles.settingCard}
        >
          <View
            style={styles.settingHeader}
          >
            <View
              style={styles.iconBox}
            >
              <Text
                style={styles.iconText}
              >
                A
              </Text>
            </View>

            <View
              style={styles.settingInfo}
            >
              <Text
                style={styles.settingTitle}
              >
                {t('language')}
              </Text>

              <Text
                style={
                  styles.settingDescription
                }
              >
                {t('languageDescription')}
              </Text>
            </View>
          </View>

          <Text
            style={styles.fieldLabel}
          >
            {t('languageSetting')}
          </Text>

          {(
            [
              'system',
              'en',
              'ja',
            ] as LanguagePreference[]
          ).map((option) => {
            const selected =
              languagePreference === option;

            const label =
              option === 'system'
                ? t('automaticLanguage')
                : option === 'en'
                ? t('english')
                : t('japanese');

            return (
              <Pressable
                key={option}
                disabled={saving}
                style={[
                  styles.choiceButton,
                  selected &&
                    styles.choiceSelected,
                ]}
                onPress={() =>
                  void changeLanguage(
                    option
                  )
                }
              >
                <Text
                  style={[
                    styles.choiceText,
                    selected &&
                      styles.choiceTextSelected,
                  ]}
                >
                  {label}
                </Text>

                {selected && (
                  <Text
                    style={styles.choiceCheck}
                  >
                    ✓
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>

        {/* --------------------------
            APPEARANCE
        -------------------------- */}

        <View
          style={styles.settingCard}
        >
          <View
            style={styles.settingHeader}
          >
            <View
              style={styles.iconBox}
            >
              <Text
                style={styles.iconText}
              >
                ◐
              </Text>
            </View>

            <View
              style={styles.settingInfo}
            >
              <Text
                style={styles.settingTitle}
              >
                {t('appearance')}
              </Text>

              <Text
                style={
                  styles.settingDescription
                }
              >
                {t('appearanceDescription')}
              </Text>
            </View>
          </View>

          <Text
            style={styles.fieldLabel}
          >
            {t('appearanceSetting')}
          </Text>

          {(
            [
              'system',
              'light',
              'dark',
            ] as ThemePreference[]
          ).map((option) => {
            const selected =
              themePreference === option;

            const label =
              option === 'system'
                ? t('automaticTheme')
                : option === 'light'
                ? t('light')
                : t('dark');

            return (
              <Pressable
                key={option}
                disabled={saving}
                style={[
                  styles.choiceButton,
                  selected &&
                    styles.choiceSelected,
                ]}
                onPress={() =>
                  void changeTheme(
                    option
                  )
                }
              >
                <Text
                  style={[
                    styles.choiceText,
                    selected &&
                      styles.choiceTextSelected,
                  ]}
                >
                  {label}
                </Text>

                {selected && (
                  <Text
                    style={styles.choiceCheck}
                  >
                    ✓
                  </Text>
                )}
              </Pressable>
            );
          })}

          <Text style={styles.hint}>
            {t('appearanceHint')}
          </Text>
        </View>

        {/* --------------------------
            CURRENCY
        -------------------------- */}

        <View
          style={styles.settingCard}
        >
          <View
            style={styles.settingHeader}
          >
            <View
              style={styles.iconBox}
            >
              <Text
                style={styles.iconText}
              >
                $
              </Text>
            </View>

            <View
              style={styles.settingInfo}
            >
              <Text
                style={styles.settingTitle}
              >
                {t('currency')}
              </Text>

              <Text
                style={
                  styles.settingDescription
                }
              >
                {t('currencyDescription')}
              </Text>
            </View>
          </View>

          <Text
            style={styles.fieldLabel}
          >
            {t('preferredCurrency')}
          </Text>

          <Pressable
            disabled={saving}
            style={
              styles.dropdownButton
            }
            onPress={() => {
              setCurrencyOpen(
                !currencyOpen
              );

              setBreakOpen(false);
            }}
          >
            <Text
              style={styles.dropdownText}
            >
              {currency} —{' '}
              {
                CURRENCIES.find(
                  (item) =>
                    item.code === currency
                )?.name
              }
            </Text>

            <Text
              style={
                styles.dropdownArrow
              }
            >
              {currencyOpen
                ? '⌃'
                : '⌄'}
            </Text>
          </Pressable>

          {currencyOpen && (
            <View
              style={
                styles.dropdownList
              }
            >
              {CURRENCIES.map(
                (item) => (
                  <Pressable
                    key={item.code}
                    disabled={saving}
                    style={
                      styles.dropdownOption
                    }
                    onPress={() =>
                      void changeCurrency(
                        item.code
                      )
                    }
                  >
                    <Text
                      style={
                        styles.dropdownText
                      }
                    >
                      {item.symbol}{' '}
                      {item.code} —{' '}
                      {item.name}
                    </Text>

                    {currency ===
                      item.code && (
                      <Text
                        style={
                          styles.checkmark
                        }
                      >
                        ✓
                      </Text>
                    )}
                  </Pressable>
                )
              )}
            </View>
          )}

          <Text
            style={styles.hint}
          >
            {t('currencyHint')}
          </Text>
        </View>

        {/* --------------------------
            WORK PREFERENCES
        -------------------------- */}

        <View
          style={styles.settingCard}
        >
          <View
            style={styles.settingHeader}
          >
            <View
              style={styles.iconBox}
            >
              <Text
                style={styles.iconText}
              >
                ◷
              </Text>
            </View>

            <View
              style={styles.settingInfo}
            >
              <Text
                style={styles.settingTitle}
              >
                {t('workPreferences')}
              </Text>

              <Text
                style={
                  styles.settingDescription
                }
              >
                {t('workDescription')}
              </Text>
            </View>
          </View>

          {/* BREAK DURATION */}

          <Text
            style={styles.fieldLabel}
          >
            {t('defaultBreak')}
          </Text>

          <Pressable
            disabled={saving}
            style={
              styles.dropdownButton
            }
            onPress={() => {
              setBreakOpen(!breakOpen);
              setCurrencyOpen(false);
            }}
          >
            <Text
              style={styles.dropdownText}
            >
              {formatBreakDuration(
                workPreferences.defaultBreakMinutes,
                language
              )}
            </Text>

            <Text
              style={
                styles.dropdownArrow
              }
            >
              {breakOpen
                ? '⌃'
                : '⌄'}
            </Text>
          </Pressable>

          {breakOpen && (
            <View
              style={
                styles.dropdownList
              }
            >
              {BREAK_OPTIONS.map(
                (option) => (
                  <Pressable
                    key={option.minutes}
                    disabled={saving}
                    style={
                      styles.dropdownOption
                    }
                    onPress={() =>
                      void updateWorkPreferences({
                        defaultBreakMinutes:
                          option.minutes,
                      })
                    }
                  >
                    <Text
                      style={
                        styles.dropdownText
                      }
                    >
                      {formatBreakDuration(option.minutes, language)}
                    </Text>

                    {workPreferences
                      .defaultBreakMinutes ===
                      option.minutes && (
                      <Text
                        style={
                          styles.checkmark
                        }
                      >
                        ✓
                      </Text>
                    )}
                  </Pressable>
                )
              )}
            </View>
          )}

          {/* BREAK TYPE */}

          <Text
            style={styles.fieldLabel}
          >
            {t('breakType')}
          </Text>

          <View
            style={
              styles.segmentedRow
            }
          >
            <Pressable
              disabled={saving}
              style={[
                styles.segmentedButton,
                !workPreferences
                  .defaultBreakPaid &&
                  styles.segmentedActive,
              ]}
              onPress={() =>
                void updateWorkPreferences({
                  defaultBreakPaid: false,
                })
              }
            >
              <Text
                style={[
                  styles.segmentedText,
                  !workPreferences
                    .defaultBreakPaid &&
                    styles.segmentedActiveText,
                ]}
              >
                {t('unpaid')}
              </Text>
            </Pressable>

            <Pressable
              disabled={saving}
              style={[
                styles.segmentedButton,
                workPreferences
                  .defaultBreakPaid &&
                  styles.segmentedActive,
              ]}
              onPress={() =>
                void updateWorkPreferences({
                  defaultBreakPaid: true,
                })
              }
            >
              <Text
                style={[
                  styles.segmentedText,
                  workPreferences
                    .defaultBreakPaid &&
                    styles.segmentedActiveText,
                ]}
              >
                {t('paid')}
              </Text>
            </Pressable>
          </View>

          <Text
            style={styles.hint}
          >
            {t('breakHint')}
          </Text>

          {/* EXAMPLE SHIFT */}

          <View
            style={styles.previewCard}
          >
            <Text
              style={styles.previewTitle}
            >
              {t('exampleShift')}
            </Text>

            <Text
              style={styles.previewTime}
            >
              8:00 AM – 4:30 PM
            </Text>

            <View
              style={styles.previewRow}
            >
              <Text
                style={styles.previewLabel}
              >
                {t('shiftDuration')}
              </Text>

              <Text
                style={styles.previewValue}
              >
                {displayHours(
                  shiftHours
                )}
              </Text>
            </View>

            <View
              style={styles.previewRow}
            >
              <Text
                style={styles.previewLabel}
              >
                {t('unpaidBreak')}
              </Text>

              <Text
                style={styles.previewValue}
              >
                {unpaidBreak} min
              </Text>
            </View>

            <View
              style={styles.previewDivider}
            />

            <View
              style={styles.previewRow}
            >
              <Text
                style={styles.netHoursLabel}
              >
                {t('countedHours')}
              </Text>

              <Text
                style={styles.netHoursValue}
              >
                {displayHours(
                  countedHours
                )}
              </Text>
            </View>
          </View>

          <Text
            style={styles.hint}
          >
            {t('workHint')}
          </Text>
        </View>


        {/* NOTIFICATIONS — settings only. Event syncing comes next. */}
        <View style={styles.settingCard}>
          <View style={styles.settingHeader}>
            <View style={styles.iconBox}>
              <Text style={styles.iconText}>♧</Text>
            </View>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>
                {language === 'ja' ? '通知・リマインダー' : 'Notifications & Reminders'}
              </Text>
              <Text style={styles.settingDescription}>
                {language === 'ja'
                  ? '勤務、給料日、支払い、メモの通知を設定します。'
                  : 'Choose reminders for shifts, paydays, bills, and notes.'}
              </Text>
            </View>
          </View>

          {reminderLoading ? (
            <ActivityIndicator color={colors.accent} />
          ) : notificationOptions.map((option) => {
            const enabled = reminderSettings.enabled[option.kind];
            const expanded = expandedReminder === option.kind;
            return (
              <View key={option.kind} style={styles.notificationItem}>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: enabled }}
                  disabled={reminderBusy}
                  onPress={() => { void toggleReminder(option.kind); }}
                  style={styles.notificationRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.choiceText}>
                      {language === 'ja' ? option.ja : option.en}
                    </Text>
                    <Text style={styles.hint}>
                      {language === 'ja' ? option.subtitleJa : option.subtitleEn}
                    </Text>
                  </View>
                  <View style={[
                    styles.notificationSwitch,
                    enabled && styles.notificationSwitchOn,
                  ]}>
                    <View style={[
                      styles.notificationKnob,
                      enabled && styles.notificationKnobOn,
                    ]}/>
                  </View>
                </Pressable>
                <Pressable
                  disabled={reminderBusy}
                  style={styles.notificationTimingButton}
                  onPress={() => setExpandedReminder(expanded ? null : option.kind)}
                >
                  <Text style={styles.dropdownText}>
                    {language === 'ja' ? '通知タイミング' : 'Reminder time'}: {leadLabel(reminderSettings.leadMinutes[option.kind])}
                  </Text>
                  <Text style={styles.dropdownArrow}>{expanded ? '⌃' : '⌄'}</Text>
                </Pressable>
                {expanded && leadOptions.map((minutes) => (
                  <Pressable
                    key={minutes}
                    disabled={reminderBusy}
                    style={styles.dropdownOption}
                    onPress={() => { void chooseReminderLead(option.kind, minutes); }}
                  >
                    <Text style={styles.dropdownText}>{leadLabel(minutes)}</Text>
                    {reminderSettings.leadMinutes[option.kind] === minutes && (
                      <Text style={styles.checkmark}>✓</Text>
                    )}
                  </Pressable>
                ))}
              </View>
            );
          })}

          <Pressable
            disabled={reminderBusy || reminderLoading}
            onPress={() => { void testReminder(); }}
            style={[styles.notificationTestButton, (reminderBusy || reminderLoading) && { opacity: 0.5 }]}
          >
            <Text style={styles.notificationTestText}>
              {language === 'ja' ? 'テスト通知を送信（10秒後）' : 'Send Test Notification (10 seconds)'}
            </Text>
          </Pressable>
          {reminderMessage !== '' && (
            <Text style={styles.hint}>{reminderMessage}</Text>
          )}
          <Text style={styles.hint}>
            {language === 'ja'
              ? '通知設定は保存されます。カレンダーの予定との自動連携は次の段階で追加します。'
              : 'These preferences are saved. Automatic scheduling from Calendar events will be connected next.'}
          </Text>
        </View>

        {/* --------------------------
            ABOUT
        -------------------------- */}

        <View
          style={styles.aboutSection}
        >
          <Text
            style={styles.aboutTitle}
          >
            {t('about')}
          </Text>

          <Text
            style={styles.aboutText}
          >
            {t('aboutDescription')}
          </Text>

          <Text
            style={styles.versionText}
          >
            {t('developmentVersion')}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// -----------------------------------
// THEME-AWARE STYLES
// -----------------------------------

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor:
        colors.background,
    },

    content: {
      padding: 20,
      paddingBottom: 40,
    },

    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },

    loadingText: {
      fontSize: 14,
      color: colors.secondaryText,
    },

    header: {
      marginBottom: 25,
    },

    title: {
      fontSize: 28,
      fontWeight: 'bold',
      color: colors.text,
    },

    subtitle: {
      fontSize: 14,
      color: colors.secondaryText,
      marginTop: 5,
    },

    messageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 15,
    },

    messageText: {
      fontSize: 13,
      color: colors.secondaryText,
    },

    errorText: {
      fontSize: 13,
      color: colors.negative,
      marginBottom: 15,
    },

    settingCard: {
      backgroundColor: colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 18,
      marginBottom: 12,
    },

    settingHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 14,
    },

    iconBox: {
      width: 44,
      height: 44,
      borderRadius: 10,
      backgroundColor:
        colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },

    iconText: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colors.accent,
    },

    settingInfo: {
      flex: 1,
    },

    settingTitle: {
      fontSize: 17,
      fontWeight: 'bold',
      color: colors.text,
    },

    settingDescription: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.secondaryText,
      marginTop: 5,
    },

    fieldLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
      marginTop: 12,
      marginBottom: 8,
    },

    dropdownButton: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.fieldBorder,
      borderRadius: 10,
      padding: 14,
      backgroundColor: colors.input,
    },

    dropdownText: {
      fontSize: 14,
      color: colors.text,
      flexShrink: 1,
    },

    dropdownArrow: {
      fontSize: 18,
      color: colors.secondaryText,
    },

    dropdownList: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      marginTop: 5,
      overflow: 'hidden',
    },

    dropdownOption: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: 14,
      borderBottomWidth: 0.5,
      borderBottomColor: colors.border,
      gap: 8,
    },

    checkmark: {
      fontSize: 18,
      color: colors.positive,
      fontWeight: 'bold',
    },

    segmentedRow: {
      flexDirection: 'row',
      gap: 10,
    },

    segmentedButton: {
      flex: 1,
      backgroundColor:
        colors.subtle,
      borderRadius: 8,
      padding: 13,
      alignItems: 'center',
    },

    segmentedActive: {
      backgroundColor:
        colors.accent,
    },

    segmentedText: {
      fontSize: 14,
      color: colors.text,
      fontWeight: '600',
    },

    segmentedActiveText: {
      color: colors.buttonText,
    },

    hint: {
      color: colors.secondaryText,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 10,
    },

    previewCard: {
      backgroundColor:
        colors.subtle,
      borderRadius: 12,
      padding: 15,
      marginTop: 20,
      gap: 10,
    },

    previewTitle: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.secondaryText,
    },

    previewTime: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 5,
    },

    previewRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 10,
    },

    previewLabel: {
      fontSize: 13,
      color: colors.secondaryText,
      flexShrink: 1,
    },

    previewValue: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.text,
    },

    previewDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 4,
    },

    netHoursLabel: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
    },

    netHoursValue: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colors.positive,
    },

    choiceButton: {
      backgroundColor: colors.input,
      borderColor: colors.fieldBorder,
      borderWidth: 1,
      borderRadius: 10,
      padding: 14,
      marginBottom: 8,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 10,
    },

    choiceSelected: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
    },

    choiceText: {
      fontSize: 14,
      color: colors.text,
      flexShrink: 1,
    },

    choiceTextSelected: {
      fontWeight: '700',
      color: colors.accent,
    },

    choiceCheck: {
      fontSize: 17,
      fontWeight: 'bold',
      color: colors.accent,
    },


    notificationItem: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingVertical: 10,
    },
    notificationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingVertical: 5,
    },
    notificationSwitch: {
      width: 48,
      height: 27,
      padding: 3,
      borderRadius: 18,
      backgroundColor: colors.border,
      justifyContent: 'center',
    },
    notificationSwitchOn: {
      backgroundColor: colors.accent,
    },
    notificationKnob: {
      width: 21,
      height: 21,
      borderRadius: 11,
      backgroundColor: '#FFFFFF',
    },
    notificationKnobOn: {
      alignSelf: 'flex-end',
    },
    notificationTimingButton: {
      marginTop: 6,
      padding: 10,
      backgroundColor: colors.input,
      borderColor: colors.fieldBorder,
      borderWidth: 1,
      borderRadius: 8,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    notificationTestButton: {
      marginTop: 14,
      padding: 14,
      backgroundColor: colors.accent,
      borderRadius: 10,
      alignItems: 'center',
    },
    notificationTestText: {
      color: colors.buttonText,
      fontSize: 14,
      fontWeight: '700',
    },

    aboutSection: {
      padding: 18,
      marginTop: 15,
    },

    aboutTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      color: colors.text,
    },

    aboutText: {
      fontSize: 13,
      color: colors.secondaryText,
      lineHeight: 20,
      marginTop: 8,
    },

    versionText: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 18,
    },
  });
}
