'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../core.js');
const MIN = 60000, T0 = 1.8e12;
const make = (over) => C.start(Object.assign({ programId: 'relax', minutes: 40, targetF: 130 }, over), T0);

test('never exceeds the factory 60 minute and 158F limits', () => {
  const s = make({ minutes: 480, targetF: 200 });
  assert.equal(s.minutes, 60); assert.equal(s.targetF, 158);
  assert.ok(C.PROGRAMS.every((p) => p.minutes <= 60));
});
test('bad input falls back to a safe value', () => {
  for (const v of [NaN, undefined, null, '', 'abc', Infinity]) {
    assert.equal(C.clampMinutes(v), 30); assert.equal(C.clampTemp(v), 130);
  }
});
test('counts down by timestamp and stops at zero', () => {
  const s = make();
  assert.equal(C.remainingMs(s, T0 + 10 * MIN), 30 * MIN);
  assert.equal(C.isDone(s, T0 + 40 * MIN - 1), false);
  assert.equal(C.isDone(s, T0 + 40 * MIN), true);
  assert.equal(C.remainingMs(s, T0 + 900 * MIN), 0);
});
test('paused time does not count, across repeated pauses', () => {
  let s = C.pause(make(), T0 + 10 * MIN);
  assert.equal(C.remainingMs(s, T0 + 25 * MIN), 30 * MIN);
  s = C.pause(s, T0 + 20 * MIN);              // second pause is a no-op
  s = C.resume(s, T0 + 25 * MIN);
  s = C.resume(C.pause(s, T0 + 30 * MIN), T0 + 32 * MIN);
  assert.equal(C.remainingMs(s, T0 + 32 * MIN), 25 * MIN);
  assert.equal(C.endsAt(s, T0 + 32 * MIN), T0 + 57 * MIN);
});
test('a clock moved backwards does not add time', () => {
  assert.equal(C.remainingMs(make(), T0 - 5 * MIN), 40 * MIN);
});
test('a session left open overnight is recorded at its planned length', () => {
  assert.deepEqual(C.toRecord(make(), T0 + 600 * MIN),
    { programId: 'relax', name: 'Relaxation', targetF: 130, startedAt: T0, minutes: 40, completed: true });
});
test('history drops accidental taps, puts newest first and is bounded', () => {
  assert.equal(C.addRecord([], C.toRecord(make(), T0 + 5000)).length, 0);
  let h = [];
  for (let i = 0; i < 510; i++) h = C.addRecord(h, { startedAt: i, minutes: 10 });
  assert.equal(h.length, 500); assert.equal(h[0].startedAt, 509);
});
test('seven day total excludes older sessions', () => {
  const day = 24 * 60 * MIN;
  const h = [{ startedAt: T0 - day, minutes: 30 }, { startedAt: T0 - 6 * day, minutes: 45 }, { startedAt: T0 - 8 * day, minutes: 60 }];
  assert.deepEqual(C.lastSevenDays(h, T0), { sessions: 2, minutes: 75 });
});
test('damaged saved data is rejected and limits are reapplied', () => {
  for (const bad of [null, {}, { startedAt: 'x' }, Object.assign(make(), { pausedAt: 'x' })]) assert.equal(C.reviveSession(bad), null);
  assert.equal(C.reviveSession(Object.assign(make(), { minutes: 999 })).minutes, 60);
  assert.deepEqual(C.reviveSession(JSON.parse(JSON.stringify(make()))), make());
  assert.deepEqual(C.reviveHistory('nope'), []); assert.equal(C.reviveHistory([null, { startedAt: 1, minutes: 2, targetF: 3 }]).length, 1);
});
test('dial positions map to minutes', () => {
  assert.equal(C.minutesFromPoint(1, 0), 15); assert.equal(C.minutesFromPoint(0, 1), 30);
  assert.equal(C.minutesFromPoint(-1, 0), 45); assert.equal(C.minutesFromPoint(0, -1), 60);
  assert.equal(C.minutesFromPoint(0.05, -1), 60);  // within half a minute of the top
  assert.equal(C.minutesFromPoint(0.2, -1), 5);    // 2 minutes, raised to the minimum
});
test('formatting', () => {
  assert.equal(C.formatClock(40 * MIN), '40:00'); assert.equal(C.formatClock(61500), '1:02'); assert.equal(C.formatClock(-5), '0:00');
  assert.equal(C.formatDuration(45), '45 min'); assert.equal(C.formatDuration(60), '1 h'); assert.equal(C.formatDuration(112), '1 h 52 min');
});

