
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

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function parseDate(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function getPeriodDates(period: Period) {
  const today = new Date();

  if (period === 'month') {
    return {
      start: new Date(
        today.getFullYear(),
        today.getMonth(),
        1,
        12
      ),
      end: new Date(
        today.getFullYear(),
        today.getMonth() + 1,
        0,
        12
      ),
    };
  }

  // Week starts on Monday.
  const weekday = today.getDay();
  const daysSinceMonday =
    weekday === 0 ? 6 : weekday - 1;

  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - daysSinceMonday,
    12
  );

  return {
    start,
    end: addDays(start, 6),
  };
}

// -----------------------------------
// RECURRING EVENT CHECK
// -----------------------------------

function eventOccursOn(
  event: CalendarEvent,
  targetKey: string
) {
  if (targetKey < event.date) {
    return false;
  }

  if (event.recurring === 'none') {
    return event.date === targetKey;
  }

  const start = parseDate(event.date);
  const target = parseDate(targetKey);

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

function timeToMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function calculateShiftHours(
  startTime: string,
  endTime: string
) {
  const start = timeToMinutes(startTime);
  let end = timeToMinutes(endTime);

  // Allow overnight shifts.
  if (end <= start) {
    end += 24 * 60;
  }

  return (end - start) / 60;
}

// -----------------------------------
// DASHBOARD CALCULATIONS
// -----------------------------------

function calculateSummary(
  events: CalendarEvent[],
  startDate: Date,
  endDate: Date
): DashboardSummary {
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

  for (let i = 0; i < totalDays; i++) {
    const currentDate = addDays(startDate, i);
    const currentKey = dateKey(currentDate);

    const dayEvents = events.filter((event) =>
      eventOccursOn(event, currentKey)
    );

    for (const event of dayEvents) {
      if (event.category === 'work') {
        workedDates.add(currentKey);

        if (event.startTime && event.endTime) {
          totalHours += calculateShiftHours(
            event.startTime,
            event.endTime
          );
        }
      }

      if (
        event.category === 'income' &&
        event.amount !== undefined
      ) {
        totalIncome += event.amount;
      }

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
// FORMATTING
// -----------------------------------

function formatMoney(amount: number) {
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

function formatHours(hours: number) {
  return `${Number(hours.toFixed(2))} hrs`;
}

// -----------------------------------
// OVERVIEW SCREEN
// -----------------------------------

export default function OverviewScreen() {
  const [period, setPeriod] =
    useState<Period>('month');

  const [events, setEvents] =
    useState<CalendarEvent[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load fresh calendar data whenever
  // the user opens the Overview tab.
  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function refreshDashboard() {
        setLoading(true);
        setError('');

        try {
          const savedEvents = await loadEvents();

          if (active) {
            setEvents(savedEvents);
          }
        } catch (err) {
          console.error('Overview loading error:', err);

          if (active) {
            setError('Unable to load calendar events.');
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

  const { start, end } = getPeriodDates(period);

  const summary = useMemo(
    () => calculateSummary(events, start, end),
    [
      events,
      period,
      dateKey(start),
      dateKey(end),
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

  // Progress bar percentages
  const expensePercentage =
    summary.income > 0
      ? Math.min(
          100,
          (summary.expenses / summary.income) * 100
        )
      : 0;

  const remainingPercentage =
    summary.income > 0
      ? Math.max(0, 100 - expensePercentage)
      : 0;

  // -----------------------------------
  // LOADING AND ERROR SCREENS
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

  if (error !== '') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>
            {error}
          </Text>
          <Text style={styles.helperText}>
            Switch tabs and return to retry.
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
        {/* Page header */}
        <View style={styles.header}>
          <Text style={styles.title}>
            Overview
          </Text>

          <Text style={styles.subtitle}>
            Work & Financial Summary
          </Text>
        </View>

        {/* Month / Week selector */}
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

        {/* Four dashboard cards */}
        <View style={styles.cardsGrid}>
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

          <View style={styles.card}>
            <Text style={styles.cardLabel}>
              Hours Worked
            </Text>

            <Text style={styles.cardValue}>
              {formatHours(summary.hoursWorked)}
            </Text>

            <Text style={styles.cardHint}>
              Scheduled hours
            </Text>
          </View>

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

        {/* Money remaining */}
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
          >
            {formatMoney(summary.remaining)}
          </Text>

          <Text style={styles.balanceDescription}>
            Income minus expenses
          </Text>

          {/* Financial progress bar */}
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

        <Text style={styles.footerNote}>
          This overview uses scheduled shifts
          and expected payments saved in your
          calendar. Actual amounts may differ.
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
    fontSize: 15,
    color: '#DC2626',
    textAlign: 'center',
  },
});
