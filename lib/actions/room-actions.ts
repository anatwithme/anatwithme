"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { RoomScheduleDay } from "@/lib/room-schedule";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

type RoomActionResult =
  | { error: string }
  | {
      success: true;
    };

type RoomInput = {
  building: string;
  roomNumber: string;
  groupCapacity: number;
} & (
  | { days: number[]; schedule?: never }
  | { schedule: RoomScheduleDay[]; days?: never }
);

async function requireAdmin(supabase: SupabaseClient) {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Not logged in" } as const;
  }

  const { data: isAdmin, error: profileError } = await supabase.rpc("is_admin");

  if (profileError) {
    console.error("Error loading caller profile:", profileError);
    return { error: "Failed to verify admin access" } as const;
  }

  if (!isAdmin) {
    return { error: "Admin only" } as const;
  }

  return { userId: user.id } as const;
}

async function saveRoom(roomId: number | null, input: RoomInput): Promise<RoomActionResult> {
  const supabase = await createClient();
  const adminCheck = await requireAdmin(supabase);
  if ("error" in adminCheck) {
    return { error: adminCheck.error ?? "Admin only" };
  }

  if (!input.building.trim()) return { error: "Building is required." };
  if (!input.roomNumber.trim()) return { error: "Room number is required." };
  if (!Number.isInteger(input.groupCapacity) || input.groupCapacity <= 0) {
    return { error: "Group capacity must be a positive whole number." };
  }

  // The existing weekday-only editor omits hours, preserving retained days' windows.
  if (!Array.isArray(input.schedule) && !Array.isArray(input.days)) {
    return { error: "Enter a weekly room schedule." };
  }
  const schedule = input.schedule ?? [...new Set(input.days)].map((day) => ({ day }));
  const { error } = await supabase.rpc("save_room_schedule", {
    p_room_id: roomId,
    p_building: input.building,
    p_room_number: input.roomNumber,
    p_capacity: input.groupCapacity,
    p_schedule: schedule,
  });

  if (error) {
    if (error.code === "23514" && error.message.includes("room_day_hours_check")) {
      return { error: "Enter complete, non-overlapping periods with an end after the start on each day." };
    }
    if (error.code === "22023") return { error: error.message };
    console.error("Failed to save room:", error);
    return { error: "Failed to save room." };
  }

  revalidatePath("/admin/rooms");
  revalidatePath("/admin/groups");
  return { success: true };
}

export async function createRoom(input: RoomInput) {
  return saveRoom(null, input);
}

export async function updateRoom(roomId: number, input: RoomInput) {
  return saveRoom(roomId, input);
}

export async function deleteRoom(roomId: number): Promise<RoomActionResult> {
  const supabase = await createClient();

  const adminCheck = await requireAdmin(supabase);
  if ("error" in adminCheck) {
    return { error: adminCheck.error ?? "Admin only" };
  }

  const { error } = await supabase.from("room").delete().eq("id", roomId);
  if (error) {
    console.error("Failed to delete room:", error);
    return {
      error:
        "Failed to delete room. If the room is linked to groups, update the foreign key action first.",
    };
  }

  revalidatePath("/admin/rooms");
  revalidatePath("/admin/groups");
  return { success: true };
}
