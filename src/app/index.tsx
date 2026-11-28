
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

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

import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';

import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import WorkShiftEditor from '@/components/work-shift-editor';
import { saveEventsAndReminders } from '@/notifications/reminder-scheduler';
import { useAppPreferences, type AppColors } from '@/storage/app-preferences';

import {
  loadEvents,
  type CalendarEvent,
  type EventCategory,
  type Recurrence,
} from '@/storage/events';

import {
  DEFAULT_CURRENCY,
  formatCurrency,
  normalizeAmountInput,
  loadCurrency,
  type CurrencyCode,
} from '@/storage/currency';

import {
  BREAK_OPTIONS,
  DEFAULT_WORK_PREFERENCES,
  calculateNetShiftHours,
  formatBreakDuration,
  loadWorkPreferences,
  type WorkPreferences,
} from '@/storage/work-preferences';

import {
  eventOccursOnDate,
  getOccurrencesOnDate,
} from '@/storage/recurring-events';

import {
  deleteEntireSeries,
  deleteSingleOccurrence,
} from '@/storage/event-deletion';

// -----------------------------------
// CONSTANTS
// -----------------------------------

const categoryColors: Record<EventCategory, string> = {
  work: '#2563EB',
  income: '#16A34A',
  bill: '#EA580C',
  note: '#9333EA',
};

const categoryLabelsEn: Record<EventCategory, string> = {
  work: 'Work Shift',
  income: 'Income',
  bill: 'Bills & Expenses',
  note: 'Notes',
};

const recurrenceLabelsEn: Record<Recurrence, string> = {
  none: 'One time',
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
};

const categoryLabelsJa: Record<EventCategory, string> = {
  work: '勤務シフト',
  income: '収入',
  bill: '請求・支出',
  note: 'メモ',
};

const recurrenceLabelsJa: Record<Recurrence, string> = {
  none: '1回のみ',
  weekly: '毎週',
  biweekly: '2週間ごと',
  monthly: '毎月',
};

const categories: EventCategory[] = [
  'work',
  'income',
  'bill',
  'note',
];

const recurrenceOptions: Recurrence[] = [
  'none',
  'weekly',
  'biweekly',
  'monthly',
];

const weekdaysEn = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

const weekdaysJa = ['日', '月', '火', '水', '木', '金', '土'];

type WorkMode = 'single' | 'range';

type PickerField =
  | 'startTime'
  | 'endTime'
  | 'rangeStart'
  | 'rangeEnd';

type BreakChoice = 'default' | number;

// -----------------------------------
// DATE HELPERS
// -----------------------------------

function getDateKey(
  year: number,
  month: number,
  day: number
): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  return `${year}-${mm}-${dd}`;
}

function parseDateKey(key: string): Date {
  const [year, month, day] =
    key.split('-').map(Number);

  return new Date(year, month - 1, day, 12);
}

