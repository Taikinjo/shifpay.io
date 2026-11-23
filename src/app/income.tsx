
import { useCallback, useMemo, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  loadEvents,
  saveEvents,
  type CalendarEvent,
  type Recurrence,
} from '@/storage/events';

import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  formatCurrency,
  loadCurrency,
  type CurrencyCode,
} from '@/storage/currency';

// -----------------------------------
// TYPES
// -----------------------------------

type FinancialEvent = {
  id: string;
  date: string;
  title: string;
  category: 'income' | 'bill';
  amount: number;
  currency: CurrencyCode;
  recurring: Recurrence;
};

type FinancialSummary = {
  income: number;
  expenses: number;
  remaining: number;
  excludedCount: number;
};

type EditorForm = {
  id: string;
  title: string;
  amount: string;
  currency: CurrencyCode;
  date: string;
  recurring: Recurrence;
};

const RECURRENCE_OPTIONS: {
  value: Recurrence;
  label: string;
}[] = [
  { value: 'none', label: 'One time' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Monthly' },
];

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

function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return false;
  }

  const [year, month, day] =
    key.split('-').map(Number);

  const date = new Date(
    year,
    month - 1,
    day,
    12
  );

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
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
// BUILD MONTHLY FINANCIAL EVENTS
// -----------------------------------

function getMonthlyFinancialEvents(
  events: CalendarEvent[],
  displayedMonth: Date
): FinancialEvent[] {
  const year = displayedMonth.getFullYear();
  const month = displayedMonth.getMonth();

  const daysInMonth = new Date(
    year,
    month + 1,
    0
  ).getDate();

  const results: FinancialEvent[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const currentKey = dateKey(
      new Date(year, month, day, 12)
    );

    for (const event of events) {
      if (
        event.category !== 'income' &&
        event.category !== 'bill'
      ) {
        continue;
      }

      if (
        typeof event.amount !== 'number' ||
        !Number.isFinite(event.amount)
      ) {
        continue;
      }

      if (!eventOccursOn(event, currentKey)) {
        continue;
      }

      results.push({
        id: event.id,
        date: currentKey,
        title: event.title,
        category: event.category,
        amount: event.amount,
        currency: event.currency ?? DEFAULT_CURRENCY,
        recurring: event.recurring,
      });
    }
  }

  return results.sort((a, b) => {
    const dateComparison =
      a.date.localeCompare(b.date);

    if (dateComparison !== 0) {
      return dateComparison;
    }

    return a.title.localeCompare(b.title);
  });
}

// -----------------------------------
// FINANCIAL SUMMARY
// -----------------------------------

function calculateFinancialSummary(
  events: FinancialEvent[],
  currency: CurrencyCode
): FinancialSummary {
  let income = 0;
  let expenses = 0;
  let excludedCount = 0;

  for (const event of events) {
    if (event.currency !== currency) {
      excludedCount++;
      continue;
    }

    if (event.category === 'income') {
      income += event.amount;
    } else {
      expenses += event.amount;
    }
  }

  return {
    income,
    expenses,
    remaining: income - expenses,
    excludedCount,
  };
}

// -----------------------------------
// EDITOR VALIDATION
// -----------------------------------

function parseValidAmount(
  value: string,
  currency: CurrencyCode
): number | null {
  const trimmed = value.trim();

  const wholeNumberCurrency =
    currency === 'JPY' || currency === 'KRW';

  const pattern = wholeNumberCurrency
    ? /^\d+$/
    : /^\d+(\.\d{1,2})?$/;

  if (!pattern.test(trimmed)) {
    return null;
  }

  const amount = Number(trimmed);

  if (
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return null;
  }

  return amount;
}

// -----------------------------------
// FINANCES SCREEN
// -----------------------------------

