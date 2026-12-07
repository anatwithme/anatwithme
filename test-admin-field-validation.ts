/*
  test-admin-field-validation.ts
  Run with: npm run test:admin-fields

  Regression coverage for the admin field errors found on pull request #218:
    - fractional agenda week and unit values are rejected, not truncated
    - a malformed task link is rejected and a blank link is allowed
    - room capacity 0 is a persistent field error
    - a blank room end time focuses the end field
*/

import {
  agendaFieldErrors,
  roomCapacityError,
  taskLinkError,
} from "./lib/admin-field-validation.ts";
import { firstInvalidPeriodFieldId } from "./lib/room-schedule.ts";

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

const validAgenda = {
  week: "2",
  title: "Week 2",
  start: "2026-01-05",
  end: "2026-01-11",
  unit: "1",
};

test("rejects fractional agenda week and unit without truncating them", () => {
  const errors = agendaFieldErrors({ ...validAgenda, week: "2.5", unit: "1.5" });
  assert(errors.week === "Week must be a positive integer.", errors.week ?? "missing week error");
  assert(
    errors.unit === "Unit value must be an integer between 1 and 5.",
    errors.unit ?? "missing unit error",
  );
  assert(errors.week !== undefined && errors.unit !== undefined, "save must be blocked");
  assert(Number.parseInt("2.5", 10) === 2, "documents the truncation these errors prevent");
});

test("accepts whole agenda week and unit values", () => {
  const errors = agendaFieldErrors(validAgenda);
  assert(errors.week === undefined && errors.unit === undefined, "valid integers should pass");
});

test("rejects a malformed task link and allows a blank or http link", () => {
  assert(taskLinkError("not-a-url") !== undefined, "not-a-url should be rejected");
  assert(taskLinkError("") === undefined, "a blank link is optional");
  assert(taskLinkError("   ") === undefined, "whitespace is an empty link");
  assert(taskLinkError("https://example.com/slides") === undefined, "https link should pass");
});

test("rejects room capacity 0 and fractional capacity", () => {
  assert(
    roomCapacityError("0") === "Group capacity must be a positive whole number.",
    "0 should be a field error",
  );
  assert(roomCapacityError("1.5") !== undefined, "1.5 should not be saved as 1");
  assert(roomCapacityError("4") === undefined, "4 should pass");
});

test("focuses a blank room end time instead of the start time", () => {
  const fieldId = firstInvalidPeriodFieldId({
    key: "new-0",
    days: [0, 1, 2, 3, 4],
    start: "09:00",
    end: "",
    anyTime: false,
  });
  assert(fieldId === "period-new-0-end", `focused ${fieldId}`);
});

test("focuses a blank room start time before the end time", () => {
  const fieldId = firstInvalidPeriodFieldId({
    key: "new-0",
    days: [0],
    start: "",
    end: "",
    anyTime: false,
  });
  assert(fieldId === "period-new-0-start", `focused ${fieldId}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
