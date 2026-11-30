# Better Tasks

A personal task app (PWA) with groups, progress bars, due dates, recurring tasks and a Today view.
Phase 1: everything is stored **on the device** (browser localStorage). Sync and Google Calendar come in phases 2 and 3.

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
| `src/lib/store.ts` | All data and actions (add, edit, complete, reorder…). Saves to localStorage. **Phase 2 changes mostly happen here.** |
| `src/lib/dates.ts` | Due-date labels and the "what's the next date?" logic for repeating tasks |
| `src/components/Views.tsx` | Today view and group view |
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

## Important for phase 1

Data lives **separately on each device** (phone and computer don't share tasks yet — that's phase 2). Clearing your browser data deletes it, so use **Export backup** at the bottom of the sidebar now and then. On iPhone, the home-screen app has its own storage, separate from the Safari tab.
