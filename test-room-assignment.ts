/*
  test-room-assignment.ts
  Run with: npm run test:rooms

  Focused regression coverage for room assignment rules:
    - room day filtering
    - group capacity per slot
    - existing room usage reducing capacity
    - overflow detection
    - override assignment
*/

import {
  assignRoomsToGroups,
  roomCoversMeeting,
  type ExistingRoomUsage,
  type RoomAssignmentCandidate,
  type RoomInventory,
} from "./lib/room-assignment.ts";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (error: unknown) {
    console.log(`  ✗ ${name}`);
    console.log(`    ${error instanceof Error ? error.message : String(error)}`);
    failed++;
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

const rooms: RoomInventory[] = [
  {
    id: 1,
    building: "Scott",
    roomNumber: "101",
    groupCapacity: 2,
    availableDays: [0, 1, 2, 3, 4],
  },
  {
    id: 2,
    building: "Scott",
    roomNumber: "102",
    groupCapacity: 1,
    availableDays: [0, 2, 4],
  },
];

function makeGroup(
  dayOfWeek: number,
  meetStartTime: string,
  preference: "in_person" | "online" = "in_person",
  meetEndTime?: string,
): RoomAssignmentCandidate {
  return {
    dayOfWeek,
    meetStartTime,
    meetEndTime,
    preference,
  };
}

console.log("\n========================================");
console.log("  Room Assignment Tests");
console.log("========================================\n");

test("assigns groups into rooms up to capacity", () => {
  const result = assignRoomsToGroups(
    [makeGroup(0, "09:00:00"), makeGroup(0, "09:00:00"), makeGroup(0, "09:00:00")],
    rooms,
  );

  assert(result.overflow.length === 0, "Expected no overflow");
  assert(
    result.assignments.filter((assignment) => assignment.roomId !== null).length === 3,
    "Expected all groups to receive rooms",
  );
});

test("respects room-day availability", () => {
  const result = assignRoomsToGroups(
    [makeGroup(1, "09:00:00"), makeGroup(1, "09:00:00"), makeGroup(1, "09:00:00")],
    rooms,
  );

  assert(result.overflow.length === 1, "Expected overflow on Tuesday");
  assert(
    result.assignments.filter((assignment) => assignment.roomId === 1).length === 2,
    "Expected only the Tuesday-available room to be used",
  );
  assert(
    result.assignments.some((assignment) => assignment.roomId === null),
    "Expected one unassigned group when capacity runs out",
  );
});

test("subtracts existing room usage from available capacity", () => {
  const existingUsage: ExistingRoomUsage[] = [
    {
      roomId: 1,
      dayOfWeek: 0,
      meetStartTime: "09:00:00",
      groupCount: 1,
    },
  ];

  const result = assignRoomsToGroups(
    [makeGroup(0, "09:00:00"), makeGroup(0, "09:00:00"), makeGroup(0, "09:00:00")],
    rooms,
    existingUsage,
  );

  assert(result.overflow.length === 1, "Expected overflow after existing usage");
  assert(
    result.assignments.filter((assignment) => assignment.roomId !== null).length === 2,
    "Expected only remaining capacity to be assigned",
  );
});

test("ignores online groups for room assignment", () => {
  const result = assignRoomsToGroups(
    [makeGroup(0, "09:00:00", "online"), makeGroup(0, "09:00:00", "online")],
    rooms,
  );

  assert(result.overflow.length === 0, "Expected no overflow for online groups");
  assert(
    result.assignments.every((assignment) => assignment.roomId === null),
    "Expected online groups to skip room assignment",
  );
});

test("override assigns overflow groups to existing rooms and marks them overbooked", () => {
  const result = assignRoomsToGroups(
    [
      makeGroup(0, "09:00:00"),
      makeGroup(0, "09:00:00"),
      makeGroup(0, "09:00:00"),
      makeGroup(0, "09:00:00"),
    ],
    rooms,
    [],
    true,
  );

  assert(result.overflow.length === 1, "Expected overflow details to be preserved");
  assert(
    result.assignments.filter((assignment) => assignment.overbooked).length === 1,
    "Expected one overbooked room assignment",
  );
});

test("assigns a meeting that ends exactly when the room closes", () => {
  const result = assignRoomsToGroups(
    [makeGroup(0, "16:00:00", "in_person", "17:00:00")],
    [
      {
        id: 3,
        building: "Scott",
        roomNumber: "201",
        groupCapacity: 1,
        availableDays: [0],
        schedule: [{ day: 0, hours: [{ start: "09:00", end: "17:00" }] }],
      },
    ],
  );

  assert(result.assignments[0]?.roomId === 3, "Expected the room that closes at 5 PM");
  assert(result.overflow.length === 0, "Expected no overflow");
});

test("skips a room when the meeting runs past closing", () => {
  const result = assignRoomsToGroups(
    [makeGroup(0, "16:00:00", "in_person", "18:00:00")],
    [
      {
        id: 3,
        building: "Scott",
        roomNumber: "201",
        groupCapacity: 2,
        availableDays: [0],
        schedule: [{ day: 0, hours: [{ start: "09:00", end: "17:00" }] }],
      },
      {
        id: 4,
        building: "Scott",
        roomNumber: "202",
        groupCapacity: 1,
        availableDays: [0],
        schedule: [{ day: 0, hours: [{ start: "08:00", end: "20:00" }] }],
      },
    ],
  );

  assert(result.assignments[0]?.roomId === 4, "Expected the later-closing room");
});

for (const [label, secondStart, expected] of [
  ["accepts consecutive periods", "09:30", true],
  ["rejects a one-minute gap", "09:31", false],
] as const) {
  test(`${label} in manual and automatic room selection`, () => {
    const room: RoomInventory = {
      ...rooms[0],
      schedule: [{ day: 0, hours: [
        { start: secondStart, end: "10:00" },
        { start: "09:00", end: "09:30" },
      ] }],
    };
    const group = makeGroup(0, "09:00:00", "in_person", "10:00:00");
    assert(
      roomCoversMeeting(room, 0, "09:00:00", "10:00:00") === expected,
      "Unexpected manual room eligibility",
    );
    const plan = assignRoomsToGroups([group], [room]);
    assert(
      plan.assignments[0]?.roomId === (expected ? room.id : null),
      "Unexpected automatic room assignment",
    );
  });
}

test("treats a weekday with no listed hours as open all day", () => {
  const result = assignRoomsToGroups(
    [makeGroup(0, "19:00:00", "in_person", "20:00:00")],
    [
      {
        id: 5,
        building: "Scott",
        roomNumber: "301",
        groupCapacity: 1,
        availableDays: [0],
        schedule: [{ day: 0, hours: null }],
      },
    ],
  );

  assert(result.assignments[0]?.roomId === 5, "Expected the all-day room");
});

console.log("\n========================================");
console.log(`  Results: ${passed} passed, ${failed} failed`);
if (failed === 0) {
  console.log("  All tests passed!");
} else {
  console.log(`  ${failed} test(s) need attention.`);
  process.exitCode = 1;
}
console.log("========================================\n");
