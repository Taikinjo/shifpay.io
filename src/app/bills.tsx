
import { useCallback, useState } from 'react';

import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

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

// -----------------------------------
// SETTINGS SCREEN
// -----------------------------------

export default function SettingsScreen() {
  // Currency setting
  const [currency, setCurrency] =
    useState<CurrencyCode>(DEFAULT_CURRENCY);

  // Work preferences
  const [workPreferences, setWorkPreferences] =
    useState<WorkPreferences>({
      ...DEFAULT_WORK_PREFERENCES,
    });

  // Dropdown visibility
  const [currencyOpen, setCurrencyOpen] =
    useState(false);

  const [breakOpen, setBreakOpen] =
    useState(false);

  // Loading and saving
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // -----------------------------------
  // LOAD SAVED SETTINGS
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
            setWorkPreferences(savedPreferences);
          }
        } catch (err) {
          console.error(
            'Failed to load Settings:',
            err
          );

          if (active) {
            setError(
              'Unable to load your saved settings.'
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      loadSettings();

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
      await saveWorkPreferences(updatedPreferences);

      setWorkPreferences(updatedPreferences);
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
  // EXAMPLE HOURS CALCULATION
  // -----------------------------------

  const shiftHours = 8.5;

  const countedHours = calculateNetShiftHours(
    '08:00',
    '16:30',
    workPreferences.defaultBreakMinutes,
    workPreferences.defaultBreakPaid
  );

  const unpaidBreak =
    workPreferences.defaultBreakPaid
      ? 0
      : workPreferences.defaultBreakMinutes;

  function displayHours(hours: number) {
    const totalMinutes = Math.round(hours * 60);
    const wholeHours = Math.floor(
      totalMinutes / 60
    );
    const minutes = totalMinutes % 60;

    return `${wholeHours}h ${minutes}m`;
  }

  // -----------------------------------
  // LOADING SCREEN
  // -----------------------------------

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator
            size="large"
            color="#2563EB"
          />

          <Text style={styles.loadingText}>
            Loading settings...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // -----------------------------------
  // SETTINGS UI
  // -----------------------------------

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Page Header */}
        <View style={styles.header}>
          <Text style={styles.title}>
            Settings
          </Text>

          <Text style={styles.subtitle}>
            Customize your experience
          </Text>
        </View>

        {/* Saving Indicator */}
        {saving && (
          <View style={styles.messageRow}>
            <ActivityIndicator
              size="small"
              color="#2563EB"
            />

            <Text style={styles.messageText}>
              Saving preferences...
            </Text>
          </View>
        )}

        {/* Error Message */}
        {error !== '' && (
          <Text style={styles.errorText}>
            {error}
          </Text>
        )}

        {/* -----------------------------------
            CURRENCY SETTINGS
        ----------------------------------- */}

        <View style={styles.settingCard}>
          <View style={styles.settingHeader}>
            <View style={styles.iconBox}>
              <Text style={styles.iconText}>
                $
              </Text>
            </View>

            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>
                Currency
              </Text>

              <Text style={styles.settingDescription}>
                Choose the default currency
                for new financial entries.
              </Text>
            </View>
          </View>

          <Text style={styles.fieldLabel}>
            Preferred Currency
          </Text>

          <Pressable
            disabled={saving}
            style={styles.dropdownButton}
            onPress={() => {
              setCurrencyOpen(!currencyOpen);
              setBreakOpen(false);
            }}
          >
            <Text style={styles.dropdownText}>
              {currency} — {
                CURRENCIES.find(
                  (item) => item.code === currency
                )?.name
              }
            </Text>

            <Text style={styles.dropdownArrow}>
              {currencyOpen ? '⌃' : '⌄'}
            </Text>
          </Pressable>

          {currencyOpen && (
            <View style={styles.dropdownList}>
              {CURRENCIES.map((item) => (
                <Pressable
                  key={item.code}
                  disabled={saving}
                  style={styles.dropdownOption}
                  onPress={() =>
                    changeCurrency(item.code)
                  }
                >
                  <Text style={styles.dropdownText}>
                    {item.symbol} {item.code} — {item.name}
                  </Text>

                  {currency === item.code && (
                    <Text style={styles.checkmark}>
                      ✓
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          )}

          <Text style={styles.hint}>
            Changing this setting won't convert
            the amounts of existing transactions.
          </Text>
        </View>

        {/* -----------------------------------
            WORK PREFERENCES
        ----------------------------------- */}

        <View style={styles.settingCard}>
          <View style={styles.settingHeader}>
            <View style={styles.iconBox}>
              <Text style={styles.iconText}>
                ◷
              </Text>
            </View>

            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>
                Work Preferences
              </Text>

              <Text style={styles.settingDescription}>
                Choose the break settings used
                when creating new shifts.
              </Text>
            </View>
          </View>

          {/* Default Break Duration */}
          <Text style={styles.fieldLabel}>
            Default Break Duration
          </Text>

          <Pressable
            disabled={saving}
            style={styles.dropdownButton}
            onPress={() => {
              setBreakOpen(!breakOpen);
              setCurrencyOpen(false);
            }}
          >
            <Text style={styles.dropdownText}>
              {formatBreakDuration(
                workPreferences.defaultBreakMinutes
              )}
            </Text>

            <Text style={styles.dropdownArrow}>
              {breakOpen ? '⌃' : '⌄'}
            </Text>
          </Pressable>

          {breakOpen && (
            <View style={styles.dropdownList}>
              {BREAK_OPTIONS.map((option) => (
                <Pressable
                  key={option.minutes}
                  disabled={saving}
                  style={styles.dropdownOption}
                  onPress={() =>
                    updateWorkPreferences({
                      defaultBreakMinutes:
                        option.minutes,
                    })
                  }
                >
                  <Text style={styles.dropdownText}>
                    {option.label}
                  </Text>

                  {workPreferences.defaultBreakMinutes ===
                    option.minutes && (
                    <Text style={styles.checkmark}>
                      ✓
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          )}

          {/* Paid / Unpaid Break */}
          <Text style={styles.fieldLabel}>
            Break Type
          </Text>

          <View style={styles.segmentedRow}>
            <Pressable
              disabled={saving}
              style={[
                styles.segmentedButton,
                !workPreferences.defaultBreakPaid &&
                  styles.segmentedActive,
              ]}
              onPress={() =>
                updateWorkPreferences({
                  defaultBreakPaid: false,
                })
              }
            >
              <Text
                style={[
                  styles.segmentedText,
                  !workPreferences.defaultBreakPaid &&
                    styles.segmentedActiveText,
                ]}
              >
                Unpaid
              </Text>
            </Pressable>

            <Pressable
              disabled={saving}
              style={[
                styles.segmentedButton,
                workPreferences.defaultBreakPaid &&
                  styles.segmentedActive,
              ]}
              onPress={() =>
                updateWorkPreferences({
                  defaultBreakPaid: true,
                })
              }
            >
              <Text
                style={[
                  styles.segmentedText,
                  workPreferences.defaultBreakPaid &&
                    styles.segmentedActiveText,
                ]}
              >
                Paid
              </Text>
            </Pressable>
          </View>

          <Text style={styles.hint}>
            Unpaid breaks are deducted from
            counted hours. Paid breaks are not.
          </Text>

          {/* Example Calculation */}
          <View style={styles.previewCard}>
            <Text style={styles.previewTitle}>
              EXAMPLE SHIFT
            </Text>

            <Text style={styles.previewTime}>
              8:00 AM – 4:30 PM
            </Text>

            <View style={styles.previewRow}>
              <Text style={styles.previewLabel}>
                Shift duration
              </Text>

              <Text style={styles.previewValue}>
                {displayHours(shiftHours)}
              </Text>
            </View>

            <View style={styles.previewRow}>
              <Text style={styles.previewLabel}>
                Unpaid break
              </Text>

              <Text style={styles.previewValue}>
                {unpaidBreak} min
              </Text>
            </View>

            <View style={styles.previewDivider} />

            <View style={styles.previewRow}>
              <Text style={styles.netHoursLabel}>
                Counted hours
              </Text>

              <Text style={styles.netHoursValue}>
                {displayHours(countedHours)}
              </Text>
            </View>
          </View>

          <Text style={styles.hint}>
            You'll be able to override these defaults
            for an individual Work shift in Calendar.
          </Text>
        </View>

        {/* -----------------------------------
            LANGUAGE
        ----------------------------------- */}

        <View style={styles.settingCard}>
          <View style={styles.settingHeader}>
            <View style={styles.iconBox}>
              <Text style={styles.iconText}>
                A
              </Text>
            </View>

            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>
                Language
              </Text>

              <Text style={styles.settingDescription}>
                Choose English, Japanese, or
                another supported language.
              </Text>
            </View>
          </View>

          <View style={styles.comingSoonBox}>
            <Text style={styles.comingSoonText}>
              Coming soon
            </Text>
          </View>
        </View>

        {/* -----------------------------------
            APPEARANCE
        ----------------------------------- */}

        <View style={styles.settingCard}>
          <View style={styles.settingHeader}>
            <View style={styles.iconBox}>
              <Text style={styles.iconText}>
                ◐
              </Text>
            </View>

            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>
                Appearance
              </Text>

              <Text style={styles.settingDescription}>
                Light, dark, or system theme.
              </Text>
            </View>
          </View>

          <View style={styles.comingSoonBox}>
            <Text style={styles.comingSoonText}>
              Coming soon
            </Text>
          </View>
        </View>

        {/* -----------------------------------
            ABOUT
        ----------------------------------- */}

        <View style={styles.aboutSection}>
          <Text style={styles.aboutTitle}>
            About Shift & Pay
          </Text>

          <Text style={styles.aboutText}>
            Plan shifts, track income and expenses,
            and manage your schedule in one place.
          </Text>

          <Text style={styles.versionText}>
            Development Version
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// -----------------------------------
// STYLES
// -----------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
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
    color: '#6B7280',
  },

  header: {
    marginBottom: 25,
  },

  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  subtitle: {
    fontSize: 14,
    color: '#6B7280',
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
    color: '#6B7280',
  },

  errorText: {
    color: '#DC2626',
    fontSize: 13,
    marginBottom: 15,
  },

  settingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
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
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  iconText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2563EB',
  },

  settingInfo: {
    flex: 1,
  },

  settingTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  settingDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: '#6B7280',
    marginTop: 5,
  },

  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginTop: 12,
    marginBottom: 8,
  },

  dropdownButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    padding: 14,
    backgroundColor: '#FFFFFF',
  },

  dropdownText: {
    fontSize: 14,
    color: '#1F2937',
  },

  dropdownArrow: {
    fontSize: 18,
    color: '#6B7280',
  },

  dropdownList: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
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
    borderBottomColor: '#E5E7EB',
  },

  checkmark: {
    fontSize: 18,
    color: '#16A34A',
    fontWeight: 'bold',
  },

  segmentedRow: {
    flexDirection: 'row',
    gap: 10,
  },

  segmentedButton: {
    flex: 1,
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    padding: 13,
    alignItems: 'center',
  },

  segmentedActive: {
    backgroundColor: '#2563EB',
  },

  segmentedText: {
    fontSize: 14,
    color: '#374151',
    fontWeight: '600',
  },

  segmentedActiveText: {
    color: '#FFFFFF',
  },

  hint: {
    color: '#6B7280',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
  },

  previewCard: {
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 15,
    marginTop: 20,
    gap: 10,
  },

  previewTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B7280',
  },

  previewTime: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 5,
  },

  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  previewLabel: {
    fontSize: 13,
    color: '#6B7280',
  },

  previewValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },

  previewDivider: {
    height: 1,
    backgroundColor: '#D1D5DB',
    marginVertical: 4,
  },

  netHoursLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
  },

  netHoursValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#16A34A',
  },

  comingSoonBox: {
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    padding: 12,
  },

  comingSoonText: {
    fontSize: 12,
    color: '#2563EB',
    fontWeight: '600',
  },

  aboutSection: {
    padding: 18,
    marginTop: 15,
  },

  aboutTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  aboutText: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 20,
    marginTop: 8,
  },

  versionText: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 18,
  },
});
