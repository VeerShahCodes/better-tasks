# Better Tasks

A personal task app (PWA) with groups, progress bars, due dates, recurring tasks and a Today view.

- Live site: https://better-tasks-ten.vercel.app (Vercel redeploys automatically from `main` on GitHub)
- Sync: Supabase project `better-tasks` (organization "Personal"). Sign in from the sidebar to sync devices.
- Google Calendar: tasks with due dates are copied to a "Better Tasks" calendar (sidebar → Google Calendar).

## Features

- **Views:** Today (overdue + due today, with a "done today" ring and "Move all to today"), Upcoming (next 14 days by day, then later), Completed (newest first, filter by group, tap a circle to bring a task back), and each group.
- **Quick add in plain English:** `call mom fri 3pm`, `essay dec 8 9am remind 1h #school !1`, `run every other day`, `rent every 15th`, `gym tomorrow evening for an hour`, `report eom // attach the slides`. Understands dates (`dec 8`, `12/8/27`, `the 15th`, `end of month`, `a week from now`), times and ranges (`7am-5pm`, `from 9 to 5`, `at 3`, `this evening`, `in 2 hours`), repeats (`every other monday`, `biweekly`, `every weekend`, `quarterly`, `every morning`), reminders (`remind 30m`), notes (after `//`), priority (`!1`, `!!!`) and lists (`#name`). While you type, tappable suggestions show what you can add next, and `#` suggests your lists. The full list is under "All commands" (or press `?`). Chips under the bar show what was understood; "Keep as text" turns it off for that task.
- **Priorities** (high / medium / low) shown as a coloured circle; groups can be sorted by your order, due date or priority.
- **Undo** for completing, deleting, clearing and rescheduling (button in the message, or Ctrl+Z).
- **Search** everything with Ctrl+K or `/`.
- **Keyboard shortcuts:** `N` new task, `1`–`4` switch views, `?` shows them all.
- **Phone:** bottom tab bar with a highlight that slides as you swipe; press and hold a task to select it; badge with today's count on the home-screen icon (where supported).
- **Per-task menu (⋯):** reschedule to today / tomorrow / next week, set priority, duplicate, delete.
- **Group colours**, light / dark / match-device theme, subtasks with automatic progress, repeating tasks.
- **Import from Google Tasks** (sidebar, or search "import"): one click with a read-only Google sign-in, or a Google Takeout `Tasks.json` file. Lists become groups (or merge into a group with the same name); re-importing only adds new tasks. Tasks that were already done don't create calendar events.
- **Swipe between tabs** on your phone: the pages on both sides are always ready, so they slide in with your finger. Letting go hands your finger's speed to a spring, so a quick flick glides to the next tab and a slow drag settles gently; you can grab a page mid-slide. Tapping any tab name glides straight there. Order: Today → Upcoming → Calendar → Completed → groups; swipe right on Today to open your lists. **Pull down** at the top of a list to sync now.
- **Your Google Calendar events** (read-only) appear in Today ("Today's plan", in time order), Upcoming and the Calendar tab, next to your tasks. Tap one to open it in Google Calendar. Needs a one-time "Allow" (the card shown in the app) because it reads your other calendars.
- **End times:** give a task a start and end (editor: Ends 30m/1h/1½h/2h, or type "3-4pm" / "6pm for 1h") and it works like an event, including in Google Calendar.
- **Gestures:** drag a task card down to close it; swipe the lists panel left to close it; the phone back button closes whatever is open. The tab names along the top (phones) have an underline that follows your finger, so you always see where a swipe will take you.
- **Calendar tab:** month view with dots on days that have tasks; tap a day to see it and add tasks to it.
- **Reminders:** "Remind me" in a task (needs a due date). Delivered as Google Calendar notifications, so turn on notifications for the Better Tasks calendar in the Google Calendar app.
- **Stats:** tasks done this week and your day streak, at the top of Completed. Confetti when you finish everything due today.
- **Accent colour:** the coloured dot next to the theme switch. Links in notes show as tappable chips.
- **Select several tasks:** press and hold (phone) or Ctrl/Shift+click (computer), then complete, reschedule, move, set priority or delete them together.
- **Keyboard:** `j`/`k` move through tasks, `x` complete, `e` open, `t` today, `s` select, `Del` delete.
- Notes preview under each task; a small vibration on Android when completing.

Google setup for importing (already done): Google Tasks API enabled in project `peaceful-rex-516303-g5`, and `https://better-tasks-ten.vercel.app` added under the OAuth client's "Authorized JavaScript origins". To import while running locally, also add `http://localhost:5173` there.

## Run it on your computer

