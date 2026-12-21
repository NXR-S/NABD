# NIELIT Ahmedabad · Training Dashboard

A view-only dashboard for NIELIT Ahmedabad (Centre of Excellence in Semiconductor Manufacturing).
It shows enrolments, SC/ST and women participation, districts, fees and concessions, batches and
targets for the 8 courses on [nielitahmedabad.in](https://nielitahmedabad.in), and is built to be
pulled up in meetings.

**Live:** https://nxr-s.github.io/NABD/ · **Status:** prototype (no real student data)

![Dashboard home](docs/screenshot.png)

---

## Quick start in VS Code

1. **Open the folder** – *File → Open Folder…* and pick this folder (`NABD`).
2. **Install the recommended extensions** – VS Code offers them in a pop-up (Live Server, Prettier, ESLint). Click *Install All*.
3. **Run it** – right-click `index.html` → **Open with Live Server**. The dashboard opens at `http://localhost:5500`.

No Live Server? Open the terminal (<kbd>Ctrl</kbd>+<kbd>`</kbd>) and run `npm start`, then visit `http://localhost:8080`.
(Needs [Node.js](https://nodejs.org) LTS. Python works too: `python -m http.server 8080`.)

> **Don't double-click `index.html`.** Browsers block a page opened from disk (`file://`) from reading
> the `data/` folder, so the dashboard shows an error. Always use a local server.

Demo staff login: **admin / demo123** (prototype only; replaced by real portal accounts later).

---

## Folder structure

```
NABD/
├── index.html                  ← the page: header, tabs, cards, chart canvases
├── assets/
│   ├── dashboard.css           ← all styles; colours are variables at the top
│   ├── dashboard.js            ← all logic, in 14 numbered sections (contents at the top)
│   ├── demo-link.js            ← live link to the registration site through Firebase
│   └── img/                    ← MeitY and NIELIT Ahmedabad logos
├── data/
│   ├── courses.json            ← the 8 portal courses: name, fee, hours, mode, seats
│   ├── batches.json            ← batch schedule: start, end, apply-by date, seats
│   ├── students.json           ← 828 made-up students (shown only when "Sample data" is on)
│   ├── student-contacts.json   ← made-up names/phones for the staff-only records table
│   └── gujarat-districts.geojson ← district boundaries for the maps
├── scripts/                    ← Node scripts that generate and "age" the sample data
├── docs/
│   ├── integration-guide.md    ← for the portal developer: the API the dashboard expects
│   └── screenshot.png
├── .vscode/                    ← recommended extensions, tasks, Chrome debug launch
└── package.json                ← npm start / generate / simulate / check
```

## How it works

```
 registration site ──► Firebase database ──► dashboard (live, within seconds)
 data/courses.json + data/batches.json ───► dashboard (course list, seats, dates)
 data/students.json (sample) ─────────────► dashboard (only when Sample data is on)
```

- The page is plain HTML, CSS and JavaScript: no framework and no build step. Charts use
  [Chart.js 4](https://www.chartjs.org) from the jsDelivr CDN, so an internet connection is needed.
- By default the dashboard counts **real registrations only** (from Firebase).
  *More ▾ → Sample data* adds the 828 made-up students for presentations. `?sample=1` in the address does the same.
- **Course view:** the 🎓 **All courses ▾** button at the right of the menu bar lists every course from `data/courses.json`. Pick one and the whole dashboard shows only that course; pick *All courses* to go back. Courses are not listed one by one on the Home page, so new courses need no page changes.
- Every chart, count and map follows the filters. The current view can be shared as a link (*Share view*).

## Where to change things

| To change… | Edit | Look for |
| --- | --- | --- |
| Yearly targets (students, SC/ST, women, PwD) | `assets/dashboard.js` | `const TARGETS` (section 1) |
| Data addresses, live refresh time | `assets/dashboard.js` | `const CONFIG` (section 1) |
| Courses, fees, seats — **add a new course here** | `data/courses.json` | one entry per course; it appears in the 🎓 Courses menu and the filters automatically |
| Batch dates | `data/batches.json` | one entry per batch |
| Logos | `assets/img/` | keep the same file names |
| Colours | `assets/dashboard.css` | `:root` (light) and `[data-theme="dark"]` |
| Header buttons, tabs, sections | `index.html` | `<header class="topbar">`, `<nav id="tabs">` |
| Firebase database | `assets/demo-link.js` | `const DEMO` → `firebaseUrl` |
| Demo login | `assets/dashboard.js` | `authenticate()` (section 2) |

After editing a JS file, run `npm run check` in the terminal to catch typing mistakes.

## Publish your changes to GitHub Pages

One-time setup – clone the repo into VS Code:

1. <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> → **Git: Clone** → paste `https://github.com/NXR-S/NABD` → choose a folder → *Open*.
2. Sign in to GitHub when VS Code asks.
3. Copy these files into the cloned folder (replace when asked).

Every time you change something:

1. Open the **Source Control** panel (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd>).
2. Type a short message, e.g. `Update FY targets`, and click **Commit**.
3. Click **Sync Changes** (push).

GitHub Pages republishes in about a minute. Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> on the site to see the new version.
(Settings → Pages must be **Deploy from a branch · main · / (root)**.)

## npm scripts

| Command | What it does |
| --- | --- |
| `npm start` | Serves the folder at http://localhost:8080 |
| `npm run check` | Checks the JavaScript files for syntax errors |
| `npm run generate` | Rebuilds `data/students.json` (sample data). Options: `-- --count 1000 --seed 7` |
| `npm run simulate` | Adds 5 new sample registrations / status changes, so sample charts move |

The same commands are under *Terminal → Run Task…* in VS Code.

## Live registration link (Firebase)

The registration site (https://souradeepdatt.github.io/NABD-REGISTRATION/) and this dashboard share a free
Firebase Realtime Database. The registration site writes each application to it; the dashboard reads
everything when it opens and then listens for changes.

- Database: `nabd-demo-dd875` (Singapore). Address and folder name are in `assets/demo-link.js`.
- `demo-link.js` must be **identical** in both repos.
- To clear all test entries: log in → Home → *Live activity* → **delete all (staff)**.

<details>
<summary>Setting up a new Firebase database (one time, ~3 minutes)</summary>

1. https://console.firebase.google.com → **Create a project**. Analytics can be off.
2. **Build → Realtime Database → Create Database** → location **Singapore (asia-southeast1)** → **Start in test mode**.
3. Copy the database URL, e.g. `https://nabd-demo-default-rtdb.asia-southeast1.firebasedatabase.app`.
4. **Rules** tab → replace with the rules below → **Publish**:
   ```json
   {
     "rules": {
       ".read": false,
       ".write": false,
       "nabd-demo-303bb4860f17": { ".read": true, ".write": true }
     }
   }
   ```
5. Paste the URL into `firebaseUrl` in `assets/demo-link.js` in **both** repos.

</details>

## Going live (next phase)

In production the dashboard reads from the nielitahmedabad.in portal (Moodle, `local/nielitregistration`)
through a small read-only PHP API, uses portal staff accounts for login, and is hosted on a NIELIT or NIC
server. Only `CONFIG` in `dashboard.js` changes on the dashboard side. The fields and endpoints are in
[docs/integration-guide.md](docs/integration-guide.md).

## Data and privacy

- Everything in this repo and in the Firebase demo folder is **made up**. Never put real student data in a public repo or in the demo database.
- The Firebase demo folder can be read and written by anyone who knows its address.
- The demo login only hides the records tab. It is not real security.
- District boundaries: *india-maps-data* (community-curated, not an official Survey of India map).
