# AnatWithMe capstone handoff — December 2026

## Start here

AnatWithMe helps Ohio State anatomy students record availability, join study groups, and find their group's schedule, agenda and resources. Instructors use the admin interface. Start with the [README and original handoff PDF](../README.md), then use this update for the December changes and outstanding work.

| Access to arrange | First check |
| --- | --- |
| GitHub `anatwithme/anatwithme` | Accept a collaborator invitation on your own GitHub account. Check that you can read issues and open a branch PR. Essey's, Kristina's and Waiz's GitHub handles are `EsseyTesfalidet`, `kcv1379` and `WaizKayani`. |
| Vercel project `anatwithme` in team `anatwithme-7865s-projects` | Ask the project owner to invite the incoming maintainer. Open a PR preview under its **Vercel** check. Protected previews require Vercel sign-in before the app sign-in. |
| Supabase | Ask the project owner for access to the intended test project. Match its project URL to the Vercel Preview environment. Confirm separately which project Production uses. |
| Application | Use a dedicated instructor/admin and test students. Course instructors use the admin role. GitHub, Vercel and Supabase access do not grant an application role. Ask an existing owner/admin to provision the appropriate access. |

Transfer recovery information and any shared credentials directly between maintainers through a password manager. Record the incoming owner and check that they can sign in before retiring outgoing access.

## Start and verify a test environment

1. Clone the repository and check out the branch you intend to test. Install the locked dependencies with `npm ci`. The December scheduling tests were run on Node 22.13.1.
2. Copy `.env.local.example` to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for your test project. Set the matching server-only `SUPABASE_SECRET_KEY` locally or in the correct Vercel environment. Share values privately.
3. For a fresh, disposable test database, follow **Supabase Setup for Local Testing** in the README. The root schema resets data. For an existing database, check its applied migration history first. The [migrations](../migrations/) include group names (1), group assignment dates (2), weekly room hours (3), and the agenda copy fix (4).
4. Run `npm run dev` and open `http://localhost:3000`. Sign in as a test instructor, open **Rooms** and **Groups**, and check that existing records load. Then use a student in a test group to verify the schedule in the student view.
5. For a release, review the PR, its Vercel deployment, and any database migration together. Record the PR/commit, preview URL, environment, and results on the QA issue. After merge, confirm the deployed commit and repeat a read-only smoke check on [the live site](https://anatwithme.org/).

If the preview opens at a Vercel login page, check Vercel project access first. If the app opens but rooms fail to load, check the Supabase target and whether migration 3 has been applied there. An empty inventory and a failed database query require different follow-up. Use test data for saves and group generation.

## Room scheduling at handoff

| Where | Current behavior |
| --- | --- |
| Admin → Rooms | Save recurring weekday and clock-time periods. The date range on a group does not set start or end dates on a room. Weekday-only rooms retain their original availability. |
| Admin → Groups → Edit | Assignment start and end dates belong to a single group's room assignment. See [#104](https://github.com/anatwithme/anatwithme/issues/104) and the [original scheduling requirements](room-scheduling-requirements.md). |
| Weekly room selection | [#214](https://github.com/anatwithme/anatwithme/pull/214) implements weekly-hour filtering. [#223](https://github.com/anatwithme/anatwithme/pull/223) targets the branch behind #214 and fixes adjacent periods and roomless warnings. Check both merge states and the deployed commit before describing the feature as live. |
| When room hours change or expire | The current workflow assigns rooms on group creation, editing or generation. Room-level calendar expiry and scheduled reassignment are new requests. Until implemented, an instructor should review the affected group and change its room manually. |

### First two tasks for the incoming team

1. **Date-limit each weekly room availability period.** Katie's example is a room available Mondays from 1–4 PM, February 2 through March 16. Define how meetings spanning a date boundary appear to the instructor. Implement storage, room editor controls and full-meeting checks, and preserve undated rooms. [#221](https://github.com/anatwithme/anatwithme/issues/221)
2. **Handle an existing group when its room expires.** After dated room availability is available, agree with Katie on the trigger, whether the instructor confirms the change, and what students see. Cover another room available, all rooms unavailable, and running the check twice. Preserve group membership and past assignments. [#222](https://github.com/anatwithme/anatwithme/issues/222)

### Reproduce the release checks

Run `npm run test:rooms`, `npm run test:group-management`, `npm run test:assignment-range` and `npm run test:matching`. In the #223 follow-up these passed **10/10, 16/16, 13/13 and 21/21**. The original #214 build passed 58 checks before the two boundary tests were added. For storage, run [the weekly room SQL regression](../scripts/test-weekly-room-hours.sql) on a disposable test database. It rolls back its test data.

For the outstanding preview retest, use disposable records. Set one test room to Monday 9–9:30 and 9:30–10, with available capacity. A 9–10 in-person group should see that room in Edit and receive it on automatic assignment when it is the only eligible room. Change the second period to 9:31 and verify the room drops out. At a time when no room covers the meeting, Create and Edit should explain the issue before save. If an in-person group is saved without a room, the result should say so. Keep the deployed preview result on [#209](https://github.com/anatwithme/anatwithme/issues/209).

## Other continuity notes

- **Code map.** Routes are in `app/admin` and `app/student`. The group and room interfaces are in `components/admin`. Scheduling rules live in `lib/scheduling-window.ts`, `lib/room-schedule.ts`, `lib/room-assignment.ts` and `lib/assignment-range.ts`. Group and matching server actions are under `lib/actions/admin`.
- **Accessibility and regression.** Start with the [audit](admin-accessibility-audit.md) and [verification notes](accessibility-verification.md). Track the remaining semester-rollover disclosure in [#187](https://github.com/anatwithme/anatwithme/issues/187) and final regression in [#138](https://github.com/anatwithme/anatwithme/issues/138).
- **Messaging and Zoom.** Messaging QA [#145](https://github.com/anatwithme/anatwithme/issues/145) waits for group message storage, permissions, interface and posting. Meeting-link QA [#152](https://github.com/anatwithme/anatwithme/issues/152) waits for [meeting-link management](https://github.com/anatwithme/anatwithme/issues/151). The agreed approach uses meeting URLs managed by instructors/admins.
- **Other backlog.** Canvas course rollover [#114](https://github.com/anatwithme/anatwithme/issues/114), mobile improvements [#116](https://github.com/anatwithme/anatwithme/issues/116), agenda completion feedback [#117](https://github.com/anatwithme/anatwithme/issues/117), study guidance [#115](https://github.com/anatwithme/anatwithme/issues/115), and milestone encouragement [#120](https://github.com/anatwithme/anatwithme/issues/120) remain tracked on GitHub.
