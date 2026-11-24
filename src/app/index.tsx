
import {
  useCallback,
  useEffect,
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

import {
  loadEvents,
  saveEvents,
  type CalendarEvent,
  type EventCategory,
  type Recurrence,
} from '@/storage/events';

import {
  DEFAULT_CURRENCY,
  formatCurrency,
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

const categoryLabels: Record<EventCategory, string> = {
  work: 'Work Shift',
  income: 'Income',
  bill: 'Bills & Expenses',
  note: 'Notes',
};

const recurrenceLabels: Record<Recurrence, string> = {
  none: 'One time',
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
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

const weekdays = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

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

function formatDate(key: string): string {
  return parseDateKey(key).toLocaleDateString(
    'en-US',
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

function formatTime(time: string): string {
  return timeToDate(time).toLocaleTimeString(
    'en-US',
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
              'Unable to refresh saved events.'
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
      .then(() => saveEvents(events))
      .then(() => {
        setStorageError('');
      })
      .catch((error) => {
        console.error(
          'Saving Calendar events failed:',
          error
        );

        setStorageError(
          'Could not save the latest changes.'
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
      'en-US',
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
    formatBreakDuration(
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
        'Please enter an event name.'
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
          'An unpaid break cannot be longer than the shift.'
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
            'Choose a date range of 366 days or less.'
          );
          return;
        }

        if (
          selectedWeekdays.length === 0
        ) {
          setFormError(
            'Select at least one weekday.'
          );
          return;
        }

        datesToAdd =
          matchingWorkDates;

        if (
          datesToAdd.length === 0
        ) {
          setFormError(
            'No shifts match the selected days.'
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
        amount.trim();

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
            ? 'Enter an amount greater than zero without decimals.'
            : 'Enter a valid amount greater than zero.'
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
        'Delete Event',
        `Delete "${event.title}"?`,
        [
          {
            text: 'Cancel',
            style: 'cancel',
          },
          {
            text: 'Delete',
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
      'Delete Recurring Event',
      `How would you like to delete "${event.title}"?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'This Occurrence',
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
          text: 'Entire Series',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Delete Entire Series?',
              'This removes the recurring schedule and all its customized occurrences.',
              [
                {
                  text: 'Cancel',
                  style: 'cancel',
                },
                {
                  text: 'Delete Series',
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
                Loading calendar...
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
        {/* HEADER */}

        <View
          style={styles.header}
        >
          <Text
            style={styles.title}
          >
            Shift & Pay
          </Text>

          <Text
            style={styles.subtitle}
          >
            Work • Money • Life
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
                          more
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
          Tap a date to view or add events.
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
                    {monthName}{' '}
                    {selectedDay},
                    {' '}
                    {year}
                  </Text>

                  <Text
                    style={
                      styles.modalSubtitle
                    }
                  >
                    Daily Events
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
                Scheduled Events
              </Text>

              {selectedEvents.length ===
              0 ? (
                <Text
                  style={
                    styles.noEvents
                  }
                >
                  No events scheduled.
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
                                {formatTime(
                                  event.startTime
                                )}
                                {' – '}
                                {formatTime(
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
                                    Break:{' '}
                                    {formatBreakDuration(
                                      event.breakMinutes
                                    )}
                                    {event.breakPaid
                                      ? ' (paid)'
                                      : ' (unpaid)'}
                                  </Text>

                                  <Text
                                    style={
                                      styles.countedHours
                                    }
                                  >
                                    Counted:{' '}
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
                                  Break not
                                  recorded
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
                            Customized occurrence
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
                              Edit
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
                            Delete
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
                Add New Event
              </Text>

              {/* CATEGORY */}

              <Text
                style={
                  styles.fieldLabel
                }
              >
                Category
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
                  ? 'Shift Name'
                  : eventCategory ===
                    'income'
                  ? 'Income Source'
                  : eventCategory ===
                    'bill'
                  ? 'Bill Name'
                  : 'Note Title'}
              </Text>

              <TextInput
                style={styles.input}
                placeholder={
                  eventCategory ===
                  'work'
                    ? 'Work'
                    : eventCategory ===
                      'income'
                    ? 'Paycheck'
                    : eventCategory ===
                      'bill'
                    ? 'Car payment'
                    : 'Personal reminder'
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
                    Schedule Type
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
                        Single Day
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
                        Date Range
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
                        Shift date:{' '}
                        {formatDate(
                          selectedKey
                        )}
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
                            Start Date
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
                              {formatDate(
                                rangeStart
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
                            End Date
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
                              {formatDate(
                                rangeEnd
                              )}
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
                        Days You Work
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
                        From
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
                          {formatTime(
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
                        To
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
                          {formatTime(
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
                    An earlier end time
                    means the shift finishes
                    the next day.
                  </Text>

                  {/* BREAK DURATION */}

                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    Break Duration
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
                        ? `Default (${defaultBreakLabel})`
                        : formatBreakDuration(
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
                          Default (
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
                              {option.label}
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
                    Uses your Settings
                    default unless you
                    select another duration.
                  </Text>

                  {/* BREAK TYPE */}

                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    Break Type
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
                        Unpaid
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
                        Paid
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
                      SHIFT HOURS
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
                        Shift duration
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
                        Unpaid break
                      </Text>

                      <Text
                        style={
                          styles.hoursValue
                        }
                      >
                        {breakPaid
                          ? '0 min'
                          : `${effectiveBreakMinutes} min`}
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
                        Counted hours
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
                      An unpaid break
                      cannot be longer
                      than the shift.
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
                        SHIFT PREVIEW
                      </Text>

                      {!validRange ? (
                        <Text
                          style={
                            styles.errorText
                          }
                        >
                          Select a valid
                          range of 366
                          days or less.
                        </Text>
                      ) : (
                        <>
                          <Text
                            style={
                              styles.previewCount
                            }
                          >
                            {matchingWorkDates.length}{' '}
                            shifts
                          </Text>

                          <Text
                            style={
                              styles.previewDescription
                            }
                          >
                            {formatDate(
                              rangeStart
                            )}
                            {' – '}
                            {formatDate(
                              rangeEnd
                            )}
                          </Text>

                          <Text
                            style={
                              styles.previewDescription
                            }
                          >
                            {formatTime(
                              startTime
                            )}
                            {' – '}
                            {formatTime(
                              endTime
                            )}
                          </Text>

                          <Text
                            style={
                              styles.previewDescription
                            }
                          >
                            Counted per
                            shift:{' '}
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
                              First shift:{' '}
                              {formatDate(
                                matchingWorkDates[
                                  0
                                ]
                              )}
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
                    Amount ({currency})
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
                    New entries use
                    your preferred
                    currency from Settings.
                  </Text>

                  <Text
                    style={
                      styles.fieldLabel
                    }
                  >
                    Recurring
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
                    Notes (optional)
                  </Text>

                  <TextInput
                    style={[
                      styles.input,
                      styles.notesInput,
                    ]}
                    placeholder="Additional details..."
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
                        Done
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
                    ? `Add ${matchingWorkDates.length} Shifts`
                    : 'Add Event'}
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

const styles =
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor:
        '#F5F7FA',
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
        '#1F2937',
    },

    subtitle: {
      fontSize: 14,
      color:
        '#6B7280',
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
        '#1F2937',
    },

    arrowButton: {
      width: 40,
      height: 40,
      backgroundColor:
        '#E5E7EB',
      borderRadius: 8,
      alignItems:
        'center',
      justifyContent:
        'center',
    },

    arrowText: {
      fontSize: 30,
      color:
        '#1F2937',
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
        '#6B7280',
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
        '#D1D5DB',
    },

    selectedDay: {
      backgroundColor:
        '#DBEAFE',
      borderColor:
        '#2563EB',
      borderWidth:
        1.5,
    },

    dayNumber: {
      fontSize: 14,
      fontWeight:
        '600',
      color:
        '#1F2937',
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
        '#FFFFFF',
    },

    moreText: {
      fontSize: 9,
      textAlign:
        'center',
      color:
        '#6B7280',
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
        '#6B7280',
    },

    helperText: {
      textAlign:
        'center',
      fontSize: 13,
      color:
        '#6B7280',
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
        '#FFFFFF',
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
        '#1F2937',
    },

    modalSubtitle: {
      fontSize: 14,
      color:
        '#6B7280',
      marginTop: 5,
    },

    closeText: {
      fontSize: 23,
      color:
        '#6B7280',
      padding: 5,
    },

    sectionTitle: {
      fontSize: 17,
      fontWeight:
        'bold',
      color:
        '#1F2937',
      marginTop: 8,
      marginBottom: 12,
    },

    noEvents: {
      fontSize: 14,
      color:
        '#6B7280',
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
        '#F9FAFB',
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
        '#1F2937',
    },

    eventDetails: {
      fontSize: 12,
      color:
        '#6B7280',
      marginTop: 4,
    },

    countedHours: {
      fontSize: 13,
      color:
        '#16A34A',
      fontWeight:
        '700',
      marginTop: 5,
    },

    deleteText: {
      fontSize: 13,
      fontWeight:
        '600',
      color:
        '#DC2626',
    },

    fieldLabel: {
      fontSize: 14,
      fontWeight:
        '600',
      color:
        '#374151',
      marginTop: 12,
      marginBottom: 7,
    },

    input: {
      borderWidth: 1,
      borderColor:
        '#D1D5DB',
      borderRadius: 8,
      padding: 12,
      color:
        '#1F2937',
      fontSize: 15,
    },

    dropdownButton: {
      borderWidth: 1,
      borderColor:
        '#D1D5DB',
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
        '#1F2937',
      flexShrink: 1,
    },

    dropdownArrow: {
      fontSize: 18,
      color:
        '#6B7280',
    },

    dropdownList: {
      borderWidth: 1,
      borderColor:
        '#D1D5DB',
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
        '#E5E7EB',
    },

    checkmark: {
      fontSize: 18,
      color:
        '#16A34A',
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
        '#E5E7EB',
      borderRadius: 8,
      alignItems:
        'center',
    },

    activeMode: {
      backgroundColor:
        '#2563EB',
    },

    modeText: {
      fontSize: 14,
      fontWeight:
        '600',
      color:
        '#374151',
    },

    activeModeText: {
      color:
        '#FFFFFF',
    },

    singleDayBox: {
      backgroundColor:
        '#F3F4F6',
      borderRadius: 8,
      padding: 14,
      marginTop: 12,
    },

    singleDayText: {
      fontSize: 14,
      color:
        '#374151',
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
        '#D1D5DB',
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
        '#1F2937',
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
        '#E5E7EB',
      borderRadius: 6,
    },

    activeWeekday: {
      backgroundColor:
        '#2563EB',
    },

    weekdayButtonText: {
      fontSize: 11,
      fontWeight:
        '600',
      color:
        '#374151',
    },

    activeWeekdayText: {
      color:
        '#FFFFFF',
    },

    hint: {
      fontSize: 12,
      color:
        '#6B7280',
      lineHeight: 18,
      marginTop: 9,
    },

    hoursPreview: {
      backgroundColor:
        '#F0FDF4',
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
        '#374151',
      fontWeight:
        '600',
    },

    hoursDivider: {
      height: 1,
      backgroundColor:
        '#D1D5DB',
    },

    netLabel: {
      fontSize: 14,
      fontWeight:
        '700',
      color:
        '#1F2937',
    },

    netValue: {
      fontSize: 20,
      fontWeight:
        'bold',
      color:
        '#16A34A',
    },

    previewBox: {
      backgroundColor:
        '#F3F4F6',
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
        '#6B7280',
    },

    previewCount: {
      fontSize: 24,
      fontWeight:
        'bold',
      color:
        '#1F2937',
    },

    previewDescription: {
      fontSize: 13,
      color:
        '#6B7280',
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
        '#E5E7EB',
      borderRadius: 8,
      paddingHorizontal:
        12,
      paddingVertical:
        10,
    },

    activeRecurrence: {
      backgroundColor:
        '#2563EB',
    },

    recurrenceText: {
      fontSize: 13,
      fontWeight:
        '600',
      color:
        '#374151',
    },

    activeRecurrenceText: {
      color:
        '#FFFFFF',
    },

    notesInput: {
      minHeight: 80,
    },

    errorText: {
      fontSize: 13,
      color:
        '#DC2626',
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
        '#2563EB',
      fontWeight:
        'bold',
    },

    addButton: {
      backgroundColor:
        '#2563EB',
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
        '#FFFFFF',
    },
  });
