
import { useEffect, useRef, useState } from 'react';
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
import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  loadEvents,
  saveEvents,
  type CalendarEvent,
  type EventCategory,
  type Recurrence,
} from '@/storage/events';

// -----------------------------------
// CALENDAR SETTINGS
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

// -----------------------------------
// DATE FUNCTIONS
// -----------------------------------

function getDateKey(year: number, month: number, day: number) {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  return `${year}-${mm}-${dd}`;
}

function parseDateKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function addDays(key: string, amount: number) {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + amount);

  return getDateKey(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
}

function formatDate(key: string) {
  return parseDateKey(key).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function timeToDate(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date();

  date.setHours(hours, minutes, 0, 0);
  return date;
}

function formatTime(time: string) {
  return timeToDate(time).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatMoney(amount: number) {
  return '$' + amount.toFixed(2);
}

// -----------------------------------
// WORK DATE RANGE FUNCTIONS
// -----------------------------------

function getRangeLength(startKey: string, endKey: string) {
  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);

  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);

  return Math.round((end - start) / 86400000) + 1;
}

function getWorkDates(
  startKey: string,
  endKey: string,
  selectedWeekdays: number[]
) {
  const length = getRangeLength(startKey, endKey);

  if (length < 1 || length > 366) {
    return [];
  }

  const result: string[] = [];

  for (let i = 0; i < length; i++) {
    const key = addDays(startKey, i);
    const date = parseDateKey(key);

    if (selectedWeekdays.includes(date.getDay())) {
      result.push(key);
    }
  }

  return result;
}

// -----------------------------------
// RECURRING EVENT FUNCTION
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

  const start = parseDateKey(event.date);
  const target = parseDateKey(targetKey);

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

  const difference = Math.round(
    (targetUTC - startUTC) / 86400000
  );

  if (event.recurring === 'weekly') {
    return difference % 7 === 0;
  }

  if (event.recurring === 'biweekly') {
    return difference % 14 === 0;
  }

  if (event.recurring === 'monthly') {
    return target.getDate() === start.getDate();
  }

  return false;
}

// -----------------------------------
// MAIN CALENDAR SCREEN
// -----------------------------------

