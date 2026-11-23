
import { useCallback, useMemo, useState } from 'react';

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
  loadEvents,
  type CalendarEvent,
} from '@/storage/events';

import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  loadCurrency,
  saveCurrency,
  type CurrencyCode,
} from '@/storage/currency';

import {
  calculateNetShiftHours,
} from '@/storage/work-preferences';

// -----------------------------------
// TYPES
// -----------------------------------

type Period = 'month' | 'week';

type DashboardSummary = {
  daysWorked: number;
  hoursWorked: number;
  income: number;
  expenses: number;
  remaining: number;
};

// -----------------------------------
// DATE HELPERS
// -----------------------------------

function dateKey(date: Date): string {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, '0');

  const day = String(
    date.getDate()
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function parseDate(key: string): Date {
  const [year, month, day] =
    key.split('-').map(Number);

  return new Date(year, month - 1, day, 12);
}

function addDays(date: Date, amount: number): Date {
  const result = new Date(date);

  result.setDate(result.getDate() + amount);

  return result;
}

function getPeriodDates(period: Period) {
  const today = new Date();

  // First and last day of the current month.
  if (period === 'month') {
    const start = new Date(
      today.getFullYear(),
      today.getMonth(),
      1,
      12
    );

    const end = new Date(
      today.getFullYear(),
      today.getMonth() + 1,
      0,
      12
    );

    return { start, end };
  }

  // Monday through Sunday of the current week.
  const weekday = today.getDay();

  const daysSinceMonday =
    weekday === 0 ? 6 : weekday - 1;

  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - daysSinceMonday,
    12
  );

  const end = addDays(start, 6);

  return { start, end };
}

// -----------------------------------
// RECURRING EVENTS
// -----------------------------------

function eventOccursOn(
  event: CalendarEvent,
  targetKey: string
): boolean {
  if (targetKey < event.date) {
    return false;
  }

  if (event.recurring === 'none') {
    return event.date === targetKey;
  }

  const start = parseDate(event.date);
  const target = parseDate(targetKey);

  // Use UTC to avoid daylight-saving problems
  // when counting days between calendar dates.
  const startUTC = Date.UTC(
    start.getFullYear(),
    start.getMonth(),
    start.getDate()
  );

  const targetUTC = Date.UTC(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );

  const daysBetween = Math.round(
    (targetUTC - startUTC) / 86400000
  );

  if (event.recurring === 'weekly') {
    return daysBetween % 7 === 0;
  }

  if (event.recurring === 'biweekly') {
    return daysBetween % 14 === 0;
  }

  if (event.recurring === 'monthly') {
    return target.getDate() === start.getDate();
  }

  return false;
}

// -----------------------------------
// WORK HOURS
// -----------------------------------

function calculateEventHours(
  event: CalendarEvent
): number {
  // Only Work events with valid time strings
  // can contribute to the hours total.
  if (
    event.category !== 'work' ||
    !event.startTime ||
    !event.endTime
  ) {
    return 0;
  }

  // Older Work shifts don't have breakMinutes.
  // Preserve their original gross hours.
  const breakMinutes = event.breakMinutes ?? 0;

  // A missing breakPaid field means unpaid,
  // but with zero break minutes this has no effect.
  const breakPaid = event.breakPaid ?? false;

  return calculateNetShiftHours(
    event.startTime,
    event.endTime,
    breakMinutes,
    breakPaid
  );
}

// -----------------------------------
// DASHBOARD CALCULATIONS
// -----------------------------------

function calculateSummary(
  events: CalendarEvent[],
  startDate: Date,
  endDate: Date
): DashboardSummary {
  // A Set prevents counting the same workday twice.
  const workedDates = new Set<string>();

  let totalHours = 0;
  let totalIncome = 0;
  let totalExpenses = 0;

  const startUTC = Date.UTC(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate()
  );

  const endUTC = Date.UTC(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate()
  );

  const totalDays =
    Math.round((endUTC - startUTC) / 86400000) + 1;

  // Check each calendar date in the selected period.
  for (let i = 0; i < totalDays; i++) {
    const currentDate = addDays(startDate, i);
    const currentKey = dateKey(currentDate);

    // Includes recurring events occurring on this day.
    const dayEvents = events.filter((event) =>
      eventOccursOn(event, currentKey)
    );

    for (const event of dayEvents) {
      // WORK
      if (event.category === 'work') {
        workedDates.add(currentKey);

        // NEW: Use break-adjusted hours.
        totalHours += calculateEventHours(event);
      }

      // INCOME
      if (
        event.category === 'income' &&
        event.amount !== undefined
      ) {
        totalIncome += event.amount;
      }

      // BILLS
      if (
        event.category === 'bill' &&
        event.amount !== undefined
      ) {
        totalExpenses += event.amount;
      }
    }
  }

  return {
    daysWorked: workedDates.size,
    hoursWorked: totalHours,
    income: totalIncome,
    expenses: totalExpenses,
    remaining: totalIncome - totalExpenses,
  };
}

