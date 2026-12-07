/*
  test-availability-preference.ts
  Run with: npm run test:availability-preference

  Coverage for availability vs. meeting preference validation:
    - online -> in-person / no preference with weekend or late availability
    - fully valid availability is untouched
    - in-person / no preference -> online never flags anything
    - save is blocked until invalid slots are corrected
*/

import {
  invalidSlotIndicesForPreference,
  type MeetingPreference,
} from "./lib/scheduling-window.ts";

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
  if (!condition) throw new Error(message);
}

// slot_index = day * 16 + (hour - 7)
const slot = (day: number, hour: number) => day * 16 + (hour - 7);
const canSave = (slots: number[], pref: MeetingPreference) =>
  invalidSlotIndicesForPreference(slots, pref).length === 0;

console.log("availability vs meeting preference");

test("online -> in-person flags weekend slots only", () => {
  const slots = [slot(0, 9), slot(5, 10), slot(6, 12)];
  const invalid = invalidSlotIndicesForPreference(slots, "in_person");
  assert(invalid.length === 2 && invalid.includes(slot(5, 10)) && invalid.includes(slot(6, 12)), `got ${invalid}`);
});

test("online -> no preference flags slots after 7 PM", () => {
  const invalid = invalidSlotIndicesForPreference([slot(1, 19), slot(1, 20), slot(2, 22)], "no_preference");
  assert(invalid.length === 2 && !invalid.includes(slot(1, 19)), `got ${invalid}`);
});

test("online -> in-person with fully valid availability flags nothing", () => {
  assert(canSave([slot(0, 7), slot(4, 19), slot(2, 12)], "in_person"), "expected valid");
});

test("in-person -> online never flags", () => {
  assert(canSave([slot(0, 7), slot(4, 19)], "online"), "expected valid");
});

test("in-person -> no preference never flags", () => {
  assert(canSave([slot(0, 7), slot(4, 19)], "no_preference"), "expected valid");
});

test("online accepts weekend and up to 10 PM", () => {
  assert(canSave([slot(6, 22), slot(5, 7)], "online"), "expected valid");
});

test("save blocked with invalid availability", () => {
  assert(!canSave([slot(6, 10)], "in_person"), "expected blocked");
});

test("save allowed after correcting invalid availability", () => {
  let slots = [slot(6, 10), slot(1, 10)];
  assert(!canSave(slots, "in_person"), "expected blocked");
  slots = slots.filter((s) => s !== slot(6, 10));
  assert(canSave(slots, "in_person"), "expected allowed");
  assert(slots.includes(slot(1, 10)), "valid slot preserved");
});

test("saved conflicting availability is detected on load", () => {
  assert(invalidSlotIndicesForPreference([slot(5, 9)], "in_person").length === 1, "expected flagged");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
