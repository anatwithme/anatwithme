/*
  test-agenda-copy-renumber.ts
  Run with: npm run test:agenda-copy

  Copying week 1 must leave every row on the week below. PostgreSQL applies
  only one modification when a statement updates the same row twice, which
  left the later agendas negative. This runs that rule against the function
  in both SQL files.

  Row              Expected week
  Copy of week 1   2
  Original week 2  3
  Original week 3  4
  Resource         -10001
*/

import { readFileSync } from "node:fs";

type AgendaRow = {
  id: number;
  label: string;
  week: number;
  unit: number | null;
};

const SOURCE_ID = 1;
const SOURCE_UNIT = 4;

const fixture: AgendaRow[] = [
  { id: 1, label: "Original week 1", week: 1, unit: SOURCE_UNIT },
  { id: 2, label: "Original week 2", week: 2, unit: 1 },
  { id: 3, label: "Original week 3", week: 3, unit: 2 },
  { id: 4, label: "Resource", week: -10001, unit: null },
];

const singleStatementRenumber = `
  with shifted as (
    update public.agenda
    set week = -week
    where week > source_week
    returning id
  )
  update public.agenda as agenda
  set week = -agenda.week + 1
  from shifted
  where agenda.id = shifted.id;

  insert into public.agenda (title, week, "unitValue")
  select title || ' Copy', source_week + 1, "unitValue"
  from public.agenda
  where id = source_agenda_id;
`;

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

function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, "");
}

function semicolonSeparates(sql: string, after: number, before: number): boolean {
  let depth = 0;
  let inString = false;
  for (let index = 0; index < before; index++) {
    const char = sql[index];
    if (inString) {
      if (char === "'" && sql[index + 1] === "'") {
        index++;
        continue;
      }
      if (char === "'") inString = false;
      continue;
    }
    if (char === "'") {
      inString = true;
      continue;
    }
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (char === ";" && depth === 0 && index > after) return true;
  }
  return false;
}

function copyAgenda(sql: string, sourceId: number, rows: AgendaRow[]): AgendaRow[] {
  const body = stripComments(sql);
  const negate = /set\s+week\s*=\s*-week(?!\s*\+)/i.exec(body);
  const restore = /set\s+week\s*=\s*-(?:agenda\.)?week\s*\+\s*1/i.exec(body);
  assert(negate?.index !== undefined, "the negate update was not found");
  assert(restore?.index !== undefined, "the restore update was not found");
  assert(restore.index > negate.index, "the restore update must follow the negate update");

  const between = body.slice(negate.index + negate[0].length, restore.index);
  assert(
    /week\s*>\s*source_week/i.test(between),
    "the negate update must select only weeks after the copied week",
  );
  const separateStatements = semicolonSeparates(
    body,
    negate.index + negate[0].length,
    restore.index,
  );

  const source = rows.find((row) => row.id === sourceId);
  assert(source, "the copied agenda is missing");
  const next = rows.map((row) => ({ ...row }));
  const shiftedIds: number[] = [];
  for (const row of next) {
    if (row.week > source.week) {
      shiftedIds.push(row.id);
      row.week = -row.week;
    }
  }

  // One statement can keep only one of the two assignments. The tested
  // database kept the negation, so later weeks stayed negative.
  if (separateStatements) {
    const restoreStatement = body.slice(restore.index).split(";")[0] ?? "";
    assert(
      /shifted_ids|shifted\.id/i.test(restoreStatement),
      "the restore update must change only the rows negated by the first statement",
    );
    for (const row of next) {
      if (shiftedIds.includes(row.id)) row.week = -row.week + 1;
    }
  }

  const insertAt = body.search(/insert\s+into\s+public\.agenda/i);
  assert(insertAt >= 0, "the copy insert was not found");
  const insert = body.slice(insertAt).split(";")[0] ?? "";
  assert(/source_week\s*\+\s*1/i.test(insert), "the copy must use the next week");
  next.push({
    id: Math.max(...next.map((row) => row.id)) + 1,
    label: "Copy of week 1",
    week: source.week + 1,
    unit: insert.includes('"unitValue"') ? source.unit : null,
  });

  const weeks = next.map((row) => row.week);
  assert(new Set(weeks).size === weeks.length, `weeks are not unique: ${weeks.join(", ")}`);
  return next;
}

function weekOf(rows: AgendaRow[], label: string): number {
  const row = rows.find((item) => item.label === label);
  assert(row, `missing ${label}`);
  return row.week;
}

function expectCopiedWeeks(rows: AgendaRow[]): void {
  assert(weekOf(rows, "Copy of week 1") === 2, `copy week ${weekOf(rows, "Copy of week 1")}`);
  assert(weekOf(rows, "Original week 2") === 3, `week 2 became ${weekOf(rows, "Original week 2")}`);
  assert(weekOf(rows, "Original week 3") === 4, `week 3 became ${weekOf(rows, "Original week 3")}`);
  assert(weekOf(rows, "Resource") === -10001, `resource week ${weekOf(rows, "Resource")}`);
  assert(weekOf(rows, "Original week 1") === 1, `source week ${weekOf(rows, "Original week 1")}`);
  const copy = rows.find((row) => row.label === "Copy of week 1");
  assert(copy?.unit === SOURCE_UNIT, "the copy did not keep the source unit");
}

test("a single statement leaves the later agendas negative", () => {
  const rows = copyAgenda(singleStatementRenumber, SOURCE_ID, fixture);
  assert(weekOf(rows, "Original week 2") === -2, `week 2 became ${weekOf(rows, "Original week 2")}`);
  assert(weekOf(rows, "Original week 3") === -3, `week 3 became ${weekOf(rows, "Original week 3")}`);
  assert(weekOf(rows, "Resource") === -10001, "the resource week changed");
  assert(weekOf(rows, "Copy of week 1") === 2, "the copy did not take week 2");
});

for (const file of ["migrations/4_fix_agenda_copy.sql", "supabase-schema.sql"]) {
  test(`${file} gives every row its expected week`, () => {
    const sql = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
    expectCopiedWeeks(copyAgenda(sql, SOURCE_ID, fixture));
  });
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
