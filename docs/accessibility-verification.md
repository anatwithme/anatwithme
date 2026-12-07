# Accessibility verification

Date: 2026-12-06  
Parent: #107  
This record: #112

WCAG 2.2 AA was the practical checklist for the audit. The sponsor has not confirmed that standard.

This pass compared the original findings in `docs/admin-accessibility-audit.md` with the code on `main`. It did not repeat a logged-in browser pass, a keyboard-only pass, or a screen-reader pass. Earlier student-page results from the axe check in pull request #158 are included as prior results, not as a new scan.

## Resolved on main

| Finding | Severity | Issue | What the code does now |
| --- | --- | --- | --- |
| A-01 Admin navigation name and current page | High | #181, merged in #193 | Admin navigation is named “Admin navigation”. The active route sets `aria-current="page"`. The mobile menu sets `aria-expanded` and `aria-controls`. |
| A-11 Navigation inside main | Medium | #181, merged in #193 | The admin header and navigation sit outside `<main>`. |
| A-02 Dialog focus and Escape | Critical | #180, merged in #192 | Admin dialogs use the shared dialog, which traps focus, closes on Escape, and returns focus to the control that opened it. |
| A-03 Agenda Enabled checkbox name | High | #182, merged in #194 | Each Enabled checkbox is named with that agenda’s title. |
| A-04 Availability selection | High | #183, merged in #195 | Each cell sets `aria-pressed` and a name that says available or not available. A valid selected cell is still shown with color only. |
| A-05 Room weekday selection | Medium | #184 | Weekday choices are labeled checkboxes, so the checked state is exposed. Confirmed from source. The form was not saved in a browser for this pass. |
| A-06 Exam inline-edit labels | Medium | #188, merged in #203 | The edit fields are named Exam title, Exam start date, and Exam end date. |
| A-08 Promote to Admin contrast | Medium | #189 | The menu text uses `text-blue-700` (`#1d4ed8`) on white, about 6.7:1. The old `text-blue-500` color was about 3.68:1. Calculated from the token, not measured on a rendered page. |
| A-12 Brand “M” contrast | Low | #190 | The letter uses `#667279` on white, about 4.94:1. |
| A-13 Roster headings | Low | #191, merged in #202 | `/admin/roster` has one top-level heading, “Roster”. |

## Still open

| Finding | Severity | Issue | Status |
| --- | --- | --- | --- |
| A-07 Validation errors tied to fields | Medium | #185 | Fix is in open pull request #218. Not on `main`. |
| A-09 Progress bar semantics | Medium | #186 | Fix is in open pull request #217. Not on `main`. |
| A-10 Semester rollover disclosure | Medium | #187 | Fix is in open pull request #215. That pull request does not say it closes #187, so merging it would leave the issue open until the closing line is added. Not on `main`. |

## Student pages

Pull request #158, merged for #109, reported an axe DevTools pass of Availability, Agenda, Group, Profile, and Resources. Agenda started with 5 violations and Resources with 2. The rescans reported 0 remaining violations on those five pages. This pass did not repeat that scan.

## Still not verified

These items were already listed as needing a manual check. They are still open:

- Keyboard-only use of every critical admin workflow, including agenda drag-and-drop reorder.
- A screen-reader pass of navigation, dialogs, tables, and the availability grid.
- Focus styling on the admin landing quick links.
- Toast contrast and how long toasts stay on screen.
- Table captions on the dense admin tables.
- A keyboard pass of the resource and agenda detail managers.
- Whether matching results are announced when they appear.
- Mobile admin menu and dialog reflow at 200% and 400% zoom.
- Sponsor confirmation of the required accessibility standard.

No application behavior was changed for this verification.
