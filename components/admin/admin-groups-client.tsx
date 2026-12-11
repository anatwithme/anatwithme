"use client";

import {
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleCheck,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCcw,
  Trash2,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  assignStudentToGroup,
  createManualGroup,
  deleteGroup,
  removeStudentFromGroup,
  updateManualGroup,
} from "@/lib/actions/admin/group-actions";
import { runMatchingAction } from "@/lib/actions/admin/matching-actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DAY_NAMES,
  getMeetingLabel,
  GROUP_TIME_OPTIONS,
  type CompatibilityWarning,
  type GroupPreference,
} from "@/lib/group-management";
import {
  clampMeetingSchedule,
  meetingEndTime,
  startTimesForPreference,
  weekdaysForPreference,
} from "@/lib/scheduling-window";
import { StudentAvailabilityDialog } from "@/components/admin/student-availability-dialog";
import { meetingFitsRoomSchedule, type RoomScheduleDay } from "@/lib/room-schedule";
import { cn } from "@/lib/utils";
import {
  announceFieldErrors,
  FieldError,
  invalidFieldProps,
} from "@/components/admin/field-error";
import { toast } from "sonner";

type GroupMember = {
  user_id: string;
  profile?:
    | {
        full_name?: string | null;
        email?: string | null;
      }
    | {
        full_name?: string | null;
        email?: string | null;
      }[]
    | null;
};

type Group = {
  id: string;
  group_name?: string | null;
  preference: string | null;
  day_of_week: number | null;
  meet_start_time: string;
  meet_end_time: string;
  room_id?: number | null;
  room_overbooked?: boolean;
  assignment_start?: string | null;
  assignment_end?: string | null;
  room?:
    | {
        id?: number;
        building?: string | null;
        room_number?: string | null;
      }
    | {
        id?: number;
        building?: string | null;
        room_number?: string | null;
      }[]
    | null;
  created_at: string;
  member_of: GroupMember[];
};

type FlaggedStudent = {
  user_id: string;
  full_name: string;
};

type MatchingResult = {
  groupsCreated: number;
  flaggedCount: number;
  flagged: FlaggedStudent[];
  roomOverflowCount: number;
  roomOverflow: RoomOverflow[];
  roomlessCount: number;
  overbookedCount: number;
};

type RoomOverflow = {
  dayOfWeek: number;
  meetStartTime: string;
  requestedGroups: number;
  totalCapacity: number;
  availableRooms: number;
  overflowGroups: number;
};

type RoomConfirmationResult = {
  requiresRoomConfirmation: true;
  groupsPreviewCount: number;
  flaggedCount: number;
  flagged: FlaggedStudent[];
  roomOverflow: RoomOverflow[];
};

type MatchingMode = "regroup_all" | "group_ungrouped";

type UngroupedStudent = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  preference: "in_person" | "online" | "no_preference" | null;
  study_mode: "group" | "independent";
  profile_picture_url: string | null;
  savedSlotIds: number[];
};


type RoomOption = {
  id: number;
  building: string | null;
  room_number: string | null;
  schedule: RoomScheduleDay[];
};

type CreateGroupFormState = {
  dayOfWeek: number;
  meetStartTime: string;
  meetEndTime: string;
  preference: GroupPreference;
  studentIds: string[];
  groupName: string;
  roomId?: number | null;
  assignmentStart: string;
  assignmentEnd: string;
};

type StudentSelectOption = UngroupedStudent & {
  fromCurrentGroup?: boolean;
};

type TimeSlot = {
  id: number;
  day: number;
  slot_index: number;
};

const FIELD_CLASSNAME =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

