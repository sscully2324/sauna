/* ES5 only. Redraws once a second and touches only the bars that change. */
(function () {
  'use strict';
  var C = window.SaunaCore;
  var NS = 'http://www.w3.org/2000/svg';
  var UNLIT = '#2b1d13';
  var UI = window.SaunaUI, Media = window.SaunaMedia, $ = UI.$, text = UI.text, make = UI.make, save = UI.save;

  var history = C.reviveHistory(UI.load('history'));
  var session = C.reviveSession(UI.load('session'));
  var custom = C.revivePrograms(UI.load('programs'));
  var finished = null, view = 'session', editing = null, wakeLock = null, asking = false, wasHeating = null, openRow = null;
  var setup = { programId: 'relax', minutes: 40, targetF: 130 };
  var armedUntil = 0;
  var bars = [], barColors = [];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function mix(a, b, t) {
    var out = [];
    for (var i = 0; i < 3; i++) { out.push(Math.round(a[i] + (b[i] - a[i]) * t)); }
    return 'rgb(' + out.join(',') + ')';
  }
  function buildRing() {
    for (var i = 0; i < 60; i++) {
      var bar = document.createElementNS(NS, 'rect');
      bar.setAttribute('x', '195.5'); bar.setAttribute('y', '8');
      bar.setAttribute('width', '9'); bar.setAttribute('height', '44'); bar.setAttribute('rx', '4.5');
      bar.setAttribute('transform', 'rotate(' + (i * 6 + 3) + ' 200 200)');
      bar.setAttribute('fill', UNLIT);
      $('ring').appendChild(bar);
      bars.push(bar);
      barColors.push(mix([196, 80, 31], [255, 190, 92], i / 59));
    }
  }
  // The last lit bar fades across its own minute, so the dial is always visibly moving.
  function drawRing(minutesLeft) {
    for (var i = 0; i < 60; i++) {
      var part = Math.min(1, Math.max(0, minutesLeft - i));
      var fill = part > 0 ? barColors[i] : UNLIT;
      var opacity = part > 0 ? String(Math.round((0.3 + 0.7 * part) * 20) / 20) : '1';
      if (bars[i].getAttribute('fill') !== fill) { bars[i].setAttribute('fill', fill); }
      if (bars[i].getAttribute('opacity') !== opacity) { bars[i].setAttribute('opacity', opacity); }
    }
  }

  function chosen() { return C.program(setup.programId, custom); }
  function choose(p) { setup.programId = p.id; setup.minutes = p.minutes; setup.targetF = p.targetF || 130; }
  function buildPrograms() {
    var box = $('programs'); box.textContent = '';
    C.PROGRAMS.concat(custom).forEach(function (p) {
      var b = make('button', 'program'); b.setAttribute('data-id', p.id);
      b.appendChild(make('span', 'program-name', p.name)); b.appendChild(make('span', 'program-min', p.minutes + ' min'));
      b.addEventListener('click', function () { choose(p); render(); });
      box.appendChild(b);
    });
    var add = make('button', 'program is-action', 'Create a program'); add.id = 'program-new';
    add.addEventListener('click', function () { edit(null); });
    var change = make('button', 'program is-action', 'Edit this program'); change.id = 'program-edit';
    change.addEventListener('click', function () { edit(chosen()); });
    box.appendChild(change); box.appendChild(add);
  }

  // Keeps the screen on during a session. Needs a secure (https) page, and does nothing without one.
  function keepAwake() {
    if (!('wakeLock' in navigator) || document.hidden) { return; }
    if (session && !wakeLock && !asking) {
      asking = true;
      navigator.wakeLock.request('screen').then(function (lock) {
        asking = false; wakeLock = lock; lock.addEventListener('release', function () { wakeLock = null; });
        if (!session) { lock.release(); }
      }, function () { asking = false; });
    } else if (!session && wakeLock) { wakeLock.release(); }
  }

  function finish(now) {
    var record = C.toRecord(session, now);
    var updated = C.addRecord(history, record);
    finished = { session: session, record: record, saved: updated.length > history.length || record.minutes >= 1 };
    history = updated;
    session = null;
    save('history', history); save('session', null); keepAwake();
  }

  function describe(s, endsLine) {
    text('now-name', s.name); text('now-infrared', s.infrared);
    text('now-target', s.targetF + '\u00b0F target'); text('now-ends', endsLine);
  }

  function render() {
    var now = Date.now();
    if (session && C.isDone(session, now)) {
      // Reopening the page hours later should not set off the chime.
      var late = now - (session.startedAt + session.pausedMs + session.minutes * 60000);
      finish(now);
      if (late < 60000) { Media.ring(3); if (view !== 'session') { show('session'); } }
    }
    var state = session ? 'is-running' : finished ? 'is-done' : 'is-ready';
    if (document.body.className !== state) { document.body.className = state; }
    var away = session && view !== 'session';
    text('clock', away ? C.formatClock(C.remainingMs(session, now)) + (session.pausedAt === null ? ' left' : ' paused') : C.formatTime(now));
    $('clock').className = away ? 'clock is-live' : 'clock';

    // Skips the first look, so opening the page mid-preheat stays quiet.
    var up = C.nextUp(Plan.all(), now), heating = !!up && up.heating;
    if (heating && wasHeating === false && !session) { Media.ring(1); }
    wasHeating = heating;
    $('next-plan').hidden = !up || !!session || !!finished;
    $('next-plan').className = heating ? 'next-plan is-heating' : 'next-plan';
    if (up) {
      text('next-plan', heating ? 'Heat should be on now. Ready about ' + C.formatTime(up.readyAt)
        : 'Next plan: heat on ' + dayName(up.heatAt, now) + ' at ' + C.formatTime(up.heatAt));
    }
    document.title = session ? C.formatClock(C.remainingMs(session, now)) + (session.pausedAt === null ? ' left' : ' paused') : 'Sauna';

    var p = chosen();
    var note = !session && p.custom ? 'This is a timer only. Set the panel to ' + p.infrared.toLowerCase() + ', and turn the heat off there too.'
      : 'This is a timer only. Set the heat, and turn it off, on the Sunlighten panel.';
    if (session) {
      var left = C.remainingMs(session, now), paused = session.pausedAt !== null;
      text('time', C.formatClock(left));
      text('time-note', paused ? 'Paused' : 'remaining');
      describe(session, paused ? 'Heaters are still on' : 'Ends at ' + C.formatTime(C.endsAt(session, now)));
      text('pause', paused ? 'Resume timer' : 'Pause timer');
      var armed = now < armedUntil;
      text('end', armed ? 'Tap again to end' : 'End session');
      $('end').className = armed ? 'quiet is-armed' : 'quiet';
      drawRing(left / 60000);
    } else if (finished) {
      text('time', C.formatDuration(finished.record.minutes));
      text('time-note', finished.record.completed ? 'Session complete' : 'Session ended');
      describe(finished.session, finished.saved ? 'Saved to history' : 'Under a minute, so not saved');
      drawRing(0);
      note = 'Check that the Sunlighten panel has turned the heaters off, then drink at least 24 oz of water.';
    } else {
      text('time', C.formatClock(setup.minutes * 60000));
      text('time-note', 'Drag to set time');
      drawTemp(); drawMin(); $('program-edit').hidden = !p.custom;
      var list = $('programs').children;
      for (var i = 0; i < list.length - 2; i++) {
        var on = list[i].getAttribute('data-id') === setup.programId;
        list[i].className = on ? 'program is-current' : 'program';
        list[i].setAttribute('aria-pressed', String(on));
      }
      drawRing(setup.minutes);
    }
    if (UI.storageBlocked()) { note = 'This browser is blocking storage, so sessions won\u2019t be saved. Turn off private browsing.'; }
    text('note', note);
  }

  function renderHistory() {
    var week = C.lastSevenDays(history, Date.now()), log = $('log');
    text('week', week.sessions
      ? week.sessions + (week.sessions === 1 ? ' session' : ' sessions') + ' and ' + C.formatDuration(week.minutes) + ' in the last 7 days'
      : history.length ? 'No sessions in the last 7 days' : 'Finish a session and it will show up here');
    $('history-hint').hidden = !history.length;
    log.textContent = '';
    drawWeek();
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    history.slice(0, 60).forEach(function (r) {
      var d = new Date(r.startedAt), li = document.createElement('li'), row = make('button', 'log-row');
      var left = document.createElement('div'), when = document.createElement('span'), right = document.createElement('div');
      left.textContent = r.name || C.program(r.programId).name;
      when.className = 'log-when';
      when.textContent = DAYS[d.getDay()] + ', ' + months[d.getMonth()] + ' ' + d.getDate() + ' at ' + C.formatTime(r.startedAt);
      left.appendChild(when);
      right.className = 'log-detail'; right.textContent = C.formatDuration(r.minutes);
      var target = document.createElement('span');
      target.className = 'log-when'; target.textContent = r.targetF + '\u00b0F target';
      right.appendChild(target);
      row.appendChild(left); row.appendChild(right); li.appendChild(row); log.appendChild(li);
      var isOpen = openRow === r.startedAt;
      row.setAttribute('aria-expanded', String(isOpen));
      row.addEventListener('click', function () { openRow = isOpen ? null : r.startedAt; renderHistory(); });
      if (!isOpen) { return; }
      var tools = make('div', 'log-tools'), again = make('button', 'small', 'Do it again'), del = make('button', 'small', 'Delete');
      again.addEventListener('click', function () { useProgram(r.programId, r.targetF); });
      del.addEventListener('click', function () {
        if (del.textContent === 'Delete') { del.textContent = 'Tap again to delete'; return; }
        history = history.filter(function (x) { return x !== r; }); save('history', history); renderHistory();
      });
      again.hidden = !C.PROGRAMS.concat(custom).some(function (x) { return x.id === r.programId; });
      tools.appendChild(again); tools.appendChild(del); li.appendChild(tools);
    });
  }
  function dayName(ts, now) {
    var day = new Date(ts).toDateString();
    if (day === new Date(now).toDateString()) { return 'today'; }
    return day === new Date(now + 864e5).toDateString() ? 'tomorrow' : DAYS[new Date(ts).getDay()];
  }
  // Used by plans and history. A program deleted since then keeps its own time and temperature.
  function useProgram(id, targetF, minutes) {
    if (session) { show('session'); return; }
    choose(C.program(id, custom)); setup.targetF = C.clampTemp(targetF);
    if (minutes) { setup.minutes = C.clampMinutes(minutes); }
    finished = null; Media.silence(); show('session');
  }
  function drawWeek() {
    var days = C.dailyMinutes(history, Date.now()), box = $('week-chart'), top = 0, names = 'SMTWTFS';
    days.forEach(function (d) { top = Math.max(top, d.minutes); });
    box.textContent = ''; box.hidden = !top;
    days.forEach(function (d) {
      var col = make('div', 'week-day'), bar = make('div', 'week-bar');
      bar.style.height = (top ? Math.round(d.minutes / top * 100) : 0) + 'px';
      col.appendChild(make('span', 'week-min', d.minutes ? String(d.minutes) : '')); col.appendChild(bar);
      col.appendChild(make('span', 'week-name', names.charAt(d.day))); box.appendChild(col);
    });
  }
  var VIEWS = ['session', 'plan', 'media', 'history', 'program'];
  // The address keeps the current tab, so the phone's back button and a refresh both work.
  function fromAddress() {
    var name = location.hash.slice(1);
    return VIEWS.indexOf(name) < 0 || (name === 'program' && !editing) ? 'session' : name;
  }
  function show(next) {
    view = next; openRow = null;
    if (fromAddress() !== next) { location.hash = next; }
    VIEWS.forEach(function (v) {
      $('view-' + v).hidden = v !== next;
      if (v !== 'program') { $('tab-' + v).className = v === next || (v === 'session' && next === 'program') ? 'tab is-current' : 'tab'; if (v === next) { $('tab-' + v).setAttribute('aria-current', 'page'); } else { $('tab-' + v).removeAttribute('aria-current'); } }
    });
    $('note').hidden = next !== 'session'; $('view-' + next).scrollTop = 0;
    if (next === 'history') { renderHistory(); }
    if (next === 'plan') { Plan.show(); }
    render();
  }

  function on(id, fn) { $(id).addEventListener('click', function () { fn(Date.now()); render(); }); }
  on('start', function (now) {
    session = C.start({ program: chosen(), minutes: setup.minutes, targetF: setup.targetF }, now);
    finished = null; armedUntil = 0; save('session', session); Media.prime(); keepAwake();
  });
  on('pause', function (now) {
    if (!session) { return; }
    session = session.pausedAt === null ? C.pause(session, now) : C.resume(session, now);
    save('session', session);
  });
  on('end', function (now) {
    if (!session) { return; }
    if (now < armedUntil) { armedUntil = 0; finish(now); } else { armedUntil = now + 4000; }
  });
  on('again', function () { finished = null; Media.silence(); });
  VIEWS.forEach(function (v) { if (v !== 'program') { $('tab-' + v).addEventListener('click', function () { show(v); }); } });

  function stepperFor(target, key, id, label, unit, min, max, changed) {
    return UI.stepper(id, { label: label, unit: unit, min: min, max: max, changed: changed,
      get: function () { return target()[key]; }, set: function (v) { target()[key] = v; } });
  }
  function getSetup() { return setup; }
  function getEditing() { return editing; }
  function nothing() {}
  var drawTemp = stepperFor(getSetup, 'targetF', 'temp', 'Target', '\u00b0', C.LIMITS.minF, C.LIMITS.maxF, render);
  var drawMin = stepperFor(getSetup, 'minutes', 'min', 'Minutes', '', C.LIMITS.minMinutes, C.LIMITS.maxMinutes, render);
  var drawEditor = [
    stepperFor(getEditing, 'minutes', 'edit-min', 'Minutes', '', C.LIMITS.minMinutes, C.LIMITS.maxMinutes, nothing),
    stepperFor(getEditing, 'targetF', 'edit-temp', 'Target', '\u00b0', C.LIMITS.minF, C.LIMITS.maxF, nothing),
    stepperFor(getEditing, 'far', 'edit-far', 'Far infrared', '', 0, 10, nothing),
    stepperFor(getEditing, 'mid', 'edit-mid', 'Mid infrared', '', 0, 10, nothing)];

  function edit(p) {
    editing = C.makeProgram(p || { id: 'c' + Date.now(), minutes: 30, targetF: 130, far: 5, mid: 5, near: true });
    text('edit-title', p ? 'Edit program' : 'New program');
    $('edit-name').value = p ? p.name : ''; $('edit-near').checked = editing.near; $('edit-delete').hidden = !p;
    drawEditor.forEach(function (d) { d(); }); show('program');
  }
  function saveCustom(next, select) { custom = next; save('programs', custom); buildPrograms(); choose(select); show('session'); }
  function without(id) { return custom.filter(function (c) { return c.id !== id; }); }
  on('edit-save', function () {
    editing.name = $('edit-name').value; editing.near = $('edit-near').checked;
    var p = C.makeProgram(editing), next = custom.slice(), i = custom.map(function (c) { return c.id; }).indexOf(p.id);
    if (i < 0) { next.push(p); } else { next[i] = p; }
    saveCustom(next, p);
  });
  on('edit-delete', function () { saveCustom(without(editing.id), C.program('relax')); });
  on('edit-cancel', function () { show('session'); });

  var dragging = false;
  function dialSet(e) {
    if (session || finished) { return; }
    var p = e.touches ? e.touches[0] : e, box = $('dial').getBoundingClientRect();
    var dx = p.clientX - box.left - box.width / 2, dy = p.clientY - box.top - box.height / 2;
    var r = Math.sqrt(dx * dx + dy * dy) / (box.width / 2);
    if (!dragging && (r < 0.6 || r > 1.05)) { return; }  // only the ring starts a drag
    // The page is already scrolling, so leave the time alone.
    if (!dragging && e.cancelable === false) { return; }
    dragging = true;
    if (e.cancelable !== false) { e.preventDefault(); }
    setup.minutes = C.minutesFromPoint(dx, dy); render();
  }
  $('dial').addEventListener('mousedown', dialSet);
  $('dial').addEventListener('touchstart', dialSet);
  document.addEventListener('mousemove', function (e) { if (dragging) { dialSet(e); } });
  $('dial').addEventListener('touchmove', function (e) { if (dragging) { dialSet(e); } });
  ['mouseup', 'touchend', 'touchcancel'].forEach(function (n) { document.addEventListener(n, function () { dragging = false; }); });

  var Plan = window.SaunaPlan(function () { return custom; }, useProgram, function () { wasHeating = null; });
  $('next-plan').addEventListener('click', function () { show('plan'); });
  window.addEventListener('hashchange', function () { if (fromAddress() !== view) { show(fromAddress()); } });

  // Another tab or window changed something. Take its copy instead of overwriting it.
  window.addEventListener('storage', function (e) {
    if (e.key === 'sauna.session') { session = C.reviveSession(UI.load('session')); if (session) { finished = null; } keepAwake(); }
    if (e.key === 'sauna.history') { history = C.reviveHistory(UI.load('history')); if (view === 'history') { renderHistory(); } }
    if (e.key === 'sauna.programs') { custom = C.revivePrograms(UI.load('programs')); buildPrograms(); }
    if (e.key === 'sauna.plans') { Plan.reload(); }
    render();
  });
  // After a refresh mid-session, the first tap lets the chime play.
  document.addEventListener('click', function () { if (session || Plan.all().length) { Media.prime(); } });

  window.SaunaExtras({
    state: function () { return { history: history, programs: custom, plans: Plan.all() }; },
    restore: function (s) {
      history = s.history; custom = s.programs; save('history', history); save('programs', custom);
      Plan.replace(s.plans); buildPrograms(); renderHistory(); render();
    }
  });
  buildRing(); buildPrograms(); show(fromAddress()); keepAwake();
  setInterval(render, 1000);
  document.addEventListener('visibilitychange', function () { render(); keepAwake(); });
  if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js')['catch'](nothing); }
}());
