/* Preheat plans. A web page can't send alerts, so reminders go into the phone's calendar. ES5 only. */
window.SaunaPlan = function (getPrograms, useProgram, changed) {
  'use strict';
  var C = window.SaunaCore, UI = window.SaunaUI, $ = UI.$, make = UI.make;
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var plans = C.revivePlans(UI.load('plans'), Date.now());
  var draft = { programId: 'relax', targetF: 130, roomF: C.clampRoom(UI.load('roomF')), days: [] };
  var urls = [], drawn = 0;
  function keep(next) { plans = next; UI.save('plans', plans); drawList(); changed(); }

  function current() {
    var p = C.program(draft.programId, getPrograms()), time = ($('plan-time').value || '19:00').split(':');
    return C.makePlan({ id: 'p' + Date.now(), programId: p.id, name: p.name, minutes: p.minutes, targetF: draft.targetF, roomF: draft.roomF,
      hour: Number(time[0]), minute: Number(time[1]), days: draft.days }, Date.now());
  }
  function when(p, ts) {
    var d = new Date(ts), today = new Date();
    if (p.days.length === 7) { return 'every day'; }
    if (p.days.length) { return p.days.map(function (i) { return DAYS[i].slice(0, 3); }).join(', '); }
    return d.toDateString() === today.toDateString() ? 'today' : DAYS[d.getDay()];
  }

  function preview() {
    var p = current(), i = C.planInfo(p, Date.now()), box = $('plan-preview');
    box.textContent = '';
    var late = i.heatAt < Date.now();
    box.appendChild(make('p', 'strong', late ? 'Turn the heat on now. It needs about ' + i.preheat + ' minutes.'
      : 'Heat on at ' + C.formatTime(i.heatAt) + ', ' + i.preheat + ' minutes before.'));
    if (i.mayFallShort) { box.appendChild(make('p', 'warn', 'It may not reach ' + p.targetF + '\u00b0F from a ' + p.roomF + '\u00b0F room in an hour.')); }
    if (i.minutesTo100) { box.appendChild(make('p', '', 'It should pass 100\u00b0F, where Sunlighten says you can get in, after about ' + i.minutesTo100 + ' minutes.')); }
    if (i.needsPanelReset) { box.appendChild(make('p', '', 'The panel runs for up to 60 minutes, so press start or set its time again when it\u2019s ready.')); }
  }

  function drawList() {
    var now = Date.now(), list = $('plan-list');
    plans = plans.filter(function (p) { return !C.planInfo(p, now).expired; });
    list.textContent = '';
    drawn = plans.length;
    urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = [];
    $('plan-empty').hidden = plans.length > 0; $('plan-help').hidden = !plans.length;
    plans.forEach(function (p) {
      var i = C.planInfo(p, now), li = make('li', 'plan');
      li.appendChild(make('h3', '', 'Ready at ' + C.formatTime(i.readyAt) + ', ' + when(p, i.readyAt)));
      li.appendChild(make('p', 'warn', 'Heat on at ' + C.formatTime(i.heatAt) + ' for ' + p.name + ', ' + p.targetF + '\u00b0F'));
      var row = make('div', 'plan-actions'), apple = make('a', 'small', 'Add to calendar'), google = make('a', 'small', 'Google Calendar'), use = make('button', 'small', 'Set up timer'), del = make('button', 'small', 'Delete');
      var url = URL.createObjectURL(new Blob([C.toCalendar(p, now)], { type: 'text/calendar' })); urls.push(url);
      apple.href = url;
      // iPhones open the event straight away. Elsewhere the file needs a name to download.
      if (!/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) { apple.setAttribute('download', 'sauna.ics'); }
      google.href = C.googleLink(p, now); google.target = '_blank'; google.rel = 'noopener noreferrer';
      del.setAttribute('aria-label', 'Delete the ' + C.formatTime(i.readyAt) + ' plan');
      del.addEventListener('click', function () { keep(plans.filter(function (x) { return x.id !== p.id; })); });
      use.addEventListener('click', function () { useProgram(p.programId, p.targetF, p.minutes); });
      row.appendChild(apple); row.appendChild(google); row.appendChild(use); row.appendChild(del); li.appendChild(row); list.appendChild(li);
    });
  }

  var drawTarget = UI.stepper('plan-target', { label: 'Target', unit: '\u00b0', min: C.LIMITS.minF, max: C.LIMITS.maxF, changed: preview,
    get: function () { return draft.targetF; }, set: function (v) { draft.targetF = v; } });
  var drawRoom = UI.stepper('room', { label: 'Room now', unit: '\u00b0', min: 30, max: 100, changed: preview,
    get: function () { return draft.roomF; }, set: function (v) { draft.roomF = v; UI.save('roomF', v); } });
  DAYS.forEach(function (name, i) {
    var b = make('button', 'day', name.charAt(0));
    b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', function () {
      var at = draft.days.indexOf(i);
      if (at < 0) { draft.days.push(i); } else { draft.days.splice(at, 1); }
      b.className = at < 0 ? 'day is-current' : 'day'; b.setAttribute('aria-pressed', String(at < 0)); preview();
    });
    $('plan-days').appendChild(b);
  });
  $('plan-program').addEventListener('change', function () {
    draft.programId = this.value; draft.targetF = C.program(this.value, getPrograms()).targetF || 130; drawTarget(); preview();
  });
  ['change', 'input'].forEach(function (n) { $('plan-time').addEventListener(n, preview); });
  $('plan-save').addEventListener('click', function () { keep(plans.concat(current()));
    // On phones the list sits below the form, out of sight.
    $('plan-list').lastChild.scrollIntoView(false);
  });

  return {
    all: function () { return plans; },
    replace: keep,
    reload: function () { plans = C.revivePlans(UI.load('plans'), Date.now()); drawList(); },
    show: function () {
    var select = $('plan-program'); select.textContent = '';
    C.PROGRAMS.concat(getPrograms()).forEach(function (p) { var o = make('option', '', p.name); o.value = p.id; select.appendChild(o); });
    draft.programId = C.program(draft.programId, getPrograms()).id; select.value = draft.programId;
    drawTarget(); drawRoom(); preview(); drawList();
  } };
};
