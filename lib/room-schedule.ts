export type RoomTimeWindow = { start: string; end: string };

// Monday = 0. Null hours preserve the existing weekday-only schedule.
export type RoomScheduleDay = { day: number; hours: RoomTimeWindow[] | null };
