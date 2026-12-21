/* =====================================================================
   DEMO LINK — carries registrations from the registration site to the dashboard.
   ---------------------------------------------------------------------
   The two sites live on different GitHub accounts (different web addresses),
   so they need a shared place in the middle. Two options:
     • 'firebase' (recommended): a free Firebase Realtime Database. Reliable, works on any network,
                                 keeps demo registrations until you delete them.
     • 'ntfy'                  : the ntfy.sh public relay. No signup, but some networks block it.
   THIS FILE MUST BE IDENTICAL IN BOTH REPOS.
   DEMO DATA ONLY: anyone with the database URL / topic name can read it.
   In production this file goes away: the real portal saves to the database and
   the dashboard reads it through the API (see docs/integration-guide.md).
   ===================================================================== */
const DEMO = {
  dashboardUrl: 'https://nxr-s.github.io/NABD/',                        // dashboard site (account 1)
  registerUrl:  'https://souradeepdatt.github.io/NABD-REGISTRATION/',   // registration site (account 2)

  backend: 'firebase',                                                  // 'firebase' or 'ntfy'
  firebaseUrl: 'https://nabd-demo-dd875-default-rtdb.asia-southeast1.firebasedatabase.app',                  // e.g. https://nabd-demo-default-rtdb.asia-southeast1.firebasedatabase.app
  relay: 'https://ntfy.sh',                                             // used only when backend is 'ntfy'

  topic: 'nabd-demo-303bb4860f17',     // the folder / channel name (same in both repos)
  replayHours: 12,                     // ntfy only: how far back the dashboard re-loads
  storeKey: 'nabd-demo-rows',
};
const demoFb = () => DEMO.backend === 'firebase' && /^https:\/\//.test(DEMO.firebaseUrl) ? DEMO.firebaseUrl.replace(/\/+$/, '') : null;
const demoMode = () => demoFb() ? 'firebase' : (DEMO.backend === 'ntfy' && DEMO.relay ? 'ntfy' : 'local');

const DEMO_ZONES = {
  'Central Gujarat': ['Ahmedabad','Kheda','Anand','Vadodara','Panchmahal','Dahod','Mahisagar','Chhota Udaipur'],
  'North Gujarat': ['Gandhinagar','Mehsana','Patan','Banaskantha','Vav-Tharad','Sabarkantha','Aravalli'],
  'South Gujarat': ['Surat','Bharuch','Narmada','Navsari','Valsad','Tapi','Dang'],
  'Saurashtra': ['Rajkot','Bhavnagar','Jamnagar','Junagadh','Amreli','Porbandar','Surendranagar','Morbi','Botad','Gir Somnath','Devbhumi Dwarka'],
  'Kutch': ['Kutch'],
  'Outside Gujarat': ['Rajasthan','Madhya Pradesh','Maharashtra','Uttar Pradesh','Other state'],
};
const demoZoneOf = d => Object.keys(DEMO_ZONES).find(z => DEMO_ZONES[z].includes(d)) || 'Outside Gujarat';
const demoPad = n => String(n).padStart(2, '0');
const demoFmt = d => `${d.getFullYear()}-${demoPad(d.getMonth() + 1)}-${demoPad(d.getDate())}`;
const demoAgeGroup = a => a < 18 ? 'Below 18' : a <= 22 ? '18–22' : a <= 27 ? '23–27' : a <= 35 ? '28–35' : 'Above 35';

/* Next batch of a course that is still taking applications */
function demoNextBatch(batches, course) {
  const t = demoFmt(new Date());
  const mine = batches.filter(b => b.course === course.short).sort((a, b) => a.start < b.start ? -1 : 1);
  return mine.find(b => b.applyBy >= t) || mine.find(b => b.start > t) || mine[mine.length - 1];
}

/* Builds a row in exactly the same shape as data/students.json */
function demoBuildRow(f, course, batch, status, prev) {
  const now = new Date(), today = demoFmt(now);
  const exempt = course.freeSCST && (f.category === 'SC' || f.category === 'ST');
  const r = Object.assign({}, prev || {}, {
    id: prev ? prev.id : 'DEMO-' + now.getTime().toString(36).toUpperCase(),
    course: course.short, courseId: course.id, batch: batch.label, batchStart: batch.start,
    gender: f.gender, category: f.category, pwd: f.pwd, age: +f.age, ageGroup: demoAgeGroup(+f.age),
    district: f.district, zone: demoZoneOf(f.district), state: demoZoneOf(f.district) === 'Outside Gujarat' ? f.district : 'Gujarat',
    area: f.area, qual: f.qual, mode: course.mode,
    regDate: prev ? prev.regDate : today,
    appliedDate: status === 'Registered' ? null : (prev && prev.appliedDate) || today,
    status, dropStage: status === 'Dropped' ? 'Cancelled' : '',
    attendance: null, marks: null, fee: course.fee, exempt: exempt ? 'Yes' : 'No',
    updated: today, ts: now.getTime(), demo: true,
  });
  r.applied = status !== 'Registered';
  r.admitted = status === 'Admitted';
  r.started = r.finished = r.certified = false;
  r.pay = status === 'Registered' ? 'Not applied' : status === 'Dropped' ? 'Cancelled' : exempt ? 'SC/ST free' : status === 'Admitted' ? 'Paid' : (f.paid ? 'Paid' : 'Payment pending');
  r.feePaid = r.pay === 'Paid' ? course.fee : 0;
  r.waived = r.pay === 'SC/ST free' && r.admitted ? course.fee : 0;
  r.pendingAmt = r.pay === 'Payment pending' ? course.fee : 0;
  return r;
}

