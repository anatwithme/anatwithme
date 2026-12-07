export type AgendaFieldErrors = {
  week?: string;
  title?: string;
  start?: string;
  end?: string;
  unit?: string;
};

const WHOLE_NUMBER = /^[0-9]+$/;

export const TASK_LINK_ERROR =
  "Enter a valid link starting with http:// or https://.";

export const ROOM_CAPACITY_ERROR =
  "Group capacity must be a positive whole number.";

function wholeNumberError(
  value: string,
  message: string,
  min: number,
  max?: number,
) {
  const trimmed = value.trim();
  if (!WHOLE_NUMBER.test(trimmed)) return message;
  const parsed = Number(trimmed);
  if (parsed < min || (max !== undefined && parsed > max)) return message;
  return undefined;
}

export function agendaFieldErrors(values: {
  week: string;
  title: string;
  start: string;
  end: string;
  unit: string;
}): AgendaFieldErrors {
  return {
    week: wholeNumberError(values.week, "Week must be a positive integer.", 1),
    title: values.title.trim() ? undefined : "Title is required.",
    start: values.start ? undefined : "Start date is required.",
    end: values.end ? undefined : "End date is required.",
    unit: wholeNumberError(
      values.unit,
      "Unit value must be an integer between 1 and 5.",
      1,
      5,
    ),
  };
}

export function roomCapacityError(value: string) {
  return wholeNumberError(value, ROOM_CAPACITY_ERROR, 1);
}

export function taskLinkError(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  try {
    const url = new URL(trimmed);
    if (url.protocol === "http:" || url.protocol === "https:") return undefined;
  } catch {
    return TASK_LINK_ERROR;
  }

  return TASK_LINK_ERROR;
}
