#!/usr/bin/env node
// Makes the DUMMY data "move", like a real portal would:
//   1. opens the next batch for any course with no upcoming batch
//   2. advances statuses as dates pass (seat confirmed -> in training -> completed -> certified)
//   3. adds a few new registrations / applications / seat confirmations
// Run it by hand (node scripts/simulate.js) or let the GitHub Action run it on a schedule.
//   node scripts/simulate.js --events 8     -> more new activity in one run
'use strict';
const L = require('./lib');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const EVENTS = +arg('events', 2 + Math.floor(Math.random() * 5));
const T = L.today(), NOW = Date.now();

const { courses } = L.readJSON('courses.json');
const C = Object.fromEntries(courses.map(c => [c.short, c]));
const bj = L.readJSON('batches.json'), sj = L.readJSON('students.json'), cj = L.readJSON('student-contacts.json');
const batches = bj.batches, rows = sj.rows, contacts = cj.contacts;
const B = () => Object.fromEntries(batches.map(b => [b.label, b]));
L.setNextId(Math.max(...rows.map(r => +r.id.replace(/\D/g, ''))) + 1);

const log = [];
const touch = (r, status, extra = {}) => { Object.assign(r, extra, { status, updated: L.fmt(T), ts: NOW - Math.floor(Math.random() * 60000) }); L.finalise(r, C[r.course]); };

// 1. keep at least one upcoming batch per course
courses.forEach(c => {
  const mine = batches.filter(b => b.course === c.short).sort((a, b) => a.start < b.start ? -1 : 1);
  const last = mine[mine.length - 1];
  if (last && L.D(last.start) <= L.addDays(T, 20)) {
    const d = L.D(last.start); d.setMonth(d.getMonth() + c.every);
    if (!batches.some(b => b.start === L.fmt(d) && b.course === c.short)) { batches.push(L.makeBatch(c, L.fmt(d))); log.push(`opened batch ${c.code} ${L.fmt(d)}`); }
  }
});
batches.sort((a, b) => a.start < b.start ? -1 : 1);
const BATCH = B();

// 2. advance statuses with the calendar
let aged = 0;
rows.forEach(r => {
  const b = BATCH[r.batch]; if (!b) return;
  const S = L.D(b.start), E = L.D(b.end);
  if (T >= S && r.status === 'Admitted') { touch(r, 'Ongoing', { attendance: Math.round(L.clamp(L.gauss(84, 8), 10, 100)) }); aged++; }
  else if (T >= S && (r.status === 'Pending' || r.status === 'Registered')) { touch(r, 'Dropped', { dropStage: r.status === 'Pending' ? 'Not admitted' : 'Cancelled' }); aged++; }
  if (T >= E && r.status === 'Ongoing') { touch(r, 'Completed'); aged++; }
  if (r.status === 'Completed' && r.marks == null && L.dayDiff(E, T) >= 14) {
    if (Math.random() < 0.88) touch(r, 'Certified', { marks: Math.round(L.clamp(L.gauss(70, 10), 50, 99)) });
    else { r.marks = Math.round(L.clamp(L.gauss(42, 6), 20, 49)); r.ts = NOW; r.updated = L.fmt(T); }
    aged++;
  }
});
if (aged) log.push(`${aged} status changes from dates passing`);

// 3. new activity in upcoming batches
const upcoming = () => batches.filter(b => L.D(b.start) > T && L.D(b.applyBy) >= T);
const seatsTaken = b => rows.filter(r => r.batch === b.label && L.HELD_SEAT.includes(r.status)).length;
for (let i = 0; i < EVENTS; i++) {
  const up = upcoming(); if (!up.length) break;
  const roll = Math.random();
  if (roll < 0.5) {                                        // new registration / application
    const b = up[Math.floor(Math.random() * up.length)], c = C[b.course];
    const status = Math.random() < 0.45 ? 'Registered' : 'Pending';
    const { row, contact } = L.makeStudent(b, c, T, { status, applied: T, reg: T, ts: NOW - Math.floor(Math.random() * 60000) });
    rows.push(row); contacts[row.id] = contact; log.push(`new ${status.toLowerCase()} · ${b.label} · ${row.district}`);
  } else if (roll < 0.8) {                                 // seat confirmed
    const p = rows.filter(r => r.status === 'Pending' && up.some(b => b.label === r.batch) && seatsTaken(BATCH[r.batch]) < BATCH[r.batch].seats);
    if (p.length) { const r = p[Math.floor(Math.random() * p.length)]; touch(r, 'Admitted', { pay: '' }); log.push(`seat confirmed · ${r.batch}`); }
  } else {                                                 // registered -> applied
    const p = rows.filter(r => r.status === 'Registered' && up.some(b => b.label === r.batch));
    if (p.length) { const r = p[Math.floor(Math.random() * p.length)]; touch(r, 'Pending', { appliedDate: L.fmt(T), pay: '' }); log.push(`application submitted · ${r.batch}`); }
  }
}

const now = new Date().toISOString();
bj.updatedAt = now; sj.updatedAt = now; sj.count = rows.length;
L.writeJSON('batches.json', bj, true);
L.writeJSON('students.json', sj);
L.writeJSON('student-contacts.json', cj);
console.log(`${rows.length} applications · ${log.length ? log.join('\n  ') : 'no changes'}`);
