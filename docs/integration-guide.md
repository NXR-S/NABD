# NIELIT Ahmedabad Dashboard — Integration Guide

How to connect the dashboard (`index.html` + `assets/`) to the live student portal at
**nielitahmedabad.in** (Moodle + the `local/nielitregistration` plugin), so new
registrations and status changes show up on the dashboard automatically.

Today the dashboard reads dummy JSON files from `data/`. Going live means pointing the URLs in
`CONFIG` (top of `assets/dashboard.js`) at the real API. Nothing else in the page needs to change.

---

## 1. What the portal needs to provide

| # | Endpoint (suggested) | Who can call it | Returns |
|---|---|---|---|
| 1 | `/local/nielitregistration/api/dashboard.php?action=rows` | Anyone who can see the dashboard | All application rows, **anonymised** (no name, phone, email, ID documents) |
| 2 | `…?action=batches` and `…?action=courses` | Same as 1 | Same shape as `data/batches.json` and `data/courses.json` |
| 3 | `…?action=students` | **Logged-in staff only** (server-side capability check) | `{ "<id>": { "name": "...", "mobile": "..." } }` for the Records table and CSV downloads |
| 4 | `…?action=login` *(optional)* | Anyone | `{ "name": "...", "role": "admin" }` on success, HTTP 401 otherwise |

Then change `CONFIG` at the top of `assets/dashboard.js`:

```js
const CONFIG = {
  dataUrl:    'https://nielitahmedabad.in/local/nielitregistration/api/dashboard.php?action=rows',      // was data/students.json
  batchesUrl: 'https://nielitahmedabad.in/local/nielitregistration/api/dashboard.php?action=batches',   // was data/batches.json
  coursesUrl: 'https://nielitahmedabad.in/local/nielitregistration/api/dashboard.php?action=courses',   // was data/courses.json
  geoUrl:     'data/gujarat-districts.geojson',                                                          // stays a file
  staffUrl:   'https://nielitahmedabad.in/local/nielitregistration/api/dashboard.php?action=students',  // staff only
  loginUrl:   null,
  livePollMs: 20000,
  ...
};
```

Each URL must return the **same JSON shape as the matching file in `data/`**:
`{ "updatedAt": "...", "rows": [ ... ] }`, `{ "batches": [ ... ] }`, `{ "courses": [ ... ] }` and
`{ "contacts": { "<id>": { "name": "...", "mobile": "..." } } }`.
Live mode simply re-reads `dataUrl` every `livePollMs` and shows any row whose `id` is new or whose `ts` changed,
so a separate "changes" endpoint is optional (add `&since=<ts>` support later if the data grows large).

---

## 2. Status mapping (portal → dashboard)

One row = one application (a student applying for one batch of one course).
A student who applies for two courses produces two rows.

| Dashboard `status` | Meaning on the portal | `dropStage` |
|---|---|---|
| `Registered` | Account created / course chosen, application not submitted | `''` |
| `Pending` | Application submitted; documents, eligibility or payment not yet verified | `''` |
| `Admitted` | Seat confirmed (welcome message sent); batch has not started | `''` |
| `Ongoing` | Batch has started and student is attending | `''` |
| `Completed` | Training finished; result awaited, or final score below 50% | `''` |
| `Certified` | Certificate issued (score ≥ 50%) | `''` |
| `Dropped` | Application cancelled / rejected, not admitted (seats full), or left during training | `Cancelled`, `Not admitted` or `Training` |

The milestone flags (`applied`, `admitted`, `started`, `finished`, `certified`)
must be consistent with the status. For example, a student who dropped out during
training has `admitted: true, started: true, finished: false`.

---

## 3. Row format

```json
{
  "id": "NAHM24117",
  "course": "Chip Design Associate",
  "courseId": "course-9",
  "batch": "CDA · Jan 2027",
  "batchStart": "2027-01-20",
  "gender": "Female",
  "category": "SC",
  "pwd": "No",
  "age": 21,
  "ageGroup": "18–22",
  "district": "Ahmedabad",
  "zone": "Central Gujarat",
  "state": "Gujarat",
  "area": "Urban",
  "qual": "Diploma",
  "mode": "Offline",
  "regDate": "2026-12-02",
  "appliedDate": "2026-12-05",
  "status": "Admitted",
  "dropStage": "",
  "applied": true, "admitted": true, "started": false, "finished": false, "certified": false,
  "attendance": null,
  "marks": null,
  "fee": 27658,
  "exempt": "Yes",
  "pay": "SC/ST free",
  "feePaid": 0,
  "waived": 27658,
  "pendingAmt": 0,
  "updated": "2026-12-09",
  "ts": 1765267200000
}
```

