"use client";

// components/student/availability-grid.tsx
// Interactive weekly availability grid - works like When2Meet
// Clicking a cell toggles it and immediately saves to the DB
// Selected (red) = available, unselected (not red) = not available

import { useMemo, useState, useTransition } from "react";
import { isStartAllowedForPreference } from "@/lib/scheduling-window";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { TriangleAlert } from "lucide-react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// 7am - 11pm, one label per hour
const TIME_LABELS = [
  "7:00 AM", "8:00 AM", "9:00 AM", "10:00 AM", "11:00 AM",
  "12:00 PM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM",
  "5:00 PM", "6:00 PM", "7:00 PM", "8:00 PM", "9:00 PM", "10:00 PM",
];

// Shape of a time_slot row from the DB
type TimeSlot = {
  id: number;
  day: number;
  slot_index: number;
};

type MeetingPreference = "in_person" | "online" | "no_preference";

type Props = {
  userId: string;
  // all 112 time_slot rows from the DB
  timeSlots: TimeSlot[];
  // the slot IDs the student has already saved
  savedSlotIds: number[];
  meetingPreference: MeetingPreference;
};

export function AvailabilityGrid({
  userId,
  timeSlots,
  savedSlotIds,
  meetingPreference,
}: Props) {
  const supabase = createClient();
  const schedulingPreference =
    meetingPreference === "online" ? "online" : "in_person";

  // track which slots are selected - starts from whatever's saved in DB
  const [selected, setSelected] = useState<Set<number>>(
    new Set(savedSlotIds)
  );

  // useTransition lets us show a pending state without blocking the UI
  const [isPending, startTransition] = useTransition();

  // build a lookup so we can find a slot by (day, slotPosition) quickly
  // key = "day-slotPosition", value = slot id
  const slotLookup = useMemo(() => {
    const lookup: Record<string, number> = {};
    timeSlots.forEach((slot) => {
      const slotIndex = Number(slot.slot_index);
      let dayIndex = Number(slot.day);
      if (dayIndex >= 1 && dayIndex <= 7) {
        dayIndex -= 1;
      }

      let positionInDay = slotIndex - dayIndex * 16;

      if (positionInDay < 0 || positionInDay > 15) {
        if (slotIndex >= 0 && slotIndex < 112) {
          dayIndex = Math.floor(slotIndex / 16);
          positionInDay = slotIndex % 16;
        } else if (slotIndex >= 1 && slotIndex <= 112) {
          const normalizedIndex = slotIndex - 1;
          dayIndex = Math.floor(normalizedIndex / 16);
          positionInDay = normalizedIndex % 16;
        } else if (slotIndex >= 0 && slotIndex < 16) {
          positionInDay = slotIndex;
        }
      }

      if (
        dayIndex >= 0 &&
        dayIndex < 7 &&
        positionInDay >= 0 &&
        positionInDay < 16
      ) {
        lookup[`${dayIndex}-${positionInDay}`] = slot.id;
      } else {
        console.warn(
          "AvailabilityGrid: unable to map time slot",
          slot,
          { dayIndex, positionInDay },
        );
      }
    });
    return lookup;
  }, [timeSlots]);

  const isAllowedTime = (day: number, slotPosition: number) =>
    isStartAllowedForPreference(day, 7 + slotPosition, schedulingPreference);

  const handleCellClick = (day: number, slotPosition: number) => {
    const slotId = slotLookup[`${day}-${slotPosition}`];
    if (slotId === undefined) return;

    const isCurrentlySelected = selected.has(slotId);
    const isAllowed = isAllowedTime(day, slotPosition);

    // Allow students to clear old selections that no longer match their preference.
    if (!isAllowed && !isCurrentlySelected) return;

    // optimistic update - toggle immediately so UI feels instant
    setSelected((prev) => {
      const next = new Set(prev);
      if (isCurrentlySelected) next.delete(slotId);
      else next.add(slotId);
      return next;
    });

    // then sync with the DB in the background
    startTransition(async () => {
      if (isCurrentlySelected) {
        await supabase
          .from("availability")
          .delete()
          .eq("user_id", userId)
          .eq("time_slot_id", slotId);
      } else {
        await supabase
          .from("availability")
          .insert({ user_id: userId, time_slot_id: slotId });
      }
    });
  };

  // selected slots that the current preference doesn't allow
  const invalidCount = Array.from(selected).filter((slotId) => {
    const key = Object.keys(slotLookup).find((k) => slotLookup[k] === slotId);
    if (!key) return false;
    const [day, position] = key.split("-").map(Number);
    return !isAllowedTime(day, position);
  }).length;

  const availabilityRules =
    meetingPreference === "online"
      ? "Online availability is open every day from 7:00 AM to 10:00 PM."
      : "In-person and no-preference availability is open Monday through Friday from 7:00 AM to 7:00 PM.";

  return (
    <div className="w-full overflow-x-auto">
      {/* subtle indicator so the student knows changes are saving */}
      <p className={cn(
        "mb-3 text-xs text-muted-foreground transition-opacity",
        isPending ? "opacity-100" : "opacity-0"
      )}>
        Saving...
      </p>

      {invalidCount > 0 ? (
        <div
          role="alert"
          className="mb-3 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            {invalidCount} selected {invalidCount === 1 ? "time is" : "times are"}{" "}
            outside the allowed range for your meeting preference. They are
            marked with a warning symbol. Click each one to remove it, then
            save your profile.
          </span>
        </div>
      ) : null}

      <p id="availability-rules" className="mb-3 text-sm text-muted-foreground">
        {availabilityRules} Unavailable times are disabled. If an existing
        selection is outside this range, click it to remove it.
      </p>

      <div className="min-w-[600px]">
        {/* day header row */}
        <div className="grid grid-cols-[64px_repeat(7,1fr)] mb-1">
          <div /> {/* empty corner */}
          {DAYS.map((day) => (
            <div
              key={day}
              className="text-center text-xs font-semibold text-muted-foreground pb-1"
            >
              {day}
            </div>
          ))}
        </div>

        {/* time rows */}
        {TIME_LABELS.map((label, slotPosition) => (
          <div
            key={slotPosition}
            className="grid grid-cols-[64px_repeat(7,1fr)]"
          >
            {/* time label on the left */}
            <div className="flex items-center justify-end pr-2 text-xs text-muted-foreground">
              {label}
            </div>

            {/* one cell per day */}
            {DAYS.map((dayName, day) => {
              const slotId = slotLookup[`${day}-${slotPosition}`];
              const isSelected =
                slotId !== undefined && selected.has(slotId);
              const isAllowed =
                slotId !== undefined && isAllowedTime(day, slotPosition);
              const canRemoveOldSelection = isSelected && !isAllowed;

              return (
                <button
                  key={dayName}
                  type="button"
                  disabled={!isAllowed && !canRemoveOldSelection}
                  aria-pressed={isSelected}
                  aria-describedby="availability-rules"
                  aria-label={`${dayName}, ${label}: ${isSelected ? "available" : "not available"}${canRemoveOldSelection ? ", invalid for your meeting preference, click to remove" : !isAllowed ? ", outside the allowed range for your meeting preference" : ""}`}
                  onClick={() => handleCellClick(day, slotPosition)}
                  className={cn(
                    "h-8 border border-border transition-colors",
                    "disabled:cursor-not-allowed",
                    // round the corners on the outer edges of the grid
                    slotPosition === 0 && day === 0 && "rounded-tl-md",
                    slotPosition === 0 && day === 6 && "rounded-tr-md",
                    slotPosition === TIME_LABELS.length - 1 && day === 0 && "rounded-bl-md",
                    slotPosition === TIME_LABELS.length - 1 && day === 6 && "rounded-br-md",
                    isSelected
                      ? isAllowed
                        ? "bg-primary hover:bg-primary/80"
                        : "border-2 border-amber-500 bg-amber-200 hover:bg-amber-300 dark:bg-amber-900 dark:hover:bg-amber-800"
                      : isAllowed
                        ? "bg-card hover:bg-accent"
                        : "bg-muted/50"
                  )}
                >
                  {canRemoveOldSelection ? (
                    <TriangleAlert
                      className="mx-auto h-4 w-4 text-amber-900 dark:text-amber-100"
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Click a cell to mark yourself available. Changes save automatically.
      </p>
    </div>
  );
}
