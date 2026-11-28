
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

  // A series that was split ends here.
  if (event.endDate && targetDate > event.endDate) {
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
    const originalDay =
      parseEventDate(event.date).getDate();

    const target =
      parseEventDate(targetDate);

    // Months without the original day (e.g. the
    // 31st in April) use their last day instead.
    const lastDayOfTargetMonth = new Date(
      target.getFullYear(),
      target.getMonth() + 1,
      0
    ).getDate();

    return (
      target.getDate() ===
      Math.min(originalDay, lastDayOfTargetMonth)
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

function addDaysToKey(
  dateKey: string,
  days: number
): string {
  const date = parseEventDate(dateKey);
  date.setDate(date.getDate() + days);
  return makeEventDateKey(date);
}

function makeSeriesId(): string {
  return `series-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`;
}

// Applies changes to a recurring series.
//
// If the start date moves later and the series
// already has past occurrences, those past
// occurrences are kept: the old series is ended
// the day before the new start date and a new
// series begins on the new date. Otherwise the
// series is edited in place, as before.
export function editEntireSeries(
  events: CalendarEvent[],
  seriesId: string,
  changes: FinancialEventChanges,
  recurring: Recurrence,
  today: string = makeEventDateKey(new Date())
): CalendarEvent[] {
  const series = events.find(
    (event) => event.id === seriesId
  );

  if (!series) {
    throw new Error(
      'The original financial series was not found.'
    );
  }

  const keepsHistory =
    series.recurring !== 'none' &&
    changes.date > series.date &&
    series.date < today;

  if (!keepsHistory) {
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

  const newId = makeSeriesId();
  const oldEnd = addDaysToKey(changes.date, -1);
  const belongsToNew = (dateKey: string) =>
    dateKey >= changes.date;

  const oldExcluded = (series.excludedDates ?? [])
    .filter((date) => !belongsToNew(date));
  const newExcluded = (series.excludedDates ?? [])
    .filter(belongsToNew);

  const endedSeries: CalendarEvent = {
    ...series,
    endDate:
      series.endDate && series.endDate < oldEnd
        ? series.endDate
        : oldEnd,
    excludedDates:
      oldExcluded.length > 0 ? oldExcluded : undefined,
  };

  const newSeries: CalendarEvent = {
    ...series,
    id: newId,
    title: changes.title,
    amount: changes.amount,
    currency: changes.currency,
    date: changes.date,
    recurring,
    endDate: undefined,
    excludedDates:
      newExcluded.length > 0 ? newExcluded : undefined,
  };

  const updated = events.map((event) => {
    if (event.id === seriesId) {
      return endedSeries;
    }

    // Individually edited occurrences on or after
    // the new start follow the new series.
    if (
      event.seriesId === seriesId &&
      event.originalOccurrenceDate &&
      belongsToNew(event.originalOccurrenceDate)
    ) {
      return { ...event, seriesId: newId };
    }

    return event;
  });

  updated.push(newSeries);

  return updated;
}
