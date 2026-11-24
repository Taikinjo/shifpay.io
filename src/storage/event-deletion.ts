
import type { CalendarEvent } from '@/storage/events';

import {
  eventOccursOnDate,
} from '@/storage/recurring-events';

// Delete one occurrence without removing
// the rest of its recurring series.
export function deleteSingleOccurrence(
  events: CalendarEvent[],
  sourceId: string,
  occurrenceDate: string
): CalendarEvent[] {
  const source = events.find(
    (event) => event.id === sourceId
  );

  if (!source) {
    throw new Error('Event not found.');
  }

  // Individually customized occurrence
  if (source.seriesId) {
    if (!source.originalOccurrenceDate) {
      throw new Error(
        'Original occurrence date is missing.'
      );
    }

    const parent = events.find(
      (event) => event.id === source.seriesId
    );

    if (!parent) {
      throw new Error(
        'Recurring series not found.'
      );
    }

    return events
      .filter((event) => event.id !== sourceId)
      .map((event) => {
        if (event.id !== parent.id) {
          return event;
        }

        return {
          ...event,
          excludedDates: Array.from(
            new Set([
              ...(event.excludedDates ?? []),
              source.originalOccurrenceDate!,
            ])
          ).sort(),
        };
      });
  }

  // One date from a repeating series
  if (source.recurring !== 'none') {
    if (!eventOccursOnDate(source, occurrenceDate)) {
      throw new Error(
        'Not an active occurrence.'
      );
    }

    return events.map((event) =>
      event.id === sourceId
        ? {
            ...event,
            excludedDates: Array.from(
              new Set([
                ...(event.excludedDates ?? []),
                occurrenceDate,
              ])
            ).sort(),
          }
        : event
    );
  }

  // Ordinary one-time event
  return events.filter(
    (event) => event.id !== sourceId
  );
}

// Delete the full series and its
// individually customized occurrences.
export function deleteEntireSeries(
  events: CalendarEvent[],
  seriesId: string
): CalendarEvent[] {
  const parent = events.find(
    (event) => event.id === seriesId
  );

  if (!parent) {
    throw new Error(
      'Recurring series not found.'
    );
  }

  return events.filter(
    (event) =>
      event.id !== seriesId &&
      event.seriesId !== seriesId
  );
}
