import { describe, expect, it } from 'vitest';
import {
  calculateFirstContactSendAt,
  calculateFollowUpSendAt,
} from '../../packages/shared/src/scheduling.js';
import type { AppConfig } from '../../packages/shared/src/types.js';

const baseConfig = {
  scheduling: {
    firstContactDelayMinutes: 60,
    followUpDayOfWeek: 2, // Tuesday
    followUpMinDaysAfterAdd: 7,
    followUpTimeHour: 12, // Noon
    timezone: 'America/New_York',
  },
} as AppConfig;

describe('calculateFirstContactSendAt', () => {
  it('adds the configured delay (default 60 min) to the date', () => {
    const dateAdded = new Date('2025-02-10T10:00:00Z');
    const result = calculateFirstContactSendAt(dateAdded, baseConfig);

    expect(result.getTime()).toBe(
      new Date('2025-02-10T11:00:00Z').getTime(),
    );
  });
});

describe('calculateFollowUpSendAt', () => {
  it('returns noon on the next Tuesday >= 7 days after Monday insertion', () => {
    // Monday Feb 10 → min date Feb 17 (Mon) → next Tuesday Feb 18
    const dateAdded = new Date('2025-02-10T15:00:00Z'); // Monday 10AM ET
    const result = calculateFollowUpSendAt(dateAdded, baseConfig);

    // Feb 18 at noon ET = 17:00 UTC
    expect(result.getUTCFullYear()).toBe(2025);
    expect(result.getUTCMonth()).toBe(1); // February
    expect(result.getUTCDate()).toBe(18); // Tuesday
    expect(result.getUTCHours()).toBe(17); // Noon ET = 17:00 UTC
  });

  it('returns same Tuesday if inserted exactly 7 days before a Tuesday', () => {
    // Tuesday Feb 11 → min date Feb 18 (Tue) → Feb 18 at noon
    const dateAdded = new Date('2025-02-11T15:00:00Z'); // Tuesday 10AM ET
    const result = calculateFollowUpSendAt(dateAdded, baseConfig);

    expect(result.getUTCMonth()).toBe(1);
    expect(result.getUTCDate()).toBe(18);
    expect(result.getUTCHours()).toBe(17);
  });

  it('skips to the following Tuesday if min date is Wednesday', () => {
    // Wednesday Feb 12 → min date Feb 19 (Wed) → next Tuesday Feb 25
    const dateAdded = new Date('2025-02-12T15:00:00Z'); // Wednesday 10AM ET
    const result = calculateFollowUpSendAt(dateAdded, baseConfig);

    expect(result.getUTCMonth()).toBe(1);
    expect(result.getUTCDate()).toBe(25);
    expect(result.getUTCHours()).toBe(17);
  });

  it('handles Friday insertion correctly', () => {
    // Friday Feb 14 → min date Feb 21 (Fri) → next Tuesday Feb 25
    const dateAdded = new Date('2025-02-14T15:00:00Z');
    const result = calculateFollowUpSendAt(dateAdded, baseConfig);

    expect(result.getUTCDate()).toBe(25);
  });

  it('handles Saturday insertion correctly', () => {
    // Saturday Feb 15 → min date Feb 22 (Sat) → next Tuesday Feb 25
    const dateAdded = new Date('2025-02-15T15:00:00Z');
    const result = calculateFollowUpSendAt(dateAdded, baseConfig);

    expect(result.getUTCDate()).toBe(25);
  });
});
