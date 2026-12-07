"use client";

import { FormEvent, useMemo, useState, useTransition } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  formatRoomHours,
  periodsToSchedule,
  scheduleToPeriods,
  firstInvalidPeriodFieldId,
  validateRoomPeriods,
  type RoomPeriodDraft,
  type RoomScheduleDay,
} from "@/lib/room-schedule";
import { roomCapacityError } from "@/lib/admin-field-validation";
import {
  createRoom,
  deleteRoom,
  updateRoom,
} from "@/lib/actions/room-actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  announceFieldErrors,
  FieldError,
  focusField,
  invalidFieldProps,
} from "@/components/admin/field-error";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const DAY_LABELS = [
  { value: 0, short: "Mon", long: "Monday" },
  { value: 1, short: "Tue", long: "Tuesday" },
  { value: 2, short: "Wed", long: "Wednesday" },
  { value: 3, short: "Thu", long: "Thursday" },
  { value: 4, short: "Fri", long: "Friday" },
] as const;

const DEFAULT_GROUP_CAPACITY = 4;

// Stored end time for midnight; a time input cannot display 24:00.
const MIDNIGHT = "24:00";

type RoomDay = RoomScheduleDay & {
  id: number;
};

type Room = {
  id: number;
  building: string;
  room_number: string;
  group_capacity: number | null;
  room_day: RoomDay[];
};

type RoomFormState = {
  building: string;
  roomNumber: string;
  groupCapacity: string;
  periods: RoomPeriodDraft[];
};

type RoomFieldErrors = {
  building?: string;
  roomNumber?: string;
  groupCapacity?: string;
};

function roomFieldErrors(form: RoomFormState): RoomFieldErrors {
  return {
    building: form.building.trim() ? undefined : "Building is required.",
    roomNumber: form.roomNumber.trim() ? undefined : "Room number is required.",
    groupCapacity: roomCapacityError(form.groupCapacity),
  };
}

function roomServerField(message: string) {
  if (message === "Building is required.") {
    return { key: "building" as const, id: "room-building" };
  }
  if (message === "Room number is required.") {
    return { key: "roomNumber" as const, id: "room-number" };
  }
  if (message === "Group capacity must be a positive whole number.") {
    return { key: "groupCapacity" as const, id: "room-capacity" };
  }
  return null;
}

let periodCounter = 0;

function createPeriod(overrides: Partial<RoomPeriodDraft> = {}): RoomPeriodDraft {
  periodCounter += 1;
  return {
    key: `new-${periodCounter}`,
    days: [0, 1, 2, 3, 4],
    start: "",
    end: "",
    anyTime: false,
    ...overrides,
  };
}

function getDefaultFormState(): RoomFormState {
  return {
    building: "",
    roomNumber: "",
    groupCapacity: String(DEFAULT_GROUP_CAPACITY),
    // Fixed key so server and browser render the same ids for the first period.
    periods: [createPeriod({ key: "new-0" })],
  };
}

