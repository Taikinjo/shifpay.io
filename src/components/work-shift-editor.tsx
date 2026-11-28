
import { useState } from 'react';

import { useAppPreferences } from '@/storage/app-preferences';

import {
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

import type {
  CalendarEvent,
} from '@/storage/events';

import {
  BREAK_OPTIONS,
  calculateNetShiftHours,
  formatBreakDuration,
} from '@/storage/work-preferences';

import {
  isValidEventDate,
  makeEventDateKey,
  parseEventDate,
} from '@/storage/recurring-events';

// -----------------------------------
// TYPES
// -----------------------------------

type Props = {
  event: CalendarEvent;
  onSave: (updated: CalendarEvent) => void;
  onCancel: () => void;
};

type PickerField =
  | 'date'
  | 'start'
  | 'end';

// -----------------------------------
// DATE AND TIME HELPERS
// -----------------------------------

function toDate(time: string): Date {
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

function toTimeKey(date: Date): string {
  const hours = String(
    date.getHours()
  ).padStart(2, '0');

  const minutes = String(
    date.getMinutes()
  ).padStart(2, '0');

  return `${hours}:${minutes}`;
}

function formatTime(time: string): string {
  return toDate(time).toLocaleTimeString(
    'en-US',
    {
      hour: 'numeric',
      minute: '2-digit',
    }
  );
}

function formatDate(key: string): string {
  return parseEventDate(key).toLocaleDateString(
    'en-US',
    {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }
  );
}

function getGrossMinutes(
  startTime: string,
  endTime: string
): number {
  const [startHour, startMinute] =
    startTime.split(':').map(Number);

  const [endHour, endMinute] =
    endTime.split(':').map(Number);

  const start =
    startHour * 60 + startMinute;

  let end =
    endHour * 60 + endMinute;

  if (end <= start) {
    end += 1440;
  }

  return end - start;
}

function formatHours(hours: number): string {
  const totalMinutes =
    Math.round(hours * 60);

  const wholeHours =
    Math.floor(totalMinutes / 60);

  const minutes =
    totalMinutes % 60;

  return `${wholeHours}h ${minutes}m`;
}

// -----------------------------------
// EDITOR COMPONENT
// -----------------------------------

export default function WorkShiftEditor({
  event,
  onSave,
  onCancel,
}: Props) {
  const { language } = useAppPreferences();

  const [title, setTitle] = useState(
    event.title
  );

  const [shiftDate, setShiftDate] = useState(
    event.date
  );

  const [startTime, setStartTime] = useState(
    event.startTime ?? '08:00'
  );

  const [endTime, setEndTime] = useState(
    event.endTime ?? '17:00'
  );

  // Existing shifts retain their saved
  // break values. Older shifts default
  // to zero minutes instead of changing
  // according to today's Settings.
  const [breakMinutes, setBreakMinutes] =
    useState(event.breakMinutes ?? 0);

  const [breakPaid, setBreakPaid] =
    useState(event.breakPaid ?? false);

  const [breakOpen, setBreakOpen] =
    useState(false);

  const [iosPicker, setIosPicker] =
    useState<PickerField | null>(null);

  const [error, setError] =
    useState('');

  // -----------------------------------
  // HOURS PREVIEW
  // -----------------------------------

  const grossMinutes = getGrossMinutes(
    startTime,
    endTime
  );

  const countedHours = calculateNetShiftHours(
    startTime,
    endTime,
    breakMinutes,
    breakPaid
  );

  const overnight =
    endTime <= startTime;

  // -----------------------------------
  // PICKER HELPERS
  // -----------------------------------

  function getPickerDate(
    field: PickerField
  ): Date {
    if (field === 'date') {
      return parseEventDate(shiftDate);
    }

    return toDate(
      field === 'start'
        ? startTime
        : endTime
    );
  }

  function updatePicker(
    field: PickerField,
    value: Date
  ) {
    if (field === 'date') {
      setShiftDate(
        makeEventDateKey(value)
      );
    } else if (field === 'start') {
      setStartTime(
        toTimeKey(value)
      );
    } else {
      setEndTime(
        toTimeKey(value)
      );
    }

    setError('');
  }

  function openPicker(field: PickerField) {
    setBreakOpen(false);

    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: getPickerDate(field),
        mode:
          field === 'date'
            ? 'date'
            : 'time',
        is24Hour: false,
        onChange: (pickerEvent, value) => {
          if (
            pickerEvent.type === 'set' &&
            value !== undefined
          ) {
            updatePicker(field, value);
          }
        },
      });

      return;
    }

    setIosPicker(field);
  }

  // -----------------------------------
  // SAVE SHIFT
  // -----------------------------------

  function saveShift() {
    const cleanTitle = title.trim();

    if (!cleanTitle) {
      setError(
        'Please enter a shift name.'
      );
      return;
    }

    if (!isValidEventDate(shiftDate)) {
      setError(
        'Please select a valid date.'
      );
      return;
    }

    if (
      !breakPaid &&
      breakMinutes > grossMinutes
    ) {
      setError(
        'An unpaid break cannot be longer than the shift.'
      );
      return;
    }

    // Keep the existing ID and all other
    // fields. Change only the work details.
    const updatedEvent: CalendarEvent = {
      ...event,
      title: cleanTitle,
      date: shiftDate,
      startTime,
      endTime,
      breakMinutes,
      breakPaid,
    };

    onSave(updatedEvent);
  }

  // -----------------------------------
  // SCREEN
  // -----------------------------------

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : undefined
        }
      >
        <View style={styles.container}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {/* HEADER */}
            <View style={styles.header}>
              <Text style={styles.title}>
                Edit Work Shift
              </Text>

              <Pressable onPress={onCancel}>
                <Text style={styles.close}>
                  ✕
                </Text>
              </Pressable>
            </View>

            {/* SHIFT NAME */}
            <Text style={styles.label}>
              Shift Name
            </Text>

            <TextInput
              style={styles.input}
              value={title}
              onChangeText={(value) => {
                setTitle(value);
                setError('');
              }}
              placeholder="Work"
              placeholderTextColor="#9CA3AF"
            />

            {/* SHIFT DATE */}
            <Text style={styles.label}>
              Shift Date
            </Text>

            <Pressable
              style={styles.pickerButton}
              onPress={() => openPicker('date')}
            >
              <Text style={styles.pickerText}>
                {formatDate(shiftDate)}
              </Text>
            </Pressable>

            {/* START / END TIME */}
            <View style={styles.timeRow}>
              <View style={styles.timeColumn}>
                <Text style={styles.label}>
                  From
                </Text>

                <Pressable
                  style={styles.pickerButton}
                  onPress={() =>
                    openPicker('start')
                  }
                >
                  <Text style={styles.pickerText}>
                    {formatTime(startTime)}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.timeColumn}>
                <Text style={styles.label}>
                  To
                </Text>

                <Pressable
                  style={styles.pickerButton}
                  onPress={() =>
                    openPicker('end')
                  }
                >
                  <Text style={styles.pickerText}>
                    {formatTime(endTime)}
                  </Text>
                </Pressable>
              </View>
            </View>

            {overnight && (
              <Text style={styles.hint}>
                The shift ends the next day.
              </Text>
            )}

            {/* BREAK DURATION */}
            <Text style={styles.label}>
              Break Duration
            </Text>

            <Pressable
              style={styles.pickerButton}
              onPress={() =>
                setBreakOpen((previous) => !previous)
              }
            >
              <Text style={styles.pickerText}>
                {formatBreakDuration(breakMinutes, language)}
              </Text>

              <Text style={styles.arrow}>
                {breakOpen ? '⌃' : '⌄'}
              </Text>
            </Pressable>

            {breakOpen && (
              <View style={styles.dropdown}>
                {BREAK_OPTIONS.map((option) => (
                  <Pressable
                    key={option.minutes}
                    style={styles.dropdownOption}
                    onPress={() => {
                      setBreakMinutes(option.minutes);
                      setBreakOpen(false);
                      setError('');
                    }}
                  >
                    <Text style={styles.dropdownText}>
                      {formatBreakDuration(option.minutes, language)}
                    </Text>

                    {breakMinutes ===
                      option.minutes && (
                      <Text style={styles.check}>
                        ✓
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
            )}

            {/* BREAK TYPE */}
            <Text style={styles.label}>
              Break Type
            </Text>

            <View style={styles.typeRow}>
              <Pressable
                style={[
                  styles.typeButton,
                  !breakPaid &&
                    styles.typeActive,
                ]}
                onPress={() => {
                  setBreakPaid(false);
                  setError('');
                }}
              >
                <Text
                  style={[
                    styles.typeText,
                    !breakPaid &&
                      styles.typeTextActive,
                  ]}
                >
                  Unpaid
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.typeButton,
                  breakPaid &&
                    styles.typeActive,
                ]}
                onPress={() => {
                  setBreakPaid(true);
                  setError('');
                }}
              >
                <Text
                  style={[
                    styles.typeText,
                    breakPaid &&
                      styles.typeTextActive,
                  ]}
                >
                  Paid
                </Text>
              </Pressable>
            </View>

            {/* HOURS SUMMARY */}
            <View style={styles.summary}>
              <Text style={styles.summaryHeading}>
                SHIFT HOURS
              </Text>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>
                  Shift duration
                </Text>

                <Text style={styles.summaryValue}>
                  {formatHours(grossMinutes / 60)}
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>
                  Unpaid break
                </Text>

                <Text style={styles.summaryValue}>
                  {breakPaid
                    ? '0 min'
                    : `${breakMinutes} min`}
                </Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.summaryRow}>
                <Text style={styles.countedLabel}>
                  Counted hours
                </Text>

                <Text style={styles.countedValue}>
                  {formatHours(countedHours)}
                </Text>
              </View>
            </View>

            {/* IOS PICKER */}
            {Platform.OS === 'ios' &&
              iosPicker !== null && (
                <View>
                  <DateTimePicker
                    value={getPickerDate(iosPicker)}
                    mode={
                      iosPicker === 'date'
                        ? 'date'
                        : 'time'
                    }
                    display="spinner"
                    onChange={(_, value) => {
                      if (value) {
                        updatePicker(
                          iosPicker,
                          value
                        );
                      }
                    }}
                  />

                  <Pressable
                    style={styles.pickerDone}
                    onPress={() =>
                      setIosPicker(null)
                    }
                  >
                    <Text style={styles.doneText}>
                      Done
                    </Text>
                  </Pressable>
                </View>
              )}

            {/* ERROR MESSAGE */}
            {error !== '' && (
              <Text style={styles.errorText}>
                {error}
              </Text>
            )}

            {/* ACTION BUTTONS */}
            <View style={styles.actions}>
              <Pressable
                style={styles.cancelButton}
                onPress={onCancel}
              >
                <Text style={styles.cancelText}>
                  Cancel
                </Text>
              </Pressable>

              <Pressable
                style={styles.saveButton}
                onPress={saveShift}
              >
                <Text style={styles.saveText}>
                  Save Changes
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// -----------------------------------
// STYLES
// -----------------------------------

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },

  container: {
    backgroundColor: '#FFFFFF',
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },

  content: {
    padding: 20,
    paddingBottom: 40,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },

  title: {
    fontSize: 21,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  close: {
    fontSize: 23,
    color: '#6B7280',
    padding: 5,
  },

  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginTop: 15,
    marginBottom: 8,
  },

  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 9,
    padding: 13,
    fontSize: 15,
    color: '#1F2937',
  },

  pickerButton: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 9,
    minHeight: 48,
    paddingHorizontal: 13,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  pickerText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },

  arrow: {
    fontSize: 18,
    color: '#6B7280',
  },

  timeRow: {
    flexDirection: 'row',
    gap: 12,
  },

  timeColumn: {
    flex: 1,
  },

  hint: {
    color: '#6B7280',
    fontSize: 12,
    marginTop: 8,
  },

  dropdown: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    marginTop: 5,
  },

  dropdownOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 13,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E5E7EB',
  },

  dropdownText: {
    fontSize: 14,
    color: '#1F2937',
  },

  check: {
    fontSize: 16,
    color: '#16A34A',
    fontWeight: 'bold',
  },

  typeRow: {
    flexDirection: 'row',
    gap: 10,
  },

  typeButton: {
    flex: 1,
    backgroundColor: '#E5E7EB',
    borderRadius: 9,
    padding: 13,
    alignItems: 'center',
  },

  typeActive: {
    backgroundColor: '#2563EB',
  },

  typeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },

  typeTextActive: {
    color: '#FFFFFF',
  },

  summary: {
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    padding: 16,
    gap: 12,
    marginTop: 20,
  },

  summaryHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B7280',
  },

  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  summaryLabel: {
    fontSize: 13,
    color: '#6B7280',
  },

  summaryValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },

  divider: {
    height: 1,
    backgroundColor: '#D1D5DB',
  },

  countedLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
  },

  countedValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#16A34A',
  },

  pickerDone: {
    padding: 12,
    alignItems: 'center',
  },

  doneText: {
    color: '#2563EB',
    fontWeight: '700',
  },

  errorText: {
    color: '#DC2626',
    fontSize: 13,
    marginTop: 12,
  },

  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 24,
  },

  cancelButton: {
    flex: 1,
    padding: 15,
    backgroundColor: '#E5E7EB',
    borderRadius: 9,
    alignItems: 'center',
  },

  cancelText: {
    color: '#374151',
    fontWeight: '700',
  },

  saveButton: {
    flex: 1,
    padding: 15,
    backgroundColor: '#2563EB',
    borderRadius: 9,
    alignItems: 'center',
  },

  saveText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
