
import type {
  CalendarEvent,
  Recurrence,
} from '@/storage/events';

// -----------------------------------
// TYPES
// -----------------------------------

export type CalendarOccurrence = CalendarEvent & {
  occurrenceDate: string;
  sourceId: string;
  isOverride: boolean;
};

export type FinancialEventChanges = {
  title: string;
  amount: number;
  currency: NonNullable<CalendarEvent['currency']>;
  date: string;
};

// -----------------------------------
// DATE HELPERS
// -----------------------------------

export function parseEventDate(
  dateKey: string
): Date {
  const [year, month, day] =
    dateKey.split('-').map(Number);

  return new Date(
    year,
    month - 1,
    day,
    12
  );
}

export function makeEventDateKey(
  date: Date
): string {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, '0');

  const day = String(
    date.getDate()
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function isValidEventDate(
  dateKey: string
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return false;
  }

  const [year, month, day] =
    dateKey.split('-').map(Number);

  const parsed = new Date(
    year,
    month - 1,
    day,
    12
  );

  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function getDaysBetween(
  firstDate: string,
  secondDate: string
): number {
  const first = parseEventDate(firstDate);
  const second = parseEventDate(secondDate);

  const firstUTC = Date.UTC(
    first.getFullYear(),
    first.getMonth(),
    first.getDate()
  );

  const secondUTC = Date.UTC(
    second.getFullYear(),
    second.getMonth(),
    second.getDate()
  );

  return Math.round(
    (secondUTC - firstUTC) / 86400000
  );
}

// -----------------------------------
// RECURRENCE CALCULATION
// -----------------------------------

export function eventOccursOnDate(
  event: CalendarEvent,
  targetDate: string
): boolean {
  if (targetDate < event.date) {
    return false;
  }

  // An edited occurrence replaces the
  // original on its scheduled date.
  if (
    event.excludedDates?.includes(targetDate)
  ) {
    return false;
  }

  const recurrence: Recurrence =
    event.recurring;

  if (recurrence === 'none') {
    return event.date === targetDate;
  }

  const daysBetween = getDaysBetween(
    event.date,
    targetDate
  );

  if (recurrence === 'weekly') {
    return daysBetween % 7 === 0;
  }

  if (recurrence === 'biweekly') {
    return daysBetween % 14 === 0;
  }

  if (recurrence === 'monthly') {
    const originalDate =
      parseEventDate(event.date);

    const target =
      parseEventDate(targetDate);

    return (
      originalDate.getDate() ===
      target.getDate()
    );
  }

  return false;
}

// -----------------------------------
// BUILD OCCURRENCES
// -----------------------------------

export function getOccurrencesOnDate(
  events: CalendarEvent[],
  targetDate: string
): CalendarOccurrence[] {
  return events
    .filter((event) =>
      eventOccursOnDate(event, targetDate)
    )
    .map((event) => ({
      ...event,
      occurrenceDate: targetDate,
      sourceId: event.id,
      isOverride:
        event.seriesId !== undefined,
    }));
}

export function getOccurrencesForMonth(
  events: CalendarEvent[],
  displayedMonth: Date
): CalendarOccurrence[] {
  const year =
    displayedMonth.getFullYear();

  const month =
    displayedMonth.getMonth();

  const daysInMonth = new Date(
    year,
    month + 1,
    0
  ).getDate();

  const occurrences: CalendarOccurrence[] = [];

  for (
    let day = 1;
    day <= daysInMonth;
    day++
  ) {
    const currentDate = new Date(
      year,
      month,
      day,
      12
    );

    const dateKey =
      makeEventDateKey(currentDate);

    occurrences.push(
      ...getOccurrencesOnDate(
        events,
        dateKey
      )
    );
  }

  return occurrences.sort((a, b) => {
    const byDate =
      a.occurrenceDate.localeCompare(
        b.occurrenceDate
      );

    if (byDate !== 0) {
      return byDate;
    }

    return a.title.localeCompare(
      b.title
    );
  });
}

// -----------------------------------
// EDIT ONE RECURRING OCCURRENCE
// -----------------------------------

export function editSingleOccurrence(
  events: CalendarEvent[],
  seriesId: string,
  occurrenceDate: string,
  changes: FinancialEventChanges
): CalendarEvent[] {
  const series = events.find(
    (event) => event.id === seriesId
  );

  if (
    !series ||
    (series.category !== 'income' &&
      series.category !== 'bill')
  ) {
    throw new Error(
      'The original financial series was not found.'
    );
  }

  if (series.recurring === 'none') {
    throw new Error(
      'This event is not a recurring series.'
    );
  }

  if (
    !isValidEventDate(occurrenceDate) ||
    !isValidEventDate(changes.date)
  ) {
    throw new Error(
      'An invalid event date was provided.'
    );
  }

  // Find an existing override for this
  // occurrence, if one was previously edited.
  const existingOverride = events.find(
    (event) =>
      event.seriesId === seriesId &&
      event.originalOccurrenceDate ===
        occurrenceDate
  );

  // The original series must skip the
  // occurrence being replaced.
  const excludedDates = Array.from(
    new Set([
      ...(series.excludedDates ?? []),
      occurrenceDate,
    ])
  ).sort();

  const updatedSeries: CalendarEvent = {
    ...series,
    excludedDates,
  };

  // Save the edited occurrence as a
  // separate, non-recurring event.
  const editedOccurrence: CalendarEvent = {
    ...series,
    id:
      existingOverride?.id ??
      `override-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}`,

    title: changes.title,
    amount: changes.amount,
    currency: changes.currency,
    date: changes.date,

    recurring: 'none',

    seriesId,
    originalOccurrenceDate:
      occurrenceDate,

    // The override is not itself a series.
    excludedDates: undefined,
  };

  const updatedEvents = events.map(
    (event) => {
      if (event.id === seriesId) {
        return updatedSeries;
      }

      if (
        existingOverride &&
        event.id === existingOverride.id
      ) {
        return editedOccurrence;
      }

      return event;
    }
  );

  if (!existingOverride) {
    updatedEvents.push(editedOccurrence);
  }

  return updatedEvents;
}

// -----------------------------------
// EDIT ENTIRE SERIES
// -----------------------------------

export function editEntireSeries(
  events: CalendarEvent[],
  seriesId: string,
  changes: FinancialEventChanges,
  recurring: Recurrence
): CalendarEvent[] {
  return events.map((event) => {
    if (event.id !== seriesId) {
      return event;
    }

    return {
      ...event,
      title: changes.title,
      amount: changes.amount,
      currency: changes.currency,
      date: changes.date,
      recurring,
    };
  });
}