export function RoomManager({ rooms }: { rooms: Room[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<RoomFormState>(() => getDefaultFormState());
  const [editingRoomId, setEditingRoomId] = useState<number | null>(null);
  const [deletingRoomId, setDeletingRoomId] = useState<number | null>(null);
  const [showPeriodErrors, setShowPeriodErrors] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<RoomFieldErrors>({});

  const periodErrors = useMemo(
    () => validateRoomPeriods(form.periods),
    [form.periods],
  );
  const isEditing = editingRoomId !== null;
  const submitLabel = isEditing ? "Save room" : "Add room";
  const sortedRooms = useMemo(
    () =>
      [...rooms].sort((left, right) => {
        const buildingCompare = left.building.localeCompare(right.building);
        if (buildingCompare !== 0) {
          return buildingCompare;
        }

        return left.room_number.localeCompare(right.room_number);
      }),
    [rooms],
  );

  function resetForm() {
    setForm(getDefaultFormState());
    setEditingRoomId(null);
    setShowPeriodErrors(false);
    setFieldErrors({});
  }

  function updatePeriod(key: string, changes: Partial<RoomPeriodDraft>) {
    setForm((current) => ({
      ...current,
      periods: current.periods.map((period) =>
        period.key === key ? { ...period, ...changes } : period,
      ),
    }));
  }

  function togglePeriodDay(period: RoomPeriodDraft, day: number) {
    updatePeriod(period.key, {
      days: period.days.includes(day)
        ? period.days.filter((value) => value !== day)
        : [...period.days, day].sort((left, right) => left - right),
    });
  }

  function addPeriod() {
    setForm((current) => ({
      ...current,
      periods: [...current.periods, createPeriod({ days: [] })],
    }));
  }

  function removePeriod(key: string) {
    setForm((current) => ({
      ...current,
      periods: current.periods.filter((period) => period.key !== key),
    }));
  }

  function beginEdit(room: Room) {
    setEditingRoomId(room.id);
    setForm({
      building: room.building,
      roomNumber: room.room_number,
      groupCapacity: String(room.group_capacity ?? DEFAULT_GROUP_CAPACITY),
      periods: scheduleToPeriods(room.room_day),
    });
    setShowPeriodErrors(false);
    setFieldErrors({});
  }

  function clearFieldError(key: keyof RoomFieldErrors) {
    setFieldErrors((current) =>
      current[key] ? { ...current, [key]: undefined } : current,
    );
  }

  function focusFirstPeriodError() {
    const period = form.periods.find((item) => periodErrors[item.key]?.length);
    if (!period) return;
    focusField(firstInvalidPeriodFieldId(period));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors = roomFieldErrors(form);
    const periodProblem = Object.keys(periodErrors).length > 0;
    setFieldErrors(nextErrors);
    setShowPeriodErrors(periodProblem);

    if (
      announceFieldErrors([
        { id: "room-building", message: nextErrors.building },
        { id: "room-number", message: nextErrors.roomNumber },
        { id: "room-capacity", message: nextErrors.groupCapacity },
      ])
    ) {
      return;
    }

    if (periodProblem) {
      toast.error("Fix the highlighted availability periods before saving.");
      focusFirstPeriodError();
      return;
    }

    startTransition(async () => {
      const payload = {
        building: form.building,
        roomNumber: form.roomNumber,
        groupCapacity: Number.parseInt(form.groupCapacity, 10),
        schedule: periodsToSchedule(form.periods),
      };

      const result =
        editingRoomId === null
          ? await createRoom(payload)
          : await updateRoom(editingRoomId, payload);

      if ("error" in result) {
        const field = roomServerField(result.error);
        if (field) {
          setFieldErrors({ [field.key]: result.error });
          focusField(field.id);
        }
        toast.error(result.error);
        return;
      }

      toast.success(
        editingRoomId === null ? "Room created." : "Room updated.",
      );
      resetForm();
      router.refresh();
    });
  }

  function handleDelete(roomId: number) {
    const confirmed = window.confirm(
      "Delete this room? Existing day availability rows will also be removed.",
    );

    if (!confirmed) {
      return;
    }

    setDeletingRoomId(roomId);

    startTransition(async () => {
      const result = await deleteRoom(roomId);
      if ("error" in result) {
        toast.error(result.error);
        setDeletingRoomId(null);
        return;
      }

      toast.success("Room deleted.");
      if (editingRoomId === roomId) {
        resetForm();
      }
      setDeletingRoomId(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-none">
        <CardHeader>
          <CardTitle>{isEditing ? "Edit room" : "Add room"}</CardTitle>
          <CardDescription>
            Set the room label, how many in-person groups it can hold per hour,
            and the weekdays and hours it is available.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="room-building">Building</Label>
                <Input
                  id="room-building"
                  value={form.building}
                  disabled={isPending}
                  {...invalidFieldProps("room-building-error", fieldErrors.building)}
                  onChange={(event) => {
                    clearFieldError("building");
                    setForm((current) => ({
                      ...current,
                      building: event.target.value,
                    }));
                  }}
                />
                <FieldError id="room-building-error" message={fieldErrors.building} />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="room-number">Room number</Label>
                <Input
                  id="room-number"
                  value={form.roomNumber}
                  disabled={isPending}
                  {...invalidFieldProps("room-number-error", fieldErrors.roomNumber)}
                  onChange={(event) => {
                    clearFieldError("roomNumber");
                    setForm((current) => ({
                      ...current,
                      roomNumber: event.target.value,
                    }));
                  }}
                />
                <FieldError id="room-number-error" message={fieldErrors.roomNumber} />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="room-capacity">Group capacity</Label>
                <Input
                  id="room-capacity"
                  type="number"
                  min={1}
                  value={form.groupCapacity}
                  disabled={isPending}
                  {...invalidFieldProps(
                    "room-capacity-error",
                    fieldErrors.groupCapacity,
                  )}
                  onChange={(event) => {
                    clearFieldError("groupCapacity");
                    setForm((current) => ({
                      ...current,
                      groupCapacity: event.target.value,
                    }));
                  }}
                />
                <FieldError
                  id="room-capacity-error"
                  message={fieldErrors.groupCapacity}
                />
              </div>
            </div>

            <fieldset className="grid gap-3" disabled={isPending}>
              <legend className="text-sm font-medium">
                Availability periods
              </legend>
              <p className="text-muted-foreground text-xs">
                Select the weekdays that share the same hours. Add another period
                for days with different hours. Weekdays in no period are not
                eligible for matching.
              </p>
              {form.periods.map((period, index) => {
                const errors = showPeriodErrors
                  ? (periodErrors[period.key] ?? [])
                  : [];
                const errorId = `period-${period.key}-errors`;

                return (
                  <fieldset
                    key={period.key}
                    className="grid gap-3 border p-3"
                    aria-describedby={errors.length > 0 ? errorId : undefined}
                  >
                    <legend className="px-1 text-sm">
                      Period {index + 1}
                    </legend>
                    <div className="flex flex-wrap gap-4">
                      {DAY_LABELS.map((day) => {
                        const inputId = `period-${period.key}-day-${day.value}`;
                        return (
                          <label
                            key={day.value}
                            htmlFor={inputId}
                            className="flex items-center gap-1.5 text-sm"
                          >
                            <input
                              id={inputId}
                              type="checkbox"
                              checked={period.days.includes(day.value)}
                              onChange={() => togglePeriodDay(period, day.value)}
                            />
                            {day.long}
                          </label>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-end gap-4">
                      <div className="grid gap-2">
                        <Label htmlFor={`period-${period.key}-start`}>
                          Period {index + 1} start time
                        </Label>
                        <Input
                          id={`period-${period.key}-start`}
                          type="time"
                          value={period.start}
                          disabled={period.anyTime}
                          aria-invalid={errors.includes("Enter a valid start time.")}
                          aria-describedby={
                            errors.includes("Enter a valid start time.")
                              ? errorId
                              : undefined
                          }
                          onChange={(event) =>
                            updatePeriod(period.key, { start: event.target.value })
                          }
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor={`period-${period.key}-end`}>
                          Period {index + 1} end time
                        </Label>
                        <Input
                          id={`period-${period.key}-end`}
                          type="time"
                          value={period.end === MIDNIGHT ? "" : period.end}
                          disabled={period.anyTime || period.end === MIDNIGHT}
                          aria-invalid={errors.some(
                            (message) =>
                              message === "Enter a valid end time." ||
                              message === "End time must be later than the start time.",
                          )}
                          aria-describedby={
                            errors.some(
                              (message) =>
                                message === "Enter a valid end time." ||
                                message === "End time must be later than the start time.",
                            )
                              ? errorId
                              : undefined
                          }
                          onChange={(event) =>
                            updatePeriod(period.key, { end: event.target.value })
                          }
                        />
                      </div>
                      <label
                        htmlFor={`period-${period.key}-midnight`}
                        className="flex items-center gap-1.5 pb-2 text-sm"
                      >
                        <input
                          id={`period-${period.key}-midnight`}
                          type="checkbox"
                          checked={period.end === MIDNIGHT}
                          disabled={period.anyTime}
                          onChange={(event) =>
                            updatePeriod(period.key, {
                              end: event.target.checked ? MIDNIGHT : "",
                            })
                          }
                        />
                        Ends at midnight
                      </label>
                      <label
                        htmlFor={`period-${period.key}-any-time`}
                        className="flex items-center gap-1.5 pb-2 text-sm"
                      >
                        <input
                          id={`period-${period.key}-any-time`}
                          type="checkbox"
                          checked={period.anyTime}
                          onChange={(event) =>
                            updatePeriod(period.key, { anyTime: event.target.checked })
                          }
                        />
                        No specific hours
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove period ${index + 1}`}
                        onClick={() => removePeriod(period.key)}
                      >
                        <Trash2 className="h-4 w-4" />
                        Remove
                      </Button>
                    </div>
                    {errors.length > 0 && (
                      <ul
                        id={errorId}
                        role="alert"
                        className="text-destructive list-disc pl-5 text-xs"
                      >
                        {errors.map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    )}
                  </fieldset>
                );
              })}
              <div>
                <Button type="button" variant="outline" size="sm" onClick={addPeriod}>
                  <Plus className="h-4 w-4" />
                  Add period
                </Button>
              </div>
            </fieldset>

            <div className="flex justify-end gap-2">
              {isEditing && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={isPending}
                  onClick={resetForm}
                >
                  <X className="h-4 w-4" />
                  Cancel
                </Button>
              )}
              <Button type="submit" disabled={isPending}>
                {editingRoomId === null ? (
                  <Plus className="h-4 w-4" />
                ) : (
                  <Pencil className="h-4 w-4" />
                )}
                {isPending ? "Saving..." : submitLabel}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/100">
              <TableHead className="px-4">Building</TableHead>
              <TableHead className="px-4">Room</TableHead>
              <TableHead className="px-4">Capacity</TableHead>
              <TableHead className="px-4">Weekly schedule</TableHead>
              <TableHead className="px-4 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedRooms.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="px-4 py-12 text-center text-muted-foreground"
                >
                  No rooms configured yet.
                </TableCell>
              </TableRow>
            ) : (
              sortedRooms.map((room) => {
                return (
                  <TableRow key={room.id}>
                    <TableCell className="px-4 font-medium">
                      {room.building}
                    </TableCell>
                    <TableCell className="px-4">{room.room_number}</TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {room.group_capacity ?? DEFAULT_GROUP_CAPACITY}
                    </TableCell>
                    <TableCell className="px-4">
                      <ul className="grid gap-1 text-xs">
                        {DAY_LABELS.map((day) => {
                          const entry = room.room_day.find(
                            (item) => item.day === day.value,
                          );

                          return (
                            <li
                              key={day.value}
                              className={cn(
                                "flex gap-2",
                                !entry && "text-muted-foreground",
                              )}
                            >
                              <span className="w-20 font-medium">{day.long}</span>
                              <span>
                                {entry ? formatRoomHours(entry.hours) : "Unavailable"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </TableCell>
                    <TableCell className="px-4">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                          onClick={() => beginEdit(room)}
                        >
                          <Pencil className="h-4 w-4" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={isPending || deletingRoomId === room.id}
                          onClick={() => handleDelete(room.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                          {deletingRoomId === room.id ? "Deleting..." : "Delete"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
