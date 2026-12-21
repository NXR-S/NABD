#!/usr/bin/env node
// Creates a fresh DUMMY dataset in data/.
//   node scripts/generate-data.js                 -> ~850 applications
//   node scripts/generate-data.js --count 500     -> ~500
//   node scripts/generate-data.js --count 1000 --seed 7 --from 2025-07-01
'use strict';
const L = require('./lib');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const TARGET = +arg('count', 850);
const SEED = +arg('seed', 20261221);
const FROM = arg('from', '2025-07-01');
const T = L.today();

const { courses } = L.readJSON('courses.json');
const C = Object.fromEntries(courses.map(c => [c.short, c]));

// Batches: from each course's next start date back to FROM, every N months.
const batches = [];
courses.forEach(c => {
  const d = L.D(c.next);
  while (L.fmt(d) >= FROM) { batches.push(L.makeBatch(c, L.fmt(d))); if (c.firstBatch) break; d.setMonth(d.getMonth() - c.every); }
});
// Registration for the following batch opens ~3 weeks before the current one starts.
courses.forEach(c => {
  const last = batches.filter(b => b.course === c.short).sort((a, b) => a.start < b.start ? -1 : 1).pop();
  if (last && L.D(last.start) <= L.addDays(T, 20)) { const d = L.D(last.start); d.setMonth(d.getMonth() + c.every); batches.push(L.makeBatch(c, L.fmt(d))); }
});
batches.sort((a, b) => a.start < b.start ? -1 : 1);

function build(scale) {
  L.setSeed(SEED); L.setNextId(24000);
  const rows = [], contacts = {};
  batches.forEach(b => {
    delete b._adm;
    const c = C[b.course], S = L.D(b.start);
    const n = S > T
      ? Math.round(c.pop * b.seats * (1.05 + L.rnd() * 0.5) * L.clamp(1 - (L.dayDiff(T, S) - 2) / 60, .35, 1))   // upcoming: demand grows toward the deadline
      : Math.round(b.seats * Math.min(1.05, c.pop) * (0.78 + L.rnd() * 0.32) * scale);                       // past / running batches
    for (let i = 0; i < n; i++) { const { row, contact } = L.makeStudent(b, c, T); rows.push(row); contacts[row.id] = contact; }
  });
  return { rows, contacts };
}

// Scale past batches so the total lands near --count.
let lo = 0.05, hi = 2, out = build(1);
for (let i = 0; i < 20 && Math.abs(out.rows.length - TARGET) > TARGET * 0.03; i++) {
  const mid = (lo + hi) / 2; out = build(mid);
  if (out.rows.length > TARGET) hi = mid; else lo = mid;
}
batches.forEach(b => delete b._adm);

const now = new Date().toISOString();
L.writeJSON('batches.json', { updatedAt: now, batches }, true);
L.writeJSON('students.json', { note: 'DUMMY DATA for the NIELIT Ahmedabad dashboard prototype — not real students', generatedAt: now, updatedAt: now, count: out.rows.length, rows: out.rows });
L.writeJSON('student-contacts.json', { note: 'DUMMY names/phones. In production this must come from a staff-only API, never a public file.', contacts: out.contacts });

const by = s => out.rows.filter(r => r.status === s).length;
console.log(`Wrote ${out.rows.length} applications across ${batches.length} batches (${batches.filter(b => L.D(b.start) > T).length} upcoming).`);
console.log(['Registered', 'Pending', 'Admitted', 'Ongoing', 'Completed', 'Certified', 'Dropped'].map(s => `${s} ${by(s)}`).join(' · '));