You need [Node.js](https://nodejs.org) (the LTS version is fine). In a terminal, in this folder:

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:5173.

To try it on your phone over your home Wi‑Fi, run `npm run dev -- --host` and open the "Network" address it prints on your phone. (Installing to the home screen needs the real HTTPS site from the deploy steps below.)

## Where the code is

| File | What it does |
| --- | --- |
| `src/lib/types.ts` | The shape of a group and a task |
| `src/lib/store.ts` | All data and actions (add, edit, complete, reorder…). Saves to localStorage. |
| `src/lib/sync.ts` | Sync with Supabase: sign-in, sending local changes, downloading changes, live updates |
| `src/components/Account.tsx` | Sign-in dialog and the sync status in the sidebar |
| `supabase/schema.sql` | Database setup (tables + security rules). Already applied; kept for reference. |
| `supabase/calendar.sql` | Calendar setup: Google connection table and the trigger that calls the calendar function. Already applied. |
| `supabase/functions/calendar/index.ts` | The server-side "calendar" function (runs on Supabase). Copy of what's deployed. |
| `src/lib/dates.ts` | Due-date labels and the "what's the next date?" logic for repeating tasks |
| `src/components/Views.tsx` | Today, Upcoming, Completed and group views |
| `src/lib/parse.ts` | Reads dates, times, repeats, priority and #group out of what you type in the add bar |
| `src/components/Search.tsx` | Search pop-up and the shortcuts / tips list |
| `src/index.css` | Colours for light and dark mode, and the small animations |
| `src/components/TaskRow.tsx` | One task in the list |
| `src/components/TaskEditor.tsx` | The panel that opens when you tap a task |
| `src/components/Sidebar.tsx` | Groups list, plus export/import backup |
| `src/components/QuickAdd.tsx` | The "Add a task" bar |
| `src/components/ui.tsx` | Icons, checkbox, progress bar, drag-and-drop list |
| `vite.config.ts` | Build settings, including the PWA manifest (app name, colours, icons) |

Change the app icon by editing `public/icon.svg`, then run `npm run icons` to regenerate the PNGs.

## Deploy (free) with Vercel

You'll do this once. After that, every time you push code to GitHub, Vercel updates the site automatically.

### 1. Put the code on GitHub

1. Create a free account at https://github.com if you don't have one.
2. Click the **+** (top right) → **New repository**. Name it `better-tasks`, choose **Private**, and **don't** tick "Add a README". Click **Create repository**.
3. GitHub shows a page with a URL like `https://github.com/YOUR-NAME/better-tasks.git`. Copy it.
4. In a terminal in this folder, run these one at a time (paste your URL in the third one):

```powershell
git add -A
```

```powershell
git commit -m "Phase 1 prototype"
```

```powershell
git remote add origin https://github.com/YOUR-NAME/better-tasks.git
```

```powershell
git push -u origin main
```

If `git push` complains the branch is called `master`, run `git branch -M main` and push again. If a GitHub sign-in window opens, sign in there.

### 2. Connect it to Vercel

1. Go to https://vercel.com/signup and choose **Continue with GitHub**.
2. Click **Add New… → Project**.
3. Find `better-tasks` in the list and click **Import**. (If it isn't listed, click **Adjust GitHub App Permissions** and give Vercel access to that repo.)
4. Vercel detects **Vite** on its own. Leave everything as it is: build command `npm run build`, output folder `dist`. No environment variables are needed yet.
5. Click **Deploy**. After about a minute you get a link like `https://better-tasks-xyz.vercel.app`.

### 3. Install it on your devices

- **iPhone:** open the link in **Safari** → tap the **Share** button → **Add to Home Screen** → **Add**.
- **Android:** open the link in **Chrome** → tap **⋮** → **Install app** (or **Add to Home screen**).
- **Computer (Chrome or Edge):** open the link → click the install icon at the right end of the address bar.

Once installed, the app opens full screen and works offline.

## How sync works

- Sign in (sidebar → **Sign in to sync devices**) on each device with the same email and password.
- The app always works from a copy on the device, so it works offline. Offline changes are kept and sent when you're back online. The dot in the sidebar shows the state: green = synced, amber = syncing, grey = offline, red = problem (tap to retry).
- If the same task is edited on two devices while one is offline, the last one to sync wins.
- Signing out clears that device's copy. Your data stays in your account.
- New sign-ups are switched off in Supabase (Authentication → Sign In / Providers), so nobody else can create an account. Turn it back on there if you ever need another account.
- Forgot your password? Supabase dashboard → Authentication → Users → your user → **Send password recovery**.

## How Google Calendar sync works

- Connect once (sidebar → Google Calendar → **Connect**). It works for all your devices, because the copying happens on Supabase's servers.
- Every task with a due date becomes an event in a calendar called **Better Tasks**: all-day if it has no time, 30 minutes if it does. The description shows progress, subtasks done, group and notes.
- Edits update the event; completing adds a ✓ and turns it grey; clearing the date or deleting the task removes the event. Repeating tasks move to their next date when you complete them.
- **Resync** in the sidebar rebuilds the calendar from your tasks (and removes stray events). **Disconnect** stops syncing; the calendar stays in Google until you delete it there.
- If Google access ever stops working, the sidebar shows **Reconnect**.

Setup details, in case you need to change them:
- Google Cloud project "Better Tasks" (`peaceful-rex-516303-g5`): Calendar API enabled, OAuth app published ("In production", unverified, so Google shows a one-time warning), OAuth client "Better Tasks" with redirect URI `https://vyezanzvvxqpjeagnizg.supabase.co/functions/v1/calendar`.
- Supabase → Edge Functions → **calendar**: "Verify JWT" is OFF (Google and the database must reach it); it checks your sign-in itself. Secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set under Edge Functions → Secrets.
- To change the function: edit `supabase/functions/calendar/index.ts`, then paste it into Supabase → Edge Functions → calendar → Code → **Deploy updates**, and check "Verify JWT" is still off.

The Supabase key in `src/lib/sync.ts` is the *publishable* key. It's meant to be public: the database's Row Level Security rules are what keep your data private. Never put the *secret* key in the app.