const at = (y, mo, d, h, m) => new Date(y, mo - 1, d, h, m).getTime();
const WED = at(2026, 12, 23, 12, 0);  // a Wednesday
const plan = (over) => C.makePlan(Object.assign({ id: 'p1', name: 'Relaxation', minutes: 40, targetF: 130, roomF: 70, hour: 19, minute: 0, days: [1, 4] }, over), WED);

test('custom programs stay inside the limits and keep their name in history', () => {
  const p = C.makeProgram({ id: 'c1', name: '  Evening  ', minutes: 999, targetF: 999, far: 99, mid: -2, near: 1 });
  assert.deepEqual([p.name, p.minutes, p.targetF, p.infrared], ['Evening', 60, 158, 'Far 10, mid 0, near on']);
  assert.equal(C.makeProgram({ id: 'c2', name: ' ' }).name, 'My program');
  const s = C.start({ program: p, minutes: 20, targetF: 120 }, T0);
  assert.equal(C.reviveSession(JSON.parse(JSON.stringify(s))).name, 'Evening');
  assert.equal(C.toRecord(s, T0 + 20 * MIN).name, 'Evening');
  assert.equal(C.revivePrograms([null, p, 5]).length, 1);
});
test('sessions saved by the earlier version still open', () => {
  const old = { programId: 'detox', minutes: 37, targetF: 130, startedAt: T0, pausedAt: null, pausedMs: 0 };
  assert.equal(C.reviveSession(old).name, 'Detoxification');
});
test('preheat estimate and its warnings', () => {
  assert.equal(C.preheatMinutes(70, 115), 45); assert.equal(C.preheatMinutes(40, 150), 60); assert.equal(C.preheatMinutes(98, 100), 15);
  const i = C.planInfo(plan(), WED);
  assert.deepEqual([i.preheat, i.minutesTo100, i.mayFallShort, i.needsPanelReset], [60, 30, false, true]);
  assert.equal(C.planInfo(plan({ roomF: 60 }), WED).mayFallShort, true);
  assert.equal(i.readyAt, at(2026, 12, 24, 19, 0)); assert.equal(i.heatAt, at(2026, 12, 24, 18, 0));
});
test('a weekly plan skips to the next day once heat-on time has passed', () => {
  assert.equal(C.planInfo(plan(), at(2026, 12, 24, 18, 30)).readyAt, at(2026, 12, 28, 19, 0));
});
test('one-time plans get a date and expire', () => {
  assert.equal(plan({ days: [] }).onceAt, at(2026, 12, 23, 19, 0));
  assert.equal(plan({ days: [], hour: 9 }).onceAt, at(2026, 12, 24, 9, 0));
  const saved = JSON.parse(JSON.stringify([plan({ days: [] }), plan()]));
  assert.equal(C.revivePlans(saved, WED).length, 2); assert.equal(C.revivePlans(saved, WED + 864e5).length, 1);
  assert.deepEqual(C.revivePlans('x', WED), []);
});
test('calendar file repeats, alerts, and moves heat-on to the day before when needed', () => {
  const ics = C.toCalendar(plan(), WED);
  assert.match(ics, /DTSTART:20261224T180000\r\nDTEND:20261224T190000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,TH/);
  assert.equal(ics.match(/BEGIN:VALARM/g).length, 2);
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.match(ics.replace(/\r\n /g, ''), /DESCRIPTION:Set the Sunlighten panel to 130\u00b0F for Relaxation\./);
  const late = C.toCalendar(plan({ hour: 0, minute: 30, days: [0, 1] }), WED);
  assert.match(late, /DTSTART:20261226T233000[\s\S]*?BYDAY=SA,SU[\s\S]*DTSTART:20261227T003000[\s\S]*?BYDAY=SU,MO/);
  assert.doesNotMatch(C.toCalendar(plan({ days: [] }), WED), /RRULE/);
  assert.match(C.toCalendar(plan({ name: 'A, b; c' }), WED).replace(/\r\n /g, ''), /for A\\, b\\; c\./);
  assert.match(C.googleLink(plan(), WED), /dates=20261224T180000\/20261224T190000.*recur=RRULE%3AFREQ/);
});
test('daily minutes cover seven calendar days, today last', () => {
  const d = C.dailyMinutes([{ startedAt: WED, minutes: 40 }, { startedAt: at(2026, 12, 23, 0, 0), minutes: 10 }, { startedAt: at(2026, 12, 17, 0, 0), minutes: 5 }, { startedAt: at(2026, 12, 16, 23, 59), minutes: 99 }], WED);
  assert.deepEqual(d.map((x) => x.minutes), [5, 0, 0, 0, 0, 0, 50]); assert.equal(d[6].day, 3);
});
test('the soonest plan shows, and knows when the heat should be on', () => {
  const early = plan({ id: 'a', days: [], hour: 15 }), weekly = plan({ id: 'b' });
  let up = C.nextUp([weekly, early], WED);
  assert.deepEqual([up.plan.id, up.heating, up.heatAt], ['a', false, at(2026, 12, 23, 14, 0)]);
  assert.equal(C.nextUp([weekly, early], at(2026, 12, 23, 14, 0)).heating, true);
  up = C.nextUp([weekly, early], at(2026, 12, 23, 15, 0));
  assert.equal(up.plan.id, 'b'); assert.equal(up.readyAt, at(2026, 12, 24, 19, 0));
  assert.equal(C.nextUp([], WED), null);
});
test('a backup restores everything once, and never removes what is there', () => {
  const rec = (n) => ({ programId: 'relax', name: 'Relaxation', targetF: 130, startedAt: WED - n * 864e5, minutes: 30, completed: true });
  const theirs = { history: [rec(1), rec(2)], programs: [C.makeProgram({ id: 'c1', name: 'Mine' })], plans: [plan()] };
  const file = C.toBackup(theirs, WED), mine = { history: [rec(0), rec(1)], programs: [], plans: [] };
  const one = C.mergeBackup(mine, file, WED), two = C.mergeBackup(one, file, WED);
  assert.deepEqual(one.history, [rec(0), rec(1), rec(2)]); assert.deepEqual([one.programs.length, one.plans.length], [1, 1]);
  assert.deepEqual(two, one);
});
test('files that are not backups, or were tampered with, do no harm', () => {
  const none = { history: [], programs: [], plans: [] };
  for (const bad of ['', 'x', 'null', '[]', '{"app":"other"}']) assert.equal(C.mergeBackup(none, bad, WED), null);
  const odd = JSON.stringify({ app: 'sauna-timer', history: [{ startedAt: 1, minutes: 9999, targetF: 1 }, { startedAt: 2, minutes: 5, targetF: 900, name: {} }], programs: [{ id: 'z', minutes: 900 }], plans: 'x' });
  const m = C.mergeBackup(none, odd, WED);
  assert.deepEqual(m.history.map((r) => [r.minutes, r.targetF, r.name]), [[5, 158, 'Quick mode']]); assert.equal(m.programs[0].minutes, 60); assert.deepEqual(m.plans, []);
});
