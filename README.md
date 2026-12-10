# 🚀 AnatWithMe
📌 This application is meant to help anatomy students schedule student groups. They are matched based on their selected availability and if they want to meet in-person or online. The admins are able to manually adjust selected groups and import assignment links for each weekly agenda.

Documentation PDF: [5911 Hand Off Documentation.pdf](https://github.com/user-attachments/files/26911859/5911.Hand.Off.Documentation.pdf)

[December 2026 handoff: access, release checks and next-team tasks](docs/december-2026-handoff.md)

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## 👨‍🏫 Admin Features
- View full roster of registered students
- Generate student groups based on availability
- Manually adjust group assignments
- Remove or reassign students from groups
- Regenerate groups when needed
- Add tasks and links to weekly agendas

## 🎓 Student Features
- Select weekly availability in hourly time slots
- Choose meeting preference (online or in-person)
- View assigned group members after matching
- Edit personal profile information

## ⚙️ Getting Started

1. Install dependencies
```bash
npm install
# or
yarn install
# or
pnpm install
```

2. Run the development server
```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```
3. Open your browser and go to:
👉 [http://localhost:3000](http://localhost:3000)

4. Once deployed, go to [https://anatwithme.org/](https://anatwithme.org/)

## 🗄️ Supabase Setup for Local Testing

If you are testing locally and your Supabase database is empty, the app will fail with errors such as `Could not find the table 'public.profile' in the schema cache`.
> ⚠️ **WARNING:** The provided SQL script is not meant for the production environment, only local testing. It is destructive.

1. Copy `.env.local.example` to `.env.local`.
2. Fill in your Supabase project values:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
3. Open the Supabase SQL editor for your project.
4. Run `supabase-schema.sql` from the repo root to create the required tables and seed time slots.
5. In your Supabase project, go to "Authentication" -> "Sign In / Providers" -> "User Signups" and Disable `Confirm email` if not already disabled.

This project does not auto-create the database schema on first run, so the SQL file is required for a fresh Supabase project.

## Agenda copy

Apply `migrations/4_fix_agenda_copy.sql` to an existing database. Copying an agenda used to renumber every negative week, including resource rows. The replacement shifts only the agendas after the copied week, and the copy keeps its unit. A fresh database gets the same function from `supabase-schema.sql`. 

## Weekly room hours

Apply `migrations/3_add_weekly_room_hours.sql` to an existing Supabase database before deploying the room actions. New local databases get the same change from `supabase-schema.sql`.

Each `room_day` row represents one weekday (Monday = 0, Friday = 4). Existing rows have `hours = null`, so those rooms keep their weekday availability under the existing in-person scheduling rules. A missing weekday means the room is unavailable that day.

`createRoom` and `updateRoom` accept a complete weekly `schedule`, for example `[{ day: 0, hours: [{ start: "10:00", end: "11:00" }] }]`. Omitted days are removed. For a selected day, use `hours: null` to return to weekday-only availability. The existing `days` input preserves saved hours on retained weekdays.

Times are local campus wall-clock times, in 24-hour `HH:MM` format. Periods on the same day can touch but cannot overlap. Use `24:00` for an end exactly at midnight. Storing room hours does not grant an exception to the in-person meeting policy in #196.

Run `scripts/test-weekly-room-hours.sql` as the database owner on a disposable test database with the schema installed. The test rolls back its changes.

## 🧱 Project Structure

- app/page.tsx        # Main landing page
- app/layout.tsx      # Root layout
- components/       # Reusable UI components
- public/           # Static assets
- lib/              # Admin, matching structure + Supabase access

## 🎨 Tech Stack
- Next.js (App Router)
- React
- TypeScript
- next/font (Geist font optimization)
- Vercel (deployment)
- Supabase
- Tailwind
- Radix
- shadcn
