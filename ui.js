/* Shared page helpers. ES5 only: the sauna tablet runs Android 4.4.2. */
window.SaunaUI = (function () {
  'use strict';
  var saveFailed = false;
  function $(id) { return document.getElementById(id); }
  function text(id, value) { var el = $(id); if (el.textContent !== value) { el.textContent = value; } }
  function make(tag, className, content) {
    var el = document.createElement(tag);
    if (className) { el.className = className; }
    if (content !== undefined) { el.textContent = content; }
    if (tag === 'button') { el.type = 'button'; }
    return el;
  }
  function load(key) { try { return JSON.parse(localStorage.getItem('sauna.' + key)); } catch (e) { return null; } }
  function save(key, value) {
    try { localStorage.setItem('sauna.' + key, JSON.stringify(value)); } catch (e) { saveFailed = true; }
  }

  // iPhones only show a button's pressed look when the page listens for touches.
  document.addEventListener('touchstart', function () {}, false);

  // One step per tap, then repeats while held.
  function repeatable(el, fn) {
    var timer = null, repeated = false, touchedAt = 0;
    function stop() { clearTimeout(timer); }
    function tick() { if (el.disabled) { return; } repeated = true; fn(); timer = setTimeout(tick, 80); }
    function down(e) {
      if (e.type === 'touchstart') { touchedAt = Date.now(); } else if (Date.now() - touchedAt < 1000) { return; }
      stop(); repeated = false; timer = setTimeout(tick, 450);
    }
    el.addEventListener('touchstart', down); el.addEventListener('mousedown', down);
    ['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(function (n) { el.addEventListener(n, stop); });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    el.addEventListener('click', function () { stop(); if (repeated) { repeated = false; return; } fn(); });
  }
  // Fills #<id>-stepper. Returns a function that redraws it.
  function stepper(id, o) {
    var box = $(id + '-stepper'), down = make('button', 'step', '\u2212'), up = make('button', 'step', '+');
    var middle = make('div', 'step-value'), number = make('span', 'step-number');
    down.id = id + '-down'; up.id = id + '-up'; number.id = id;
    down.setAttribute('aria-label', 'Decrease ' + o.label.toLowerCase());
    up.setAttribute('aria-label', 'Increase ' + o.label.toLowerCase());
    middle.appendChild(number); middle.appendChild(make('span', 'step-label', o.label));
    box.appendChild(down); box.appendChild(middle); box.appendChild(up);
    function draw() {
      var v = o.get(); text(id, v + (o.unit || ''));
      down.disabled = v <= o.min; up.disabled = v >= o.max;
    }
    function change(by) { return function () { o.set(Math.min(o.max, Math.max(o.min, o.get() + by))); draw(); o.changed(); }; }
    repeatable(down, change(-1)); repeatable(up, change(1));
    return draw;
  }
  return { $: $, text: text, make: make, load: load, save: save, stepper: stepper, storageBlocked: function () { return saveFailed; } };
}());