/* ---------- connection check (used by both pages) ---------- */
async function demoCheck() {
  try {
    if (demoMode() === 'firebase') { const r = await fetch(`${demoFb()}/${DEMO.topic}.json?shallow=true`); return { ok: r.ok, mode: 'firebase', status: r.status }; }
    if (demoMode() === 'ntfy') { const r = await fetch(`${DEMO.relay}/${DEMO.topic}/json?poll=1&since=1m`); return { ok: r.ok, mode: 'ntfy', status: r.status }; }
  } catch (e) { return { ok: false, mode: demoMode(), error: String(e) }; }
  return { ok: false, mode: 'local' };
}

/* ---------- sending ---------- */
const demoBC = ('BroadcastChannel' in window) ? new BroadcastChannel('nabd-demo') : null;
function demoStoreRow(row, contact) {
  try { const all = JSON.parse(localStorage.getItem(DEMO.storeKey) || '{}'); all[row.id] = { row, contact }; localStorage.setItem(DEMO.storeKey, JSON.stringify(all)); } catch (e) {}
}
async function demoPublish(row, contact) {
  const msg = { kind: 'nabd-demo', row, contact };
  demoStoreRow(row, contact);
  if (demoBC) demoBC.postMessage(msg);
  let relayed = false, error = '';
  try {
    if (demoMode() === 'firebase') {
      const r = await fetch(`${demoFb()}/${DEMO.topic}/${encodeURIComponent(row.id)}.json`, { method: 'PUT', body: JSON.stringify(msg) });
      relayed = r.ok; if (!r.ok) error = `Firebase answered HTTP ${r.status}${r.status === 401 ? ' (check the database Rules)' : ''}`;
    } else if (demoMode() === 'ntfy') {
      const r = await fetch(`${DEMO.relay}/${DEMO.topic}`, { method: 'POST', body: JSON.stringify(msg) });
      relayed = r.ok; if (!r.ok) error = `ntfy answered HTTP ${r.status}`;
    } else error = 'No shared database configured (set DEMO.firebaseUrl)';
  } catch (e) { error = String(e.message || e); console.warn('demo publish failed', e); }
  return { relayed, error };
}

/* ---------- receiving (dashboard) ---------- */
const demoIsMsg = m => m && m.kind === 'nabd-demo' && m.row && m.row.id;
function demoParse(text) { try { const m = JSON.parse(text); return demoIsMsg(m) ? m : null; } catch (e) { return null; } }
// onMsg(msg, quiet) — quiet=true for the initial load of existing registrations
function demoSubscribe(onMsg, onState) {
  if (demoBC) demoBC.onmessage = e => { if (demoIsMsg(e.data)) onMsg(e.data, false); };
  const state = s => onState && onState(s);
  if (!('EventSource' in window) || demoMode() === 'local') { state('local'); return; }
  if (demoMode() === 'firebase') {
    let first = true;
    const es = new EventSource(`${demoFb()}/${DEMO.topic}.json`);
    const handle = (e, isPatch) => {
      let p; try { p = JSON.parse(e.data); } catch (err) { return; }
      if (!p || p.data == null) return;
      if (p.path === '/') { Object.values(p.data).forEach(m => { if (demoIsMsg(m)) onMsg(m, first && !isPatch); }); first = false; }
      else if (demoIsMsg(p.data)) onMsg(p.data, false);
      else if (isPatch) Object.values(p.data).forEach(m => { if (demoIsMsg(m)) onMsg(m, false); });
    };
    es.addEventListener('put', e => { state('relay'); handle(e, false); });
    es.addEventListener('patch', e => handle(e, true));
    es.addEventListener('cancel', () => state('denied'));
    es.addEventListener('auth_revoked', () => state('denied'));
    es.onopen = () => state('relay');
    es.onerror = () => state('local');
    return;
  }
  const es = new EventSource(`${DEMO.relay}/${DEMO.topic}/sse`);
  es.onopen = () => state('relay');
  es.onerror = () => state('local');
  es.onmessage = e => { try { const ev = JSON.parse(e.data); const m = ev.event === 'message' ? demoParse(ev.message) : null; if (m) onMsg(m, false); } catch (err) {} };
}
// Existing registrations at start-up (Firebase sends them through demoSubscribe instead)
async function demoReplay() {
  const out = {};
  try { Object.assign(out, JSON.parse(localStorage.getItem(DEMO.storeKey) || '{}')); } catch (e) {}
  if (demoMode() === 'ntfy') {
    try {
      const r = await fetch(`${DEMO.relay}/${DEMO.topic}/json?poll=1&since=${DEMO.replayHours}h`);
      if (r.ok) (await r.text()).split('\n').forEach(line => { try { const ev = JSON.parse(line); const m = ev.event === 'message' ? demoParse(ev.message) : null;
        if (m && (!out[m.row.id] || out[m.row.id].row.ts < m.row.ts)) out[m.row.id] = { row: m.row, contact: m.contact }; } catch (e) {} });
    } catch (e) { console.warn('relay replay failed', e); }
  }
  return Object.values(out);
}
function demoClearLocal() { try { localStorage.removeItem(DEMO.storeKey); } catch (e) {} }
// Deletes ALL demo registrations for everyone (Firebase only)
async function demoClearAll() { if (demoMode() !== 'firebase') return false; const r = await fetch(`${demoFb()}/${DEMO.topic}.json`, { method: 'DELETE' }); return r.ok; }
