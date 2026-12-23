/* Session rules and timing. No DOM access. ES5 only: the sauna tablet runs Android 4.4.2. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SaunaCore = factory(); }
}(this, function () {
  'use strict';

  // Factory defaults from the 2018 mPulse manual, used here as hard ceilings.
  var LIMITS = { minMinutes: 5, maxMinutes: 60, minF: 100, maxF: 158 };
  var MINUTE = 60000;
  var MAX_HISTORY = 500;

  // Durations and wavelengths: 2018 manual. Pain relief's duration is missing there,
  // so it comes from the KC100/KC150 guide. Quick mode is limited to 60 minutes.
  var PROGRAMS = [
    { id: 'quick', name: 'Quick mode', minutes: 60, infrared: 'Far, mid and near infrared' },
    { id: 'detox', name: 'Detoxification', minutes: 37, infrared: 'Far and mid infrared' },
    { id: 'relax', name: 'Relaxation', minutes: 40, infrared: 'Far, mid and near infrared' },
    { id: 'antiaging', name: 'Anti-aging', minutes: 30, infrared: 'Far and near infrared' },
    { id: 'cardio', name: 'Cardiovascular', minutes: 45, infrared: 'Far, mid and near infrared' },
    { id: 'weight', name: 'Weight loss', minutes: 30, infrared: 'Mid and far infrared' },
    { id: 'pain', name: 'Pain relief', minutes: 30, infrared: 'Far, mid and near infrared' }
  ];

  function clamp(value, lo, hi, fallback) {
    var n = Math.round(Number(value));
    if (value === null || value === '' || !isFinite(n)) { return fallback; }
    return Math.min(hi, Math.max(lo, n));
  }
  function clampMinutes(m) { return clamp(m, LIMITS.minMinutes, LIMITS.maxMinutes, 30); }
  function clampTemp(f) { return clamp(f, LIMITS.minF, LIMITS.maxF, 130); }

  function program(id, custom) {
    var all = PROGRAMS.concat(custom || []);
    for (var i = 0; i < all.length; i++) { if (all[i].id === id) { return all[i]; } }
    return PROGRAMS[0];
  }
  // Heater levels are a note of what to enter on the panel. Nothing here can set them.
  function makeProgram(o) {
    var far = clamp(o.far, 0, 10, 5), mid = clamp(o.mid, 0, 10, 5), near = !!o.near;
    var name = String(o.name || '').replace(/^\s+|\s+$/g, '').slice(0, 40) || 'My program';
    return { id: String(o.id), name: name, minutes: clampMinutes(o.minutes), targetF: clampTemp(o.targetF),
      far: far, mid: mid, near: near, custom: true, infrared: 'Far ' + far + ', mid ' + mid + ', near ' + (near ? 'on' : 'off') };
  }

  // Timing uses timestamps, not a counter, so sleep and reloads can't make it drift.
  function start(options, now) {
    var p = options.program || program(options.programId);
    return {
      programId: p.id, name: p.name, infrared: p.infrared,
      minutes: clampMinutes(options.minutes),
      targetF: clampTemp(options.targetF),
      startedAt: now, pausedAt: null, pausedMs: 0
    };
  }
  function elapsedMs(s, now) {
    var end = s.pausedAt === null ? now : s.pausedAt;
    return Math.min(s.minutes * MINUTE, Math.max(0, end - s.startedAt - s.pausedMs));
  }
  function remainingMs(s, now) { return s.minutes * MINUTE - elapsedMs(s, now); }
  function isDone(s, now) { return remainingMs(s, now) <= 0; }
  function endsAt(s, now) { return now + remainingMs(s, now); }

  function copy(s) {
    return { programId: s.programId, name: s.name, infrared: s.infrared, minutes: s.minutes, targetF: s.targetF,
      startedAt: s.startedAt, pausedAt: s.pausedAt, pausedMs: s.pausedMs };
  }
  function pause(s, now) {
    var n = copy(s);
    if (n.pausedAt === null && !isDone(s, now)) { n.pausedAt = now; }
    return n;
  }
  function resume(s, now) {
    var n = copy(s);
    if (n.pausedAt !== null) { n.pausedMs += Math.max(0, now - n.pausedAt); n.pausedAt = null; }
    return n;
  }

  function toRecord(s, now) {
    return { programId: s.programId, name: s.name, targetF: s.targetF, startedAt: s.startedAt,
      minutes: Math.round(elapsedMs(s, now) / MINUTE), completed: isDone(s, now) };
  }
  // Sessions under a minute are treated as accidental taps.
  function addRecord(history, record) {
    if (record.minutes < 1) { return history.slice(); }
    return [record].concat(history).slice(0, MAX_HISTORY);
  }
  function lastSevenDays(history, now) {
    var from = now - 7 * 24 * 60 * MINUTE, out = { sessions: 0, minutes: 0 };
    for (var i = 0; i < history.length; i++) {
      if (history[i].startedAt > from && history[i].startedAt <= now) {
        out.sessions += 1; out.minutes += history[i].minutes;
      }
    }
    return out;
  }

  // Minutes for each of the last seven calendar days, oldest first.
  function dailyMinutes(history, now) {
    var d = new Date(now), out = [];
    for (var i = 6; i >= 0; i--) {
      var from = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i).getTime();
      var to = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i + 1).getTime(), sum = 0;
      for (var j = 0; j < history.length; j++) {
        if (history[j].startedAt >= from && history[j].startedAt < to) { sum += history[j].minutes; }
      }
      out.push({ day: new Date(from).getDay(), minutes: sum });
    }
    return out;
  }

  // Preheat plans. The manual says about 1 degree a minute and 45 to 60 minutes to warm up;
  // 60 is also the longest the panel runs at once.
  function clampRoom(f) { return clamp(f, 30, 100, 70); }
  function preheatMinutes(roomF, targetF) { return Math.min(60, Math.max(15, targetF - roomF)); }
  function makePlan(o, now) {
    var p = { id: String(o.id), programId: String(o.programId || ''), name: String(o.name || 'Sauna').slice(0, 40), minutes: clampMinutes(o.minutes), targetF: clampTemp(o.targetF),
      roomF: clampRoom(o.roomF), hour: clamp(o.hour, 0, 23, 19), minute: clamp(o.minute, 0, 59, 0), days: [], onceAt: null };
    for (var i = 0; i < 7; i++) { if ((o.days || []).indexOf(i) >= 0) { p.days.push(i); } }
    // A one-time plan gets a fixed date, so it can't silently become daily.
    if (!p.days.length) { p.onceAt = isNum(o.onceAt) ? o.onceAt : nextReady(p, now, 0); }
    return p;
  }
  // The next ready time that is still at least `lead` minutes away.
  function nextReady(p, now, lead) {
    var d = new Date(now);
    for (var i = 0; i <= 8; i++) {
      var t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, p.hour, p.minute);
      if (t.getTime() - lead * MINUTE > now && (!p.days.length || p.days.indexOf(t.getDay()) >= 0)) { return t.getTime(); }
    }
    return null;
  }
  function planInfo(p, now) {
    var pre = preheatMinutes(p.roomF, p.targetF), to100 = 100 - p.roomF;
    var readyAt = p.onceAt !== null ? p.onceAt : nextReady(p, now, pre);
    return { preheat: pre, readyAt: readyAt, heatAt: readyAt - pre * MINUTE,
      mayFallShort: p.targetF - p.roomF > 60, needsPanelReset: pre + p.minutes > 60,
      minutesTo100: to100 > 0 && p.targetF > 100 && to100 < pre ? to100 : null,
      expired: p.onceAt !== null && p.onceAt < now };
  }

  // The soonest plan, and whether its heat should already be on.
  function nextUp(plans, now) {
    var best = null;
    plans.forEach(function (p) {
      var readyAt = p.onceAt !== null ? p.onceAt : nextReady(p, now, 0);
      if (readyAt === null || readyAt <= now || (best && best.readyAt <= readyAt)) { return; }
      var heatAt = readyAt - preheatMinutes(p.roomF, p.targetF) * MINUTE;
      best = { plan: p, readyAt: readyAt, heatAt: heatAt, heating: heatAt <= now };
    });
    return best;
  }

  var DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function stamp(ts) {
    var d = new Date(ts);
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
  }
  // Heat-on can land on the day before, for example when ready at 12:30 am.
  function rule(p, early) {
    if (!p.days.length) { return null; }
    var back = early > p.hour * 60 + p.minute ? 6 : 0;
    return 'FREQ=WEEKLY;BYDAY=' + p.days.map(function (d) { return DAY_CODES[(d + back) % 7]; }).join(',');
  }
  function planEvents(p, now) {
    var i = planInfo(p, now);
    return [
      { key: 'heat', at: i.heatAt, until: i.readyAt, rule: rule(p, i.preheat), title: 'Turn on the sauna',
        details: 'Set the Sunlighten panel to ' + p.targetF + '\u00b0F for ' + p.name + '. It should be ready in about ' + i.preheat + ' minutes.' },
      { key: 'ready', at: i.readyAt, until: i.readyAt + p.minutes * MINUTE, rule: rule(p, 0), title: 'Sauna should be ready',
        details: 'Check the temperature on the panel before you get in.' + (i.needsPanelReset ? ' Then press start, or set its time again.' : '') }
    ];
  }
  function icsText(s) { return s.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n'); }
  // Lines are limited to 75 bytes. 36 characters is safe for any script.
  function fold(line) { return line.length <= 60 ? line : line.match(/[\s\S]{1,36}/g).join('\r\n '); }
  // Times have no zone, so they follow whatever clock the phone is on.
  function toCalendar(p, now) {
    var out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sauna timer//EN'];
    planEvents(p, now).forEach(function (e) {
      out.push('BEGIN:VEVENT', 'UID:' + p.id + '-' + e.key + '@sauna', 'DTSTAMP:' + new Date(now).toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART:' + stamp(e.at), 'DTEND:' + stamp(e.until));
      if (e.rule) { out.push('RRULE:' + e.rule); }
      out.push('SUMMARY:' + icsText(e.title), 'DESCRIPTION:' + icsText(e.details),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(e.title), 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT');
    });
    return out.concat('END:VCALENDAR', '').map(fold).join('\r\n');
  }
  function googleLink(p, now) {
    var e = planEvents(p, now)[0];
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.title) + '&dates=' + stamp(e.at) + '/' + stamp(e.until) +
      '&details=' + encodeURIComponent(e.details) + (e.rule ? '&recur=' + encodeURIComponent('RRULE:' + e.rule) : '');
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  // Saved data can be damaged or from an older version. Reject it rather than trust it.
  function reviveSession(raw) {
    if (!raw || !isNum(raw.startedAt) || !isNum(raw.pausedMs) || !isNum(raw.minutes) || !isNum(raw.targetF)) { return null; }
    if (raw.pausedAt !== null && !isNum(raw.pausedAt)) { return null; }
    var s = copy(raw);
    var known = program(raw.programId);  // sessions saved before names were stored
    s.name = typeof raw.name === 'string' ? raw.name : known.name;
    s.infrared = typeof raw.infrared === 'string' ? raw.infrared : known.infrared;
    s.minutes = clampMinutes(raw.minutes);
    s.targetF = clampTemp(raw.targetF);
    return s;
  }
  function list(raw) { return Object.prototype.toString.call(raw) === '[object Array]' ? raw : []; }
  function revivePrograms(raw) {
    return list(raw).filter(function (p) { return p && p.id; }).map(makeProgram);
  }
  function revivePlans(raw, now) {
    return list(raw).filter(function (p) { return p && p.id && (isNum(p.onceAt) || list(p.days).length); })
      .map(function (p) { return makePlan(p, now); }).filter(function (p) { return !planInfo(p, now).expired; });
  }
  function reviveHistory(raw) {
    return list(raw).filter(function (r) { return r && isNum(r.startedAt) && isNum(r.minutes) && isNum(r.targetF); });
  }

  // Backups move everything between phones, or from the browser to the Home Screen version.
  function toBackup(state, now) {
    return JSON.stringify({ app: 'sauna-timer', version: 1, savedAt: now, history: state.history, programs: state.programs, plans: state.plans });
  }
  // Adds what is missing and never removes or replaces anything. Null if the file isn't a backup.
  function mergeBackup(state, content, now) {
    var raw;
    try { raw = JSON.parse(content); } catch (e) { return null; }
    if (!raw || raw.app !== 'sauna-timer') { return null; }
    function add(mine, theirs, key) {
      var seen = {}, out = mine.slice();
      mine.forEach(function (x) { seen['k' + x[key]] = true; });
      theirs.forEach(function (x) { if (!seen['k' + x[key]]) { seen['k' + x[key]] = true; out.push(x); } });
      return out;
    }
    var records = reviveHistory(raw.history).filter(function (r) { return r.startedAt <= now && r.minutes >= 1 && r.minutes <= LIMITS.maxMinutes; }).map(function (r) {
      return { programId: String(r.programId), name: typeof r.name === 'string' ? r.name.slice(0, 40) : program(r.programId).name,
        targetF: clampTemp(r.targetF), startedAt: r.startedAt, minutes: r.minutes, completed: !!r.completed };
    });
    return {
      history: add(state.history, records, 'startedAt').sort(function (a, b) { return b.startedAt - a.startedAt; }).slice(0, MAX_HISTORY),
      programs: add(state.programs, revivePrograms(raw.programs), 'id'), plans: add(state.plans, revivePlans(raw.plans, now), 'id')
    };
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function formatClock(ms) {
    var total = Math.ceil(Math.max(0, ms) / 1000);
    return Math.floor(total / 60) + ':' + pad(total % 60);
  }
  function formatTime(ts) {
    var d = new Date(ts), h = d.getHours();
    return (h % 12 || 12) + ':' + pad(d.getMinutes()) + (h < 12 ? ' am' : ' pm');
  }
  function formatDuration(min) {
    if (min < 60) { return min + ' min'; }
    return Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '');
  }
  // Dial position in degrees clockwise from the top, to a whole number of minutes.
  function minutesFromPoint(dx, dy) {
    var deg = Math.atan2(dx, -dy) * 180 / Math.PI;
    if (deg < 0) { deg += 360; }
    return clampMinutes(Math.round(deg / 6) || 60);
  }

  return {
    LIMITS: LIMITS, PROGRAMS: PROGRAMS, program: program,
    clampMinutes: clampMinutes, clampTemp: clampTemp,
    makeProgram: makeProgram, clampRoom: clampRoom, makePlan: makePlan, planInfo: planInfo, nextUp: nextUp, toBackup: toBackup, mergeBackup: mergeBackup, preheatMinutes: preheatMinutes,
    toCalendar: toCalendar, googleLink: googleLink, dailyMinutes: dailyMinutes, revivePrograms: revivePrograms, revivePlans: revivePlans,
    start: start, pause: pause, resume: resume, remainingMs: remainingMs, isDone: isDone, endsAt: endsAt,
    toRecord: toRecord, addRecord: addRecord, lastSevenDays: lastSevenDays,
    reviveSession: reviveSession, reviveHistory: reviveHistory,
    formatClock: formatClock, formatTime: formatTime, formatDuration: formatDuration, minutesFromPoint: minutesFromPoint
  };
}));
