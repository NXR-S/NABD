/* =====================================================================
   DEMO LINK — connects register.html (student demo) to the dashboard.
   ---------------------------------------------------------------------
   The registration site and the dashboard live on DIFFERENT GitHub accounts
   (different web addresses), so they talk through the ntfy.sh public relay
   (free, no account). Anyone who knows the topic name can read these
   messages — DEMO DATA ONLY. (Same-browser messages are also sent, for when
   both pages happen to share an address.)
   In production this whole file goes away: the portal saves to the database
   and the dashboard reads it through the API (see docs/integration-guide.md).
   ===================================================================== */
const DEMO = {
  /* ---- the two sites (one per GitHub account) — EDIT THESE TWO LINES ---- */
  dashboardUrl: 'https://nxr-s.github.io/NABD/',                          // dashboard site (account 1)
  registerUrl:  'https://YOUR-SECOND-ACCOUNT.github.io/nabd-registration/', // registration site (account 2)
  /* ---- relay: carries registrations between the two sites ---- */
  topic: 'nabd-demo-303bb4860f17',     // MUST be identical in both repos; change both to start a fresh demo
  relay: 'https://ntfy.sh',            // free public relay, no account
  replayHours: 12,                     // dashboard re-loads demo registrations from the last N hours
  storeKey: 'nabd-demo-rows',
};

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

/* ---------- sending ---------- */
const demoBC = ('BroadcastChannel' in window) ? new BroadcastChannel('nabd-demo') : null;
function demoStoreRow(row, contact) {
  try { const all = JSON.parse(localStorage.getItem(DEMO.storeKey) || '{}'); all[row.id] = { row, contact }; localStorage.setItem(DEMO.storeKey, JSON.stringify(all)); } catch (e) {}
}
async function demoPublish(row, contact) {
  const msg = { kind: 'nabd-demo', row, contact };
  demoStoreRow(row, contact);
  if (demoBC) demoBC.postMessage(msg);
  let relayed = false;
  if (DEMO.relay) {
    try { const r = await fetch(`${DEMO.relay}/${DEMO.topic}`, { method: 'POST', body: JSON.stringify(msg) }); relayed = r.ok; } catch (e) { console.warn('relay failed', e); }
  }
  return { relayed };
}

/* ---------- receiving (dashboard) ---------- */
function demoParse(text) { try { const m = JSON.parse(text); return m && m.kind === 'nabd-demo' && m.row ? m : null; } catch (e) { return null; } }
function demoSubscribe(onMsg, onState) {
  if (demoBC) demoBC.onmessage = e => { if (e.data && e.data.kind === 'nabd-demo') onMsg(e.data); };
  addEventListener('storage', e => { if (e.key === DEMO.storeKey && e.newValue) { /* other tab wrote — BroadcastChannel already delivered it */ } });
  if (!DEMO.relay || !('EventSource' in window)) { onState && onState('local'); return; }
  const es = new EventSource(`${DEMO.relay}/${DEMO.topic}/sse`);
  es.onopen = () => onState && onState('relay');
  es.onerror = () => onState && onState('local');
  es.onmessage = e => { try { const ev = JSON.parse(e.data); const m = ev.event === 'message' ? demoParse(ev.message) : null; if (m) onMsg(m); } catch (err) {} };
}
async function demoReplay() {
  const out = {};
  try { Object.assign(out, JSON.parse(localStorage.getItem(DEMO.storeKey) || '{}')); } catch (e) {}
  if (DEMO.relay) {
    try {
      const r = await fetch(`${DEMO.relay}/${DEMO.topic}/json?poll=1&since=${DEMO.replayHours}h`);
      if (r.ok) (await r.text()).split('\n').forEach(line => { try { const ev = JSON.parse(line); const m = ev.event === 'message' ? demoParse(ev.message) : null;
        if (m && (!out[m.row.id] || out[m.row.id].row.ts < m.row.ts)) out[m.row.id] = { row: m.row, contact: m.contact }; } catch (e) {} });
    } catch (e) { console.warn('relay replay failed', e); }
  }
  return Object.values(out);
}
function demoClearLocal() { try { localStorage.removeItem(DEMO.storeKey); } catch (e) {} }