export default function HomeScreen() {
  const [displayDate, setDisplayDate] = useState(
    () => new Date()
  );

  const [selectedDay, setSelectedDay] = useState(
    () => new Date().getDate()
  );

  // Calendar storage
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState('');

  const saveQueue = useRef<Promise<void>>(Promise.resolve());

  // Popup
  const [modalVisible, setModalVisible] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Event form
  const [eventTitle, setEventTitle] = useState('');
  const [eventCategory, setEventCategory] =
    useState<EventCategory>('work');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Work scheduling
  const [workMode, setWorkMode] =
    useState<WorkMode>('single');

  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('17:00');

  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');

  const [selectedWeekdays, setSelectedWeekdays] =
    useState<number[]>([1, 2, 3, 4, 5]);

  // Income and Bills
  const [amount, setAmount] = useState('');
  const [recurring, setRecurring] =
    useState<Recurrence>('none');

  // iOS date/time picker
  const [iosPicker, setIosPicker] =
    useState<PickerField | null>(null);

  // -----------------------------------
  // LOAD SAVED EVENTS
  // -----------------------------------

  useEffect(() => {
    let active = true;

    async function restoreEvents() {
      try {
        const savedEvents = await loadEvents();

        if (active) {
          setEvents(savedEvents);
          setStorageReady(true);
        }
      } catch (error) {
        console.error('Loading events failed:', error);

        if (active) {
          setStorageError(
            'Unable to load saved events. Restart the app to retry.'
          );
        }
      }
    }

    restoreEvents();

    return () => {
      active = false;
    };
  }, []);

  // -----------------------------------
  // SAVE EVENTS AFTER CHANGES
  // -----------------------------------

  useEffect(() => {
    if (!storageReady) {
      return;
    }

    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(() => saveEvents(events))
      .then(() => setStorageError(''))
      .catch((error) => {
        console.error('Saving events failed:', error);
        setStorageError('Could not save the latest changes.');
      });
  }, [events, storageReady]);

  // -----------------------------------
  // MONTH CALCULATIONS
  // -----------------------------------

  const year = displayDate.getFullYear();
  const month = displayDate.getMonth();

  const monthName = displayDate.toLocaleString('en-US', {
    month: 'long',
  });

  const daysInMonth = new Date(
    year,
    month + 1,
    0
  ).getDate();

  const firstDay = new Date(year, month, 1).getDay();

  const totalCells =
    Math.ceil((firstDay + daysInMonth) / 7) * 7;

  const calendarDays = Array.from(
    { length: totalCells },
    (_, index) => {
      const day = index - firstDay + 1;

      return day >= 1 && day <= daysInMonth
        ? day
        : null;
    }
  );

  const selectedKey = getDateKey(year, month, selectedDay);

  const selectedEvents = events.filter((event) =>
    eventOccursOn(event, selectedKey)
  );

  // -----------------------------------
  // WORK RANGE PREVIEW
  // -----------------------------------

  const rangeLength =
    rangeStart && rangeEnd
      ? getRangeLength(rangeStart, rangeEnd)
      : 0;

  const validRange =
    rangeLength >= 1 && rangeLength <= 366;

  const matchingWorkDates =
    workMode === 'range' && validRange
      ? getWorkDates(
          rangeStart,
          rangeEnd,
          selectedWeekdays
        )
      : [];

  // -----------------------------------
  // CALENDAR NAVIGATION
  // -----------------------------------

  function changeMonth(direction: number) {
    setDisplayDate(new Date(year, month + direction, 1));
    setSelectedDay(1);
    setModalVisible(false);
  }

  function resetForm(dateKey: string) {
    setEventTitle('');
    setEventCategory('work');
    setNotes('');
    setFormError('');

    setWorkMode('single');
    setStartTime('08:00');
    setEndTime('17:00');

    setRangeStart(dateKey);
    setRangeEnd(addDays(dateKey, 6));

    setSelectedWeekdays([1, 2, 3, 4, 5]);

    setAmount('');
    setRecurring('none');
    setDropdownOpen(false);
    setIosPicker(null);
  }

  function openDay(day: number) {
    if (!storageReady) {
      return;
    }

    const key = getDateKey(year, month, day);

    setSelectedDay(day);
    resetForm(key);
    setModalVisible(true);
  }

  function closeModal() {
    setModalVisible(false);
    setDropdownOpen(false);
    setIosPicker(null);
  }

  function toggleWeekday(day: number) {
    setSelectedWeekdays((previous) =>
      previous.includes(day)
        ? previous.filter((value) => value !== day)
        : [...previous, day]
    );
  }

  // -----------------------------------
  // DATE AND TIME PICKER
  // -----------------------------------

  function updatePickerValue(
    field: PickerField,
    date: Date
  ) {
    if (field === 'rangeStart' || field === 'rangeEnd') {
      const key = getDateKey(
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

    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');

    const time = `${hours}:${minutes}`;

    if (field === 'startTime') {
      setStartTime(time);
    } else {
      setEndTime(time);
    }
  }

  function openPicker(field: PickerField) {
    const isDate =
      field === 'rangeStart' || field === 'rangeEnd';

    const value =
      field === 'rangeStart'
        ? parseDateKey(rangeStart)
        : field === 'rangeEnd'
        ? parseDateKey(rangeEnd)
        : field === 'startTime'
        ? timeToDate(startTime)
        : timeToDate(endTime);

    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: isDate ? 'date' : 'time',
        is24Hour: false,
        onChange: (event, selectedDate) => {
          if (
            event.type === 'set' &&
            selectedDate !== undefined
          ) {
            updatePickerValue(field, selectedDate);
          }
        },
      });
    } else {
      setIosPicker(field);
    }
  }

  function getPickerValue(field: PickerField) {
    if (field === 'rangeStart') {
      return parseDateKey(rangeStart);
    }

    if (field === 'rangeEnd') {
      return parseDateKey(rangeEnd);
    }

    return timeToDate(
      field === 'startTime' ? startTime : endTime
    );
  }

  // -----------------------------------
  // ADD EVENTS
  // -----------------------------------

  function addEvent() {
    const title = eventTitle.trim();

    if (!title) {
      setFormError('Please enter an event name.');
      return;
    }

    const timestamp = Date.now();
    const uniqueId = Math.random().toString(36).slice(2);

    // WORK EVENTS
    if (eventCategory === 'work') {
      let datesToAdd: string[];

      if (workMode === 'single') {
        datesToAdd = [selectedKey];
      } else {
        if (!validRange) {
          setFormError(
            'Choose a date range of 366 days or less.'
          );
          return;
        }

        if (selectedWeekdays.length === 0) {
          setFormError('Select at least one weekday.');
          return;
        }

        datesToAdd = matchingWorkDates;

        if (datesToAdd.length === 0) {
          setFormError('No shifts match the selected days.');
          return;
        }
      }

      const newShifts: CalendarEvent[] =
        datesToAdd.map((date, index) => ({
          id: `${timestamp}-${uniqueId}-${index}`,
          date,
          title,
          category: 'work',
          startTime,
          endTime,
          recurring: 'none',
          ...(notes.trim()
            ? { notes: notes.trim() }
            : {}),
        }));

      setEvents((previous) => [...previous, ...newShifts]);
      resetForm(selectedKey);
      return;
    }

    // INCOME AND BILL EVENTS
    let parsedAmount: number | undefined;

    if (
      eventCategory === 'income' ||
      eventCategory === 'bill'
    ) {
      const value = amount.trim();

      if (
        !/^\d+(\.\d{1,2})?$/.test(value) ||
        Number(value) <= 0 ||
        !Number.isFinite(Number(value))
      ) {
        setFormError(
          'Enter a valid amount greater than zero.'
        );
        return;
      }

      parsedAmount = Number(value);
    }

    const newEvent: CalendarEvent = {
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
        ? { amount: parsedAmount }
        : {}),
      ...(notes.trim()
        ? { notes: notes.trim() }
        : {}),
    };

    setEvents((previous) => [...previous, newEvent]);
    resetForm(selectedKey);
  }

  function deleteEvent(id: string) {
    setEvents((previous) =>
      previous.filter((event) => event.id !== id)
    );
  }

  function eventPreview(event: CalendarEvent) {
    if (event.category === 'work') {
      return `${event.title} ${event.startTime ?? ''}`;
    }

    if (event.amount !== undefined) {
      return `${event.title} ${formatMoney(event.amount)}`;
    }

    return event.title;
  }

  // -----------------------------------
  // LOADING SCREEN
  // -----------------------------------

  if (!storageReady) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          {storageError ? (
            <Text style={styles.errorText}>
              {storageError}
            </Text>
          ) : (
            <>
              <ActivityIndicator
                size="large"
                color="#2563EB"
              />
              <Text>Loading calendar...</Text>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  // -----------------------------------
  // CALENDAR UI
  // -----------------------------------

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Shift & Pay</Text>
          <Text style={styles.subtitle}>
            Work • Money • Life
          </Text>
        </View>

        {/* Month navigation */}
        <View style={styles.monthHeader}>
          <Pressable
            style={styles.arrowButton}
            onPress={() => changeMonth(-1)}
          >
            <Text style={styles.arrowText}>‹</Text>
          </Pressable>

          <Text style={styles.monthTitle}>
            {monthName} {year}
          </Text>

          <Pressable
            style={styles.arrowButton}
            onPress={() => changeMonth(1)}
          >
            <Text style={styles.arrowText}>›</Text>
          </Pressable>
        </View>

        {/* Weekdays */}
        <View style={styles.weekdays}>
          {weekdays.map((day) => (
            <Text
              key={day}
              style={styles.weekdayText}
            >
              {day}
            </Text>
          ))}
        </View>

        {/* Calendar grid */}
        <View style={styles.calendarGrid}>
          {calendarDays.map((day, index) => {
            const key =
              day !== null
                ? getDateKey(year, month, day)
                : '';

            const dayEvents =
              day !== null
                ? events.filter((event) =>
                    eventOccursOn(event, key)
                  )
                : [];

            return (
              <Pressable
                key={index}
                disabled={day === null}
                style={[
                  styles.dayCell,
                  day === selectedDay &&
                    styles.selectedDay,
                ]}
                onPress={() => {
                  if (day !== null) {
                    openDay(day);
                  }
                }}
              >
                {day !== null && (
                  <>
                    <Text style={styles.dayNumber}>
                      {day}
                    </Text>

                    {dayEvents.slice(0, 2).map((event) => (
                      <View
                        key={event.id}
                        style={[
                          styles.eventChip,
                          {
                            backgroundColor:
                              categoryColors[event.category],
                          },
                        ]}
                      >
                        <Text
                          style={styles.eventChipText}
                          numberOfLines={1}
                        >
                          {eventPreview(event)}
                        </Text>
                      </View>
                    ))}

                    {dayEvents.length > 2 && (
                      <Text style={styles.moreText}>
                        +{dayEvents.length - 2} more
                      </Text>
                    )}
                  </>
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Category legend */}
        <View style={styles.legend}>
          {categories.map((category) => (
            <View
              key={category}
              style={styles.legendItem}
            >
              <View
                style={[
                  styles.legendDot,
                  {
                    backgroundColor:
                      categoryColors[category],
                  },
                ]}
              />

              <Text style={styles.legendText}>
                {categoryLabels[category]}
              </Text>
            </View>
          ))}
        </View>

        <Text style={styles.helperText}>
          Tap a date to view or add events.
        </Text>

        {storageError !== '' && (
          <Text style={styles.errorText}>
            {storageError}
          </Text>
        )}
      </ScrollView>

      {/* -----------------------------------
          EVENT POPUP
      ----------------------------------- */}

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={
            Platform.OS === 'ios'
              ? 'padding'
              : undefined
          }
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeModal}
          />

          <View style={styles.modalContainer}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              {/* Popup header */}
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>
                    {monthName} {selectedDay}, {year}
                  </Text>
                  <Text style={styles.modalSubtitle}>
                    Daily Events
                  </Text>
                </View>

                <Pressable onPress={closeModal}>
                  <Text style={styles.closeText}>✕</Text>
                </Pressable>
              </View>

              {/* Existing events */}
              <Text style={styles.sectionTitle}>
                Scheduled Events
              </Text>

              {selectedEvents.length === 0 ? (
                <Text style={styles.noEvents}>
                  No events scheduled.
                </Text>
              ) : (
                selectedEvents.map((event) => (
                  <View
                    key={event.id}
                    style={styles.eventItem}
                  >
                    <View
                      style={[
                        styles.eventStripe,
                        {
                          backgroundColor:
                            categoryColors[event.category],
                        },
                      ]}
                    />

                    <View style={styles.eventInfo}>
                      <Text style={styles.eventName}>
                        {event.title}
                      </Text>

                      <Text style={styles.eventDetails}>
                        {categoryLabels[event.category]}
                      </Text>

                      {event.category === 'work' &&
                        event.startTime &&
                        event.endTime && (
                          <Text style={styles.eventDetails}>
                            {formatTime(event.startTime)}
                            {' – '}
                            {formatTime(event.endTime)}
                            {event.endTime <= event.startTime
                              ? ' (next day)'
                              : ''}
                          </Text>
                        )}

                      {event.amount !== undefined && (
                        <Text style={styles.eventDetails}>
                          {formatMoney(event.amount)}
                        </Text>
                      )}

                      {event.recurring !== 'none' && (
                        <Text style={styles.eventDetails}>
                          {recurrenceLabels[event.recurring]}
                        </Text>
                      )}

                      {event.notes && (
                        <Text style={styles.eventDetails}>
                          {event.notes}
                        </Text>
                      )}
                    </View>

                    <Pressable
                      onPress={() => deleteEvent(event.id)}
                    >
                      <Text style={styles.deleteText}>
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                ))
              )}

              {/* Add event */}
              <Text style={styles.sectionTitle}>
                Add New Event
              </Text>

              <Text style={styles.fieldLabel}>
                Category
              </Text>

              {/* Category dropdown */}
              <Pressable
                style={styles.dropdownButton}
                onPress={() =>
                  setDropdownOpen(!dropdownOpen)
                }
              >
                <Text style={styles.dropdownText}>
                  {categoryLabels[eventCategory]}
                </Text>

                <Text style={styles.dropdownArrow}>
                  {dropdownOpen ? '⌃' : '⌄'}
                </Text>
              </Pressable>

              {dropdownOpen && (
                <View style={styles.dropdownList}>
                  {categories.map((category) => (
                    <Pressable
                      key={category}
                      style={styles.dropdownOption}
                      onPress={() => {
                        setEventCategory(category);
                        setDropdownOpen(false);
                        setFormError('');
                      }}
                    >
                      <View
                        style={[
                          styles.legendDot,
                          {
                            backgroundColor:
                              categoryColors[category],
                          },
                        ]}
                      />

                      <Text style={styles.dropdownText}>
                        {categoryLabels[category]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {/* Event title */}
              <Text style={styles.fieldLabel}>
                {eventCategory === 'work'
                  ? 'Shift Name'
                  : eventCategory === 'income'
                  ? 'Income Source'
                  : eventCategory === 'bill'
                  ? 'Bill Name'
                  : 'Note Title'}
              </Text>

              <TextInput
                style={styles.input}
                placeholder={
                  eventCategory === 'work'
                    ? 'Work'
                    : eventCategory === 'income'
                    ? 'Paycheck'
                    : eventCategory === 'bill'
                    ? 'Car payment'
                    : 'Personal reminder'
                }
                placeholderTextColor="#9CA3AF"
                value={eventTitle}
                onChangeText={setEventTitle}
              />

              {/* -----------------------------------
                  WORK FORM
              ----------------------------------- */}

              {eventCategory === 'work' && (
                <>
                  <Text style={styles.fieldLabel}>
                    Schedule Type
                  </Text>

                  <View style={styles.modeRow}>
                    <Pressable
                      style={[
                        styles.modeButton,
                        workMode === 'single' &&
                          styles.activeMode,
                      ]}
                      onPress={() =>
                        setWorkMode('single')
                      }
                    >
                      <Text
                        style={[
                          styles.modeText,
                          workMode === 'single' &&
                            styles.activeModeText,
                        ]}
                      >
                        Single Day
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.modeButton,
                        workMode === 'range' &&
                          styles.activeMode,
                      ]}
                      onPress={() =>
                        setWorkMode('range')
                      }
                    >
                      <Text
                        style={[
                          styles.modeText,
                          workMode === 'range' &&
                            styles.activeModeText,
                        ]}
                      >
                        Date Range
                      </Text>
                    </Pressable>
                  </View>

                  {workMode === 'single' ? (
                    <View style={styles.singleDayBox}>
                      <Text style={styles.singleDayText}>
                        Shift date: {formatDate(selectedKey)}
                      </Text>
                    </View>
                  ) : (
                    <>
                      {/* Start and end dates */}
                      <View style={styles.timeRow}>
                        <View style={styles.timeColumn}>
                          <Text style={styles.fieldLabel}>
                            Start Date
                          </Text>

                          <Pressable
                            style={styles.timeButton}
                            onPress={() =>
                              openPicker('rangeStart')
                            }
                          >
                            <Text style={styles.timeText}>
                              {formatDate(rangeStart)}
                            </Text>
                          </Pressable>
                        </View>

                        <View style={styles.timeColumn}>
                          <Text style={styles.fieldLabel}>
                            End Date
                          </Text>

                          <Pressable
                            style={styles.timeButton}
                            onPress={() =>
                              openPicker('rangeEnd')
                            }
                          >
                            <Text style={styles.timeText}>
                              {formatDate(rangeEnd)}
                            </Text>
                          </Pressable>
                        </View>
                      </View>

                      {/* Select workdays */}
                      <Text style={styles.fieldLabel}>
                        Days You Work
                      </Text>

                      <View style={styles.weekdaySelector}>
                        {weekdays.map((day, index) => {
                          const active =
                            selectedWeekdays.includes(index);

                          return (
                            <Pressable
                              key={day}
                              style={[
                                styles.weekdayButton,
                                active &&
                                  styles.activeWeekday,
                              ]}
                              onPress={() =>
                                toggleWeekday(index)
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
                        })}
                      </View>
                    </>
                  )}

                  {/* Shift times */}
                  <View style={styles.timeRow}>
                    <View style={styles.timeColumn}>
                      <Text style={styles.fieldLabel}>
                        From
                      </Text>

                      <Pressable
                        style={styles.timeButton}
                        onPress={() =>
                          openPicker('startTime')
                        }
                      >
                        <Text style={styles.timeText}>
                          {formatTime(startTime)}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.timeColumn}>
                      <Text style={styles.fieldLabel}>
                        To
                      </Text>

                      <Pressable
                        style={styles.timeButton}
                        onPress={() =>
                          openPicker('endTime')
                        }
                      >
                        <Text style={styles.timeText}>
                          {formatTime(endTime)}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <Text style={styles.hint}>
                    An earlier end time means the shift
                    finishes the next day.
                  </Text>

                  {/* Shift preview */}
                  {workMode === 'range' && (
                    <View style={styles.previewBox}>
                      <Text style={styles.previewLabel}>
                        SHIFT PREVIEW
                      </Text>

                      {!validRange ? (
                        <Text style={styles.errorText}>
                          Select a valid range of up to
                          366 days.
                        </Text>
                      ) : (
                        <>
                          <Text style={styles.previewCount}>
                            {matchingWorkDates.length} shifts
                          </Text>

                          <Text style={styles.previewDescription}>
                            {formatDate(rangeStart)}
                            {' – '}
                            {formatDate(rangeEnd)}
                          </Text>

                          <Text style={styles.previewDescription}>
                            {formatTime(startTime)}
                            {' – '}
                            {formatTime(endTime)}
                          </Text>

                          {matchingWorkDates.length > 0 && (
                            <Text style={styles.previewDescription}>
                              First shift:{' '}
                              {formatDate(
                                matchingWorkDates[0]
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
                  INCOME AND BILLS FORM
              ----------------------------------- */}

              {(eventCategory === 'income' ||
                eventCategory === 'bill') && (
                <>
                  <Text style={styles.fieldLabel}>
                    Amount ($)
                  </Text>

                  <TextInput
                    style={styles.input}
                    placeholder="0.00"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={setAmount}
                  />

                  <Text style={styles.fieldLabel}>
                    Recurring
                  </Text>

                  <View style={styles.recurrenceList}>
                    {recurrenceOptions.map((option) => (
                      <Pressable
                        key={option}
                        style={[
                          styles.recurrenceButton,
                          recurring === option &&
                            styles.activeRecurrence,
                        ]}
                        onPress={() =>
                          setRecurring(option)
                        }
                      >
                        <Text
                          style={[
                            styles.recurrenceText,
                            recurring === option &&
                              styles.activeRecurrenceText,
                          ]}
                        >
                          {recurrenceLabels[option]}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              {/* Notes */}
              {(eventCategory === 'work' ||
                eventCategory === 'note') && (
                <>
                  <Text style={styles.fieldLabel}>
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
                    onChangeText={setNotes}
                  />
                </>
              )}

              {/* iOS picker */}
              {Platform.OS === 'ios' &&
                iosPicker !== null && (
                  <View>
                    <DateTimePicker
                      value={getPickerValue(iosPicker)}
                      mode={
                        iosPicker === 'rangeStart' ||
                        iosPicker === 'rangeEnd'
                          ? 'date'
                          : 'time'
                      }
                      display="spinner"
                      onChange={(_, date) => {
                        if (date) {
                          updatePickerValue(
                            iosPicker,
                            date
                          );
                        }
                      }}
                    />

                    <Pressable
                      style={styles.doneButton}
                      onPress={() => setIosPicker(null)}
                    >
                      <Text style={styles.doneText}>
                        Done
                      </Text>
                    </Pressable>
                  </View>
                )}

              {formError !== '' && (
                <Text style={styles.errorText}>
                  {formError}
                </Text>
              )}

              {/* Save button */}
              <Pressable
                style={styles.addButton}
                onPress={addEvent}
              >
                <Text style={styles.addButtonText}>
                  {eventCategory === 'work' &&
                  workMode === 'range'
                    ? `Add ${matchingWorkDates.length} Shifts`
                    : 'Add Event'}
                </Text>
              </Pressable>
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  scrollContent: {
    paddingBottom: 30,
  },
  header: {
    padding: 20,
    alignItems: 'center',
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
  monthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 15,
  },
  monthTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  arrowButton: {
    width: 40,
    height: 40,
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    fontSize: 30,
    color: '#1F2937',
  },
  weekdays: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  weekdayText: {
    width: '14.2857%',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    color: '#6B7280',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
  },
  dayCell: {
    width: '14.2857%',
    height: 88,
    padding: 3,
    borderWidth: 0.5,
    borderColor: '#D1D5DB',
  },
  selectedDay: {
    backgroundColor: '#DBEAFE',
    borderColor: '#2563EB',
    borderWidth: 1.5,
  },
  dayNumber: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
    textAlign: 'center',
    marginBottom: 5,
  },
  eventChip: {
    borderRadius: 3,
    paddingHorizontal: 2,
    paddingVertical: 3,
    marginBottom: 3,
  },
  eventChipText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  moreText: {
    fontSize: 9,
    textAlign: 'center',
    color: '#6B7280',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    padding: 15,
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    color: '#6B7280',
  },
  helperText: {
    textAlign: 'center',
    fontSize: 13,
    color: '#6B7280',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    maxHeight: '85%',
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
    marginBottom: 25,
  },
  modalTitle: {
    fontSize: 23,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 5,
  },
  closeText: {
    fontSize: 23,
    color: '#6B7280',
    padding: 5,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#1F2937',
    marginTop: 8,
    marginBottom: 12,
  },
  noEvents: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 20,
  },
  eventItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#F9FAFB',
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
    fontWeight: '600',
    color: '#1F2937',
  },
  eventDetails: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 4,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginTop: 12,
    marginBottom: 7,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 12,
    color: '#1F2937',
    fontSize: 15,
  },
  dropdownButton: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dropdownText: {
    fontSize: 15,
    color: '#1F2937',
  },
  dropdownArrow: {
    fontSize: 18,
    color: '#6B7280',
  },
  dropdownList: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    marginTop: 5,
    overflow: 'hidden',
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E5E7EB',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modeButton: {
    flex: 1,
    padding: 13,
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    alignItems: 'center',
  },
  activeMode: {
    backgroundColor: '#2563EB',
  },
  modeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  activeModeText: {
    color: '#FFFFFF',
  },
  singleDayBox: {
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    padding: 14,
    marginTop: 12,
  },
  singleDayText: {
    fontSize: 14,
    color: '#374151',
  },
  timeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  timeColumn: {
    flex: 1,
  },
  timeButton: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  timeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
    textAlign: 'center',
  },
  weekdaySelector: {
    flexDirection: 'row',
    gap: 4,
    marginBottom: 8,
  },
  weekdayButton: {
    flex: 1,
    minHeight: 42,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#E5E7EB',
    borderRadius: 6,
  },
  activeWeekday: {
    backgroundColor: '#2563EB',
  },
  weekdayButtonText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#374151',
  },
  activeWeekdayText: {
    color: '#FFFFFF',
  },
  hint: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 10,
  },
  previewBox: {
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 15,
    marginTop: 18,
    gap: 5,
  },
  previewLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B7280',
  },
  previewCount: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  previewDescription: {
    fontSize: 13,
    color: '#6B7280',
  },
  recurrenceList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  recurrenceButton: {
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  activeRecurrence: {
    backgroundColor: '#2563EB',
  },
  recurrenceText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  activeRecurrenceText: {
    color: '#FFFFFF',
  },
  notesInput: {
    minHeight: 80,
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    margin: 10,
  },
  doneButton: {
    alignItems: 'center',
    padding: 10,
  },
  doneText: {
    color: '#2563EB',
    fontWeight: 'bold',
  },
  addButton: {
    backgroundColor: '#2563EB',
    borderRadius: 8,
    padding: 15,
    alignItems: 'center',
    marginTop: 20,
  },
  addButtonText: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
});
