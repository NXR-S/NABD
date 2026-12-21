# NIELIT Ahmedabad · Training Dashboard (prototype)

A meeting-ready dashboard for **NIELIT Ahmedabad**: registrations, applications pending,
seats confirmed, students in training, certificates, SC/ST, women, districts, fees and SC/ST concessions.
Built to sit alongside the student portal at **[nielitahmedabad.in](https://nielitahmedabad.in)**.

> **All student figures are DUMMY data** (about 850 applications). Courses, fees, hours and start dates
> are copied from the portal. The data lives in `data/*.json`, not inside the page, so swapping in the
> real database later only means changing a few URLs.

---

## What's in the folder

```
index.html                     the dashboard page
assets/demo-link.js            receives registrations from the separate registration site (demo only)
assets/dashboard.css           styles
assets/dashboard.js            all dashboard logic   (CONFIG + TARGETS at the top)
data/students.json             ~850 dummy applications (anonymised: no names / phones)
data/student-contacts.json     dummy names & phones, shown only after staff login
data/batches.json              batches: start, end, apply-by date, seats
data/courses.json              the 8 courses from nielitahmedabad.in
data/gujarat-districts.geojson district map of Gujarat (34 districts)
scripts/generate-data.js       makes a fresh dummy dataset (500–1000 rows)
scripts/simulate.js            adds new registrations / status changes, like a live portal
.github/workflows/…            publishes to GitHub Pages; can run the simulator every hour
docs/integration-guide.md      how to connect the real database later
```

---

## 1. Run it on your computer

The page loads its data with `fetch()`, so it must be opened through a web server. Double-clicking
`index.html` shows a message explaining this instead of the dashboard.

```bash
npx serve .            # or:  python -m http.server 8080
```

Then open the address it prints (for example http://localhost:3000).

---

## 2. Put it on GitHub Pages

1. Create a new repository on GitHub, e.g. `nielit-ahmedabad-dashboard`.
2. Upload everything in this folder, including the hidden `.github` and `.nojekyll`:
   ```bash
   git init
   git add .
   git commit -m "Dashboard prototype"
   git branch -M main
   git remote add origin https://github.com/<your-username>/nielit-ahmedabad-dashboard.git
   git push -u origin main
   ```
3. On GitHub go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
4. Go to the **Actions** tab. The workflow *Simulate data & deploy dashboard* runs and, after about a minute,
   shows the site address: `https://<your-username>.github.io/nielit-ahmedabad-dashboard/`

That link is what you open in meetings.

> **Repository visibility:** GitHub Pages on a free account needs a **public** repository, which means
> anyone can read the files in `data/`. That's fine for dummy data. **Never put real student data in this
> repository.** Real data must come from a protected API (see section 6).

---

## 3. Make it look "real time"

There are three ways, from simplest to most automatic:

| Way | How | What you see |
|---|---|---|
| **Live button** | Click **● Live** on the dashboard | Every 20 s the page re-reads `data/students.json`. New or changed rows appear in **Live activity**, numbers count up and a notification pops up. |
| **Run the simulator** | Locally: `node scripts/simulate.js --events 6`<br>On GitHub: **Actions → Simulate data & deploy dashboard → Run workflow** | Adds new registrations, applications and seat confirmations, moves students along as batch dates pass, and opens the next batches. With Live on, the dashboard picks them up (on GitHub, about 1–2 minutes after the run, once the site redeploys). |
| **Automatic, hourly** | Already set up in the workflow (`cron: "17 * * * *"`) | The data keeps moving on its own: new applicants daily, batches start and finish, certificates get issued. GitHub can delay scheduled runs by several minutes; delete the `schedule:` block to stop it. |

For a meeting, the most dependable option is to click **Run workflow** a couple of minutes before
you present and keep **Live** switched on.

Two more options:

* **Demo events:** open the page as `…/?demo=1`. When nothing new has arrived, the browser invents an
  occasional registration so the feed never looks idle. This happens only in that browser tab; the files don't change.
* **Present:** click **▶ Present** for a full-screen slideshow. Arrow keys move between slides and Esc exits.

---

## 3a. Live registration demo (two GitHub accounts)

The **registration site** is a separate repository (`nabd-registration`) hosted from a second GitHub account.
When someone registers there, the application appears on this dashboard within a second or two.

```
 Account 2: souradeepdatt.github.io/NABD-REGISTRATION/       Account 1: nxr-s.github.io/NABD/
 ┌──────────────────────────────┐   POST    ┌──────────┐   live   ┌──────────────────────────┐
 │ student fills the demo form  │ ───────▶ │ ntfy.sh  │ ───────▶ │ dashboard updates:       │
 │ (made-up details, no login)  │          │  relay   │          │ feed, counts, seats, maps│
 └──────────────────────────────┘          └──────────┘          └──────────────────────────┘
```

Why a relay? The two sites have different web addresses, so browsers won't let them talk to each other directly,
and GitHub Pages can't store form submissions. ntfy.sh is a free public message relay (no account needed).

**Setup:** in `assets/demo-link.js`, set **the same values in both repos**:

```js
dashboardUrl: 'https://nxr-s.github.io/NABD/',
registerUrl:  'https://souradeepdatt.github.io/NABD-REGISTRATION/',
topic:        'nabd-demo-303bb4860f17',   // must match exactly in both repos
```

**Demo:** open the dashboard, click **🧑‍🎓 Try as student ↗** (or open the registration site on a phone), submit an
application, then use **Simulate: documents & fee verified → seat confirmed** to show a status change.

The dashboard's *Live activity* header shows **Registration site linked** when the relay is reachable.

Notes:
* Demo registrations are **not** saved in `data/students.json`. They live in the relay for 12 hours, and every dashboard
  viewer loads them from there. *Clear in this browser* under Live activity hides them locally. Change `topic` in both repos to start fresh.
* Anyone who knows the topic can read the messages, so **use made-up details only**.
* Some office or college networks block ntfy.sh. Test once on the network you'll present from.
* In production this is replaced: the real portal saves to the database and the dashboard reads it through the API (section 6).

## 4. Change the size of the dummy dataset

```bash
node scripts/generate-data.js                  # ≈ 850 applications (default)
node scripts/generate-data.js --count 500      # ≈ 500
node scripts/generate-data.js --count 1000     # ≈ 1000
node scripts/generate-data.js --seed 7         # a different random set
```

This rewrites `students.json`, `student-contacts.json` and `batches.json`. Commit and push to update the site.
It needs Node.js 18 or later and no other packages.

---

## 5. Things to edit

| What | Where |
|---|---|
| Annual training target, SC/ST %, women % and PwD % targets | `TARGETS` at the top of `assets/dashboard.js` |
| How often Live checks, time per slide in Present mode | `CONFIG.livePollMs`, `CONFIG.presentSlideMs` |
| Course seats, mode, batch frequency (some are guesses) | `data/courses.json` (`seats`, `mode`, `every`) |
| Logos | the two "logo here" boxes in `index.html` |
| Demo staff login | `admin` / `demo123`, in `authenticate()` in `assets/dashboard.js`. **Prototype only.** |

---

## 6. Connecting the real database later

Point the URLs in `CONFIG` (top of `assets/dashboard.js`) at an API that returns the **same JSON shape**
as the files in `data/`. Nothing else in the dashboard changes. Full details (field list, status mapping,
Moodle PHP sketch, privacy rules, go-live checklist) are in **[docs/integration-guide.md](docs/integration-guide.md)**.

---

## Data notes

* Each row is one **application** (a student applying for one batch). Stages: Registered → Pending →
  Admitted (seat confirmed) → Ongoing → Completed → Certified, or Dropped / cancelled.
* District boundaries come from *india-maps-data* (community-curated, not an official Survey of India map).
* Charts use Chart.js, loaded from the jsDelivr CDN, so the page needs internet access.

## Firebase setup for the live registration link (one time, about 3 minutes)

The two sites share a free **Firebase Realtime Database**: the registration site writes to it and the dashboard listens to it.

1. Open https://console.firebase.google.com and choose **Create a project** (e.g. `nabd-demo`). Analytics can be switched off.
2. In the left menu: **Build → Realtime Database → Create Database**. Location: **Singapore (asia-southeast1)**. Choose **Start in test mode** and click **Enable**.
3. Copy the database URL shown at the top, e.g. `https://nabd-demo-default-rtdb.asia-southeast1.firebasedatabase.app`.
4. Open the **Rules** tab, replace everything with the rules below, and click **Publish**. This opens only the demo folder and keeps the rules from expiring after 30 days:
   ```json
   {
     "rules": {
       ".read": false,
       ".write": false,
       "nabd-demo-303bb4860f17": { ".read": true, ".write": true }
     }
   }
   ```
5. In **both** repos, edit `assets/demo-link.js` and paste the URL:
   `firebaseUrl: 'https://nabd-demo-default-rtdb.asia-southeast1.firebasedatabase.app',`

The registration page header then says **Linked to dashboard (firebase)** and the dashboard's Live activity says
**Registration site linked (firebase)**. To wipe all demo registrations: dashboard → Live activity → *delete all (staff)*,
or delete the `nabd-demo-303bb4860f17` node in the Firebase console.

> Anyone who knows the database URL can read and write the demo folder, so it is for **made-up data only**.
