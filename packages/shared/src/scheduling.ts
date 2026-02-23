import { addDays, addMinutes, getDay, nextDay, setHours, setMinutes, setSeconds } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import type { AppConfig } from './types.js';

/**
 * Calculate the scheduled time for the first contact email.
 * Default: 1 hour after the contact is added.
 */
export function calculateFirstContactSendAt(
  dateAdded: Date,
  config: AppConfig,
): Date {
  return addMinutes(dateAdded, config.scheduling.firstContactDelayMinutes);
}

/**
 * Calculate the follow-up email send date.
 * Rule: Noon on the first Tuesday (configurable) that occurs at least 7 days
 * (configurable) after the contact was added.
 *
 * Examples (assuming Tuesday, 7 days, noon ET):
 * - Added Monday Feb 10 → min date Feb 17 (Mon) → next Tuesday Feb 18 at noon
 * - Added Tuesday Feb 11 → min date Feb 18 (Tue) → Tuesday Feb 18 at noon
 * - Added Wednesday Feb 12 → min date Feb 19 (Wed) → next Tuesday Feb 25 at noon
 */
export function calculateFollowUpSendAt(
  dateAdded: Date,
  config: AppConfig,
): Date {
  const tz = config.scheduling.timezone;
  const targetDay = config.scheduling.followUpDayOfWeek; // 0=Sun, 1=Mon, 2=Tue, ...
  const minDays = config.scheduling.followUpMinDaysAfterAdd;
  const hour = config.scheduling.followUpTimeHour;

  // Calculate the earliest possible date (at least N days after insertion)
  const minDate = addDays(dateAdded, minDays);

  // Convert to the configured timezone to check the day of week
  const zonedMinDate = toZonedTime(minDate, tz);
  const minDateDay = getDay(zonedMinDate);

  let candidateZoned: Date;

  if (minDateDay === targetDay) {
    // The min date itself is the target day, use it
    candidateZoned = zonedMinDate;
  } else {
    // Find the next occurrence of the target day
    // date-fns nextDay expects 0=Sun, 1=Mon, ... which matches our config
    candidateZoned = nextDay(zonedMinDate, targetDay as 0 | 1 | 2 | 3 | 4 | 5 | 6);
  }

  // Set to noon (or configured hour) in the target timezone
  candidateZoned = setSeconds(setMinutes(setHours(candidateZoned, hour), 0), 0);

  // Convert back to UTC
  return fromZonedTime(candidateZoned, tz);
}
