

import { useCallback, useMemo, useState } from 'react';

import {

  ActivityIndicator,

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

import { useAppPreferences, type AppColors } from '@/storage/app-preferences';
import { useFocusEffect } from 'expo-router';

import { SafeAreaView } from 'react-native-safe-area-context';

import {

  loadEvents,


  type CalendarEvent,

  type Recurrence,

} from '@/storage/events';
import { saveEventsAndReminders } from '@/notifications/reminder-scheduler';

import {

  CURRENCIES,

  DEFAULT_CURRENCY,

  formatCurrency,
  normalizeAmountInput,

  loadCurrency,

  type CurrencyCode,

} from '@/storage/currency';

import {

  editEntireSeries,

  editSingleOccurrence,

  getOccurrencesForMonth,

  isValidEventDate,

  parseEventDate,

  type CalendarOccurrence,

  type FinancialEventChanges,

} from '@/storage/recurring-events';

// -----------------------------------

// TYPES

// -----------------------------------

type FinancialOccurrence = CalendarOccurrence & {

  category: 'income' | 'bill';

  amount: number;

};

type EditMode = 'single' | 'series';

type EditorSelection = {

  sourceId: string;

  occurrenceDate: string;

  seriesId: string | null;

  originalOccurrenceDate: string;

};

type EditorForm = {

  title: string;

  amount: string;

  currency: CurrencyCode;

  date: string;

  recurring: Recurrence;

};

type Summary = {

  income: number;

  expenses: number;

  excludedCount: number;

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

// HELPERS

// -----------------------------------

function isFinancialOccurrence(

  event: CalendarOccurrence

): event is FinancialOccurrence {

  return (

    (event.category === 'income' ||

      event.category === 'bill') &&

    typeof event.amount === 'number' &&

    Number.isFinite(event.amount)

  );

}

function formatDate(key: string, locale = 'en-US'): string {

  return parseEventDate(key).toLocaleDateString(

    locale,

    {

      month: 'short',

      day: 'numeric',

      year: 'numeric',

    }

  );

}

function getRecurrenceLabel(

  recurring: Recurrence,
  ja = false

): string {

  if (ja) {
    return ({ none: '一度だけ', weekly: '毎週', biweekly: '2週間ごと', monthly: '毎月' } as const)[recurring];
  }
  return (

    RECURRENCE_OPTIONS.find(

      (option) => option.value === recurring

    )?.label ?? 'One time'

  );

}

function parseAmount(

  value: string,

  currency: CurrencyCode

): number | null {

  const trimmed = normalizeAmountInput(value);

  const pattern =

    currency === 'JPY' || currency === 'KRW'
      ? /^\d+$/
      : /^\d+(\.\d{1,2})?$/;

  if (!pattern.test(trimmed)) {

    return null;

  }

  const result = Number(trimmed);

  return Number.isFinite(result) && result > 0

    ? result

    : null;

}

function getSummary(

  items: FinancialOccurrence[],

  currency: CurrencyCode

): Summary {

  let income = 0;

  let expenses = 0;

  let excludedCount = 0;

  for (const event of items) {

    const eventCurrency =

      event.currency ?? DEFAULT_CURRENCY;

    if (eventCurrency !== currency) {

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

    excludedCount,

  };

}

// -----------------------------------

// MAIN SCREEN

// -----------------------------------

export default function FinancesScreen() {
  const { colors, language } = useAppPreferences();
  const ja = language === 'ja';
  const locale = ja ? 'ja-JP' : 'en-US';
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [displayedMonth, setDisplayedMonth] =

    useState(() => new Date());

  const [events, setEvents] =

    useState<CalendarEvent[]>([]);

  const [currency, setCurrency] =

    useState<CurrencyCode>(DEFAULT_CURRENCY);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');

  // Editing

  const [editorVisible, setEditorVisible] =

    useState(false);

  const [selection, setSelection] =

    useState<EditorSelection | null>(null);

  const [editMode, setEditMode] =

    useState<EditMode>('single');

  const [editorForm, setEditorForm] =

    useState<EditorForm | null>(null);

  const [editorError, setEditorError] =

    useState('');

  const [saving, setSaving] = useState(false);

  // -----------------------------------

  // LOAD SAVED DATA ON TAB FOCUS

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

            'Unable to load Finances:',

            err

          );

          if (active) {

            setError(

              ja ? '収支の予定を読み込めませんでした。' : 'Unable to load financial events.'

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

  const year = displayedMonth.getFullYear();

  const month = displayedMonth.getMonth();

  const monthLabel =

    displayedMonth.toLocaleDateString(locale, {

      month: 'long',

      year: 'numeric',

    });

  // -----------------------------------

  // MONTHLY OCCURRENCES

  // -----------------------------------

  const monthlyEvents = useMemo(

    () =>

      getOccurrencesForMonth(

        events,

        displayedMonth

      ).filter(isFinancialOccurrence),

    [events, year, month]

  );

  const summary = useMemo(

    () => getSummary(monthlyEvents, currency),

    [monthlyEvents, currency]

  );

  const remaining =

    summary.income - summary.expenses;

  // -----------------------------------

  // EDITOR HELPERS

  // -----------------------------------

  function createForm(

    event: CalendarEvent,

    date: string

  ): EditorForm {

    return {

      title: event.title,

      amount: String(event.amount ?? ''),

      currency:

        event.currency ?? DEFAULT_CURRENCY,

      date,

      recurring: event.recurring,

    };

  }

  function openEditor(

    occurrence: FinancialOccurrence

  ) {

    const savedEvent = events.find(

      (event) => event.id === occurrence.sourceId

    );

    if (!savedEvent) {

      setError(ja ? '保存された予定が見つかりません。' : 'The saved event was not found.');

      return;

    }

    // An override points back to its parent series.

    const parentSeries = savedEvent.seriesId

      ? events.find(

          (event) =>

            event.id === savedEvent.seriesId

        )

      : undefined;

    const recurringSource =

      parentSeries ??

      (savedEvent.recurring !== 'none'

        ? savedEvent

        : undefined);

    const seriesId =

      recurringSource?.id ?? null;

    const originalOccurrenceDate =

      savedEvent.originalOccurrenceDate ??

      occurrence.occurrenceDate;

    setSelection({

      sourceId: savedEvent.id,

      occurrenceDate: occurrence.occurrenceDate,

      seriesId,

      originalOccurrenceDate,

    });

    setEditMode('single');

    // For a single occurrence, start with

    // the actual displayed event and date.

    setEditorForm(

      createForm(

        savedEvent,

        occurrence.occurrenceDate

      )

    );

    setEditorError('');

    setEditorVisible(true);

  }

  function changeEditMode(mode: EditMode) {

    if (!selection || saving) {

      return;

    }

    setEditMode(mode);

    setEditorError('');

    if (

      mode === 'series' &&

      selection.seriesId

    ) {

      const parent = events.find(

        (event) =>

          event.id === selection.seriesId

      );

      if (parent) {

        // Series editing uses the original

        // base schedule and amount.

        setEditorForm(

          createForm(parent, parent.date)

        );

      }

    } else {

      const source = events.find(

        (event) =>

          event.id === selection.sourceId

      );

      if (source) {

        setEditorForm(

          createForm(

            source,

            selection.occurrenceDate

          )

        );

      }

    }

  }

  function updateEditor(

    changes: Partial<EditorForm>

  ) {

    setEditorForm((previous) =>

      previous

        ? { ...previous, ...changes }

        : previous

    );

    setEditorError('');

  }

  function closeEditor() {

    if (saving) {

      return;

    }

    setEditorVisible(false);

    setEditorForm(null);

    setSelection(null);

    setEditorError('');

  }

  // -----------------------------------

  // SAVE FINANCIAL EDIT

  // -----------------------------------

  async function saveEditedEvent() {

    if (

      !editorForm ||

      !selection ||

      saving

    ) {

      return;

    }

    const title = editorForm.title.trim();

    if (!title) {

      setEditorError(

        ja ? '予定名を入力してください。' : 'Please enter an event name.'

      );

      return;

    }

    const amount = parseAmount(

      editorForm.amount,

      editorForm.currency

    );

    if (amount === null) {

      setEditorError(

        editorForm.currency === 'JPY' ||

        editorForm.currency === 'KRW'

          ? ja ? '0より大きい整数を入力してください。' : 'Enter a positive whole-number amount.'

          : ja ? '0より大きい金額を小数第2位までで入力してください。' : 'Enter a positive amount with up to two decimals.'

      );

      return;

    }

    if (!isValidEventDate(editorForm.date)) {

      setEditorError(

        ja ? 'YYYY-MM-DD形式で正しい日付を入力してください。' : 'Enter a valid date as YYYY-MM-DD.'

      );

      return;

    }

    const changes: FinancialEventChanges = {

      title,

      amount,

      currency: editorForm.currency,

      date: editorForm.date,

    };

    setSaving(true);

    setEditorError('');

    try {

      // Read the current saved version before

      // modifying the specific event.

      const latestEvents = await loadEvents();

      let updatedEvents: CalendarEvent[];

      if (

        selection.seriesId &&

        editMode === 'series'

      ) {

        // Edit the base recurring event.

        updatedEvents = editEntireSeries(

          latestEvents,

          selection.seriesId,

          changes,

          editorForm.recurring

        );

      } else if (selection.seriesId) {

        // Edit one occurrence. The shared helper

        // excludes its old date and creates or

        // updates one matching override.

        updatedEvents = editSingleOccurrence(

          latestEvents,

          selection.seriesId,

          selection.originalOccurrenceDate,

          changes

        );

      } else {

        // Normal one-time financial event.

        updatedEvents = latestEvents.map(

          (event) => {

            if (

              event.id !== selection.sourceId

            ) {

              return event;

            }

            return {

              ...event,

              ...changes,

              recurring: editorForm.recurring,

            };

          }

        );

      }

      await saveEventsAndReminders(updatedEvents, language);

      setEvents(updatedEvents);

      setEditorVisible(false);

      setSelection(null);

      setEditorForm(null);

      setError('');

    } catch (err) {

      console.error(

        'Unable to save financial changes:',

        err

      );

      setEditorError(

        ja ? '保存できませんでした。もう一度お試しください。' : 'Could not save the changes. Try again.'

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

            {ja ? '収支情報を読み込み中...' : 'Loading finances...'}

          </Text>

        </View>

      </SafeAreaView>

    );

  }

  // -----------------------------------

  // MAIN PAGE

  // -----------------------------------

  return (

    <SafeAreaView style={styles.container}>

      <ScrollView

        contentContainerStyle={styles.content}

      >

        <View style={styles.header}>

          <Text style={styles.title}>

            {ja ? '収支管理' : 'Finances'}

          </Text>

          <Text style={styles.subtitle}>

            {ja ? '給料・請求・支出' : 'Paydays, Bills & Expenses'}

          </Text>

        </View>

        {error !== '' && (

          <Text style={styles.errorText}>

            {error}

          </Text>

        )}

        {/* MONTH NAVIGATION */}

        <View style={styles.monthSelector}>

          <Pressable

            style={styles.arrowButton}

            onPress={() => changeMonth(-1)}

          >

            <Text style={styles.arrowText}>‹</Text>

          </Pressable>

          <View style={styles.monthCenter}>

            <Text style={styles.monthTitle}>

              {monthLabel}

            </Text>

            <Pressable onPress={goToCurrentMonth}>

              <Text style={styles.todayLink}>

                {ja ? '今月に戻る' : 'Current Month'}

              </Text>

            </Pressable>

          </View>

          <Pressable

            style={styles.arrowButton}

            onPress={() => changeMonth(1)}

          >

            <Text style={styles.arrowText}>›</Text>

          </Pressable>

        </View>

        {/* CURRENCY */}

        <View style={styles.currencyBanner}>

          <Text style={styles.currencyBannerText}>

            {ja ? `集計通貨: ${currency}` : `Summary Currency: ${currency}`}

          </Text>

          <Text style={styles.currencyBannerHint}>

            {ja ? '設定で使用する通貨を変更できます。' : 'Change your preferred currency in Settings.'}

          </Text>

        </View>

        {/* SUMMARY */}

        <View style={styles.cardsRow}>

          <View style={styles.summaryCard}>

            <Text style={styles.cardLabel}>

              {ja ? '収入合計' : 'Total Income'}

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

              {ja ? '収入予定' : 'Expected income'}

            </Text>

          </View>

          <View style={styles.summaryCard}>

            <Text style={styles.cardLabel}>

              {ja ? '支出合計' : 'Total Expenses'}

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

              {ja ? '支払い予定' : 'Scheduled bills'}

            </Text>

          </View>

        </View>

        {/* REMAINING */}

        <View style={styles.remainingCard}>

          <Text style={styles.remainingLabel}>

            {ja ? '残高予測' : 'EXPECTED MONEY REMAINING'}

          </Text>

          <Text

            style={[

              styles.remainingValue,

              {

                color:

                  remaining >= 0

                    ? '#16A34A'

                    : '#DC2626',

              },

            ]}

            numberOfLines={1}

            adjustsFontSizeToFit

          >

            {formatCurrency(

              remaining,

              currency

            )}

          </Text>

          <Text style={styles.remainingHint}>

            {ja ? `${currency} の収入－支出` : `Income minus expenses in ${currency}`}

          </Text>

        </View>

        {summary.excludedCount > 0 && (

          <View style={styles.noticeCard}>

            <Text style={styles.noticeTitle}>

              {ja ? '別の通貨があります' : 'Other currencies detected'}

            </Text>

            <Text style={styles.noticeText}>

              {ja ? `別の通貨の${summary.excludedCount}件は合計に含まれません。下の一覧には表示されます。` : `${summary.excludedCount} occurrence(s) in other currencies are excluded from these totals, but shown below.`}

            </Text>

          </View>

        )}

        {/* FINANCIAL EVENT LIST */}

        <View style={styles.sectionHeader}>

          <Text style={styles.sectionTitle}>

            {ja ? '収支の予定' : 'Financial Events'}

          </Text>

          <Text style={styles.eventCount}>

            {ja ? `${monthlyEvents.length}件` : `${monthlyEvents.length} events`}

          </Text>

        </View>

        {monthlyEvents.length === 0 ? (

          <View style={styles.emptyCard}>

            <Text style={styles.emptyTitle}>

              {ja ? '収支の予定はありません' : 'No financial events'}

            </Text>

            <Text style={styles.emptyText}>

              {ja ? 'カレンダーで給料や支払いを登録すると、ここに表示されます。' : 'Add paydays and bills in Calendar to see them here.'}

            </Text>

          </View>

        ) : (

          monthlyEvents.map((event) => {

            const occurrenceDate =

              parseEventDate(

                event.occurrenceDate

              );

            const isIncome =

              event.category === 'income';

            const eventCurrency =

              event.currency ?? DEFAULT_CURRENCY;

            const recurringLabel =

              event.seriesId

                ? (ja ? '個別に変更した予定' : 'Customized occurrence')

                : event.recurring !== 'none'

                ? getRecurrenceLabel(

                    event.recurring, ja

                  )

                : '';

            return (

              <Pressable

                key={`${event.sourceId}-${event.occurrenceDate}`}

                style={styles.eventCard}

                onPress={() => openEditor(event)}

              >

                <View style={styles.dateBox}>

                  <Text style={styles.dateMonth}>

                    {occurrenceDate

                      .toLocaleDateString(

                        locale,

                        { month: 'short' }

                      )

                      .toUpperCase()}

                  </Text>

                  <Text style={styles.dateDay}>

                    {occurrenceDate.getDate()}

                  </Text>

                </View>

                <View style={styles.eventInfo}>

                  <Text style={styles.eventTitle}>

                    {event.title}

                  </Text>

                  <Text style={styles.eventCategory}>

                    {isIncome

                      ? (ja ? '収入' : 'Income')

                      : (ja ? '請求・支出' : 'Bill / Expense')}

                  </Text>

                  {recurringLabel !== '' && (

                    <Text style={styles.recurrenceText}>

                      {recurringLabel}

                    </Text>

                  )}

                </View>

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

                      eventCurrency

                    )}

                  </Text>

                  <Text style={styles.amountCurrency}>

                    {eventCurrency}

                  </Text>

                  <Text style={styles.editHint}>

                    {ja ? 'タップして編集' : 'Tap to edit'}

                  </Text>

                </View>

              </Pressable>

            );

          })

        )}

        <Text style={styles.footerText}>

          {ja ? '繰り返し予定は個別でも、まとめてでも編集できます。' : 'Recurring payments can be edited individually or as a series.'}

        </Text>

      </ScrollView>

      {/* -----------------------------------

          EDITOR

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

              contentContainerStyle={

                styles.modalContent

              }

            >

              <View style={styles.modalHeader}>

                <Text style={styles.modalTitle}>

                  {ja ? '収支の予定を編集' : 'Edit Financial Event'}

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

              {selection !== null &&

                editorForm !== null && (

                  <>

                    {/* EDIT SCOPE */}

                    {selection.seriesId !== null && (

                      <>

                        <Text style={styles.fieldLabel}>

                          {ja ? '編集する範囲を選択' : 'What would you like to edit?'}

                        </Text>

                        <View style={styles.modeRow}>

                          <Pressable

                            disabled={saving}

                            style={[

                              styles.modeButton,

                              editMode === 'single' &&

                                styles.activeChoice,

                            ]}

                            onPress={() =>

                              changeEditMode('single')

                            }

                          >

                            <Text

                              style={[

                                styles.modeText,

                                editMode === 'single' &&

                                  styles.activeChoiceText,

                              ]}

                            >

                              {ja ? 'この予定のみ' : 'This Occurrence'}

                            </Text>

                          </Pressable>

                          <Pressable

                            disabled={saving}

                            style={[

                              styles.modeButton,

                              editMode === 'series' &&

                                styles.activeChoice,

                            ]}

                            onPress={() =>

                              changeEditMode('series')

                            }

                          >

                            <Text

                              style={[

                                styles.modeText,

                                editMode === 'series' &&

                                  styles.activeChoiceText,

                              ]}

                            >

                              {ja ? '繰り返し全体' : 'Entire Series'}

                            </Text>

                          </Pressable>

                        </View>

                        <View style={styles.infoBox}>

                          <Text style={styles.infoText}>

                            {editMode === 'single'

                              ? (ja ? `元の予定日 ${formatDate(

                                  selection.originalOccurrenceDate, locale

                                )} の予定だけを編集します。` : `Editing only the occurrence originally scheduled for ${formatDate(selection.originalOccurrenceDate, locale)}.`)

                              : (ja ? '繰り返し全体を編集します。個別に変更した予定はそのまま残ります。' : 'Editing the base recurring schedule. Existing custom occurrences remain separate.')}

                          </Text>

                        </View>

                      </>

                    )}

                    {/* NAME */}

                    <Text style={styles.fieldLabel}>

                      {ja ? '予定名' : 'Event Name'}

                    </Text>

                    <TextInput

                      style={styles.input}

                      editable={!saving}

                      value={editorForm.title}

                      onChangeText={(title) =>

                        updateEditor({ title })

                      }

                      placeholder={ja ? '予定名' : 'Event name'}

                    />

                    {/* AMOUNT */}

                    <Text style={styles.fieldLabel}>

                      Amount ({editorForm.currency})

                    </Text>

                    <TextInput

                      style={styles.input}

                      editable={!saving}

                      value={editorForm.amount}

                      onChangeText={(amount) =>

                        updateEditor({ amount })

                      }

                      keyboardType="decimal-pad"

                      placeholder={editorForm.currency === 'JPY' || editorForm.currency === 'KRW' ? '0' : '0.00'}

                    />

                    {/* CURRENCY */}

                    <Text style={styles.fieldLabel}>

                      {ja ? '通貨' : 'Currency'}

                    </Text>

                    <View style={styles.choiceGrid}>

                      {CURRENCIES.map((item) => {

                        const active =

                          editorForm.currency ===

                          item.code;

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

                      {selection.seriesId &&

                      editMode === 'series'

                        ? (ja ? '繰り返し開始日' : 'Series Start Date')

                        : (ja ? '予定日' : 'Event Date')}

                    </Text>

                    <TextInput

                      style={styles.input}

                      editable={!saving}

                      value={editorForm.date}

                      onChangeText={(date) =>

                        updateEditor({ date })

                      }

                      placeholder="YYYY-MM-DD"

                      autoCapitalize="none"

                      keyboardType="numbers-and-punctuation"

                    />

                    <Text style={styles.fieldHint}>

                      {ja ? '日付形式: YYYY-MM-DD' : 'Date format: YYYY-MM-DD'}

                    </Text>

                    {/* RECURRENCE */}

                    {(selection.seriesId === null ||

                      editMode === 'series') && (

                      <>

                        <Text style={styles.fieldLabel}>

                          {ja ? '繰り返し' : 'Repeat'}

                        </Text>

                        <View style={styles.choiceGrid}>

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

                                      recurring:

                                        option.value,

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

                                    {ja ? ({ none: '一度だけ', weekly: '毎週', biweekly: '2週間ごと', monthly: '毎月' } as const)[option.value] : option.label}

                                  </Text>

                                </Pressable>

                              );

                            }

                          )}

                        </View>

                      </>

                    )}

                    {selection.seriesId &&

                      editMode === 'series' && (

                        <View style={styles.warningBox}>

                          <Text style={styles.warningText}>

                            {ja ? '過去と未来の繰り返し予定を変更します。個別に変更済みの予定は上書きされません。' : 'This changes the recurring schedule, including past and future occurrences. Customized payments are not overwritten.'}

                          </Text>

                        </View>

                      )}

                    {editorError !== '' && (

                      <Text style={styles.errorText}>

                        {editorError}

                      </Text>

                    )}

                    {/* BUTTONS */}

                    <View style={styles.actionRow}>

                      <Pressable

                        disabled={saving}

                        style={styles.cancelButton}

                        onPress={closeEditor}

                      >

                        <Text style={styles.cancelText}>

                          {ja ? 'キャンセル' : 'Cancel'}

                        </Text>

                      </Pressable>

                      <Pressable

                        disabled={saving}

                        style={[

                          styles.saveButton,

                          saving &&

                            styles.disabledButton,

                        ]}

                        onPress={saveEditedEvent}

                      >

                        <Text style={styles.saveText}>

                          {saving

                            ? (ja ? '保存中...' : 'Saving...')

                            : (ja ? '変更を保存' : 'Save Changes')}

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

function createStyles(colors: AppColors) {
  return StyleSheet.create({

  container: {

    flex: 1,

    backgroundColor: colors.background,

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

    color: colors.secondaryText,

  },

  header: {

    marginBottom: 20,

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

  errorText: {

    fontSize: 13,

    color: colors.negative,

    marginVertical: 12,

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

    backgroundColor: colors.border,

    justifyContent: 'center',

    alignItems: 'center',

  },

  arrowText: {

    fontSize: 30,

    color: colors.text,

  },

  monthCenter: {

    alignItems: 'center',

    gap: 5,

  },

  monthTitle: {

    fontSize: 19,

    fontWeight: 'bold',

    color: colors.text,

  },

  todayLink: {

    fontSize: 12,

    color: colors.accent,

    fontWeight: '600',

  },

  currencyBanner: {

    backgroundColor: colors.accentSoft,

    borderRadius: 10,

    padding: 13,

    marginBottom: 16,

  },

  currencyBannerText: {

    fontSize: 13,

    color: colors.accent,

    fontWeight: '600',

  },

  currencyBannerHint: {

    fontSize: 11,

    color: colors.secondaryText,

    marginTop: 4,

  },

  cardsRow: {

    flexDirection: 'row',

    gap: 12,

  },

  summaryCard: {

    flex: 1,

    minWidth: 0,

    backgroundColor: colors.card,

    borderWidth: 1,

    borderColor: colors.border,

    borderRadius: 12,

    padding: 14,

    minHeight: 132,

    justifyContent: 'space-between',

  },

  cardLabel: {

    fontSize: 12,

    color: colors.secondaryText,

    fontWeight: '500',

  },

  cardValue: {

    fontSize: 23,

    fontWeight: 'bold',

    marginVertical: 12,

  },

  cardHint: {

    fontSize: 11,

    color: colors.secondaryText,

  },

  incomeText: {

    color: colors.positive,

  },

  expenseText: {

    color: colors.negative,

  },

  remainingCard: {

    backgroundColor: colors.card,

    borderWidth: 1,

    borderColor: colors.border,

    borderRadius: 12,

    padding: 20,

    marginTop: 14,

  },

  remainingLabel: {

    fontSize: 12,

    color: colors.secondaryText,

    fontWeight: '700',

  },

  remainingValue: {

    fontSize: 30,

    fontWeight: 'bold',

    marginTop: 10,

  },

  remainingHint: {

    fontSize: 12,

    color: colors.secondaryText,

    marginTop: 6,

  },

  noticeCard: {

    backgroundColor: colors.subtle,

    borderRadius: 10,

    padding: 15,

    marginTop: 15,

    borderWidth: 1,

    borderColor: colors.fieldBorder,

  },

  noticeTitle: {

    fontSize: 13,

    color: colors.text,

    fontWeight: '700',

    marginBottom: 5,

  },

  noticeText: {

    fontSize: 12,

    color: colors.text,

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

    color: colors.text,

  },

  eventCount: {

    fontSize: 12,

    color: colors.secondaryText,

  },

  eventCard: {

    flexDirection: 'row',

    alignItems: 'center',

    gap: 12,

    backgroundColor: colors.card,

    borderWidth: 1,

    borderColor: colors.border,

    borderRadius: 12,

    padding: 12,

    marginBottom: 10,

  },

  dateBox: {

    width: 52,

    minHeight: 58,

    backgroundColor: colors.subtle,

    borderRadius: 9,

    alignItems: 'center',

    justifyContent: 'center',

  },

  dateMonth: {

    fontSize: 10,

    color: colors.secondaryText,

    fontWeight: '600',

  },

  dateDay: {

    fontSize: 20,

    fontWeight: 'bold',

    color: colors.text,

  },

  eventInfo: {

    flex: 1,

    minWidth: 0,

  },

  eventTitle: {

    fontSize: 14,

    fontWeight: '600',

    color: colors.text,

  },

  eventCategory: {

    fontSize: 12,

    color: colors.secondaryText,

    marginTop: 4,

  },

  recurrenceText: {

    fontSize: 11,

    color: colors.accent,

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

    color: colors.secondaryText,

  },

  editHint: {

    fontSize: 10,

    color: colors.accent,

    marginTop: 2,

  },

  emptyCard: {

    backgroundColor: colors.card,

    borderRadius: 12,

    borderWidth: 1,

    borderColor: colors.border,

    padding: 24,

    alignItems: 'center',

    gap: 8,

  },

  emptyTitle: {

    fontSize: 16,

    fontWeight: '700',

    color: colors.text,

  },

  emptyText: {

    fontSize: 13,

    color: colors.secondaryText,

    textAlign: 'center',

    lineHeight: 20,

  },

  footerText: {

    fontSize: 12,

    color: colors.secondaryText,

    textAlign: 'center',

    lineHeight: 19,

    marginTop: 22,

  },

  // EDITOR

  modalOverlay: {

    flex: 1,

    backgroundColor: 'rgba(0,0,0,0.45)',

    justifyContent: 'flex-end',

  },

  modalContainer: {

    backgroundColor: colors.card,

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

    justifyContent: 'space-between',

    alignItems: 'center',

    marginBottom: 15,

  },

  modalTitle: {

    fontSize: 20,

    fontWeight: 'bold',

    color: colors.text,

  },

  closeText: {

    fontSize: 24,

    color: colors.secondaryText,

    padding: 5,

  },

  fieldLabel: {

    fontSize: 14,

    fontWeight: '600',

    color: colors.text,

    marginTop: 15,

    marginBottom: 8,

  },

  fieldHint: {

    fontSize: 12,

    color: colors.secondaryText,

    marginTop: 7,

  },

  input: {

    borderWidth: 1,

    borderColor: colors.fieldBorder,

    borderRadius: 9,

    padding: 13,

    fontSize: 15,

    color: colors.text,

  },

  choiceGrid: {

    flexDirection: 'row',

    flexWrap: 'wrap',

    gap: 8,

  },

  choiceButton: {

    borderRadius: 8,

    backgroundColor: colors.border,

    paddingHorizontal: 16,

    paddingVertical: 12,

    minWidth: 68,

    alignItems: 'center',

  },

  activeChoice: {

    backgroundColor: colors.accent,

  },

  choiceText: {

    fontSize: 13,

    fontWeight: '600',

    color: colors.text,

  },

  activeChoiceText: {

    color: colors.buttonText,

  },

  modeRow: {

    flexDirection: 'row',

    gap: 10,

  },

  modeButton: {

    flex: 1,

    backgroundColor: colors.border,

    borderRadius: 9,

    paddingHorizontal: 8,

    paddingVertical: 14,

    alignItems: 'center',

  },

  modeText: {

    fontSize: 12,

    fontWeight: '700',

    color: colors.text,

    textAlign: 'center',

  },

  recurrenceButton: {

    backgroundColor: colors.border,

    borderRadius: 8,

    paddingHorizontal: 12,

    paddingVertical: 12,

  },

  infoBox: {

    backgroundColor: colors.accentSoft,

    borderRadius: 10,

    padding: 13,

    marginTop: 12,

  },

  infoText: {

    fontSize: 12,

    lineHeight: 19,

    color: colors.accent,

  },

  warningBox: {

    backgroundColor: colors.subtle,

    borderRadius: 10,

    borderWidth: 1,

    borderColor: colors.fieldBorder,

    padding: 14,

    marginTop: 20,

  },

  warningText: {

    color: colors.text,

    fontSize: 12,

    lineHeight: 19,

  },

  actionRow: {

    flexDirection: 'row',

    gap: 10,

    marginTop: 25,

  },

  cancelButton: {

    flex: 1,

    backgroundColor: colors.border,

    borderRadius: 10,

    padding: 15,

    alignItems: 'center',

  },

  cancelText: {

    color: colors.text,

    fontSize: 14,

    fontWeight: '700',

  },

  saveButton: {

    flex: 1,

    backgroundColor: colors.accent,

    borderRadius: 10,

    padding: 15,

    alignItems: 'center',

  },

  disabledButton: {

    opacity: 0.6,

  },

  saveText: {

    color: colors.buttonText,

    fontSize: 14,

    fontWeight: '700',

  },

});
}