export default function FinancesScreen() {
  const [displayedMonth, setDisplayedMonth] =
    useState(() => new Date());

  const [events, setEvents] =
    useState<CalendarEvent[]>([]);

  const [currency, setCurrency] =
    useState<CurrencyCode>(
      DEFAULT_CURRENCY
    );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Editor state
  const [editorVisible, setEditorVisible] =
    useState(false);

  const [editorForm, setEditorForm] =
    useState<EditorForm | null>(null);

  const [editorError, setEditorError] =
    useState('');

  const [saving, setSaving] =
    useState(false);

  // -----------------------------------
  // LOAD SAVED DATA
  // -----------------------------------

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function refreshFinances() {
        setLoading(true);
        setError('');

        try {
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
            'Failed to load Finances:',
            err
          );

          if (active) {
            setError(
              'Unable to load financial events.'
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      refreshFinances();

      return () => {
        active = false;
      };
    }, [])
  );

  // -----------------------------------
  // MONTH NAVIGATION
  // -----------------------------------

  function changeMonth(direction: number) {
    setDisplayedMonth((previous) =>
      new Date(
        previous.getFullYear(),
        previous.getMonth() + direction,
        1,
        12
      )
    );
  }

  function goToCurrentMonth() {
    setDisplayedMonth(new Date());
  }

  // -----------------------------------
  // MONTHLY DATA
  // -----------------------------------

  const year = displayedMonth.getFullYear();
  const month = displayedMonth.getMonth();

  const monthLabel =
    displayedMonth.toLocaleDateString(
      'en-US',
      {
        month: 'long',
        year: 'numeric',
      }
    );

  const monthlyEvents = useMemo(
    () =>
      getMonthlyFinancialEvents(
        events,
        displayedMonth
      ),
    [events, year, month]
  );

  const summary = useMemo(
    () =>
      calculateFinancialSummary(
        monthlyEvents,
        currency
      ),
    [monthlyEvents, currency]
  );

  // -----------------------------------
  // OPEN EDITOR
  // -----------------------------------

  function openEditor(event: FinancialEvent) {
    // Find the original saved event, not a
    // calculated occurrence of a recurring bill.
    const original = events.find(
      (item) => item.id === event.id
    );

    if (!original) {
      setError(
        'This event could not be found.'
      );
      return;
    }

    setEditorForm({
      id: original.id,
      title: original.title,
      amount: String(original.amount ?? ''),
      currency:
        original.currency ?? DEFAULT_CURRENCY,
      date: original.date,
      recurring: original.recurring,
    });

    setEditorError('');
    setEditorVisible(true);
  }

  // -----------------------------------
  // CHANGE EDITOR FIELDS
  // -----------------------------------

  function updateEditor(
    changes: Partial<EditorForm>
  ) {
    setEditorForm((previous) => {
      if (!previous) {
        return previous;
      }

      return {
        ...previous,
        ...changes,
      };
    });

    setEditorError('');
  }

  function closeEditor() {
    if (saving) {
      return;
    }

    setEditorVisible(false);
    setEditorForm(null);
    setEditorError('');
  }

  // -----------------------------------
  // SAVE EDITED EVENT
  // -----------------------------------

  async function saveEditedEvent() {
    if (!editorForm || saving) {
      return;
    }

    const title = editorForm.title.trim();

    if (title.length === 0) {
      setEditorError(
        'Please enter an event name.'
      );
      return;
    }

    const amount = parseValidAmount(
      editorForm.amount,
      editorForm.currency
    );

    if (amount === null) {
      setEditorError(
        editorForm.currency === 'JPY' ||
          editorForm.currency === 'KRW'
          ? 'Enter a positive whole-number amount.'
          : 'Enter a positive amount with up to two decimals.'
      );

      return;
    }

    if (!isValidDateKey(editorForm.date)) {
      setEditorError(
        'Use a valid date in YYYY-MM-DD format.'
      );
      return;
    }

    const original = events.find(
      (event) => event.id === editorForm.id
    );

    if (
      !original ||
      (original.category !== 'income' &&
        original.category !== 'bill')
    ) {
      setEditorError(
        'The original event could not be found.'
      );
      return;
    }

    // Preserve every other event and every
    // field that this form does not edit.
    const updatedEvents = events.map((event) => {
      if (event.id !== editorForm.id) {
        return event;
      }

      return {
        ...event,
        title,
        amount,
        currency: editorForm.currency,
        date: editorForm.date,
        recurring: editorForm.recurring,
      };
    });

    setSaving(true);
    setEditorError('');

    try {
      // Save first. Update the UI only if storage
      // confirms the operation succeeded.
      await saveEvents(updatedEvents);

      setEvents(updatedEvents);

      setEditorVisible(false);
      setEditorForm(null);
      setError('');
    } catch (err) {
      console.error(
        'Failed to save financial event:',
        err
      );

      setEditorError(
        'Could not save changes. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  // -----------------------------------
  // LOADING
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
            Loading finances...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // -----------------------------------
  // MAIN SCREEN
  // -----------------------------------

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <Text style={styles.title}>
            Finances
          </Text>

          <Text style={styles.subtitle}>
            Paydays, Bills & Expenses
          </Text>
        </View>

        {error !== '' && (
          <Text style={styles.errorText}>
            {error}
          </Text>
        )}

        {/* MONTH SELECTOR */}
        <View style={styles.monthSelector}>
          <Pressable
            style={styles.arrowButton}
            onPress={() => changeMonth(-1)}
          >
            <Text style={styles.arrowText}>
              ‹
            </Text>
          </Pressable>

          <View style={styles.monthCenter}>
            <Text style={styles.monthTitle}>
              {monthLabel}
            </Text>

            <Pressable onPress={goToCurrentMonth}>
              <Text style={styles.todayLink}>
                Current Month
              </Text>
            </Pressable>
          </View>

          <Pressable
            style={styles.arrowButton}
            onPress={() => changeMonth(1)}
          >
            <Text style={styles.arrowText}>
              ›
            </Text>
          </Pressable>
        </View>

        {/* CURRENCY INFO */}
        <View style={styles.currencyBanner}>
          <Text style={styles.currencyBannerText}>
            Summary Currency: {currency}
          </Text>

          <Text style={styles.currencyBannerHint}>
            Change the preferred currency in Settings.
          </Text>
        </View>

        {/* SUMMARY CARDS */}
        <View style={styles.cardsRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.cardLabel}>
              Total Income
            </Text>

            <Text
              style={[
                styles.cardValue,
                styles.incomeText,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatCurrency(
                summary.income,
                currency
              )}
            </Text>

            <Text style={styles.cardHint}>
              Expected income
            </Text>
          </View>

          <View style={styles.summaryCard}>
            <Text style={styles.cardLabel}>
              Total Expenses
            </Text>

            <Text
              style={[
                styles.cardValue,
                styles.expenseText,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatCurrency(
                summary.expenses,
                currency
              )}
            </Text>

            <Text style={styles.cardHint}>
              Scheduled bills
            </Text>
          </View>
        </View>

        {/* REMAINING BALANCE */}
        <View style={styles.remainingCard}>
          <Text style={styles.remainingLabel}>
            EXPECTED MONEY REMAINING
          </Text>

          <Text
            style={[
              styles.remainingValue,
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
            {formatCurrency(
              summary.remaining,
              currency
            )}
          </Text>

          <Text style={styles.remainingHint}>
            Income minus expenses in {currency}
          </Text>
        </View>

        {/* OTHER CURRENCIES */}
        {summary.excludedCount > 0 && (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>
              Other currencies detected
            </Text>

            <Text style={styles.noticeText}>
              {summary.excludedCount}{' '}
              event
              {summary.excludedCount === 1
                ? ''
                : 's'}{' '}
              in other currencies are excluded
              from these totals, but remain
              visible below.
            </Text>
          </View>
        )}

        {/* FINANCIAL EVENTS */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Financial Events
          </Text>

          <Text style={styles.eventCount}>
            {monthlyEvents.length} events
          </Text>
        </View>

        {monthlyEvents.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              No financial events
            </Text>

            <Text style={styles.emptyText}>
              Add an Income or Bill event in Calendar.
              It will appear here automatically
              for the selected month.
            </Text>
          </View>
        ) : (
          monthlyEvents.map((event) => {
            const occurrenceDate =
              parseDate(event.date);

            const monthShort =
              occurrenceDate.toLocaleDateString(
                'en-US',
                { month: 'short' }
              );

            const isIncome =
              event.category === 'income';

            return (
              <Pressable
                key={`${event.id}-${event.date}`}
                style={styles.eventCard}
                onPress={() => openEditor(event)}
              >
                {/* DATE */}
                <View style={styles.dateBox}>
                  <Text style={styles.dateMonth}>
                    {monthShort.toUpperCase()}
                  </Text>

                  <Text style={styles.dateDay}>
                    {occurrenceDate.getDate()}
                  </Text>
                </View>

                {/* DETAILS */}
                <View style={styles.eventInfo}>
                  <Text style={styles.eventTitle}>
                    {event.title}
                  </Text>

                  <Text style={styles.eventCategory}>
                    {isIncome
                      ? 'Income'
                      : 'Bill / Expense'}
                  </Text>

                  {event.recurring !== 'none' && (
                    <Text style={styles.recurrenceText}>
                      {
                        RECURRENCE_OPTIONS.find(
                          (option) =>
                            option.value === event.recurring
                        )?.label
                      }
                    </Text>
                  )}
                </View>

                {/* AMOUNT */}
                <View style={styles.amountSection}>
                  <Text
                    style={[
                      styles.eventAmount,
                      isIncome
                        ? styles.incomeText
                        : styles.expenseText,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {isIncome ? '+' : '−'}
                    {formatCurrency(
                      event.amount,
                      event.currency
                    )}
                  </Text>

                  <Text style={styles.amountCurrency}>
                    {event.currency}
                  </Text>

                  <Text style={styles.editHint}>
                    Tap to edit
                  </Text>
                </View>
              </Pressable>
            );
          })
        )}

        <Text style={styles.footerText}>
          Edits are saved to Calendar.
          Recurring edits change the full series.
        </Text>
      </ScrollView>

      {/* -----------------------------------
          EDITOR MODAL
      ----------------------------------- */}

      <Modal
        visible={editorVisible}
        transparent
        animationType="slide"
        onRequestClose={closeEditor}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={
            Platform.OS === 'ios'
              ? 'padding'
              : undefined
          }
        >
          <View style={styles.modalContainer}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  Edit Financial Event
                </Text>

                <Pressable
                  disabled={saving}
                  onPress={closeEditor}
                >
                  <Text style={styles.closeText}>
                    ✕
                  </Text>
                </Pressable>
              </View>

              {editorForm !== null && (
                <>
                  {/* NAME */}
                  <Text style={styles.fieldLabel}>
                    Event Name
                  </Text>

                  <TextInput
                    style={styles.input}
                    value={editorForm.title}
                    onChangeText={(title) =>
                      updateEditor({ title })
                    }
                    placeholder="Event name"
                    editable={!saving}
                  />

                  {/* AMOUNT */}
                  <Text style={styles.fieldLabel}>
                    Amount ({editorForm.currency})
                  </Text>

                  <TextInput
                    style={styles.input}
                    value={editorForm.amount}
                    onChangeText={(amount) =>
                      updateEditor({ amount })
                    }
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    editable={!saving}
                  />

                  {/* CURRENCY */}
                  <Text style={styles.fieldLabel}>
                    Currency
                  </Text>

                  <View style={styles.choiceGrid}>
                    {CURRENCIES.map((item) => {
                      const active =
                        editorForm.currency === item.code;

                      return (
                        <Pressable
                          key={item.code}
                          disabled={saving}
                          style={[
                            styles.choiceButton,
                            active &&
                              styles.activeChoice,
                          ]}
                          onPress={() =>
                            updateEditor({
                              currency: item.code,
                            })
                          }
                        >
                          <Text
                            style={[
                              styles.choiceText,
                              active &&
                                styles.activeChoiceText,
                            ]}
                          >
                            {item.code}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* DATE */}
                  <Text style={styles.fieldLabel}>
                    {editorForm.recurring === 'none'
                      ? 'Event Date'
                      : 'Series Start Date'}
                  </Text>

                  <TextInput
                    style={styles.input}
                    value={editorForm.date}
                    onChangeText={(date) =>
                      updateEditor({ date })
                    }
                    placeholder="YYYY-MM-DD"
                    autoCapitalize="none"
                    keyboardType="numbers-and-punctuation"
                    editable={!saving}
                  />

                  <Text style={styles.fieldHint}>
                    Enter the date as YYYY-MM-DD.
                    Example: 2026-11-23.
                  </Text>

                  {/* RECURRENCE */}
                  <Text style={styles.fieldLabel}>
                    Repeat
                  </Text>

                  <View style={styles.recurrenceGrid}>
                    {RECURRENCE_OPTIONS.map(
                      (option) => {
                        const active =
                          editorForm.recurring ===
                          option.value;

                        return (
                          <Pressable
                            key={option.value}
                            disabled={saving}
                            style={[
                              styles.recurrenceButton,
                              active &&
                                styles.activeChoice,
                            ]}
                            onPress={() =>
                              updateEditor({
                                recurring: option.value,
                              })
                            }
                          >
                            <Text
                              style={[
                                styles.recurrenceButtonText,
                                active &&
                                  styles.activeChoiceText,
                              ]}
                            >
                              {option.label}
                            </Text>
                          </Pressable>
                        );
                      }
                    )}
                  </View>

                  {/* RECURRING WARNING */}
                  {editorForm.recurring !== 'none' && (
                    <View style={styles.warningBox}>
                      <Text style={styles.warningText}>
                        This is a recurring event.
                        Saving changes will update
                        the entire series, including
                        its future occurrences.
                      </Text>
                    </View>
                  )}

                  {/* ERROR */}
                  {editorError !== '' && (
                    <Text style={styles.errorText}>
                      {editorError}
                    </Text>
                  )}

                  {/* BUTTONS */}
                  <View style={styles.actionRow}>
                    <Pressable
                      style={styles.cancelButton}
                      disabled={saving}
                      onPress={closeEditor}
                    >
                      <Text style={styles.cancelText}>
                        Cancel
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.saveButton,
                        saving &&
                          styles.disabledButton,
                      ]}
                      disabled={saving}
                      onPress={saveEditedEvent}
                    >
                      <Text style={styles.saveText}>
                        {saving
                          ? 'Saving...'
                          : 'Save Changes'}
                      </Text>
                    </Pressable>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },

  helperText: {
    fontSize: 14,
    color: '#6B7280',
  },

  header: {
    marginBottom: 20,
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

  errorText: {
    fontSize: 13,
    color: '#DC2626',
    marginTop: 12,
    marginBottom: 12,
  },

  monthSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },

  arrowButton: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
  },

  arrowText: {
    fontSize: 30,
    color: '#1F2937',
  },

  monthCenter: {
    alignItems: 'center',
    gap: 5,
  },

  monthTitle: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  todayLink: {
    fontSize: 12,
    color: '#2563EB',
    fontWeight: '600',
  },

  currencyBanner: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    padding: 13,
    marginBottom: 16,
  },

  currencyBannerText: {
    fontSize: 13,
    color: '#1D4ED8',
    fontWeight: '600',
  },

  currencyBannerHint: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 4,
  },

  cardsRow: {
    flexDirection: 'row',
    gap: 12,
  },

  summaryCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    padding: 14,
    minHeight: 132,
    justifyContent: 'space-between',
  },

  cardLabel: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '500',
  },

  cardValue: {
    fontSize: 23,
    fontWeight: 'bold',
    marginVertical: 12,
  },

  cardHint: {
    fontSize: 11,
    color: '#9CA3AF',
  },

  incomeText: {
    color: '#16A34A',
  },

  expenseText: {
    color: '#DC2626',
  },

  remainingCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    padding: 20,
    marginTop: 14,
  },

  remainingLabel: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '700',
  },

  remainingValue: {
    fontSize: 30,
    fontWeight: 'bold',
    marginTop: 10,
  },

  remainingHint: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 6,
  },

  noticeCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    padding: 15,
    marginTop: 15,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },

  noticeTitle: {
    fontSize: 13,
    color: '#92400E',
    fontWeight: '700',
    marginBottom: 5,
  },

  noticeText: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 18,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 28,
    marginBottom: 15,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  eventCount: {
    fontSize: 12,
    color: '#6B7280',
  },

  eventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },

  dateBox: {
    width: 52,
    minHeight: 58,
    backgroundColor: '#F3F4F6',
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },

  dateMonth: {
    fontSize: 10,
    color: '#6B7280',
    fontWeight: '600',
  },

  dateDay: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  eventInfo: {
    flex: 1,
    minWidth: 0,
  },

  eventTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },

  eventCategory: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 4,
  },

  recurrenceText: {
    fontSize: 11,
    color: '#2563EB',
    marginTop: 4,
  },

  amountSection: {
    alignItems: 'flex-end',
    maxWidth: '38%',
    gap: 4,
  },

  eventAmount: {
    fontSize: 14,
    fontWeight: '700',
  },

  amountCurrency: {
    fontSize: 11,
    color: '#9CA3AF',
  },

  editHint: {
    fontSize: 10,
    color: '#2563EB',
    marginTop: 2,
  },

  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },

  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
  },

  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    color: '#6B7280',
    lineHeight: 20,
  },

  footerText: {
    fontSize: 12,
    textAlign: 'center',
    color: '#9CA3AF',
    lineHeight: 19,
    marginTop: 22,
  },

  // -----------------------------------
  // MODAL STYLES
  // -----------------------------------

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },

  modalContainer: {
    backgroundColor: '#FFFFFF',
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },

  modalContent: {
    padding: 20,
    paddingBottom: 40,
  },

  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
  },

  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  closeText: {
    fontSize: 24,
    color: '#6B7280',
    padding: 5,
  },

  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginTop: 15,
    marginBottom: 8,
  },

  fieldHint: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 7,
    lineHeight: 18,
  },

  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 9,
    padding: 13,
    fontSize: 15,
    color: '#1F2937',
  },

  choiceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  choiceButton: {
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minWidth: 68,
    alignItems: 'center',
  },

  activeChoice: {
    backgroundColor: '#2563EB',
  },

  choiceText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },

  activeChoiceText: {
    color: '#FFFFFF',
  },

  recurrenceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  recurrenceButton: {
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },

  recurrenceButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },

  warningBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 14,
    marginTop: 20,
  },

  warningText: {
    fontSize: 12,
    lineHeight: 19,
    color: '#92400E',
  },

  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 25,
  },

  cancelButton: {
    flex: 1,
    backgroundColor: '#E5E7EB',
    borderRadius: 10,
    padding: 15,
    alignItems: 'center',
  },

  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#374151',
  },

  saveButton: {
    flex: 1,
    backgroundColor: '#2563EB',
    borderRadius: 10,
    padding: 15,
    alignItems: 'center',
  },

  disabledButton: {
    opacity: 0.6,
  },

  saveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
