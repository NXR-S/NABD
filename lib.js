// Shared helpers for generating and simulating dummy data.
// Everything here is DUMMY — replace data/*.json with real exports when the database is ready.
'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const readJSON = f => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'));
const writeJSON = (f, obj, pretty = false) =>
  fs.writeFileSync(path.join(DATA_DIR, f), JSON.stringify(obj, null, pretty ? 2 : 0) + '\n');

/* ---------- random (seedable) ---------- */
let seed = Date.now() % 2147483647;
function setSeed(s) { seed = s; }
function rnd() {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
const gauss = (m, sd) => m + sd * Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
function pick(w) { const k = Object.keys(w); let t = 0; k.forEach(x => t += w[x]); let r = rnd() * t; for (const x of k) { r -= w[x]; if (r <= 0) return x; } return k[k.length - 1]; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- dates (local, YYYY-MM-DD) ---------- */
const pad = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dayDiff = (a, b) => Math.round((b - a) / 864e5);
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------- reference data ---------- */
const ZONES = {
  'Central Gujarat': { Ahmedabad: 45, Kheda: 5, Anand: 6, Vadodara: 8, Panchmahal: 3, Dahod: 3, Mahisagar: 2, 'Chhota Udaipur': 2 },
  'North Gujarat': { Gandhinagar: 14, Mehsana: 7, Patan: 3, Banaskantha: 3, 'Vav-Tharad': 1, Sabarkantha: 3, Aravalli: 2 },
  'South Gujarat': { Surat: 6, Bharuch: 3, Narmada: 1, Navsari: 2, Valsad: 2, Tapi: 2, Dang: 1 },
  'Saurashtra': { Rajkot: 5, Bhavnagar: 4, Jamnagar: 3, Junagadh: 2, Amreli: 2, Porbandar: 1, Surendranagar: 3, Morbi: 2, Botad: 2, 'Gir Somnath': 1, 'Devbhumi Dwarka': 1 },
  'Kutch': { Kutch: 4 },
  'Outside Gujarat': { Rajasthan: 4, 'Madhya Pradesh': 3, Maharashtra: 2, 'Uttar Pradesh': 1 },
};
const TRIBAL = new Set(['Dahod', 'Dang', 'Tapi', 'Narmada', 'Panchmahal', 'Mahisagar', 'Chhota Udaipur', 'Banaskantha', 'Sabarkantha', 'Aravalli', 'Valsad', 'Navsari']);
const FN_M = ['Aarav', 'Vivaan', 'Harsh', 'Jay', 'Meet', 'Dhruv', 'Parth', 'Kunal', 'Rohan', 'Nirav', 'Yash', 'Raj', 'Kishan', 'Arjun', 'Vikram', 'Imran', 'Sahil', 'Mihir', 'Darshan', 'Tushar'];
const FN_F = ['Diya', 'Kavya', 'Riya', 'Pooja', 'Krupa', 'Nidhi', 'Heena', 'Bhavna', 'Ananya', 'Zeel', 'Priya', 'Janvi', 'Khushi', 'Nisha', 'Sneha', 'Ayesha', 'Tanvi', 'Mansi', 'Shruti', 'Dhara'];
const LN = ['Patel', 'Shah', 'Desai', 'Mehta', 'Parmar', 'Chauhan', 'Solanki', 'Vasava', 'Rathod', 'Joshi', 'Trivedi', 'Makwana', 'Gamit', 'Chaudhary', 'Prajapati', 'Pandya', 'Bhatt', 'Sheikh', 'Damor', 'Thakor'];
const ageGroupOf = a => a < 18 ? 'Below 18' : a <= 22 ? '18–22' : a <= 27 ? '23–27' : a <= 35 ? '28–35' : 'Above 35';
const HELD_SEAT = ['Admitted', 'Ongoing', 'Completed', 'Certified'];

/* ---------- batches ---------- */
function makeBatch(c, start) {
  const days = Math.ceil(c.hours / 3 * 7 / 5);            // ~3 h/day on weekdays
  const s = D(start), e = addDays(s, days);
  return { id: `${c.code}-${String(s.getFullYear()).slice(2)}${pad(s.getMonth() + 1)}`, label: `${c.code} · ${MON[s.getMonth()]} ${s.getFullYear()}`,
    course: c.short, courseId: c.id, start: fmt(s), end: fmt(e), applyBy: fmt(addDays(s, -2)), seats: c.seats };
}

/* ---------- one application row ---------- */
let NEXT_ID = 24000;
function setNextId(n) { NEXT_ID = n; }
function newId() { return 'NAHM' + (NEXT_ID++); }

// Fills milestone flags & fee fields from status — keeps every row self-consistent.
function finalise(r, c) {
  r.applied = r.status !== 'Registered';
  r.admitted = HELD_SEAT.includes(r.status) || r.dropStage === 'Training';
  r.started = ['Ongoing', 'Completed', 'Certified'].includes(r.status) || r.dropStage === 'Training';
  r.finished = r.status === 'Completed' || r.status === 'Certified';
  r.certified = r.status === 'Certified';
  const exempt = r.exempt === 'Yes';
  if (r.status === 'Registered') r.pay = 'Not applied';
  else if (r.status === 'Dropped' && r.dropStage !== 'Training') r.pay = 'Cancelled';
  else if (exempt) r.pay = 'SC/ST free';
  else if (r.status === 'Pending') r.pay = r.pay === 'Paid' ? 'Paid' : 'Payment pending';
  else r.pay = 'Paid';
  r.fee = c.fee;
  r.feePaid = r.pay === 'Paid' ? c.fee : 0;
  r.waived = r.pay === 'SC/ST free' && r.admitted ? c.fee : 0;
  r.pendingAmt = r.pay === 'Payment pending' ? c.fee : 0;
  return r;
}

function makeStudent(b, c, T, opts = {}) {
  const S = D(b.start), E = D(b.end);
  const zone = pick({ 'Central Gujarat': 70, 'North Gujarat': 32, 'South Gujarat': 15, 'Saurashtra': 22, 'Kutch': 4, 'Outside Gujarat': 9 });
  const district = pick(ZONES[zone]);
  const gender = pick(c.cat.startsWith('Semi') ? { Male: 68, Female: 31, Transgender: 1 } : { Male: 56, Female: 43, Transgender: 1 });
  const category = TRIBAL.has(district) ? pick({ ST: 45, GEN: 15, OBC: 22, SC: 10, EWS: 8 }) : pick({ GEN: 34, OBC: 32, SC: 12, ST: 7, EWS: 15 });
  const age = Math.round(clamp(c.code === 'PY' ? gauss(23, 6) : gauss(21.5, 3.5), 16, 50));
  const winStart = addDays(S, -50), winEnd = T < addDays(S, -2) ? T : addDays(S, -2);
  const applied = opts.applied || addDays(winStart, Math.floor(rnd() * Math.max(1, dayDiff(winStart, winEnd))));
  const reg = opts.reg || addDays(applied, -Math.floor(rnd() * 10));
  const exempt = c.freeSCST && (category === 'SC' || category === 'ST');

  let status, dropStage = '';
  const phase = T < S ? 'up' : T < E ? 'run' : 'done';
  if (opts.status) status = opts.status;
  else if (phase === 'up') { status = pick({ Registered: 14, Pending: 48, Admitted: 34, Dropped: 4 }); if (status === 'Dropped') dropStage = 'Cancelled'; if (status === 'Pending' && dayDiff(applied, T) > 14 && rnd() < .5) status = 'Admitted'; }
  else if (phase === 'run') { status = pick({ Ongoing: 86, Dropped: 14 }); if (status === 'Dropped') dropStage = rnd() < .55 ? 'Training' : 'Cancelled'; }
  else { status = dayDiff(E, T) <= 20 ? pick({ Completed: 86, Dropped: 14 }) : pick({ Certified: 80, Completed: 7, Dropped: 13 }); if (status === 'Dropped') dropStage = rnd() < .6 ? 'Training' : 'Cancelled'; }
  const holds = HELD_SEAT.includes(status) || dropStage === 'Training';
  if (holds && !opts.status) { if ((b._adm || 0) >= b.seats) { status = phase === 'up' ? 'Pending' : 'Dropped'; dropStage = phase === 'up' ? '' : 'Not admitted'; } else b._adm = (b._adm || 0) + 1; }

  const started = ['Ongoing', 'Completed', 'Certified'].includes(status) || dropStage === 'Training';
  let marks = null;
  if (status === 'Certified') marks = Math.round(clamp(gauss(70, 10), 50, 99));
  else if (status === 'Completed' && dayDiff(E, T) > 20) marks = Math.round(clamp(gauss(42, 6), 20, 49));
  const upd = { Registered: reg, Pending: applied, Admitted: addDays(applied, 1 + Math.floor(rnd() * 6)), Ongoing: S, Completed: E, Certified: addDays(E, 7 + Math.floor(rnd() * 14)),
    Dropped: dropStage === 'Training' ? addDays(S, Math.floor(rnd() * Math.max(1, Math.min(dayDiff(S, T), dayDiff(S, E))))) : addDays(applied, 5 + Math.floor(rnd() * 10)) }[status];
  const updated = upd > T ? T : upd;
  const id = newId();
  const row = {
    id, course: c.short, courseId: c.id, batch: b.label, batchStart: b.start,
    gender, category, pwd: rnd() < 0.03 ? 'Yes' : 'No', age, ageGroup: ageGroupOf(age), district, zone,
    state: zone === 'Outside Gujarat' ? district : 'Gujarat',
    area: pick(['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar'].includes(district) ? { Urban: 82, Rural: 18 } : { Urban: 35, Rural: 65 }),
    qual: pick(c.code === 'CDA' ? { '12th': 30, Diploma: 30, Graduate: 33, 'Post Graduate': 7 } : { '10th': 6, '12th': 30, Diploma: 18, Graduate: 36, 'Post Graduate': 10 }),
    mode: c.mode,
    regDate: fmt(reg > T ? T : reg), appliedDate: status === 'Registered' ? null : fmt(applied > T ? T : applied),
    status, dropStage,
    attendance: started ? Math.round(clamp(dropStage === 'Training' ? gauss(45, 15) : gauss(84, 8), 10, 100)) : null,
    marks, exempt: exempt ? 'Yes' : 'No', pay: status === 'Pending' && !exempt && rnd() < .28 ? 'Paid' : '',
    updated: fmt(updated),
    ts: opts.ts || Math.min(updated.getTime() + (9 + Math.floor(rnd() * 8)) * 3600000, Date.now() - 3600000 * (1 + rnd() * 4)),
  };
  finalise(row, c);
  const contact = { name: (gender === 'Female' ? FN_F : FN_M)[Math.floor(rnd() * 20)] + ' ' + LN[Math.floor(rnd() * 20)], mobile: '9' + String(Math.floor(rnd() * 1e9)).padStart(9, '0') };
  return { row, contact };
}

module.exports = { DATA_DIR, readJSON, writeJSON, setSeed, rnd, gauss, pick, clamp, pad, fmt, D, addDays, dayDiff, today, MON,
  ZONES, makeBatch, makeStudent, finalise, setNextId, newId, HELD_SEAT };