function formatTime(timeString: string) {
  const [hourStr, minStr] = timeString.split(":");
  const hour = Number.parseInt(hourStr, 10);
  const ampm = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minStr} ${ampm}`;
}

function formatMeeting(group: Group) {
  const dayName = DAY_NAMES[group.day_of_week ?? 0] ?? "Unknown day";
  return `${dayName} ${formatTime(group.meet_start_time)} to ${formatTime(group.meet_end_time)}`;
}

function getRoom(group: Group) {
  if (Array.isArray(group.room)) {
    return group.room[0] ?? null;
  }

  return group.room ?? null;
}

function formatRoomLabel(group: Group) {
  if (group.preference === "online") {
    return "Online group";
  }

  const room = getRoom(group);
  if (!room?.building || !room.room_number) {
    return "No room assigned";
  }

  return `${room.building} ${room.room_number}`;
}

function formatPreference(preference: string | null) {
  if (!preference) return "Unknown";
  return preference.replaceAll("_", " ");
}

function formatCreatedAt(createdAt: string) {
  const date = new Date(createdAt);

  if (Number.isNaN(date.getTime())) {
    return createdAt;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(date);
}

function getMemberProfile(member: GroupMember) {
  if (Array.isArray(member.profile)) {
    return member.profile[0] ?? null;
  }

  return member.profile ?? null;
}

function formatStudyMode(
  studyMode: UngroupedStudent["study_mode"],
) {
  return studyMode === "independent" ? "Independent study" : "Group study";
}

function formatMeetingPreference(
  preference: UngroupedStudent["preference"] | Group["preference"],
) {
  switch (preference) {
    case "in_person":
      return "In-person";
    case "online":
      return "Online";
    case "no_preference":
    default:
      return "No preference";
  }
}

function hasPreferenceMismatch(
  studentPreference: UngroupedStudent["preference"],
  groupPreference: GroupPreference,
) {
  return (
    studentPreference !== null &&
    studentPreference !== "no_preference" &&
    studentPreference !== groupPreference
  );
}

function getInitials(name: string | null) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function getInputTimeValue(timeString: string) {
  return timeString.slice(0, 5);
}

function formatManualPreference(preference: GroupPreference) {
  return preference === "in_person" ? "In-person" : "Online";
}

function roomLabel(room: RoomOption) {
  return `${room.building ?? "Unknown"} ${room.room_number ?? ""}`.trim();
}

function roomsOpenForMeeting(
  rooms: RoomOption[],
  dayOfWeek: number,
  meetStartTime: string,
  meetEndTime: string,
) {
  return rooms.filter((room) =>
    meetingFitsRoomSchedule(room.schedule, dayOfWeek, meetStartTime, meetEndTime),
  );
}

function scheduleHint(preference: GroupPreference) {
  return preference === "in_person"
    ? "In-person groups meet Monday–Friday, 7:00 AM–7:00 PM."
    : "Online groups can meet any day, 7:00 AM–10:00 PM.";
}

function scheduleChoices(
  preference: GroupPreference,
  dayOfWeek: number,
  meetStartTime: string,
) {
  const days = weekdaysForPreference(preference);
  const times = startTimesForPreference(preference);
  const currentTime = meetStartTime.slice(0, 5);
  const dayChoices = days.includes(dayOfWeek)
    ? days
    : [...days, dayOfWeek].sort((left, right) => left - right);
  const timeChoices = times.includes(currentTime)
    ? times
    : [...times, currentTime].sort();

  return { dayChoices, timeChoices };
}

function getDefaultCreateFormState(): CreateGroupFormState {
  return {
    dayOfWeek: 0,
    meetStartTime: `${GROUP_TIME_OPTIONS[0]}:00`,
    meetEndTime: meetingEndTime(`${GROUP_TIME_OPTIONS[0]}:00`),
    preference: "in_person",
    studentIds: [],
    groupName: "",
    roomId: null,
    assignmentStart: "",
    assignmentEnd: "",
  };
}

export default function AdminGroupsClient({
  groups,
  rooms,
  ungroupedStudents,
  independentStudents,
  timeSlots,
}: {
  groups: Group[];
  rooms: RoomOption[];
  ungroupedStudents: UngroupedStudent[];
  independentStudents: UngroupedStudent[];
  timeSlots: TimeSlot[];
}) {
  const router = useRouter();

  const [loadingMode, setLoadingMode] = useState<MatchingMode | null>(null);
  const [lastResult, setLastResult] = useState<MatchingResult | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [showFlagged, setShowFlagged] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [roomConfirmation, setRoomConfirmation] =
    useState<RoomConfirmationResult | null>(null);
  const [roomConfirmationMode, setRoomConfirmationMode] =
    useState<MatchingMode | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<Group | null>(null);
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [removingMemberKey, setRemovingMemberKey] = useState<string | null>(
    null,
  );
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateGroupFormState>(() =>
    getDefaultCreateFormState(),
  );
  const [createWarnings, setCreateWarnings] = useState<CompatibilityWarning[]>(
    [],
  );
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [editForm, setEditForm] = useState<CreateGroupFormState>(() =>
    getDefaultCreateFormState(),
  );
  const [editWarnings, setEditWarnings] = useState<CompatibilityWarning[]>([]);
  const [assignmentErrors, setAssignmentErrors] = useState<{
    start?: string;
    end?: string;
  }>({});
  const [updatingGroup, setUpdatingGroup] = useState(false);
  const [assigningStudent, setAssigningStudent] =
    useState<UngroupedStudent | null>(null);
  const [assignGroupId, setAssignGroupId] = useState<string>("");
  const [assignWarnings, setAssignWarnings] = useState<CompatibilityWarning[]>(
    [],
  );
  const [assigningToGroup, setAssigningToGroup] = useState(false);
  const [availabilityStudent, setAvailabilityStudent] = useState<UngroupedStudent | null>(null);

  const resultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearResultTimer = useCallback(() => {
    if (resultTimerRef.current) {
      clearTimeout(resultTimerRef.current);
      resultTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearResultTimer();
    };
  }, [clearResultTimer]);

  const hasGroups = groups.length > 0;
  const loading = loadingMode !== null;
  const busy =
    loading ||
    creatingGroup ||
    updatingGroup ||
    assigningToGroup ||
    deletingGroupId !== null ||
    removingMemberKey !== null;
  const createMeeting = {
    dayOfWeek: createForm.dayOfWeek,
    meetStartTime: createForm.meetStartTime,
    meetEndTime: createForm.meetEndTime,
    preference: createForm.preference,
  };
  const editMeeting = {
    dayOfWeek: editForm.dayOfWeek,
    meetStartTime: editForm.meetStartTime,
    meetEndTime: editForm.meetEndTime,
    preference: editForm.preference,
  };
  const noCreateRoomOpen =
    createForm.preference === "in_person" &&
    roomsOpenForMeeting(
      rooms,
      createForm.dayOfWeek,
      createForm.meetStartTime,
      createForm.meetEndTime,
    ).length === 0;
  const editOpenRooms = roomsOpenForMeeting(
    rooms,
    editForm.dayOfWeek,
    editForm.meetStartTime,
    editForm.meetEndTime,
  );
  const selectedRoomIsOpen =
    editForm.roomId == null ||
    editOpenRooms.some((room) => room.id === editForm.roomId);
  const createScheduleChoices = scheduleChoices(
    createForm.preference,
    createForm.dayOfWeek,
    createForm.meetStartTime,
  );
  const editScheduleChoices = scheduleChoices(
    editForm.preference,
    editForm.dayOfWeek,
    editForm.meetStartTime,
  );
  const selectedAssignGroup =
    groups.find((group) => group.id === assignGroupId) ?? groups[0] ?? null;

  const editStudentCandidates: StudentSelectOption[] = (() => {
    if (!editingGroup) {
      return ungroupedStudents;
    }

    const currentMembers = editingGroup.member_of.map((member) => {
      const profile = getMemberProfile(member);

      const existingStudent = 
        ungroupedStudents.find((student) => student.user_id === member.user_id) ??
        independentStudents.find((student) => student.user_id === member.user_id);

      return {
        user_id: member.user_id,
        full_name: profile?.full_name ?? "Unknown",
        email: profile?.email ?? null,
        phone: existingStudent?.phone ?? null,
        preference: existingStudent?.preference ?? "no_preference",
        study_mode: "group" as const,
        profile_picture_url: existingStudent?.profile_picture_url ?? null,
        savedSlotIds: existingStudent?.savedSlotIds ?? [],
        fromCurrentGroup: true,
      };
    });

    const additionalCandidates = ungroupedStudents.filter(
      (student) =>
        !currentMembers.some((member) => member.user_id === student.user_id),
    );

    return [...currentMembers, ...additionalCandidates];
  })();

  useEffect(() => {
    if (!assigningStudent) {
      return;
    }

    if (!groups.some((group) => group.id === assignGroupId)) {
      setAssignGroupId(groups[0]?.id ?? "");
    }
  }, [assignGroupId, assigningStudent, groups]);

  function closeCreateGroupDialog() {
    setCreateGroupOpen(false);
    setCreateWarnings([]);
    setCreateForm(getDefaultCreateFormState());
  }

  function openCreateGroupDialog() {
    setCreateWarnings([]);
    setCreateForm(getDefaultCreateFormState());
    setCreateGroupOpen(true);
  }

  function closeAssignDialog() {
    setAssigningStudent(null);
    setAssignGroupId("");
    setAssignWarnings([]);
  }

  function openAssignDialog(student: UngroupedStudent) {
    setAssignWarnings([]);
    setAssigningStudent(student);
    setAssignGroupId(groups[0]?.id ?? "");
  }

  function closeEditGroupDialog() {
    setEditGroupOpen(false);
    setEditingGroup(null);
    setEditWarnings([]);
    setAssignmentErrors({});
    setEditForm(getDefaultCreateFormState());
  }

  function formatDateTimeLocal(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    const localDate = new Date(
      date.getTime() - date.getTimezoneOffset() * 60_000
    );

    return localDate.toISOString().slice(0, 16);
  }

  function openEditGroupDialog(group: Group) {
    setEditWarnings([]);
    setAssignmentErrors({});
    setEditingGroup(group);
    setEditForm({
      dayOfWeek: group.day_of_week ?? 0,
      meetStartTime: group.meet_start_time,
      meetEndTime: group.meet_end_time || meetingEndTime(group.meet_start_time),
      preference: (group.preference ?? "in_person") as GroupPreference,
      groupName: group.group_name ?? "",
      studentIds: group.member_of.map((member) => member.user_id),
      roomId: group.room_id ?? null,
      assignmentStart: group.assignment_start
        ? formatDateTimeLocal(group.assignment_start)
        : "",
      assignmentEnd: group.assignment_end
        ? formatDateTimeLocal(group.assignment_end)
        : "",
          });
    setEditGroupOpen(true);
  }

  function closeDeleteDialog() {
    setPendingDeleteGroup(null);
  }

  function openDeleteDialog(group: Group) {
    setPendingDeleteGroup(group);
  }

  async function runMatching(
    mode: MatchingMode,
    overrideRoomCapacity = false,
  ) {
    setLastResult(null);
    setShowResult(false);
    setShowFlagged(false);
    setConfirmRegen(false);
    if (!overrideRoomCapacity) {
      setRoomConfirmation(null);
      setRoomConfirmationMode(null);
    }
    setLoadingMode(mode);
    clearResultTimer();

    try {
      const result = await runMatchingAction(mode, { overrideRoomCapacity });

      if ("error" in result) {
        toast.error(result.error ?? "Something went wrong");
        return;
      }

      if ("requiresRoomConfirmation" in result) {
        setRoomConfirmation(result);
        setRoomConfirmationMode(mode);
        return;
      }

      const matchResult = result as MatchingResult;
      setLastResult(matchResult);
      setShowResult(true);
      setShowFlagged(matchResult.flaggedCount > 0);
      setRoomConfirmation(null);
      setRoomConfirmationMode(null);

      if (matchResult.flaggedCount === 0 && matchResult.roomOverflowCount === 0) {
        resultTimerRef.current = setTimeout(() => setShowResult(false), 6000);
      }

      router.refresh();
    } catch (err) {
      console.error("runMatchingAction error:", err);
      toast.error("Something went wrong. Check the terminal for details.");
    } finally {
      setLoadingMode(null);
    }
  }

  async function handleDeleteGroup(groupId: string) {
    setDeletingGroupId(groupId);

    try {
      const result = await deleteGroup(groupId);

      if ("error" in result) {
        toast.error(result.error ?? "Failed to delete group");
        return;
      }

      toast.success("Group deleted successfully.");
      router.refresh();
    } catch (err) {
      console.error("deleteGroup error:", err);
      toast.error("Failed to delete group. Check the terminal for details.");
    } finally {
      setDeletingGroupId(null);
    }
  }

  async function handleCreateGroup(overrideWarnings = false) {
    setCreatingGroup(true);

    try {
      const result = await createManualGroup({
        dayOfWeek: createForm.dayOfWeek,
        meetStartTime: createMeeting.meetStartTime,
        meetEndTime: createMeeting.meetEndTime,
        preference: createForm.preference,
        groupName: createForm.groupName,
        studentIds: createForm.studentIds,
        overrideWarnings,
      });

      if ("error" in result) {
        toast.error(result.error ?? "Failed to create group");
        return;
      }

      if ("requiresConfirmation" in result) {
        setCreateWarnings(result.warnings);
        return;
      }

      closeCreateGroupDialog();
      const message = result.assignedCount && result.assignedCount > 0
        ? `Group created and ${result.assignedCount} student${result.assignedCount === 1 ? "" : "s"} assigned.`
        : "Empty group created.";
      if (result.roomUnassigned) {
        toast.warning(message, { description: "No room was assigned to this in-person group." });
      } else {
        toast.success(message);
      }
      router.refresh();
    } catch (createError) {
      console.error("createManualGroup error:", createError);
      toast.error("Failed to create group. Check the terminal for details.");
    } finally {
      setCreatingGroup(false);
    }
  }

  async function handleUpdateGroup(overrideWarnings = false) {
    if (!editingGroup) {
      toast.error("Choose a group to edit first.");
      return;
    }
    if (editForm.preference === "in_person") {
      const { assignmentStart, assignmentEnd } = editForm;
      const nextAssignmentErrors: { start?: string; end?: string } = {};

      if (assignmentStart || assignmentEnd) {
        if (!assignmentStart || !assignmentEnd) {
          const message = "Please enter both assignment dates.";
          if (!assignmentStart) nextAssignmentErrors.start = message;
          if (!assignmentEnd) nextAssignmentErrors.end = message;
        } else if (new Date(assignmentEnd) <= new Date(assignmentStart)) {
          nextAssignmentErrors.end =
            "Assignment end must be after assignment start.";
        }
      }

      setAssignmentErrors(nextAssignmentErrors);
      if (
        announceFieldErrors([
          { id: "assignment-start", message: nextAssignmentErrors.start },
          { id: "assignment-end", message: nextAssignmentErrors.end },
        ])
      ) {
        return;
      }
    } else {
      setAssignmentErrors({});
    }

    setUpdatingGroup(true);

    try {
      const result = await updateManualGroup(editingGroup.id, {
        dayOfWeek: editForm.dayOfWeek,
        meetStartTime: editForm.meetStartTime,
        meetEndTime: editMeeting.meetEndTime,
        preference: editForm.preference,
        groupName: editForm.groupName,
        studentIds: editForm.studentIds,
        roomId: editForm.preference === "in_person" ? editForm.roomId : null,
        assignmentStart:
          editForm.preference === "in_person"
            ? editForm.assignmentStart || null
            : null,
        assignmentEnd:
          editForm.preference === "in_person"
            ? editForm.assignmentEnd || null
            : null,
        overrideWarnings,
      });

      if ("error" in result) {
        toast.error(result.error ?? "Failed to update group");
        return;
      }

      if ("requiresConfirmation" in result) {
        setEditWarnings(result.warnings);
        return;
      }

      closeEditGroupDialog();
      const message = result.assignedCount && result.assignedCount > 0
        ? `Group updated and ${result.assignedCount} new student${result.assignedCount === 1 ? "" : "s"} assigned.`
        : "Group updated.";
      if (result.roomUnassigned) {
        toast.warning(message, { description: "No room was assigned to this in-person group." });
      } else {
        toast.success(message);
      }
      router.refresh();
    } catch (updateError) {
      console.error("updateManualGroup error:", updateError);
      toast.error("Failed to update group. Check the terminal for details.");
    } finally {
      setUpdatingGroup(false);
    }
  }

  async function handleAssignStudent(overrideWarnings = false) {
    if (!assigningStudent || !assignGroupId) {
      toast.error("Choose a student and target group first.");
      return;
    }

    setAssigningToGroup(true);

    try {
      const result = await assignStudentToGroup({
        userId: assigningStudent.user_id,
        groupId: assignGroupId,
        overrideWarnings,
      });

      if ("error" in result) {
        toast.error(result.error ?? "Failed to assign student");
        return;
      }

      if ("requiresConfirmation" in result) {
        setAssignWarnings(result.warnings);
        return;
      }

      const studentName = assigningStudent.full_name ?? "Student";
      closeAssignDialog();
      toast.success(`${studentName} assigned to group.`);
      router.refresh();
    } catch (assignError) {
      console.error("assignStudentToGroup error:", assignError);
      toast.error("Failed to assign student. Check the terminal for details.");
    } finally {
      setAssigningToGroup(false);
    }
  }

  async function handleRemoveMember(groupId: string, member: GroupMember) {
    const memberKey = `${groupId}:${member.user_id}`;
    const profile = getMemberProfile(member);

    setRemovingMemberKey(memberKey);

    try {
      const result = await removeStudentFromGroup({
        groupId,
        userId: member.user_id,
      });

      if ("error" in result) {
        toast.error(result.error ?? "Failed to remove student from group");
        return;
      }

      toast.success(
        `${profile?.full_name ?? "Student"} removed from the group.`,
      );
      router.refresh();
    } catch (removeError) {
      console.error("removeStudentFromGroup error:", removeError);
      toast.error("Failed to remove student. Check the terminal for details.");
    } finally {
      setRemovingMemberKey(null);
    }
  }

  return (
    <div className="space-y-4">
      <ManagementDialog
        open={createGroupOpen}
        title="Create group"
        description="Manual groups still follow the app's 1-hour meeting model. Pick a start time, and the end time is set automatically."
        onClose={closeCreateGroupDialog}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3 space-y-2">
            <Label htmlFor="create-group-name">Group name</Label>
            <Input
              id="create-group-name"
              className={FIELD_CLASSNAME}
              value={createForm.groupName}
              disabled={creatingGroup}
              onChange={(event) => {
                setCreateWarnings([]);
                setCreateForm((current) => ({
                  ...current,
                  groupName: event.target.value,
                }));
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-group-day">Day of week</Label>
            <select
              id="create-group-day"
              className={FIELD_CLASSNAME}
              value={String(createForm.dayOfWeek)}
              disabled={creatingGroup}
              onChange={(event) => {
                setCreateWarnings([]);
                setCreateForm((current) => ({
                  ...current,
                  dayOfWeek: Number(event.target.value),
                }));
              }}
            >
              {createScheduleChoices.dayChoices.map((index) => (
                <option key={DAY_NAMES[index] ?? index} value={index}>
                  {DAY_NAMES[index] ?? "Unknown day"}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-group-start">Start time</Label>
            <select
              id="create-group-start"
              className={FIELD_CLASSNAME}
              value={getInputTimeValue(createForm.meetStartTime)}
              disabled={creatingGroup}
              onChange={(event) => {
                const meetStartTime = `${event.target.value}:00`;
                setCreateWarnings([]);
                setCreateForm((current) => ({
                  ...current,
                  meetStartTime,
                  meetEndTime: meetingEndTime(meetStartTime),
                }));
              }}
            >
              {createScheduleChoices.timeChoices.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-group-end">End time</Label>
            <Input
              id="create-group-end"
              value={getInputTimeValue(createMeeting.meetEndTime)}
              readOnly
              disabled
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="create-group-preference">Preference</Label>
          <select
            id="create-group-preference"
            className={FIELD_CLASSNAME}
            value={createForm.preference}
            disabled={creatingGroup}
            onChange={(event) => {
              const preference = event.target.value as GroupPreference;
              setCreateWarnings([]);
              setCreateForm((current) => ({
                ...current,
                ...clampMeetingSchedule(
                  current.dayOfWeek,
                  current.meetStartTime,
                  preference,
                ),
                preference,
              }));
            }}
          >
            <option value="in_person">In-person</option>
            <option value="online">Online</option>
          </select>
        </div>

        <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <p className="font-medium">Meeting preview</p>
          <p className="text-muted-foreground">
            {getMeetingLabel(createMeeting)} •{" "}
            {formatManualPreference(createMeeting.preference)}
          </p>
          <p className="text-muted-foreground">{scheduleHint(createForm.preference)}</p>
          {noCreateRoomOpen && (
            <p role="status" className="text-sm text-destructive">
              No room is open for this entire meeting. The group can be saved without a room.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label>Students</Label>
            <span className="text-muted-foreground text-xs">
              {createForm.studentIds.length} selected
            </span>
          </div>
          <p className="text-muted-foreground text-xs">
            Students with a conflicting preference are dimmed and labeled. They
            remain selectable, and the app will show a warning before saving.
          </p>

          {ungroupedStudents.length === 0 ? (
            <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
              No ungrouped students are available. You can still create an empty
              group.
            </p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border p-2">
              {ungroupedStudents.map((student) => {
                const checked = createForm.studentIds.includes(student.user_id);
                const preferenceMismatch = hasPreferenceMismatch(
                  student.preference,
                  createForm.preference,
                );
                return (
                  <label
                    key={student.user_id}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 transition-colors hover:bg-muted/40",
                      preferenceMismatch && "bg-muted/50 text-muted-foreground",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4"
                      checked={checked}
                      disabled={creatingGroup}
                      onChange={(event) => {
                        setCreateWarnings([]);
                        setCreateForm((current) => ({
                          ...current,
                          studentIds: event.target.checked
                            ? [...current.studentIds, student.user_id]
                            : current.studentIds.filter(
                                (studentId) => studentId !== student.user_id,
                              ),
                        }));
                      }}
                    />
                    <div className="space-y-0.5">
                      <p className="font-medium">
                        {student.full_name ?? "No name provided"}
                      </p>
                      <p className="text-muted-foreground text-sm">
                        {student.email ?? "No email"}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {formatMeetingPreference(student.preference)}
                      </p>
                      {preferenceMismatch && (
                        <span className="inline-flex rounded border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                          Preference mismatch
                        </span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <CompatibilityWarningsCallout warnings={createWarnings} />

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={creatingGroup}
            onClick={closeCreateGroupDialog}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={creatingGroup}
            onClick={() => handleCreateGroup(createWarnings.length > 0)}
          >
            {creatingGroup
              ? "Creating..."
              : createWarnings.length > 0
                ? "Create anyway"
                : "Create group"}
          </Button>
        </div>
      </ManagementDialog>

      <ManagementDialog
        open={editGroupOpen}
        title="Edit group"
        description="Change the meeting time, preference, or members for this group. Save to apply the updated group settings."
        onClose={closeEditGroupDialog}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3 space-y-2">
            <Label htmlFor="edit-group-name">Group name</Label>
            <Input
              id="edit-group-name"
              className={FIELD_CLASSNAME}
              value={editForm.groupName}
              disabled={updatingGroup}
              onChange={(event) => {
                setEditWarnings([]);
                setEditForm((current) => ({
                  ...current,
                  groupName: event.target.value,
                }));
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-group-day">Day of week</Label>
            <select
              id="edit-group-day"
              className={FIELD_CLASSNAME}
              value={String(editForm.dayOfWeek)}
              disabled={updatingGroup}
              onChange={(event) => {
                const dayOfWeek = Number(event.target.value);
                setEditWarnings([]);
                setEditForm((current) => ({
                  ...current,
                  dayOfWeek,
                  roomId: roomsOpenForMeeting(
                    rooms,
                    dayOfWeek,
                    current.meetStartTime,
                    current.meetEndTime,
                  ).some((room) => room.id === current.roomId)
                    ? current.roomId
                    : null,
                }));
              }}
            >
              {editScheduleChoices.dayChoices.map((index) => (
                <option key={DAY_NAMES[index] ?? index} value={index}>
                  {DAY_NAMES[index] ?? "Unknown day"}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-group-start">Start time</Label>
            <select
              id="edit-group-start"
              className={FIELD_CLASSNAME}
              value={getInputTimeValue(editForm.meetStartTime)}
              disabled={updatingGroup}
              onChange={(event) => {
                const meetStartTime = `${event.target.value}:00`;
                const meetEndTime = meetingEndTime(meetStartTime);
                setEditWarnings([]);
                setEditForm((current) => ({
                  ...current,
                  meetStartTime,
                  meetEndTime,
                  roomId: roomsOpenForMeeting(
                    rooms,
                    current.dayOfWeek,
                    meetStartTime,
                    meetEndTime,
                  ).some((room) => room.id === current.roomId)
                    ? current.roomId
                    : null,
                }));
              }}
            >
              {editScheduleChoices.timeChoices.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-group-end">End time</Label>
            <Input
              id="edit-group-end"
              value={getInputTimeValue(editMeeting.meetEndTime)}
              readOnly
              disabled
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="edit-group-preference">Preference</Label>
          <select
            id="edit-group-preference"
            className={FIELD_CLASSNAME}
            value={editForm.preference}
            disabled={updatingGroup}
            onChange={(event) => {
              const nextPreference = event.target.value as GroupPreference;
              setEditWarnings([]);
              setEditForm((current) => {
                const nextMeeting = clampMeetingSchedule(
                  current.dayOfWeek,
                  current.meetStartTime,
                  nextPreference,
                );
                return {
                  ...current,
                  ...nextMeeting,
                  preference: nextPreference,
                  roomId:
                    nextPreference === "online"
                      ? null
                      : roomsOpenForMeeting(
                          rooms,
                          nextMeeting.dayOfWeek,
                          nextMeeting.meetStartTime,
                          nextMeeting.meetEndTime,
                        ).some((room) => room.id === current.roomId)
                        ? current.roomId
                        : null,
                };
              });
            }}
          >
            <option value="in_person">In-person</option>
            <option value="online">Online</option>
          </select>
        </div>

        {editForm.preference === "in_person" ? (
          <div className="space-y-2">
            <Label htmlFor="edit-group-room">Room</Label>
            <select
              id="edit-group-room"
              className={FIELD_CLASSNAME}
              value={editForm.roomId ?? ""}
              disabled={updatingGroup}
              onChange={(event) => {
                setEditWarnings([]);
                setEditForm((current) => ({
                  ...current,
                  roomId: event.target.value ? Number(event.target.value) : null,
                }));
              }}
            >
              <option value="">Auto assign room</option>
              {editOpenRooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {roomLabel(room)}
                </option>
              ))}
              {!selectedRoomIsOpen && editForm.roomId != null
                ? rooms
                    .filter((room) => room.id === editForm.roomId)
                    .map((room) => (
                      <option key={room.id} value={room.id}>
                        {roomLabel(room)}
                      </option>
                    ))
                : null}
            </select>
            {editOpenRooms.length === 0 ? (
              <p className="text-sm text-destructive">
                No room is open for this entire meeting.
              </p>
            ) : !selectedRoomIsOpen ? (
              <p className="text-sm text-destructive">
                The selected room is not open for this entire meeting.
              </p>
            ) : (
              <p className="text-muted-foreground text-sm">
                Choose a room that is open for the whole meeting, or leave blank to assign one automatically.
              </p>
            )}
          </div>
        ) : null}

        {editForm.preference === "in_person" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="assignment-start">Assignment start</Label>
              <Input
                id="assignment-start"
                type="datetime-local"
                value={editForm.assignmentStart}
                disabled={updatingGroup}
                {...invalidFieldProps(
                  "assignment-start-error",
                  assignmentErrors.start,
                )}
                onChange={(event) => {
                  setAssignmentErrors((current) => ({
                    ...current,
                    start: undefined,
                  }));
                  setEditForm((current) => ({
                    ...current,
                    assignmentStart: event.target.value,
                  }));
                }}
              />
              <FieldError
                id="assignment-start-error"
                message={assignmentErrors.start}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="assignment-end">Assignment end</Label>
              <Input
                id="assignment-end"
                type="datetime-local"
                min={editForm.assignmentStart || undefined}
                value={editForm.assignmentEnd}
                disabled={updatingGroup}
                {...invalidFieldProps(
                  "assignment-end-error",
                  assignmentErrors.end,
                )}
                onChange={(event) => {
                  setAssignmentErrors((current) => ({
                    ...current,
                    end: undefined,
                  }));
                  setEditForm((current) => ({
                    ...current,
                    assignmentEnd: event.target.value,
                  }));
                }}
              />
              <FieldError
                id="assignment-end-error"
                message={assignmentErrors.end}
              />
            </div>
          </div>
        )}

        <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <p className="font-medium">Meeting preview</p>
          <p className="text-muted-foreground">
            {getMeetingLabel(editMeeting)} • {formatManualPreference(editMeeting.preference)}
          </p>
          <p className="text-muted-foreground">{scheduleHint(editForm.preference)}</p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label>Students</Label>
            <span className="text-muted-foreground text-xs">
              {editForm.studentIds.length} selected
            </span>
          </div>
          <p className="text-muted-foreground text-xs">
            Students with a conflicting preference are dimmed and labeled. They
            remain selectable, and the app will show a warning before saving.
          </p>

          {editStudentCandidates.length === 0 ? (
            <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
              No students are available to select for this group.
            </p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border p-2">
              {editStudentCandidates.map((student) => {
                const checked = editForm.studentIds.includes(student.user_id);
                const preferenceMismatch = hasPreferenceMismatch(
                  student.preference,
                  editForm.preference,
                );
                return (
                  <label
                    key={student.user_id}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 transition-colors hover:bg-muted/40",
                      preferenceMismatch && "bg-muted/50 text-muted-foreground",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4"
                      checked={checked}
                      disabled={updatingGroup}
                      onChange={(event) => {
                        setEditWarnings([]);
                        setEditForm((current) => ({
                          ...current,
                          studentIds: event.target.checked
                            ? [...current.studentIds, student.user_id]
                            : current.studentIds.filter(
                                (studentId) => studentId !== student.user_id,
                              ),
                        }));
                      }}
                    />
                    <div className="space-y-0.5">
                      <p className="font-medium">
                        {student.full_name ?? "No name provided"}
                        {student.fromCurrentGroup ? " • current member" : ""}
                      </p>
                      <p className="text-muted-foreground text-sm">
                        {student.email ?? "No email"}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {formatMeetingPreference(student.preference)}
                      </p>
                      {preferenceMismatch && (
                        <span className="inline-flex rounded border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                          Preference mismatch
                        </span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <CompatibilityWarningsCallout warnings={editWarnings} />

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={updatingGroup}
            onClick={closeEditGroupDialog}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={updatingGroup}
            onClick={() => handleUpdateGroup(editWarnings.length > 0)}
          >
            {updatingGroup
              ? "Saving..."
              : editWarnings.length > 0
                ? "Save anyway"
                : "Save changes"}
          </Button>
        </div>
      </ManagementDialog>

      <ManagementDialog
        open={assigningStudent !== null}
        title="Assign student to group"
        description="Choose an existing group. If the schedule or preference does not fit, the app will warn you before the assignment is committed."
        onClose={closeAssignDialog}
      >
        <div className="space-y-2">
          <Label>Student</Label>
          <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <p className="font-medium">
              {assigningStudent?.full_name ?? "No name provided"}
            </p>
            <p className="text-muted-foreground">
              {assigningStudent?.email ?? "No email"} •{" "}
              {formatMeetingPreference(assigningStudent?.preference ?? "no_preference")}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="assign-group">Target group</Label>
          <select
            id="assign-group"
            className={FIELD_CLASSNAME}
            value={assignGroupId}
            disabled={assigningToGroup || groups.length === 0}
            onChange={(event) => {
              setAssignWarnings([]);
              setAssignGroupId(event.target.value);
            }}
          >
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {formatMeeting(group)} • {formatPreference(group.preference)}
              </option>
            ))}
          </select>
        </div>

        {selectedAssignGroup ? (
          <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <p className="font-medium">Selected group</p>
            <p className="text-muted-foreground">
              {formatMeeting(selectedAssignGroup)} •{" "}
              {formatPreference(selectedAssignGroup.preference)}
            </p>
          </div>
        ) : (
          <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
            No groups exist yet. Create one first.
          </p>
        )}

        <CompatibilityWarningsCallout warnings={assignWarnings} />

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={assigningToGroup}
            onClick={closeAssignDialog}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={assigningToGroup || !selectedAssignGroup}
            onClick={() => handleAssignStudent(assignWarnings.length > 0)}
          >
            {assigningToGroup
              ? "Assigning..."
              : assignWarnings.length > 0
                ? "Assign anyway"
                : "Assign to group"}
          </Button>
        </div>
      </ManagementDialog>

      <ManagementDialog
        open={roomConfirmation !== null}
        title="Room capacity exceeded"
        description="The matching algorithm found valid groups, but some in-person meeting slots do not have enough room capacity. Override to create the groups anyway, or cancel and adjust room inventory first."
        onClose={() => {
          setRoomConfirmation(null);
          setRoomConfirmationMode(null);
        }}
      >
        {roomConfirmation && (
          <>
            <div className="rounded-md border border-amber-300 bg-amber-50/80 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
              <p className="font-medium">
                {roomConfirmation.groupsPreviewCount}{" "}
                {roomConfirmation.groupsPreviewCount === 1 ? "group" : "groups"}{" "}
                would be created.
              </p>
              <p className="mt-1">
                {roomConfirmation.roomOverflow.length}{" "}
                {roomConfirmation.roomOverflow.length === 1
                  ? "time slot has"
                  : "time slots have"}{" "}
                room shortages.
              </p>
            </div>

            <ul className="space-y-2 text-sm">
              {roomConfirmation.roomOverflow.map((overflow) => (
                <li
                  key={`${overflow.dayOfWeek}:${overflow.meetStartTime}`}
                  className="rounded-md border px-3 py-2"
                >
                  <p className="font-medium">
                    {DAY_NAMES[overflow.dayOfWeek]} {formatTime(overflow.meetStartTime)}
                  </p>
                  <p className="text-muted-foreground mt-1">
                    {overflow.requestedGroups} in-person{" "}
                    {overflow.requestedGroups === 1 ? "group" : "groups"} need
                    rooms, but only {overflow.totalCapacity}{" "}
                    {overflow.totalCapacity === 1 ? "slot is" : "slots are"}{" "}
                    available across {overflow.availableRooms}{" "}
                    {overflow.availableRooms === 1 ? "room" : "rooms"}.
                  </p>
                </li>
              ))}
            </ul>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={loading}
                onClick={() => {
                  setRoomConfirmation(null);
                  setRoomConfirmationMode(null);
                }}
              >
                Don&apos;t group
              </Button>
              <Button
                type="button"
                disabled={loading}
                onClick={() =>
                  runMatching(roomConfirmationMode ?? "regroup_all", true)
                }
              >
                Override room capacity
              </Button>
            </div>
          </>
        )}
      </ManagementDialog>

      <ManagementDialog
        open={pendingDeleteGroup !== null}
        title="Delete group?"
        description="This will permanently delete the group and remove all of its member assignments."
        onClose={closeDeleteDialog}
      >
        {pendingDeleteGroup && (
          <>
            <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
              <p className="font-medium">Meeting</p>
              <p className="text-muted-foreground mt-1">
                {formatMeeting(pendingDeleteGroup)} •{" "}
                {formatPreference(pendingDeleteGroup.preference)}
              </p>
              <p className="text-muted-foreground mt-1">
                {pendingDeleteGroup.member_of.length}{" "}
                {pendingDeleteGroup.member_of.length === 1 ? "member" : "members"}
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={deletingGroupId === pendingDeleteGroup.id}
                onClick={closeDeleteDialog}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deletingGroupId === pendingDeleteGroup.id}
                onClick={async () => {
                  await handleDeleteGroup(pendingDeleteGroup.id);
                  setPendingDeleteGroup((current) =>
                    current?.id === pendingDeleteGroup.id ? null : current,
                  );
                }}
              >
                {deletingGroupId === pendingDeleteGroup.id
                  ? "Deleting..."
                  : "Delete group"}
              </Button>
            </div>
          </>
        )}
      </ManagementDialog>

      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl font-semibold leading-none">Groups</h1>
            <p className="text-muted-foreground text-sm">
              {groups.length} {groups.length === 1 ? "group" : "groups"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" disabled={busy} onClick={openCreateGroupDialog}>
            <Plus className="h-4 w-4" />
            Create group
          </Button>
          {hasGroups && confirmRegen ? (
            <>
              <p className="text-muted-foreground text-xs">
                This will delete current groups and regroup every student.
              </p>
              <Button
                onClick={() => runMatching("regroup_all")}
                disabled={busy}
                size="sm"
              >
                <RefreshCcw className={cn(loading && "animate-spin")} />
                {loading ? "Running..." : "Confirm"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmRegen(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              {hasGroups && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => runMatching("group_ungrouped")}
                >
                  <Users
                    className={cn(
                      loadingMode === "group_ungrouped" && "animate-pulse",
                    )}
                  />
                  {loadingMode === "group_ungrouped"
                    ? "Grouping..."
                    : "Group ungrouped students"}
                </Button>
              )}
              <Button
                type="button"
                variant={hasGroups ? "outline" : "default"}
                disabled={busy}
                onClick={
                  hasGroups
                    ? () => setConfirmRegen(true)
                    : () => runMatching("regroup_all")
                }
              >
                <RefreshCcw
                  className={cn(
                    loadingMode === "regroup_all" && "animate-spin",
                  )}
                />
                {loadingMode === "regroup_all"
                  ? "Running..."
                  : hasGroups
                    ? "Regenerate groups"
                    : "Generate groups"}
              </Button>
            </>
          )}
        </div>
      </div>

      {lastResult && showResult && (
        <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200 animate-in fade-in slide-in-from-top-1 duration-200">
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p className="flex-1">
            Created {lastResult.groupsCreated}{" "}
            {lastResult.groupsCreated === 1 ? "group" : "groups"}.{" "}
            {lastResult.flaggedCount === 0
              ? "All students were placed."
              : `${lastResult.flaggedCount} student${lastResult.flaggedCount === 1 ? "" : "s"} could not be placed.`}{" "}
            {lastResult.roomlessCount > 0
              ? `${lastResult.roomlessCount} in-person group${lastResult.roomlessCount === 1 ? "" : "s"} still need a room.`
              : lastResult.overbookedCount > 0
                ? `${lastResult.overbookedCount} group${lastResult.overbookedCount === 1 ? "" : "s"} were created with room-capacity overrides.`
                : ""}
          </p>
          <button
            type="button"
            className="shrink-0 rounded-sm p-0.5 opacity-70 hover:opacity-100 transition-opacity"
            onClick={() => {
              setShowResult(false);
              clearResultTimer();
            }}
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Dismiss</span>
          </button>
        </div>
      )}

      {lastResult && lastResult.roomOverflowCount > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-4 dark:border-amber-800 dark:bg-amber-950/30 animate-in fade-in slide-in-from-top-1 duration-200">
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="flex-1 space-y-1">
              <h2 className="text-sm font-medium text-amber-900 dark:text-amber-200">
                Room capacity was exceeded for {lastResult.roomOverflowCount}{" "}
                {lastResult.roomOverflowCount === 1 ? "time slot" : "time slots"}
              </h2>
              <p className="text-sm text-amber-800 dark:text-amber-300">
                Review the affected meeting times below and update rooms if you
                want to remove overrides or unassigned groups.
              </p>
            </div>
          </div>
          <ul className="mt-3 ml-7 space-y-1.5 text-sm">
            {lastResult.roomOverflow.map((overflow) => (
              <li
                key={`${overflow.dayOfWeek}:${overflow.meetStartTime}`}
                className="text-amber-950 dark:text-amber-100"
              >
                <span className="font-medium">
                  {DAY_NAMES[overflow.dayOfWeek]} {formatTime(overflow.meetStartTime)}
                </span>{" "}
                had {overflow.requestedGroups} in-person{" "}
                {overflow.requestedGroups === 1 ? "group" : "groups"} with only{" "}
                {overflow.totalCapacity} available room{" "}
                {overflow.totalCapacity === 1 ? "slot" : "slots"}.
              </li>
            ))}
          </ul>
        </div>
      )}

      {lastResult && showFlagged && lastResult.flaggedCount > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-4 dark:border-amber-800 dark:bg-amber-950/30 animate-in fade-in slide-in-from-top-1 duration-200">
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="flex-1 space-y-1">
              <h2 className="text-sm font-medium text-amber-900 dark:text-amber-200">
                {lastResult.flaggedCount} unplaced{" "}
                {lastResult.flaggedCount === 1 ? "student" : "students"}
              </h2>
              <p className="text-sm text-amber-800 dark:text-amber-300">
                Could not be matched into a valid 1-hour group.
              </p>
            </div>
            <button
              type="button"
              className="shrink-0 rounded-sm p-0.5 text-amber-700 opacity-70 hover:opacity-100 transition-opacity dark:text-amber-300"
              onClick={() => setShowFlagged(false)}
            >
              <X className="h-4 w-4" />
              <span className="sr-only">Dismiss</span>
            </button>
          </div>
          <ul className="mt-3 ml-7 space-y-1.5 text-sm">
            {lastResult.flagged.map((student) => (
              <li
                key={student.user_id}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-amber-950 dark:text-amber-100"
              >
                <span className="font-medium">
                  {student.full_name || "Unknown"}
                </span>
                <span className="font-mono text-xs text-amber-800 dark:text-amber-400">
                  {student.user_id.slice(0, 8)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!hasGroups ? (
        <Card className="rounded-none">
          <CardHeader>
            <CardTitle>No groups yet</CardTitle>
            <CardDescription>
              Run the matching algorithm to assign students into groups based on
              availability and preference.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-3">
            <Button
              onClick={() => runMatching("regroup_all")}
              disabled={busy}
            >
              <Users />
              {loading ? "Generating..." : "Generate groups"}
            </Button>
            {loading && (
              <p className="text-muted-foreground text-xs">
                Fetching student availability and building groups...
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="border">
          <Table>
            <colgroup>
              <col className="w-10" />
              <col className="w-[20rem]" />
              <col className="w-[22rem]" />
              <col className="w-[14rem]" />
              <col className="w-[10rem]" />
              <col className="w-[8rem]" />
              <col className="w-[10rem]" />
              <col className="w-[8rem]" />
            </colgroup>
            <TableHeader>
              <TableRow className="bg-muted/100">
                <TableHead className="w-10 px-4" aria-label="Expand" />
                <TableHead className="px-4">Group name</TableHead>
                <TableHead className="px-4">Meeting</TableHead>
                <TableHead className="px-4">Room</TableHead>
                <TableHead className="px-4">Preference</TableHead>
                <TableHead className="px-4">Members</TableHead>
                <TableHead className="px-4">Created</TableHead>
                <TableHead className="px-4 text-right">
                  {groups.length > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="-mr-2"
                      onClick={() => {
                        const allExpanded =
                          expandedGroupIds.size === groups.length;
                        if (allExpanded) {
                          setExpandedGroupIds(new Set());
                        } else {
                          setExpandedGroupIds(
                            new Set(groups.map((group) => group.id)),
                          );
                        }
                      }}
                    >
                      {expandedGroupIds.size === groups.length ? (
                        <>
                          <ChevronsUpDown className="mr-1.5 h-4 w-4" />
                          Collapse all
                        </>
                      ) : (
                        <>
                          <ChevronsDownUp className="mr-1.5 h-4 w-4" />
                          Expand all
                        </>
                      )}
                    </Button>
                  ) : (
                    <span className="sr-only">Actions</span>
                  )}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => {
                const isExpanded = expandedGroupIds.has(group.id);
                const memberCount = group.member_of?.length ?? 0;

                return (
                  <Fragment key={group.id}>
                    <TableRow key={group.id} className="[&>td]:align-middle">
                      <TableCell className="px-4">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() =>
                            setExpandedGroupIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(group.id)) next.delete(group.id);
                              else next.add(group.id);
                              return next;
                            })
                          }
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded ? "Collapse members" : "Expand members"
                          }
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="px-4">
                        <div className="whitespace-normal">
                          <div className="font-medium">
                            {group.group_name ?? "Untitled group"}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-4">
                        <div className="space-y-0.5 whitespace-normal">
                          <div className="font-medium">
                            {formatMeeting(group)}
                          </div>
                          {group.room_overbooked && (
                            <div className="text-amber-700 text-xs font-medium">
                              Capacity override used
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-4">
                        <div className="space-y-0.5 whitespace-normal">
                          <div
                            className={cn(
                              "text-sm",
                              group.preference === "in_person" &&
                                !getRoom(group)?.building &&
                                "text-amber-700",
                              group.preference !== "in_person" &&
                                "text-muted-foreground",
                            )}
                          >
                            {formatRoomLabel(group)}
                          </div>
                          {group.preference === "in_person" &&
                            !getRoom(group)?.building && (
                              <div className="text-muted-foreground text-xs">
                                Assign or configure more room capacity.
                              </div>
                            )}
                        </div>
                      </TableCell>
                      <TableCell className="px-4 text-muted-foreground capitalize">
                        {formatPreference(group.preference)}
                      </TableCell>
                      <TableCell className="px-4">
                        <span className="inline-flex rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          {memberCount}{" "}
                          {memberCount === 1 ? "member" : "members"}
                        </span>
                      </TableCell>
                      <TableCell className="px-4 text-muted-foreground">
                        {formatCreatedAt(group.created_at)}
                      </TableCell>
                      <TableCell className="px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
                            {group.id.slice(0, 8)}
                          </span>
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                disabled={busy}
                              >
                                <MoreHorizontal className="h-4 w-4" />
                                <span className="sr-only">
                                  Open row actions
                                </span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                              <DropdownMenuItem 
                                style={{ cursor: "pointer" }}
                                onClick={() => openEditGroupDialog(group)}
                              >
                                <Pencil className="size-4" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                style={{ cursor: "pointer" }}
                                variant="destructive"
                                disabled={deletingGroupId === group.id}
                                onClick={() => openDeleteDialog(group)}
                              >
                                <Trash2 className="size-4" />
                                {deletingGroupId === group.id
                                  ? "Deleting..."
                                  : "Delete"}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                    {isExpanded && (
                      <TableRow
                        key={`${group.id}-detail`}
                        className="bg-muted/5 hover:bg-muted/5"
                      >
                        <TableCell
                          colSpan={8}
                          className="bg-muted/100 px-4 py-0"
                        >
                          <div className="ml-10 px-4 py-3">
                            {memberCount === 0 ? (
                              <p className="text-muted-foreground text-sm">
                                No members assigned to this group.
                              </p>
                            ) : (
                              <ul className="space-y-1.5 text-sm">
                                {group.member_of.map((member) =>
                                  (() => {
                                    const profile = getMemberProfile(member);

                                    return (
                                      <li
                                        key={member.user_id}
                                        className="flex flex-wrap items-center justify-between gap-2"
                                      >
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                          <span className="font-medium">
                                            {profile?.full_name ?? "Unknown"}
                                          </span>
                                          <span className="text-muted-foreground">
                                            {profile?.email ?? "No email"}
                                          </span>
                                        </div>
                                        <Button
                                          type="button"
                                          size="xs"
                                          variant="ghost"
                                          disabled={
                                            busy ||
                                            removingMemberKey ===
                                              `${group.id}:${member.user_id}`
                                          }
                                          onClick={() =>
                                            handleRemoveMember(group.id, member)
                                          }
                                        >
                                          {removingMemberKey ===
                                          `${group.id}:${member.user_id}`
                                            ? "Removing..."
                                            : "Remove"}
                                        </Button>
                                      </li>
                                    );
                                  })(),
                                )}
                              </ul>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {availabilityStudent && (
        <StudentAvailabilityDialog
          open={!!availabilityStudent}
          onOpenChange={(open) => {
            if (!open) setAvailabilityStudent(null);
          }}
          studentName={availabilityStudent.full_name ?? availabilityStudent.email ?? "Student"}
          timeSlots={timeSlots}
          savedSlotIds={availabilityStudent.savedSlotIds}
        />
      )}

      <section className="space-y-4 pt-4">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold leading-none">Ungrouped Students</h2>
          <p className="text-muted-foreground text-sm">
            {ungroupedStudents.length}{" "}
            {ungroupedStudents.length === 1 ? "student" : "students"}
          </p>
        </div>

        <div className="border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/100">
                <TableHead className="px-4">Full Name</TableHead>
                <TableHead className="px-4">Email</TableHead>
                <TableHead className="px-4">Phone Number</TableHead>
                <TableHead className="px-4">Study Mode</TableHead>
                <TableHead className="px-4">Meeting Preference</TableHead>
                <TableHead className="w-14 px-4 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ungroupedStudents.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="px-4 py-12 text-center text-muted-foreground"
                  >
                    No ungrouped students.
                  </TableCell>
                </TableRow>
              ) : (
                ungroupedStudents.map((student) => (
                  <TableRow
                    key={student.user_id}
                    className="[&>td]:align-middle"
                  >
                    <TableCell className="px-4 align-middle">
                      <div className="flex min-h-9 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted text-xs font-medium text-muted-foreground">
                          {student.profile_picture_url ? (
                            <>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={student.profile_picture_url}
                                alt={student.full_name ?? "Student profile"}
                                className="h-full w-full object-cover"
                              />
                            </>
                          ) : (
                            <span>{getInitials(student.full_name)}</span>
                          )}
                        </div>
                        <span
                          className={
                            student.full_name
                              ? "font-medium"
                              : "text-muted-foreground"
                          }
                        >
                          {student.full_name ?? "No name provided"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {student.email ?? "No email"}
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {student.phone ?? "No phone number"}
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {formatStudyMode(student.study_mode)}
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {formatMeetingPreference(student.preference)}
                    </TableCell>
                    <TableCell className="px-4 text-right">
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            disabled={busy}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                            <span className="sr-only">Open row actions</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                          <DropdownMenuItem
                            style={{ cursor: "pointer" }}
                            onSelect={() => setAvailabilityStudent(student)}
                          >
                            View Availability
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            style={{ cursor: "pointer" }}
                            disabled={groups.length === 0}
                            onClick={() => openAssignDialog(student)}
                          >
                            Assign to group
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-4 pt-4">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold leading-none">Independent Study</h2>
          <p className="text-muted-foreground text-sm">
            {independentStudents.length}{" "}
            {independentStudents.length === 1 ? "student" : "students"}
          </p>
        </div>

        <div className="border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/100">
                <TableHead className="px-4">Full Name</TableHead>
                <TableHead className="px-4">Email</TableHead>
                <TableHead className="px-4">Phone Number</TableHead>
                <TableHead className="px-4">Study Mode</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {independentStudents.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="px-4 py-12 text-center text-muted-foreground"
                  >
                    No independent-study students.
                  </TableCell>
                </TableRow>
              ) : (
                independentStudents.map((student) => (
                  <TableRow
                    key={student.user_id}
                    className="[&>td]:align-middle"
                  >
                    <TableCell className="px-4 align-middle">
                      <div className="flex min-h-9 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted text-xs font-medium text-muted-foreground">
                          {student.profile_picture_url ? (
                            <>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={student.profile_picture_url}
                                alt={student.full_name ?? "Student profile"}
                                className="h-full w-full object-cover"
                              />
                            </>
                          ) : (
                            <span>{getInitials(student.full_name)}</span>
                          )}
                        </div>
                        <span
                          className={
                            student.full_name
                              ? "font-medium"
                              : "text-muted-foreground"
                          }
                        >
                          {student.full_name ?? "No name provided"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {student.email ?? "No email"}
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {student.phone ?? "No phone number"}
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      {formatStudyMode(student.study_mode)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}

function ManagementDialog({
  open,
  title,
  description,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onInteractOutside={(event) => event.preventDefault()}
        className="flex max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <DialogHeader className="flex-row items-start justify-between gap-4 border-b px-5 py-4">
          <div className="space-y-1">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onClose}>
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </Button>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto px-5 py-4">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

function CompatibilityWarningsCallout({
  warnings,
}: {
  warnings: CompatibilityWarning[];
}) {
  if (warnings.length === 0) {
    return null;
  }

  return (
    <div className="rounded-md border border-amber-300 bg-amber-50/80 px-4 py-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
      <div className="flex items-start gap-3">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <div className="space-y-2">
          <p className="font-medium text-amber-950 dark:text-amber-100">
            Review these warnings before confirming
          </p>
          <ul className="space-y-2 text-amber-900 dark:text-amber-200">
            {warnings.map((warning) => (
              <li key={warning.userId} className="rounded-md border border-amber-200/80 px-3 py-2 dark:border-amber-800/80">
                <p className="font-medium">{warning.studentName}</p>
                <ul className="mt-1 list-disc pl-5">
                  {warning.messages.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