| Field | Type | Notes |
|---|---|---|
| `id` | string | Any stable, non-personal ID (application ID is fine) |
| `course` | string | Must match a `short` name in `CATALOGUE` in the HTML |
| `courseId` | string | Portal course key, e.g. `course-9` (used for links) |
| `batch` | string | `"<CODE> · <Mon> <YYYY>"`, e.g. `CDA · Jan 2027` |
| `batchStart` | `YYYY-MM-DD` | Batch start date |
| `gender` | `Male` / `Female` / `Transgender` | |
| `category` | `GEN` / `OBC` / `SC` / `ST` / `EWS` | |
| `pwd` | `Yes` / `No` | |
| `age`, `ageGroup` | number, string | Groups: `Below 18`, `18–22`, `23–27`, `28–35`, `Above 35` |
| `district`, `zone`, `state` | string | District names must match the map (34 districts incl. *Vav-Tharad*). Zones: Central / North / South Gujarat, Saurashtra, Kutch, Outside Gujarat. For other states, put the state name in `district`. |
| `area` | `Urban` / `Rural` | |
| `qual` | `10th` / `12th` / `Diploma` / `Graduate` / `Post Graduate` | |
| `mode` | `Offline` / `Online` / `Blended` | |
| `regDate`, `appliedDate` | `YYYY-MM-DD` / null | `appliedDate` is null while `Registered` |
| `attendance` | 0–100 or null | null until training starts |
| `marks` | 0–100 or null | Final overall %; null until results are out |
| `fee` | number | Published course fee for this student's category |
| `exempt` | `Yes` / `No` | Eligible for the SC/ST free seat |
| `pay` | `Paid` / `Payment pending` / `SC/ST free` / `Cancelled` / `Not applied` | |
| `feePaid`, `waived`, `pendingAmt` | number (₹) | Collected, waived, still due |
| `updated`, `ts` | date, ms | When the status last changed. `ts` drives the Live feed: change it whenever the row changes |

---

## 4. Course catalogue

The 8 courses (IDs, names, hours, fees, SC/ST policy, next start dates) are
copied from nielitahmedabad.in into `CATALOGUE` in the HTML. Some values are
**assumptions that need checking**:

* seats for every course except CDA (24)
* mode for every course except CDA (Offline)
* how often batches run (`every`, in months)

When a course is added or changed on the portal, update `CATALOGUE`.
Alternatively, add an `action=courses` endpoint that returns the same shape and
load it in place of the constant.

---

## 5. Login and hosting

**Recommended:** serve the dashboard from inside the Moodle site, for example at
`/local/nielitregistration/dashboard.php`, which simply outputs the HTML file. Then:

* the dashboard and the API share the same origin, so no CORS setup is needed;
* staff are already logged in to Moodle, so `action=students` can call
  `require_login()` and `require_capability('local/nielitregistration:viewdashboard', $context)`;
* the dashboard's own Login button can redirect to the Moodle login page
  instead of using `loginUrl`.

If the dashboard is hosted elsewhere, allow CORS **only** for that origin, with
credentials, on the API.

> The demo account in the HTML (`admin` / `demo123`) exists only for the
> prototype. It must not be used once real data is connected — access must be
> checked on the server.

---

## 6. Privacy rules

* `action=rows`, `action=batches` and `action=courses` must **never** include names, phone numbers,
  email addresses, Aadhaar / ID numbers, caste certificate details or payment
  transaction IDs.
* Names and phone numbers come only from `action=students`, and only for staff.
* If the dashboard is shown publicly, consider hiding any count below 5 for a
  single district, category or batch combination, so that individuals can't be identified.

---

## 7. Example server code (Moodle PHP sketch)

Table and column names below are placeholders. Map them to the plugin's real tables.

```php
<?php
require_once(__DIR__ . '/../../../config.php');
$action = required_param('action', PARAM_ALPHA);
header('Content-Type: application/json');

switch ($action) {
  case 'rows':
  case 'changes':
    $since = optional_param('since', 0, PARAM_INT);           // ms
    $sql = "SELECT a.id, c.shortname AS course, c.idnumber AS courseid, b.label AS batch,
                   b.startdate, s.gender, s.category, s.pwd, s.dob, s.district, s.zone, s.state,
                   s.area, s.qualification, c.mode, s.timecreated, a.timesubmitted, a.status,
                   a.dropstage, a.attendance, a.finalscore, a.fee, a.exempt, a.paystatus,
                   a.feepaid, a.timemodified
              FROM {nielit_application} a
              JOIN {nielit_student} s ON s.id = a.studentid
              JOIN {nielit_batch} b   ON b.id = a.batchid
              JOIN {nielit_course} c  ON c.id = b.courseid
             WHERE a.timemodified > :since";
    $recs = $DB->get_records_sql($sql, ['since' => intdiv($since, 1000)]);
    echo json_encode(array_values(array_map('nielit_dashboard_row', $recs)));   // map to §3 shape
    break;

  case 'students':
    require_login();
    require_capability('local/nielitregistration:viewdashboard', context_system::instance());
    $out = [];
    foreach ($DB->get_records('nielit_student', null, '', 'id, firstname, lastname, phone') as $s) {
      $out['NAHM' . $s->id] = ['name' => "$s->firstname $s->lastname", 'mobile' => $s->phone];
    }
    echo json_encode($out);
    break;
}
```

---

## 8. Checklist before going live

- [ ] `action=rows` returns the §3 shape (compare with `data/students.json`); the dashboard loads with no console errors
- [ ] Counts on the Home tab match a manual count from the portal admin
- [ ] Live mode: submit a test application → it appears in **Live activity** within `livePollMs`
- [ ] Staff-only data is refused when not logged in (test in a private window)
- [ ] `CATALOGUE` seats, modes and batch frequency checked against the real schedule
- [ ] `TARGETS` set to the sanctioned numbers for the year
- [ ] Official NIELIT / MeitY logo files placed in the two logo boxes