function addDays(
  key: string,
  amount: number
): string {
  const date = parseDateKey(key);

  date.setDate(
    date.getDate() + amount
  );

  return getDateKey(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
}

function formatDate(key: string, locale = 'en-US'): string {
  return parseDateKey(key).toLocaleDateString(
    locale,
    {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }
  );
}

function timeToDate(time: string): Date {
  const [hours, minutes] =
    time.split(':').map(Number);

  const date = new Date();

  date.setHours(
    hours,
    minutes,
    0,
    0
  );

  return date;
}

function formatTime(time: string, locale = 'en-US'): string {
  return timeToDate(time).toLocaleTimeString(
    locale,
    {
      hour: 'numeric',
      minute: '2-digit',
    }
  );
}

function timeToMinutes(time: string): number {
  const [hours, minutes] =
    time.split(':').map(Number);

  return hours * 60 + minutes;
}

function getShiftMinutes(
  start: string,
  end: string
): number {
  const startMinutes =
    timeToMinutes(start);

  let endMinutes =
    timeToMinutes(end);

  if (endMinutes <= startMinutes) {
    endMinutes += 1440;
  }

  return endMinutes - startMinutes;
}

function formatHours(hours: number): string {
  const totalMinutes =
    Math.round(hours * 60);

  const wholeHours =
    Math.floor(totalMinutes / 60);

  const remainingMinutes =
    totalMinutes % 60;

  return `${wholeHours}h ${remainingMinutes}m`;
}

// -----------------------------------
// CURRENCY HELPERS
// -----------------------------------

function getEventCurrency(
  event: CalendarEvent
): CurrencyCode {
  return event.currency ?? DEFAULT_CURRENCY;
}

function formatMoney(
  amount: number,
  currency: CurrencyCode
): string {
  return formatCurrency(amount, currency);
}

// -----------------------------------
// WORK DATE RANGES
// -----------------------------------

function getRangeLength(
  startKey: string,
  endKey: string
): number {
  const [sy, sm, sd] =
    startKey.split('-').map(Number);

  const [ey, em, ed] =
    endKey.split('-').map(Number);

  const start = Date.UTC(
    sy,
    sm - 1,
    sd
  );

  const end = Date.UTC(
    ey,
    em - 1,
    ed
  );

  return Math.round(
    (end - start) / 86400000
  ) + 1;
}

function getWorkDates(
  startKey: string,
  endKey: string,
  selectedWeekdays: number[]
): string[] {
  const length =
    getRangeLength(startKey, endKey);

  if (
    length < 1 ||
    length > 366
  ) {
    return [];
  }

  const result: string[] = [];

  for (let i = 0; i < length; i++) {
    const key = addDays(startKey, i);
    const date = parseDateKey(key);

    if (
      selectedWeekdays.includes(
        date.getDay()
      )
    ) {
      result.push(key);
    }
  }

  return result;
}

// -----------------------------------
// RECURRING EVENTS
// -----------------------------------

function eventOccursOn(
  event: CalendarEvent,
  targetKey: string
): boolean {
  return eventOccursOnDate(
    event,
    targetKey
  );
}

// -----------------------------------
// MAIN SCREEN
// -----------------------------------

export default function HomeScreen() {
  const { colors, language } = useAppPreferences();
  const ja = language === 'ja';
  const tr = (english: string, japanese: string) => ja ? japanese : english;
  const categoryLabels = ja ? categoryLabelsJa : categoryLabelsEn;
  const recurrenceLabels = ja ? recurrenceLabelsJa : recurrenceLabelsEn;
  const weekdays = ja ? weekdaysJa : weekdaysEn;
  const displayBreakDuration = (minutes: number) =>
    formatBreakDuration(minutes, language);
  const displayTime = (time: string) =>
    formatTime(time, ja ? 'ja-JP' : 'en-US');
  const styles = useMemo(() => createStyles(colors), [colors]);
  // Calendar state
  const [displayDate, setDisplayDate] =
    useState(() => new Date());

  const [selectedDay, setSelectedDay] =
    useState(
      () => new Date().getDate()
    );

  // Saved events
  const [events, setEvents] =
    useState<CalendarEvent[]>([]);

  const [storageReady, setStorageReady] =
    useState(false);

  const [storageError, setStorageError] =
    useState('');

  const saveQueue =
    useRef<Promise<void>>(
      Promise.resolve()
    );

  // Skip saving events that were merely
  // reloaded from another screen.
  const skipNextSave = useRef(true);

  // The save effect below only re-runs when events change,
  // so read the current language through a ref.
  const languageRef = useRef(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  // Saved preferences
  const [currency, setCurrency] =
    useState<CurrencyCode>(
      DEFAULT_CURRENCY
    );

  const [
    workPreferences,
    setWorkPreferences,
  ] = useState<WorkPreferences>({
    ...DEFAULT_WORK_PREFERENCES,
  });

  // Day popup
  const [
    modalVisible,
    setModalVisible,
  ] = useState(false);

  const [
    categoryOpen,
    setCategoryOpen,
  ] = useState(false);

  const [
    breakOpen,
    setBreakOpen,
  ] = useState(false);

  // Work shift editor
  const [
    shiftToEdit,
    setShiftToEdit,
  ] = useState<CalendarEvent | null>(null);

  // Event form
  const [eventTitle, setEventTitle] =
    useState('');

  const [
    eventCategory,
    setEventCategory,
  ] = useState<EventCategory>('work');

  const [notes, setNotes] =
    useState('');

  const [formError, setFormError] =
    useState('');

  // Work scheduling
  const [
    workMode,
    setWorkMode,
  ] = useState<WorkMode>('single');

  const [startTime, setStartTime] =
    useState('08:00');

  const [endTime, setEndTime] =
    useState('17:00');

  const [rangeStart, setRangeStart] =
    useState('');

  const [rangeEnd, setRangeEnd] =
    useState('');

  const [
    selectedWeekdays,
    setSelectedWeekdays,
  ] = useState<number[]>([
    1, 2, 3, 4, 5,
  ]);

  // Break settings for new shifts
  const [
    breakChoice,
    setBreakChoice,
  ] = useState<BreakChoice>('default');

  const [
    breakPaid,
    setBreakPaid,
  ] = useState(false);

  // Income and bills
  const [amount, setAmount] =
    useState('');

  const [
    recurring,
    setRecurring,
  ] = useState<Recurrence>('none');

  // iOS picker
  const [
    iosPicker,
    setIosPicker,
  ] = useState<PickerField | null>(null);

  // -----------------------------------
  // REFRESH PREFERENCES
  // -----------------------------------

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function refreshPreferences() {
        try {
          const [
            savedCurrency,
            savedWorkPreferences,
          ] = await Promise.all([
            loadCurrency(),
            loadWorkPreferences(),
          ]);

          if (!active) {
            return;
          }

          setCurrency(savedCurrency);

          setWorkPreferences(
            savedWorkPreferences
          );

          if (!modalVisible) {
            setBreakChoice('default');

            setBreakPaid(
              savedWorkPreferences
                .defaultBreakPaid
            );
          }
        } catch (error) {
          console.error(
            'Failed to load Calendar preferences:',
            error
          );
        }
      }

      refreshPreferences();

      return () => {
        active = false;
      };
    }, [modalVisible])
  );

  // -----------------------------------
  // LOAD AND REFRESH EVENTS
  // -----------------------------------

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function refreshCalendarEvents() {
        try {
          // Let any pending local saves finish
          // before reading shared storage.
          await saveQueue.current;

          const savedEvents =
            await loadEvents();

          if (!active) {
            return;
          }

          skipNextSave.current = true;

          setEvents(savedEvents);
          setStorageReady(true);
          setStorageError('');
        } catch (error) {
          console.error(
            'Failed to refresh Calendar:',
            error
          );

          if (active) {
            setStorageError(
              tr('Unable to refresh saved events.', '保存した予定を読み込めませんでした。')
            );
          }
        }
      }

      refreshCalendarEvents();

      return () => {
        active = false;
      };
    }, [])
  );

  // -----------------------------------
  // SAVE EVENTS
  // -----------------------------------

  useEffect(() => {
    if (!storageReady) {
      return;
    }

    // Reloading existing events should
    // not trigger another storage write.
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }

    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(() =>
        saveEventsAndReminders(events, languageRef.current)
      )
      .then(() => {
        setStorageError('');
      })
      .catch((error) => {
        console.error(
          'Saving Calendar events failed:',
          error
        );

        setStorageError(
          tr('Could not save the latest changes.', '変更を保存できませんでした。')
        );
      });
  }, [events, storageReady]);

  // -----------------------------------
  // CALENDAR CALCULATIONS
  // -----------------------------------

  const year =
    displayDate.getFullYear();

  const month =
    displayDate.getMonth();

  const monthName =
    displayDate.toLocaleString(
      ja ? 'ja-JP' : 'en-US',
      { month: 'long' }
    );

  const daysInMonth =
    new Date(
      year,
      month + 1,
      0
    ).getDate();

  const firstDay =
    new Date(
      year,
      month,
      1
    ).getDay();

  const totalCells =
    Math.ceil(
      (firstDay + daysInMonth) / 7
    ) * 7;

  const calendarDays = Array.from(
    { length: totalCells },
    (_, index) => {
      const day =
        index - firstDay + 1;

      return day >= 1 &&
        day <= daysInMonth
        ? day
        : null;
    }
  );

  const selectedKey =
    getDateKey(
      year,
      month,
      selectedDay
    );

  // Shared recurrence logic ensures that
  // customized occurrences and excluded
  // dates are represented correctly.
  const selectedEvents =
    getOccurrencesOnDate(
      events,
      selectedKey
    );

  // -----------------------------------
  // WORK RANGE PREVIEW
  // -----------------------------------

  const rangeLength =
    rangeStart && rangeEnd
      ? getRangeLength(
          rangeStart,
          rangeEnd
        )
      : 0;

  const validRange =
    rangeLength >= 1 &&
    rangeLength <= 366;

  const matchingWorkDates =
    workMode === 'range' &&
    validRange
      ? getWorkDates(
          rangeStart,
          rangeEnd,
          selectedWeekdays
        )
      : [];

  // -----------------------------------
  // BREAK CALCULATIONS
  // -----------------------------------

  const effectiveBreakMinutes =
    breakChoice === 'default'
      ? workPreferences
          .defaultBreakMinutes
      : breakChoice;

  const grossShiftMinutes =
    getShiftMinutes(
      startTime,
      endTime
    );

  const breakIsValid =
    breakPaid ||
    effectiveBreakMinutes <=
      grossShiftMinutes;

  const netShiftHours =
    calculateNetShiftHours(
      startTime,
      endTime,
      effectiveBreakMinutes,
      breakPaid
    );

  const defaultBreakLabel =
    displayBreakDuration(
      workPreferences
        .defaultBreakMinutes
    );

  // -----------------------------------
  // CALENDAR NAVIGATION
  // -----------------------------------

  function changeMonth(
    direction: number
  ) {
    setDisplayDate(
      new Date(
        year,
        month + direction,
        1
      )
    );

    setSelectedDay(1);
    setModalVisible(false);
  }

  function resetForm(
    dateKey: string
  ) {
    setEventTitle('');
    setEventCategory('work');
    setNotes('');
    setFormError('');

    setWorkMode('single');
    setStartTime('08:00');
    setEndTime('17:00');

    setRangeStart(dateKey);

    setRangeEnd(
      addDays(dateKey, 6)
    );

    setSelectedWeekdays([
      1, 2, 3, 4, 5,
    ]);

    setBreakChoice('default');

    setBreakPaid(
      workPreferences
        .defaultBreakPaid
    );

    setBreakOpen(false);

    setAmount('');
    setRecurring('none');

    setCategoryOpen(false);
    setIosPicker(null);
  }

  function openDay(day: number) {
    if (!storageReady) {
      return;
    }

    const key =
      getDateKey(
        year,
        month,
        day
      );

    setSelectedDay(day);
    resetForm(key);
    setModalVisible(true);
  }

  function closeModal() {
    setModalVisible(false);
    setCategoryOpen(false);
    setBreakOpen(false);
    setIosPicker(null);
  }

  function toggleWeekday(
    day: number
  ) {
    setSelectedWeekdays(
      (previous) =>
        previous.includes(day)
          ? previous.filter(
              (value) =>
                value !== day
            )
          : [...previous, day]
    );
  }

  // -----------------------------------
  // DATE AND TIME PICKERS
  // -----------------------------------

  function updatePickerValue(
    field: PickerField,
    date: Date
  ) {
    if (
      field === 'rangeStart' ||
      field === 'rangeEnd'
    ) {
      const key =
        getDateKey(
          date.getFullYear(),
          date.getMonth(),
          date.getDate()
        );

      if (field === 'rangeStart') {
        setRangeStart(key);
      } else {
        setRangeEnd(key);
      }

      return;
    }

    const hours =
      String(
        date.getHours()
      ).padStart(2, '0');

    const minutes =
      String(
        date.getMinutes()
      ).padStart(2, '0');

    const time =
      `${hours}:${minutes}`;

    if (field === 'startTime') {
      setStartTime(time);
    } else {
      setEndTime(time);
    }
  }

  function openPicker(
    field: PickerField
  ) {
    const isDate =
      field === 'rangeStart' ||
      field === 'rangeEnd';

    const value =
      field === 'rangeStart'
        ? parseDateKey(
            rangeStart
          )
        : field === 'rangeEnd'
        ? parseDateKey(
            rangeEnd
          )
        : field === 'startTime'
        ? timeToDate(
            startTime
          )
        : timeToDate(
            endTime
          );

    if (
      Platform.OS === 'android'
    ) {
      DateTimePickerAndroid.open({
        value,
        mode: isDate
          ? 'date'
          : 'time',
        is24Hour: false,
        onChange: (
          event,
          selectedDate
        ) => {
          if (
            event.type === 'set' &&
            selectedDate !== undefined
          ) {
            updatePickerValue(
              field,
              selectedDate
            );
          }
        },
      });
    } else {
      setIosPicker(field);
    }
  }

  function getPickerValue(
    field: PickerField
  ): Date {
    if (field === 'rangeStart') {
      return parseDateKey(
        rangeStart
      );
    }

    if (field === 'rangeEnd') {
      return parseDateKey(
        rangeEnd
      );
    }

    return timeToDate(
      field === 'startTime'
        ? startTime
        : endTime
    );
  }

  // -----------------------------------
  // ADD EVENTS
  // -----------------------------------

  function addEvent() {
    const title =
      eventTitle.trim();

    if (!title) {
      setFormError(
        tr('Please enter an event name.', '予定名を入力してください。')
      );
      return;
    }

    const timestamp =
      Date.now();

    const uniqueId =
      Math.random()
        .toString(36)
        .slice(2);

    // WORK SHIFTS
    if (
      eventCategory === 'work'
    ) {
      if (!breakIsValid) {
        setFormError(
          tr('An unpaid break cannot be longer than the shift.', '無給休憩を勤務時間より長くすることはできません。')
        );
        return;
      }

      let datesToAdd: string[];

      if (
        workMode === 'single'
      ) {
        datesToAdd = [
          selectedKey,
        ];
      } else {
        if (!validRange) {
          setFormError(
            tr('Choose a date range of 366 days or less.', '366日以内の期間を選択してください。')
          );
          return;
        }

        if (
          selectedWeekdays.length === 0
        ) {
          setFormError(
            tr('Select at least one weekday.', '勤務する曜日を1つ以上選んでください。')
          );
          return;
        }

        datesToAdd =
          matchingWorkDates;

        if (
          datesToAdd.length === 0
        ) {
          setFormError(
            tr('No shifts match the selected days.', '選択した曜日に該当するシフトがありません。')
          );
          return;
        }
      }

      const newShifts:
        CalendarEvent[] =
        datesToAdd.map(
          (date, index) => ({
            id: `${timestamp}-${uniqueId}-${index}`,
            date,
            title,
            category: 'work',

            startTime,
            endTime,

            breakMinutes:
              effectiveBreakMinutes,

            breakPaid,

            recurring: 'none',

            ...(notes.trim()
              ? {
                  notes:
                    notes.trim(),
                }
              : {}),
          })
        );

      setEvents(
        (previous) => [
          ...previous,
          ...newShifts,
        ]
      );

      resetForm(selectedKey);
      return;
    }

    // FINANCIAL VALIDATION
    let parsedAmount:
      number | undefined;

    if (
      eventCategory === 'income' ||
      eventCategory === 'bill'
    ) {
      const value =
        normalizeAmountInput(amount);

      const amountPattern =
        currency === 'JPY' ||
        currency === 'KRW'
          ? /^\d+$/
          : /^\d+(\.\d{1,2})?$/;

      if (
        !amountPattern.test(value) ||
        Number(value) <= 0 ||
        !Number.isFinite(
          Number(value)
        )
      ) {
        setFormError(
          currency === 'JPY' ||
          currency === 'KRW'
            ? tr('Enter an amount greater than zero without decimals.', '0より大きい整数を入力してください。')
            : tr('Enter a valid amount greater than zero.', '0より大きい有効な金額を入力してください。')
        );

        return;
      }

      parsedAmount =
        Number(value);
    }

    const newEvent:
      CalendarEvent = {
        id: `${timestamp}-${uniqueId}`,

        date: selectedKey,
        title,
        category: eventCategory,

        recurring:
          eventCategory === 'income' ||
          eventCategory === 'bill'
            ? recurring
            : 'none',

        ...(parsedAmount !== undefined
          ? {
              amount:
                parsedAmount,
              currency,
            }
          : {}),

        ...(notes.trim()
          ? {
              notes:
                notes.trim(),
            }
          : {}),
      };

    setEvents(
      (previous) => [
        ...previous,
        newEvent,
      ]
    );

    resetForm(selectedKey);
  }

  // -----------------------------------
  // EDIT WORK SHIFTS
  // -----------------------------------

  function openShiftEditor(
    event: CalendarEvent
  ) {
    if (
      event.category !== 'work'
    ) {
      return;
    }

    // Close the day popup before
    // opening the editor.
    setModalVisible(false);

    setShiftToEdit(event);
  }

  function saveEditedShift(
    updatedEvent: CalendarEvent
  ) {
    setEvents(
      (previous) =>
        previous.map(
          (event) =>
            event.id ===
            updatedEvent.id
              ? updatedEvent
              : event
        )
    );

    setShiftToEdit(null);
  }

  function cancelShiftEditing() {
    setShiftToEdit(null);
  }

  // -----------------------------------
  // DELETE EVENTS
  // -----------------------------------

  function deleteEvent(
    event: CalendarEvent
  ) {
    const isOverride =
      event.seriesId !== undefined;

    const isRecurring =
      event.recurring !== 'none';

    const seriesId =
      event.seriesId ??
      event.id;

    // One-time events and ordinary shifts
    if (
      !isOverride &&
      !isRecurring
    ) {
      Alert.alert(
        tr('Delete Event', '予定を削除'),
        `${tr("Delete", "削除")} "${event.title}"?`,
        [
          {
            text: tr('Cancel', 'キャンセル'),
            style: 'cancel',
          },
          {
            text: tr('Delete', '削除'),
            style: 'destructive',
            onPress: () => {
              setEvents(
                (previous) =>
                  deleteSingleOccurrence(
                    previous,
                    event.id,
                    selectedKey
                  )
              );
            },
          },
        ]
      );

      return;
    }

    // Recurring series or overrides
    Alert.alert(
      tr('Delete Recurring Event', '繰り返し予定を削除'),
      `${tr("How would you like to delete", "削除方法を選んでください")} "${event.title}"?`,
      [
        {
          text: tr('Cancel', 'キャンセル'),
          style: 'cancel',
        },
        {
          text: tr('This Occurrence', 'この回のみ'),
          onPress: () => {
            setEvents(
              (previous) =>
                deleteSingleOccurrence(
                  previous,
                  event.id,
                  selectedKey
                )
            );
          },
        },
        {
          text: tr('Entire Series', 'すべての繰り返し'),
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              tr('Delete Entire Series?', '繰り返し予定をすべて削除しますか？'),
              tr('This removes the recurring schedule and all its customized occurrences.', '繰り返し予定と個別に変更した予定もすべて削除されます。'),
              [
                {
                  text: tr('Cancel', 'キャンセル'),
                  style: 'cancel',
                },
                {
                  text: tr('Delete Series', 'すべて削除'),
                  style: 'destructive',
                  onPress: () => {
                    setEvents(
                      (previous) =>
                        deleteEntireSeries(
                          previous,
                          seriesId
                        )
                    );
                  },
                },
              ]
            );
          },
        },
      ]
    );
  }

  // -----------------------------------
  // EVENT PREVIEW
  // -----------------------------------

  function eventPreview(
    event: CalendarEvent
  ): string {
    if (
      event.category === 'work'
    ) {
      return `${event.title} ${event.startTime ?? ''}`;
    }

    if (
      event.amount !== undefined
    ) {
      return `${event.title} ${formatMoney(
        event.amount,
        getEventCurrency(
          event
        )
      )}`;
    }

    return event.title;
  }

  // -----------------------------------
  // INITIAL LOADING
  // -----------------------------------

  if (!storageReady) {
    return (
      <SafeAreaView
        style={styles.container}
      >
        <View
          style={
            styles.loadingContainer
          }
        >
          {storageError ? (
            <Text
              style={
                styles.errorText
              }
            >
              {storageError}
            </Text>
          ) : (
            <>
              <ActivityIndicator
                size="large"
                color="#2563EB"
              />

              <Text>
                {tr('Loading calendar...', 'カレンダーを読み込み中...')}
              </Text>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  // -----------------------------------
  // CALENDAR SCREEN
  // -----------------------------------

  return (
    <SafeAreaView
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={
          styles.scrollContent
        }
      >
        {/* SHIFPAY BRAND HEADER */}

        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>
            Shifpay
          </Text>

          <Text
            style={{
              fontSize: 21,
              fontWeight: '600',
              color: colors.text,
              marginTop: 3,
            }}
          >
            シフペイ
          </Text>

          <Text
            style={[
              styles.subtitle,
              { color: colors.secondaryText, fontStyle: 'italic' },
            ]}
          >
            No Money No Life
          </Text>
        </View>

        {/* MONTH NAVIGATION */}

        <View
          style={
            styles.monthHeader
          }
        >
          <Pressable
            style={
              styles.arrowButton
            }
            onPress={() =>
              changeMonth(-1)
            }
          >
            <Text
              style={
                styles.arrowText
              }
            >
              ‹
            </Text>
          </Pressable>

          <Text
            style={
              styles.monthTitle
            }
          >
            {monthName} {year}
          </Text>

          <Pressable
            style={
              styles.arrowButton
            }
            onPress={() =>
              changeMonth(1)
            }
          >
            <Text
              style={
                styles.arrowText
              }
            >
              ›
            </Text>
          </Pressable>
        </View>

        {/* WEEKDAYS */}

        <View
          style={styles.weekdays}
        >
          {weekdays.map(
            (day) => (
              <Text
                key={day}
                style={
                  styles.weekdayText
                }
              >
                {day}
              </Text>
            )
          )}
        </View>

        {/* CALENDAR GRID */}

        <View
          style={
            styles.calendarGrid
          }
        >
          {calendarDays.map(
            (day, index) => {
              const key =
                day !== null
                  ? getDateKey(
                      year,
                      month,
                      day
                    )
                  : '';

              const dayEvents =
                day !== null
                  ? getOccurrencesOnDate(
                      events,
                      key
                    )
                  : [];

              return (
                <Pressable
                  key={index}
                  disabled={
                    day === null
                  }
                  style={[
                    styles.dayCell,
                    day ===
                      selectedDay &&
                      styles.selectedDay,
                  ]}
                  onPress={() => {
                    if (
                      day !== null
                    ) {
                      openDay(day);
                    }
                  }}
                >
                  {day !== null && (
                    <>
                      <Text
                        style={
                          styles.dayNumber
                        }
                      >
                        {day}
                      </Text>

                      {dayEvents
                        .slice(0, 2)
                        .map(
                          (event) => (
                            <View
                              key={
                                event.id
                              }
                              style={[
                                styles.eventChip,
                                {
                                  backgroundColor:
                                    categoryColors[
                                      event.category
                                    ],
                                },
                              ]}
                            >
                              <Text
                                style={
                                  styles.eventChipText
                                }
                                numberOfLines={
                                  1
                                }
                              >
                                {eventPreview(
                                  event
                                )}
                              </Text>
                            </View>
                          )
                        )}

                      {dayEvents.length >
                        2 && (
                        <Text
                          style={
                            styles.moreText
                          }
                        >
                          +
                          {dayEvents.length -
                            2}{' '}
                          {tr('more', '件追加')}
                        </Text>
                      )}
                    </>
                  )}
                </Pressable>
              );
            }
          )}
        </View>

        {/* LEGEND */}

        <View
          style={styles.legend}
        >
          {categories.map(
            (category) => (
              <View
                key={category}
                style={
                  styles.legendItem
                }
              >
                <View
                  style={[
                    styles.legendDot,
                    {
                      backgroundColor:
                        categoryColors[
                          category
                        ],
                    },
                  ]}
                />

                <Text
                  style={
                    styles.legendText
                  }
                >
                  {categoryLabels[
                    category
                  ]}
                </Text>
              </View>
            )
          )}
        </View>

        <Text
          style={
            styles.helperText
          }
        >
          {tr('Tap a date to view or add events.', '日付をタップして予定を確認・追加できます。')}
        </Text>

        {storageError !== '' && (
          <Text
            style={
              styles.errorText
            }
          >
            {storageError}
          </Text>
        )}
      </ScrollView>

      {/* -----------------------------------
          DAY POPUP
      ----------------------------------- */}

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={
          closeModal
        }
      >
        <KeyboardAvoidingView
          style={
            styles.modalOverlay
          }
          behavior={
            Platform.OS === 'ios'
              ? 'padding'
              : undefined
          }
        >
          <Pressable
            style={
              StyleSheet.absoluteFill
            }
            onPress={
              closeModal
            }
          />

          <View
            style={
              styles.modalContainer
            }
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={
                styles.modalContent
              }
            >
              {/* DATE HEADER */}

              <View
                style={
                  styles.modalHeader
                }
              >
                <View>
                  <Text
                    style={
                      styles.modalTitle
                    }
                  >
                    {formatDate(selectedKey, ja ? 'ja-JP' : 'en-US')}
                  </Text>

                  <Text
                    style={
                      styles.modalSubtitle
                    }
                  >
                    {tr('Daily Events', 'この日の予定')}
                  </Text>
                </View>

                <Pressable
                  onPress={
                    closeModal
                  }
                >
                  <Text
                    style={
                      styles.closeText
                    }
                  >
                    ✕
                  </Text>
                </Pressable>
              </View>

              {/* SCHEDULED EVENTS */}

              <Text
                style={
                  styles.sectionTitle
                }
              >
                {tr('Scheduled Events', '登録済みの予定')}
              </Text>

              {selectedEvents.length ===
              0 ? (
                <Text
                  style={
                    styles.noEvents
                  }
                >
                  {tr('No events scheduled.', '予定はありません。')}
                </Text>
              ) : (
                selectedEvents.map(
                  (event) => (
                    <View
                      key={
                        event.id
                      }
                      style={
                        styles.eventItem
                      }
                    >
                      <View
                        style={[
                          styles.eventStripe,
                          {
                            backgroundColor:
                              categoryColors[
                                event.category
                              ],
                          },
                        ]}
                      />

                      <View
                        style={
                          styles.eventInfo
                        }
                      >
                        <Text
                          style={
                            styles.eventName
                          }
                        >
                          {event.title}
                        </Text>

                        <Text
                          style={
                            styles.eventDetails
                          }
                        >
                          {categoryLabels[
                            event.category
                          ]}
                        </Text>

                        {/* WORK DETAILS */}

                        {event.category ===
                          'work' &&
                          event.startTime &&
                          event.endTime && (
                            <>
                              <Text
                                style={
                                  styles.eventDetails
                                }
                              >
                                {displayTime(
                                  event.startTime
                                )}
                                {' – '}
                                {displayTime(
                                  event.endTime
                                )}
                              </Text>

                              {event.breakMinutes !==
                              undefined ? (
                                <>
                                  <Text
                                    style={
                                      styles.eventDetails
                                    }
                                  >
                                    {tr("Break:", "休憩:")}{' '}
                                    {displayBreakDuration(
                                      event.breakMinutes
                                    )}
                                    {event.breakPaid
                                      ? tr(' (paid)', '（有給）')
                                      : tr(' (unpaid)', '（無給）')}
                                  </Text>

                                  <Text
                                    style={
                                      styles.countedHours
                                    }
                                  >
                                    {tr("Counted:", "実働:")}{' '}
                                    {formatHours(
                                      calculateNetShiftHours(
                                        event.startTime,
                                        event.endTime,
                                        event.breakMinutes,
                                        event.breakPaid ??
                                          false
                                      )
                                    )}
                                  </Text>
                                </>
                              ) : (
                                <Text
                                  style={
                                    styles.eventDetails
                                  }
                                >
                                  {tr("Break not recorded", "休憩の記録はありません")}
                                </Text>
                              )}
                            </>
                          )}

                        {/* FINANCIAL DETAILS */}

                        {event.amount !==
                          undefined && (
                          <Text
                            style={
                              styles.eventDetails
                            }
                          >
                            {formatMoney(
                              event.amount,
                              getEventCurrency(
                                event
                              )
                            )}
                          </Text>
                        )}

                        {/* RECURRENCE */}

                        {event.recurring !==
                          'none' && (
                          <Text
                            style={
                              styles.eventDetails
                            }
                          >
                            {recurrenceLabels[
                              event.recurring
                            ]}
                          </Text>
                        )}

                        {event.seriesId && (
                          <Text
                            style={
                              styles.eventDetails
                            }
                          >
                            {tr('Customized occurrence', '個別に変更された予定')}
                          </Text>
                        )}

                        {/* NOTES */}

                        {event.notes && (
                          <Text
                            style={
                              styles.eventDetails
                            }
                          >
                            {event.notes}
                          </Text>
                        )}
                      </View>

                      {/* EDIT / DELETE */}

                      <View
                        style={{
                          alignItems:
                            'flex-end',
                          gap: 12,
                        }}
                      >
                        {event.category ===
                          'work' && (
                          <Pressable
                            onPress={() =>
                              openShiftEditor(
                                event
                              )
                            }
                          >
                            <Text
                              style={{
                                fontSize: 13,
                                fontWeight:
                                  '700',
                                color:
                                  '#2563EB',
                              }}
                            >
                              {tr('Edit', '編集')}
                            </Text>
                          </Pressable>
                        )}

                        <Pressable
                          onPress={() =>
                            deleteEvent(
                              event
                            )
                          }
                        >
                          <Text
                            style={
                              styles.deleteText
                            }
                          >
                            {tr('Delete', '削除')}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  )
                )
              )}

              {/* ADD EVENT */}

              <Text
                style={
                  styles.sectionTitle
                }
              >
                {tr('Add New Event', '予定を追加')}
              </Text>

              {/* CATEGORY */}

              <Text
                style={
                  styles.fieldLabel
                }
              >
                {tr('Category', 'カテゴリー')}
              </Text>

              <Pressable
                style={
                  styles.dropdownButton
                }
                onPress={() => {
                  setCategoryOpen(
                    !categoryOpen
                  );

                  setBreakOpen(false);
                }}
              >
                <Text
                  style={
                    styles.dropdownText
                  }
                >
                  {categoryLabels[
                    eventCategory
                  ]}
                </Text>

                <Text
                  style={
                    styles.dropdownArrow
                  }
                >
                  {categoryOpen
                    ? '⌃'
                    : '⌄'}
                </Text>
              </Pressable>

              {categoryOpen && (
                <View
                  style={
                    styles.dropdownList
                  }
                >
                  {categories.map(
                    (category) => (
                      <Pressable
                        key={
                          category
                        }
                        style={
                          styles.dropdownOption
                        }
                        onPress={() => {
                          setEventCategory(
                            category
                          );

                          setCategoryOpen(
                            false
                          );

                          setFormError('');
                        }}
                      >
                        <View
                          style={[
                            styles.legendDot,
                            {
                              backgroundColor:
                                categoryColors[
                                  category
                                ],
                            },
                          ]}
                        />

                        <Text
                          style={
                            styles.dropdownText
                          }
                        >
                          {categoryLabels[
                            category
                          ]}
                        </Text>
                      </Pressable>
                    )
                  )}
                </View>
              )}

              {/* EVENT NAME */}

              <Text
                style={
                  styles.fieldLabel
                }
              >
                {eventCategory ===
                'work'
                  ? tr('Shift Name', 'シフト名')
                  : eventCategory ===
                    'income'
                  ? tr('Income Source', '収入名')
                  : eventCategory ===
                    'bill'
                  ? tr('Bill Name', '支出名')
                  : tr('Note Title', 'メモのタイトル')}
              </Text>

              <TextInput
                style={styles.input}
                placeholder={
                  eventCategory ===
                  'work'
                    ? tr('Work', '仕事')
                    : eventCategory ===
                      'income'
                    ? tr('Paycheck', '給料')
                    : eventCategory ===
                      'bill'
                    ? tr('Car payment', '車の支払い')
                    : tr('Personal reminder', '個人メモ')
                }
                placeholderTextColor="#9CA3AF"
                value={eventTitle}
                onChangeText={
                  setEventTitle
                }
              />

              {/* -----------------------------------
                  WORK FORM
              ----------------------------------- */}

              {eventCategory ===
                'work' && (
                <>
                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    {tr('Schedule Type', '登録方法')}
                  </Text>

                  <View
                    style={
                      styles.modeRow
                    }
                  >
                    <Pressable
                      style={[
                        styles.modeButton,
                        workMode ===
                          'single' &&
                          styles.activeMode,
                      ]}
                      onPress={() =>
                        setWorkMode(
                          'single'
                        )
                      }
                    >
                      <Text
                        style={[
                          styles.modeText,
                          workMode ===
                            'single' &&
                            styles.activeModeText,
                        ]}
                      >
                        {tr('Single Day', '1日だけ')}
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.modeButton,
                        workMode ===
                          'range' &&
                          styles.activeMode,
                      ]}
                      onPress={() =>
                        setWorkMode(
                          'range'
                        )
                      }
                    >
                      <Text
                        style={[
                          styles.modeText,
                          workMode ===
                            'range' &&
                            styles.activeModeText,
                        ]}
                      >
                        {tr('Date Range', '期間を指定')}
                      </Text>
                    </Pressable>
                  </View>

                  {workMode ===
                  'single' ? (
                    <View
                      style={
                        styles.singleDayBox
                      }
                    >
                      <Text
                        style={
                          styles.singleDayText
                        }
                      >
                        {tr("Shift date:", "勤務日:")}{' '}
                        {formatDate(selectedKey, ja ? 'ja-JP' : 'en-US')}
                      </Text>
                    </View>
                  ) : (
                    <>
                      {/* DATE RANGE */}

                      <View
                        style={
                          styles.timeRow
                        }
                      >
                        <View
                          style={
                            styles.timeColumn
                          }
                        >
                          <Text
                            style={
                              styles.fieldLabel
                            }
                          >
                            {tr('Start Date', '開始日')}
                          </Text>

                          <Pressable
                            style={
                              styles.timeButton
                            }
                            onPress={() =>
                              openPicker(
                                'rangeStart'
                              )
                            }
                          >
                            <Text
                              style={
                                styles.timeText
                              }
                            >
                              {formatDate(rangeStart, ja ? 'ja-JP' : 'en-US')}
                            </Text>
                          </Pressable>
                        </View>

                        <View
                          style={
                            styles.timeColumn
                          }
                        >
                          <Text
                            style={
                              styles.fieldLabel
                            }
                          >
                            {tr('End Date', '終了日')}
                          </Text>

                          <Pressable
                            style={
                              styles.timeButton
                            }
                            onPress={() =>
                              openPicker(
                                'rangeEnd'
                              )
                            }
                          >
                            <Text
                              style={
                                styles.timeText
                              }
                            >
                              {formatDate(rangeEnd, ja ? 'ja-JP' : 'en-US')}
                            </Text>
                          </Pressable>
                        </View>
                      </View>

                      {/* WEEKDAY SELECTOR */}

                      <Text
                        style={
                          styles.fieldLabel
                        }
                      >
                        {tr('Days You Work', '勤務する曜日')}
                      </Text>

                      <View
                        style={
                          styles.weekdaySelector
                        }
                      >
                        {weekdays.map(
                          (
                            day,
                            index
                          ) => {
                            const active =
                              selectedWeekdays.includes(
                                index
                              );

                            return (
                              <Pressable
                                key={
                                  day
                                }
                                style={[
                                  styles.weekdayButton,
                                  active &&
                                    styles.activeWeekday,
                                ]}
                                onPress={() =>
                                  toggleWeekday(
                                    index
                                  )
                                }
                              >
                                <Text
                                  style={[
                                    styles.weekdayButtonText,
                                    active &&
                                      styles.activeWeekdayText,
                                  ]}
                                >
                                  {day}
                                </Text>
                              </Pressable>
                            );
                          }
                        )}
                      </View>
                    </>
                  )}

                  {/* SHIFT TIMES */}

                  <View
                    style={
                      styles.timeRow
                    }
                  >
                    <View
                      style={
                        styles.timeColumn
                      }
                    >
                      <Text
                        style={
                          styles.fieldLabel
                        }
                      >
                        {tr('From', '開始')}
                      </Text>

                      <Pressable
                        style={
                          styles.timeButton
                        }
                        onPress={() =>
                          openPicker(
                            'startTime'
                          )
                        }
                      >
                        <Text
                          style={
                            styles.timeText
                          }
                        >
                          {displayTime(
                            startTime
                          )}
                        </Text>
                      </Pressable>
                    </View>

                    <View
                      style={
                        styles.timeColumn
                      }
                    >
                      <Text
                        style={
                          styles.fieldLabel
                        }
                      >
                        {tr('To', '終了')}
                      </Text>

                      <Pressable
                        style={
                          styles.timeButton
                        }
                        onPress={() =>
                          openPicker(
                            'endTime'
                          )
                        }
                      >
                        <Text
                          style={
                            styles.timeText
                          }
                        >
                          {displayTime(
                            endTime
                          )}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <Text
                    style={
                      styles.hint
                    }
                  >
                    {tr("An earlier end time means the shift finishes the next day.", "終了時刻が開始時刻より早い場合、翌日に終了するシフトとして扱います。")}
                  </Text>

                  {/* BREAK DURATION */}

                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    {tr('Break Duration', '休憩時間')}
                  </Text>

                  <Pressable
                    style={
                      styles.dropdownButton
                    }
                    onPress={() => {
                      setBreakOpen(
                        !breakOpen
                      );

                      setCategoryOpen(
                        false
                      );
                    }}
                  >
                    <Text
                      style={
                        styles.dropdownText
                      }
                    >
                      {breakChoice ===
                      'default'
                        ? `${tr("Default", "標準")} (${defaultBreakLabel})`
                        : displayBreakDuration(
                            breakChoice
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
                      <Pressable
                        style={
                          styles.dropdownOption
                        }
                        onPress={() => {
                          setBreakChoice(
                            'default'
                          );

                          setBreakOpen(
                            false
                          );
                        }}
                      >
                        <Text
                          style={
                            styles.dropdownText
                          }
                        >
                          {tr("Default", "標準")} (
                          {defaultBreakLabel}
                          )
                        </Text>

                        {breakChoice ===
                          'default' && (
                          <Text
                            style={
                              styles.checkmark
                            }
                          >
                            ✓
                          </Text>
                        )}
                      </Pressable>

                      {BREAK_OPTIONS.map(
                        (option) => (
                          <Pressable
                            key={
                              option.minutes
                            }
                            style={
                              styles.dropdownOption
                            }
                            onPress={() => {
                              setBreakChoice(
                                option.minutes
                              );

                              setBreakOpen(
                                false
                              );
                            }}
                          >
                            <Text
                              style={
                                styles.dropdownText
                              }
                            >
                              {displayBreakDuration(option.minutes)}
                            </Text>

                            {breakChoice ===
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

                  <Text
                    style={
                      styles.hint
                    }
                  >
                    {tr("Uses your Settings default unless you select another duration.", "特に選択しなければ設定の標準休憩時間を使います。")}
                  </Text>

                  {/* BREAK TYPE */}

                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    {tr('Break Type', '休憩の種類')}
                  </Text>

                  <View
                    style={
                      styles.modeRow
                    }
                  >
                    <Pressable
                      style={[
                        styles.modeButton,
                        !breakPaid &&
                          styles.activeMode,
                      ]}
                      onPress={() =>
                        setBreakPaid(
                          false
                        )
                      }
                    >
                      <Text
                        style={[
                          styles.modeText,
                          !breakPaid &&
                            styles.activeModeText,
                        ]}
                      >
                        {tr('Unpaid', '無給')}
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.modeButton,
                        breakPaid &&
                          styles.activeMode,
                      ]}
                      onPress={() =>
                        setBreakPaid(
                          true
                        )
                      }
                    >
                      <Text
                        style={[
                          styles.modeText,
                          breakPaid &&
                            styles.activeModeText,
                        ]}
                      >
                        {tr('Paid', '有給')}
                      </Text>
                    </Pressable>
                  </View>

                  {/* HOURS PREVIEW */}

                  <View
                    style={
                      styles.hoursPreview
                    }
                  >
                    <Text
                      style={
                        styles.previewLabel
                      }
                    >
                      {tr('SHIFT HOURS', '勤務時間')}
                    </Text>

                    <View
                      style={
                        styles.hoursRow
                      }
                    >
                      <Text
                        style={
                          styles.previewDescription
                        }
                      >
                        {tr('Shift duration', '勤務時間（休憩前）')}
                      </Text>

                      <Text
                        style={
                          styles.hoursValue
                        }
                      >
                        {formatHours(
                          grossShiftMinutes /
                            60
                        )}
                      </Text>
                    </View>

                    <View
                      style={
                        styles.hoursRow
                      }
                    >
                      <Text
                        style={
                          styles.previewDescription
                        }
                      >
                        {tr('Unpaid break', '無給休憩')}
                      </Text>

                      <Text
                        style={
                          styles.hoursValue
                        }
                      >
                        {breakPaid
                          ? tr('0 min','0分')
                          : ja ? `${effectiveBreakMinutes}分` : `${effectiveBreakMinutes} min`}
                      </Text>
                    </View>

                    <View
                      style={
                        styles.hoursDivider
                      }
                    />

                    <View
                      style={
                        styles.hoursRow
                      }
                    >
                      <Text
                        style={
                          styles.netLabel
                        }
                      >
                        {tr('Counted hours', '実働時間')}
                      </Text>

                      <Text
                        style={
                          styles.netValue
                        }
                      >
                        {formatHours(
                          netShiftHours
                        )}
                      </Text>
                    </View>
                  </View>

                  {!breakIsValid && (
                    <Text
                      style={
                        styles.errorText
                      }
                    >
                      {tr("An unpaid break cannot be longer than the shift.", "無給休憩は勤務時間より長くできません。")}
                    </Text>
                  )}

                  {/* RANGE PREVIEW */}

                  {workMode ===
                    'range' && (
                    <View
                      style={
                        styles.previewBox
                      }
                    >
                      <Text
                        style={
                          styles.previewLabel
                        }
                      >
                        {tr('SHIFT PREVIEW', 'シフトの確認')}
                      </Text>

                      {!validRange ? (
                        <Text
                          style={
                            styles.errorText
                          }
                        >
                          {tr("Select a valid range of 366 days or less.", "366日以内の有効な期間を選択してください。")}
                        </Text>
                      ) : (
                        <>
                          <Text
                            style={
                              styles.previewCount
                            }
                          >
                            {matchingWorkDates.length}{' '}
                            {tr('shifts', '件のシフト')}
                          </Text>

                          <Text
                            style={
                              styles.previewDescription
                            }
                          >
                            {formatDate(rangeStart, ja ? 'ja-JP' : 'en-US')}
                            {' – '}
                            {formatDate(rangeEnd, ja ? 'ja-JP' : 'en-US')}
                          </Text>

                          <Text
                            style={
                              styles.previewDescription
                            }
                          >
                            {displayTime(
                              startTime
                            )}
                            {' – '}
                            {displayTime(
                              endTime
                            )}
                          </Text>

                          <Text
                            style={
                              styles.previewDescription
                            }
                          >
                            {tr("Counted per shift:", "1シフトの実働:")}{' '}
                            {formatHours(
                              netShiftHours
                            )}
                          </Text>

                          {matchingWorkDates.length >
                            0 && (
                            <Text
                              style={
                                styles.previewDescription
                              }
                            >
                              {tr("First shift:", "最初のシフト:")}{' '}
                              {formatDate(matchingWorkDates[
                                  0
                                ], ja ? 'ja-JP' : 'en-US')}
                            </Text>
                          )}
                        </>
                      )}
                    </View>
                  )}
                </>
              )}

              {/* -----------------------------------
                  FINANCIAL FORM
              ----------------------------------- */}

              {(eventCategory ===
                'income' ||
                eventCategory ===
                  'bill') && (
                <>
                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    {tr("Amount (", "金額 (")}{currency})
                  </Text>

                  <TextInput
                    style={
                      styles.input
                    }
                    placeholder={
                      currency ===
                        'JPY' ||
                      currency ===
                        'KRW'
                        ? '0'
                        : '0.00'
                    }
                    placeholderTextColor="#9CA3AF"
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={
                      setAmount
                    }
                  />

                  <Text
                    style={
                      styles.hint
                    }
                  >
                    {tr("New entries use your preferred currency from Settings.", "新しい予定には設定で選んだ通貨を使います。")}
                  </Text>

                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    {tr('Recurring', '繰り返し')}
                  </Text>

                  <View
                    style={
                      styles.recurrenceList
                    }
                  >
                    {recurrenceOptions.map(
                      (option) => (
                        <Pressable
                          key={
                            option
                          }
                          style={[
                            styles.recurrenceButton,
                            recurring ===
                              option &&
                              styles.activeRecurrence,
                          ]}
                          onPress={() =>
                            setRecurring(
                              option
                            )
                          }
                        >
                          <Text
                            style={[
                              styles.recurrenceText,
                              recurring ===
                                option &&
                                styles.activeRecurrenceText,
                            ]}
                          >
                            {recurrenceLabels[
                              option
                            ]}
                          </Text>
                        </Pressable>
                      )
                    )}
                  </View>
                </>
              )}

              {/* NOTES */}

              {(eventCategory ===
                'work' ||
                eventCategory ===
                  'note') && (
                <>
                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    {tr('Notes (optional)', 'メモ（任意）')}
                  </Text>

                  <TextInput
                    style={[
                      styles.input,
                      styles.notesInput,
                    ]}
                    placeholder={tr('Additional details...', '詳しい内容...')}
                    placeholderTextColor="#9CA3AF"
                    multiline
                    textAlignVertical="top"
                    value={notes}
                    onChangeText={
                      setNotes
                    }
                  />
                </>
              )}

              {/* IOS DATE PICKER */}

              {Platform.OS ===
                'ios' &&
                iosPicker !== null && (
                  <View>
                    <DateTimePicker
                      value={
                        getPickerValue(
                          iosPicker
                        )
                      }
                      mode={
                        iosPicker ===
                          'rangeStart' ||
                        iosPicker ===
                          'rangeEnd'
                          ? 'date'
                          : 'time'
                      }
                      display="spinner"
                      onChange={(
                        _,
                        date
                      ) => {
                        if (
                          date
                        ) {
                          updatePickerValue(
                            iosPicker,
                            date
                          );
                        }
                      }}
                    />

                    <Pressable
                      style={
                        styles.doneButton
                      }
                      onPress={() =>
                        setIosPicker(
                          null
                        )
                      }
                    >
                      <Text
                        style={
                          styles.doneText
                        }
                      >
                        {tr('Done', '完了')}
                      </Text>
                    </Pressable>
                  </View>
                )}

              {/* FORM ERROR */}

              {formError !==
                '' && (
                <Text
                  style={
                    styles.errorText
                  }
                >
                  {formError}
                </Text>
              )}

              {/* ADD BUTTON */}

              <Pressable
                style={
                  styles.addButton
                }
                onPress={
                  addEvent
                }
              >
                <Text
                  style={
                    styles.addButtonText
                  }
                >
                  {eventCategory ===
                    'work' &&
                  workMode ===
                    'range'
                    ? `${tr("Add", "追加")} ${matchingWorkDates.length} ${tr("Shifts", "件のシフト")}`
                    : tr('Add Event', '予定を追加')}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* -----------------------------------
          WORK SHIFT EDITOR
      ----------------------------------- */}

      {shiftToEdit !== null && (
        <WorkShiftEditor
          key={
            shiftToEdit.id
          }
          event={
            shiftToEdit
          }
          onSave={
            saveEditedShift
          }
          onCancel={
            cancelShiftEditing
          }
        />
      )}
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
      backgroundColor:
        colors.background,
    },

    scrollContent: {
      paddingBottom: 30,
    },

    loadingContainer: {
      flex: 1,
      justifyContent:
        'center',
      alignItems:
        'center',
      gap: 16,
    },

    header: {
      padding: 20,
      alignItems:
        'center',
    },

    title: {
      fontSize: 28,
      fontWeight:
        'bold',
      color:
        colors.text,
    },

    subtitle: {
      fontSize: 14,
      color:
        colors.secondaryText,
      marginTop: 5,
    },

    monthHeader: {
      flexDirection:
        'row',
      justifyContent:
        'space-between',
      alignItems:
        'center',
      paddingHorizontal:
        20,
      paddingVertical:
        15,
    },

    monthTitle: {
      fontSize: 22,
      fontWeight:
        'bold',
      color:
        colors.text,
    },

    arrowButton: {
      width: 40,
      height: 40,
      backgroundColor:
        colors.border,
      borderRadius: 8,
      alignItems:
        'center',
      justifyContent:
        'center',
    },

    arrowText: {
      fontSize: 30,
      color:
        colors.text,
    },

    weekdays: {
      flexDirection:
        'row',
      paddingHorizontal:
        12,
      marginBottom: 10,
    },

    weekdayText: {
      width:
        '14.2857%',
      fontSize: 13,
      fontWeight:
        '600',
      textAlign:
        'center',
      color:
        colors.secondaryText,
    },

    calendarGrid: {
      flexDirection:
        'row',
      flexWrap:
        'wrap',
      paddingHorizontal:
        12,
    },

    dayCell: {
      width:
        '14.2857%',
      height: 88,
      padding: 3,
      borderWidth:
        0.5,
      borderColor:
        colors.fieldBorder,
    },

    selectedDay: {
      backgroundColor:
        colors.accentSoft,
      borderColor:
        colors.accent,
      borderWidth:
        1.5,
    },

    dayNumber: {
      fontSize: 14,
      fontWeight:
        '600',
      color:
        colors.text,
      textAlign:
        'center',
      marginBottom: 5,
    },

    eventChip: {
      borderRadius: 3,
      paddingHorizontal:
        2,
      paddingVertical:
        3,
      marginBottom: 3,
    },

    eventChipText: {
      fontSize: 9,
      fontWeight:
        '600',
      color:
        colors.buttonText,
    },

    moreText: {
      fontSize: 9,
      textAlign:
        'center',
      color:
        colors.secondaryText,
    },

    legend: {
      flexDirection:
        'row',
      flexWrap:
        'wrap',
      justifyContent:
        'center',
      padding: 15,
      gap: 12,
    },

    legendItem: {
      flexDirection:
        'row',
      alignItems:
        'center',
      gap: 5,
    },

    legendDot: {
      width: 9,
      height: 9,
      borderRadius: 5,
    },

    legendText: {
      fontSize: 11,
      color:
        colors.secondaryText,
    },

    helperText: {
      textAlign:
        'center',
      fontSize: 13,
      color:
        colors.secondaryText,
    },

    modalOverlay: {
      flex: 1,
      backgroundColor:
        'rgba(0,0,0,0.45)',
      justifyContent:
        'flex-end',
    },

    modalContainer: {
      backgroundColor:
        colors.card,
      maxHeight:
        '85%',
      borderTopLeftRadius:
        24,
      borderTopRightRadius:
        24,
    },

    modalContent: {
      padding: 20,
      paddingBottom: 40,
    },

    modalHeader: {
      flexDirection:
        'row',
      justifyContent:
        'space-between',
      alignItems:
        'center',
      marginBottom: 25,
    },

    modalTitle: {
      fontSize: 23,
      fontWeight:
        'bold',
      color:
        colors.text,
    },

    modalSubtitle: {
      fontSize: 14,
      color:
        colors.secondaryText,
      marginTop: 5,
    },

    closeText: {
      fontSize: 23,
      color:
        colors.secondaryText,
      padding: 5,
    },

    sectionTitle: {
      fontSize: 17,
      fontWeight:
        'bold',
      color:
        colors.text,
      marginTop: 8,
      marginBottom: 12,
    },

    noEvents: {
      fontSize: 14,
      color:
        colors.secondaryText,
      marginBottom: 20,
    },

    eventItem: {
      flexDirection:
        'row',
      alignItems:
        'center',
      gap: 10,
      padding: 12,
      borderRadius: 8,
      backgroundColor:
        colors.subtle,
      marginBottom: 10,
    },

    eventStripe: {
      width: 5,
      height: 38,
      borderRadius: 3,
    },

    eventInfo: {
      flex: 1,
    },

    eventName: {
      fontSize: 15,
      fontWeight:
        '600',
      color:
        colors.text,
    },

    eventDetails: {
      fontSize: 12,
      color:
        colors.secondaryText,
      marginTop: 4,
    },

    countedHours: {
      fontSize: 13,
      color:
        colors.positive,
      fontWeight:
        '700',
      marginTop: 5,
    },

    deleteText: {
      fontSize: 13,
      fontWeight:
        '600',
      color:
        colors.negative,
    },

    fieldLabel: {
      fontSize: 14,
      fontWeight:
        '600',
      color:
        colors.text,
      marginTop: 12,
      marginBottom: 7,
    },

    input: {
      borderWidth: 1,
      borderColor:
        colors.fieldBorder,
      borderRadius: 8,
      padding: 12,
      color:
        colors.text,
      fontSize: 15,
    },

    dropdownButton: {
      borderWidth: 1,
      borderColor:
        colors.fieldBorder,
      borderRadius: 8,
      padding: 14,
      flexDirection:
        'row',
      justifyContent:
        'space-between',
      alignItems:
        'center',
    },

    dropdownText: {
      fontSize: 14,
      color:
        colors.text,
      flexShrink: 1,
    },

    dropdownArrow: {
      fontSize: 18,
      color:
        colors.secondaryText,
    },

    dropdownList: {
      borderWidth: 1,
      borderColor:
        colors.fieldBorder,
      borderRadius: 8,
      marginTop: 5,
      overflow:
        'hidden',
    },

    dropdownOption: {
      flexDirection:
        'row',
      alignItems:
        'center',
      justifyContent:
        'space-between',
      padding: 14,
      gap: 10,
      borderBottomWidth:
        0.5,
      borderBottomColor:
        colors.border,
    },

    checkmark: {
      fontSize: 18,
      color:
        colors.positive,
      fontWeight:
        'bold',
    },

    modeRow: {
      flexDirection:
        'row',
      gap: 10,
    },

    modeButton: {
      flex: 1,
      padding: 13,
      backgroundColor:
        colors.border,
      borderRadius: 8,
      alignItems:
        'center',
    },

    activeMode: {
      backgroundColor:
        colors.accent,
    },

    modeText: {
      fontSize: 14,
      fontWeight:
        '600',
      color:
        colors.text,
    },

    activeModeText: {
      color:
        colors.buttonText,
    },

    singleDayBox: {
      backgroundColor:
        colors.subtle,
      borderRadius: 8,
      padding: 14,
      marginTop: 12,
    },

    singleDayText: {
      fontSize: 14,
      color:
        colors.text,
    },

    timeRow: {
      flexDirection:
        'row',
      gap: 12,
    },

    timeColumn: {
      flex: 1,
    },

    timeButton: {
      borderWidth: 1,
      borderColor:
        colors.fieldBorder,
      borderRadius: 8,
      padding: 12,
      alignItems:
        'center',
      justifyContent:
        'center',
      minHeight: 48,
    },

    timeText: {
      fontSize: 14,
      fontWeight:
        '600',
      color:
        colors.text,
      textAlign:
        'center',
    },

    weekdaySelector: {
      flexDirection:
        'row',
      gap: 4,
      marginBottom: 8,
    },

    weekdayButton: {
      flex: 1,
      minHeight: 42,
      paddingVertical:
        12,
      alignItems:
        'center',
      backgroundColor:
        colors.border,
      borderRadius: 6,
    },

    activeWeekday: {
      backgroundColor:
        colors.accent,
    },

    weekdayButtonText: {
      fontSize: 11,
      fontWeight:
        '600',
      color:
        colors.text,
    },

    activeWeekdayText: {
      color:
        colors.buttonText,
    },

    hint: {
      fontSize: 12,
      color:
        colors.secondaryText,
      lineHeight: 18,
      marginTop: 9,
    },

    hoursPreview: {
      backgroundColor:
        colors.subtle,
      borderRadius: 12,
      padding: 15,
      marginTop: 18,
      gap: 10,
    },

    hoursRow: {
      flexDirection:
        'row',
      justifyContent:
        'space-between',
      alignItems:
        'center',
    },

    hoursValue: {
      fontSize: 13,
      color:
        colors.text,
      fontWeight:
        '600',
    },

    hoursDivider: {
      height: 1,
      backgroundColor:
        colors.fieldBorder,
    },

    netLabel: {
      fontSize: 14,
      fontWeight:
        '700',
      color:
        colors.text,
    },

    netValue: {
      fontSize: 20,
      fontWeight:
        'bold',
      color:
        colors.positive,
    },

    previewBox: {
      backgroundColor:
        colors.subtle,
      borderRadius: 12,
      padding: 15,
      marginTop: 18,
      gap: 5,
    },

    previewLabel: {
      fontSize: 11,
      fontWeight:
        '700',
      color:
        colors.secondaryText,
    },

    previewCount: {
      fontSize: 24,
      fontWeight:
        'bold',
      color:
        colors.text,
    },

    previewDescription: {
      fontSize: 13,
      color:
        colors.secondaryText,
    },

    recurrenceList: {
      flexDirection:
        'row',
      flexWrap:
        'wrap',
      gap: 8,
    },

    recurrenceButton: {
      backgroundColor:
        colors.border,
      borderRadius: 8,
      paddingHorizontal:
        12,
      paddingVertical:
        10,
    },

    activeRecurrence: {
      backgroundColor:
        colors.accent,
    },

    recurrenceText: {
      fontSize: 13,
      fontWeight:
        '600',
      color:
        colors.text,
    },

    activeRecurrenceText: {
      color:
        colors.buttonText,
    },

    notesInput: {
      minHeight: 80,
    },

    errorText: {
      fontSize: 13,
      color:
        colors.negative,
      marginVertical:
        10,
    },

    doneButton: {
      alignItems:
        'center',
      padding: 10,
    },

    doneText: {
      color:
        colors.accent,
      fontWeight:
        'bold',
    },

    addButton: {
      backgroundColor:
        colors.accent,
      borderRadius: 8,
      padding: 15,
      alignItems:
        'center',
      marginTop: 20,
    },

    addButtonText: {
      fontSize: 15,
      fontWeight:
        'bold',
      color:
        colors.buttonText,
    },
    });
}