// -----------------------------------
// DISPLAY HELPERS
// -----------------------------------

function formatMoney(amount: number): string {
  const formatted = Math.abs(amount).toLocaleString(
    'en-US',
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  );

  return amount < 0
    ? `-$${formatted}`
    : `$${formatted}`;
}

// Display hours as hours and minutes.
function formatHours(hours: number): string {
  const totalMinutes = Math.round(hours * 60);

  const wholeHours = Math.floor(
    totalMinutes / 60
  );

  const minutes = totalMinutes % 60;

  return minutes === 0
    ? `${wholeHours} hrs`
    : `${wholeHours}h ${minutes}m`;
}

// -----------------------------------
// OVERVIEW SCREEN
// -----------------------------------

export default function OverviewScreen() {
  // Selected reporting period.
  const [period, setPeriod] =
    useState<Period>('month');

  // Saved Calendar events.
  const [events, setEvents] =
    useState<CalendarEvent[]>([]);

  // Saved currency preference.
  const [currency, setCurrency] =
    useState<CurrencyCode>(DEFAULT_CURRENCY);

  const [currencyMenuOpen, setCurrencyMenuOpen] =
    useState(false);

  // Loading and error messages.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // -----------------------------------
  // REFRESH SAVED DATA
  // -----------------------------------

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function refreshDashboard() {
        setLoading(true);
        setError('');

        try {
          // Load Calendar and Currency settings together.
          const [savedEvents, savedCurrency] =
            await Promise.all([
              loadEvents(),
              loadCurrency(),
            ]);

          if (active) {
            setEvents(savedEvents);
            setCurrency(savedCurrency);
          }
        } catch (err) {
          console.error(
            'Failed to load Overview:',
            err
          );

          if (active) {
            setError(
              'Unable to load your saved data.'
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      refreshDashboard();

      return () => {
        active = false;
      };
    }, [])
  );

  // -----------------------------------
  // SAVE SELECTED CURRENCY
  // -----------------------------------

  async function selectCurrency(
    selectedCurrency: CurrencyCode
  ) {
    try {
      await saveCurrency(selectedCurrency);

      setCurrency(selectedCurrency);
      setCurrencyMenuOpen(false);
      setError('');
    } catch (err) {
      console.error(
        'Failed to save currency:',
        err
      );

      setError(
        'Unable to save currency preference.'
      );
    }
  }

  // -----------------------------------
  // REPORTING PERIOD
  // -----------------------------------

  const { start, end } = getPeriodDates(period);

  const startKey = dateKey(start);
  const endKey = dateKey(end);

  // Calculate totals again when data or
  // selected reporting period changes.
  const summary = useMemo(
    () => calculateSummary(events, start, end),
    [
      events,
      startKey,
      endKey,
    ]
  );

  const periodLabel =
    period === 'month'
      ? start.toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        })
      : `${start.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        })} – ${end.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        })}`;

  // -----------------------------------
  // FINANCIAL PROGRESS BAR
  // -----------------------------------

  const expensePercentage =
    summary.income > 0
      ? Math.min(
          100,
          Math.max(
            0,
            (summary.expenses / summary.income) * 100
          )
        )
      : 0;

  const remainingPercentage =
    summary.income > 0
      ? Math.max(0, 100 - expensePercentage)
      : 0;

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

          <Text style={styles.helperText}>
            Loading your overview...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // -----------------------------------
  // OVERVIEW UI
  // -----------------------------------

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
      >
        {/* Page Header */}
        <View style={styles.header}>
          <Text style={styles.title}>
            Overview
          </Text>

          <Text style={styles.subtitle}>
            Work & Financial Summary
          </Text>
        </View>

        {/* -----------------------------------
            CURRENCY SELECTOR
        ----------------------------------- */}

        <View style={styles.currencySection}>
          <Text style={styles.currencyLabel}>
            Display Currency
          </Text>

          <Pressable
            style={styles.currencyButton}
            onPress={() =>
              setCurrencyMenuOpen(!currencyMenuOpen)
            }
          >
            <Text style={styles.currencyButtonText}>
              {currency} — {
                CURRENCIES.find(
                  (item) => item.code === currency
                )?.name
              }
            </Text>

            <Text style={styles.currencyArrow}>
              {currencyMenuOpen ? '⌃' : '⌄'}
            </Text>
          </Pressable>

          {currencyMenuOpen && (
            <View style={styles.currencyDropdown}>
              {CURRENCIES.map((item) => (
                <Pressable
                  key={item.code}
                  style={styles.currencyOption}
                  onPress={() =>
                    selectCurrency(item.code)
                  }
                >
                  <Text style={styles.currencyOptionText}>
                    {item.symbol} {item.code} — {item.name}
                  </Text>

                  {currency === item.code && (
                    <Text style={styles.selectedCheck}>
                      ✓
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          )}

          <Text style={styles.currencyHint}>
            Preferred currency for new financial entries.
            Dashboard money totals are still displayed
            in USD and do not convert currencies yet.
          </Text>
        </View>

        {/* Error Message */}
        {error !== '' && (
          <Text style={styles.errorText}>
            {error}
          </Text>
        )}

        {/* -----------------------------------
            PERIOD SELECTOR
        ----------------------------------- */}

        <View style={styles.periodSelector}>
          <Pressable
            style={[
              styles.periodButton,
              period === 'month' &&
                styles.activePeriod,
            ]}
            onPress={() => setPeriod('month')}
          >
            <Text
              style={[
                styles.periodText,
                period === 'month' &&
                  styles.activePeriodText,
              ]}
            >
              This Month
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.periodButton,
              period === 'week' &&
                styles.activePeriod,
            ]}
            onPress={() => setPeriod('week')}
          >
            <Text
              style={[
                styles.periodText,
                period === 'week' &&
                  styles.activePeriodText,
              ]}
            >
              This Week
            </Text>
          </Pressable>
        </View>

        <Text style={styles.periodLabel}>
          {periodLabel}
        </Text>

        {/* -----------------------------------
            DASHBOARD CARDS
        ----------------------------------- */}

        <View style={styles.cardsGrid}>
          {/* Days Worked */}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>
              Days Worked
            </Text>

            <Text style={styles.cardValue}>
              {summary.daysWorked}
            </Text>

            <Text style={styles.cardHint}>
              Scheduled workdays
            </Text>
          </View>

          {/* Hours Worked */}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>
              Hours Worked
            </Text>

            <Text
              style={styles.cardValue}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatHours(summary.hoursWorked)}
            </Text>

            <Text style={styles.cardHint}>
              After unpaid breaks
            </Text>
          </View>

          {/* Income */}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>
              Total Income
            </Text>

            <Text
              style={[
                styles.moneyValue,
                styles.incomeText,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatMoney(summary.income)}
            </Text>

            <Text style={styles.cardHint}>
              Expected income
            </Text>
          </View>

          {/* Expenses */}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>
              Total Expenses
            </Text>

            <Text
              style={[
                styles.moneyValue,
                styles.expenseText,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatMoney(summary.expenses)}
            </Text>

            <Text style={styles.cardHint}>
              Scheduled bills
            </Text>
          </View>
        </View>

        {/* -----------------------------------
            MONEY REMAINING
        ----------------------------------- */}

        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>
            EXPECTED MONEY REMAINING
          </Text>

          <Text
            style={[
              styles.balanceValue,
              {
                color:
                  summary.remaining >= 0
                    ? '#16A34A'
                    : '#DC2626',
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatMoney(summary.remaining)}
          </Text>

          <Text style={styles.balanceDescription}>
            Income minus expenses
          </Text>

          {/* Progress Bar */}
          {summary.income > 0 ? (
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.expenseProgress,
                  {
                    width: `${expensePercentage}%`,
                  },
                ]}
              />

              <View
                style={[
                  styles.remainingProgress,
                  {
                    width: `${remainingPercentage}%`,
                  },
                ]}
              />
            </View>
          ) : (
            <View style={styles.emptyProgress}>
              <Text style={styles.emptyProgressText}>
                Add income to display the breakdown.
              </Text>
            </View>
          )}

          {/* Legend */}
          <View style={styles.progressLegend}>
            <View style={styles.legendItem}>
              <View style={styles.orangeDot} />

              <Text style={styles.legendText}>
                Expenses
              </Text>
            </View>

            <View style={styles.legendItem}>
              <View style={styles.greenDot} />

              <Text style={styles.legendText}>
                Remaining
              </Text>
            </View>
          </View>

          {summary.expenses > summary.income &&
            summary.income > 0 && (
              <Text style={styles.warningText}>
                Expenses exceed expected income
                for this period.
              </Text>
            )}
        </View>

        {/* Footer */}
        <Text style={styles.footerNote}>
          Work totals use saved shift times and breaks.
          Financial totals are estimates. Transactions
          in different currencies must not be treated
          as a reliable combined balance.
        </Text>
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
    padding: 24,
    gap: 15,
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

  // Currency Selector

  currencySection: {
    marginBottom: 20,
  },

  currencyLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },

  currencyButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  currencyButtonText: {
    fontSize: 14,
    color: '#1F2937',
    flexShrink: 1,
  },

  currencyArrow: {
    fontSize: 18,
    color: '#6B7280',
  },

  currencyDropdown: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    marginTop: 5,
    overflow: 'hidden',
  },

  currencyOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E5E7EB',
  },

  currencyOptionText: {
    fontSize: 14,
    color: '#374151',
    flexShrink: 1,
  },

  selectedCheck: {
    fontSize: 18,
    color: '#16A34A',
    fontWeight: 'bold',
  },

  currencyHint: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 8,
    lineHeight: 18,
  },

  // Period Selector

  periodSelector: {
    flexDirection: 'row',
    backgroundColor: '#E5E7EB',
    borderRadius: 10,
    padding: 4,
    marginBottom: 12,
  },

  periodButton: {
    flex: 1,
    padding: 12,
    alignItems: 'center',
    borderRadius: 8,
  },

  activePeriod: {
    backgroundColor: '#2563EB',
  },

  periodText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },

  activePeriodText: {
    color: '#FFFFFF',
  },

  periodLabel: {
    fontSize: 13,
    color: '#6B7280',
    marginBottom: 20,
    textAlign: 'center',
  },

  // Dashboard Cards

  cardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },

  card: {
    width: '48%',
    flexGrow: 1,
    padding: 15,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    minHeight: 145,
    justifyContent: 'space-between',
  },

  cardLabel: {
    fontSize: 13,
    color: '#6B7280',
    fontWeight: '500',
  },

  cardValue: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#1F2937',
    marginVertical: 12,
  },

  moneyValue: {
    fontSize: 24,
    fontWeight: 'bold',
    marginVertical: 12,
  },

  incomeText: {
    color: '#16A34A',
  },

  expenseText: {
    color: '#DC2626',
  },

  cardHint: {
    fontSize: 11,
    color: '#9CA3AF',
  },

  // Balance Card

  balanceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    marginTop: 20,
  },

  balanceLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },

  balanceValue: {
    fontSize: 32,
    fontWeight: 'bold',
    marginTop: 10,
  },

  balanceDescription: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 5,
    marginBottom: 20,
  },

  // Financial Progress

  progressTrack: {
    height: 12,
    backgroundColor: '#E5E7EB',
    borderRadius: 6,
    overflow: 'hidden',
    flexDirection: 'row',
  },

  expenseProgress: {
    height: '100%',
    backgroundColor: '#EA580C',
  },

  remainingProgress: {
    height: '100%',
    backgroundColor: '#16A34A',
  },

  emptyProgress: {
    padding: 12,
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
  },

  emptyProgressText: {
    color: '#6B7280',
    fontSize: 12,
    textAlign: 'center',
  },

  progressLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 15,
  },

  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  orangeDot: {
    width: 9,
    height: 9,
    backgroundColor: '#EA580C',
    borderRadius: 5,
  },

  greenDot: {
    width: 9,
    height: 9,
    backgroundColor: '#16A34A',
    borderRadius: 5,
  },

  legendText: {
    fontSize: 12,
    color: '#6B7280',
  },

  warningText: {
    color: '#DC2626',
    fontSize: 12,
    marginTop: 15,
  },

  footerNote: {
    color: '#9CA3AF',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 25,
  },

  helperText: {
    fontSize: 14,
    color: '#6B7280',
  },

  errorText: {
    fontSize: 13,
    color: '#DC2626',
    marginBottom: 15,
  },
});
