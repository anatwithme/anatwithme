export type RoomTimeWindow = { start: string; end: string };

// Monday = 0. Null hours preserve the existing weekday-only schedule.
export type RoomScheduleDay = { day: number; hours: RoomTimeWindow[] | null };

// Editable form row: one set of weekdays sharing the same hours. Rows with
// `anyTime` keep the weekday-only schedule (null hours).
export type RoomPeriodDraft = {
  key: string;
  days: number[];
  start: string;
  end: string;
  anyTime: boolean;
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
// An end time may also be 24:00, the stored form of midnight at the end of the day.
const END_TIME_PATTERN = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

// Returns error messages by period key; an empty object means the drafts are valid.
export function validateRoomPeriods(periods: RoomPeriodDraft[]) {
  const errors: Record<string, string[]> = {};
  const addError = (key: string, message: string) => {
    (errors[key] ??= []).push(message);
  };
  const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

  periods.forEach((period, index) => {
    const label = `Period ${index + 1}`;
    if (period.days.length === 0) {
      addError(period.key, "Select at least one weekday.");
    }

    const startValid = TIME_PATTERN.test(period.start);
    const endValid = END_TIME_PATTERN.test(period.end);
    if (!period.anyTime && !startValid) addError(period.key, "Enter a valid start time.");
    if (!period.anyTime && !endValid) addError(period.key, "Enter a valid end time.");
    if (!period.anyTime && startValid && endValid && period.end <= period.start) {
      addError(period.key, "End time must be later than the start time.");
    }

    periods.slice(0, index).forEach((other, otherIndex) => {
      const shared = period.days.filter((day) => other.days.includes(day));
      if (shared.length === 0) return;
      const names = shared.map((day) => dayNames[day]).join(", ");
      const conflict =
        other.anyTime ||
        period.anyTime ||
        (startValid &&
          endValid &&
          TIME_PATTERN.test(other.start) &&
          END_TIME_PATTERN.test(other.end) &&
          period.start < other.end &&
          other.start < period.end);
      if (conflict) {
        addError(
          period.key,
          `${label} overlaps period ${otherIndex + 1} on ${names}. Change the times or remove a weekday.`,
        );
      }
    });
  });

  return errors;
}

// Focus the first control that explains a period error. A blank end time is
// not the start field.
export function firstInvalidPeriodFieldId(period: RoomPeriodDraft) {
  const prefix = `period-${period.key}`;
  if (period.days.length === 0) return `${prefix}-day-0`;
  if (!period.anyTime && !TIME_PATTERN.test(period.start)) return `${prefix}-start`;
  if (!period.anyTime && !END_TIME_PATTERN.test(period.end)) return `${prefix}-end`;
  if (!period.anyTime && period.end <= period.start) return `${prefix}-end`;
  return `${prefix}-start`;
}

export function periodsToSchedule(periods: RoomPeriodDraft[]): RoomScheduleDay[] {
  const byDay = new Map<number, RoomTimeWindow[] | null>();
  for (const period of periods) {
    for (const day of period.days) {
      if (period.anyTime) {
        byDay.set(day, null);
      } else {
        byDay.set(day, [...(byDay.get(day) ?? []), { start: period.start, end: period.end }]);
      }
    }
  }
  return [...byDay.entries()]
    .sort(([left], [right]) => left - right)
    .map(([day, hours]) => ({ day, hours }));
}

// Group saved days with identical hours into one editable period.
export function scheduleToPeriods(schedule: RoomScheduleDay[]): RoomPeriodDraft[] {
  const periods: RoomPeriodDraft[] = [];
  const grouped = new Map<string, RoomPeriodDraft>();
  const sorted = [...schedule]
    .filter(({ day }) => day >= 0 && day <= 4)
    .sort((left, right) => left.day - right.day);

  for (const { day, hours } of sorted) {
    const windows = hours?.length ? hours : [null];
    for (const window of windows) {
      const start = window?.start.slice(0, 5) ?? "";
      const end = window?.end.slice(0, 5) ?? "";
      const id = `${start}-${end}`;
      const existing = grouped.get(id);
      if (existing) {
        existing.days.push(day);
      } else {
        const period = {
          key: `saved-${periods.length}`,
          days: [day],
          start,
          end,
          anyTime: window === null,
        };
        grouped.set(id, period);
        periods.push(period);
      }
    }
  }
  return periods;
}

export function clockToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(value.trim());
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour === 24 && minute === 0) return 24 * 60;
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

// A weekday with null or empty hours stays available at any time.
// Consecutive periods can cover one meeting, including its closing boundary.
export function meetingFitsRoomSchedule(
  schedule: RoomScheduleDay[] | null | undefined,
  dayOfWeek: number,
  meetStartTime: string,
  meetEndTime: string,
): boolean {
  const day = schedule?.find((entry) => entry.day === dayOfWeek);
  if (!day) return false;
  if (!day.hours?.length) return true;

  const start = clockToMinutes(meetStartTime);
  const end = clockToMinutes(meetEndTime);
  if (start === null || end === null || end <= start) return false;

  let coveredUntil = start;
  const periods = [...day.hours].sort((a, b) => a.start.localeCompare(b.start));
  for (const period of periods) {
    const opens = clockToMinutes(period.start);
    const closes = clockToMinutes(period.end);
    if (opens === null || closes === null || closes <= coveredUntil) continue;
    if (opens > coveredUntil) return false;
    coveredUntil = closes;
    if (coveredUntil >= end) return true;
  }
  return false;
}

export function formatRoomHours(hours: RoomTimeWindow[] | null) {
  if (!hours?.length) return "Any time";
  return [...hours]
    .sort((left, right) => left.start.localeCompare(right.start))
    .map(({ start, end }) => `${start.slice(0, 5)}–${end.slice(0, 5)}`)
    .join(", ");
}
