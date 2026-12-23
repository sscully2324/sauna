/* Sounds, music files, the end-of-session chime and streaming links. ES5 only. */
window.SaunaMedia = (function () {
  'use strict';
  var UI = window.SaunaUI, $ = UI.$, make = UI.make;
  var SOUNDS = [['rain', 'Rain'], ['waves', 'Ocean waves'], ['bowls', 'Singing bowls'], ['hum', 'Deep hum']];
  var VIDEO = [['Netflix', 'https://www.netflix.com'], ['Hulu', 'https://www.hulu.com'], ['YouTube', 'https://www.youtube.com'],
    ['Prime Video', 'https://www.primevideo.com'], ['Disney+', 'https://www.disneyplus.com'], ['HBO Max', 'https://www.hbomax.com'],
    ['Peacock', 'https://www.peacocktv.com'], ['Apple TV', 'https://tv.apple.com']];
  var MUSIC = [['Spotify', 'https://open.spotify.com'], ['Apple Music', 'https://music.apple.com'], ['Pandora', 'https://www.pandora.com'],
    ['YouTube Music', 'https://music.youtube.com']];

  var audio = new Audio(), chime = new Audio('sounds/chime.m4a');
  var queue = [], at = 0, fileUrl = null, problem = '';
  audio.preload = 'none'; chime.preload = 'auto';

  // Old browsers return nothing from play(); newer ones return a promise that can fail.
  function begin(el, failed) { var p = el.play(); if (p && p['catch']) { p['catch'](failed || function () {}); } return p; }

  function playItem() {
    var item = queue[at];
    if (fileUrl) { URL.revokeObjectURL(fileUrl); fileUrl = null; }
    if (item.file) { fileUrl = URL.createObjectURL(item.file); }
    problem = ''; audio.loop = !item.file; audio.src = fileUrl || item.src;
    begin(audio, function (e) { if (e && e.name === 'AbortError') { return; } fail(); });
    if ('mediaSession' in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new window.MediaMetadata({ title: item.name, artist: 'Sauna' });
    }
    draw();
  }
  function fail() { if (queue.length) { problem = 'Couldn\u2019t play ' + queue[at].name; draw(); } }
  function next() { at = (at + 1) % queue.length; playItem(); }
  function toggle() { if (audio.paused) { begin(audio, fail); } else { audio.pause(); } }
  function stop() {
    audio.pause(); queue = []; problem = '';
    if (fileUrl) { URL.revokeObjectURL(fileUrl); fileUrl = null; }
    draw();
  }
  function playSound(s) {
    if (queue.length && queue[at].id === s[0] && !problem) { toggle(); return; }
    queue = [{ id: s[0], name: s[1], src: 'sounds/' + s[0] + '.m4a' }]; at = 0; playItem();
  }

  function draw() {
    var item = queue[at], playing = !!item && !audio.paused && !problem;
    $('player').hidden = !item;
    document.documentElement.className = item ? 'has-player' : '';
    if (item) {
      UI.text('player-name', problem || item.name);
      UI.text('player-toggle', playing ? 'Pause' : 'Play');
      $('player-next').hidden = queue.length < 2;
    }
    SOUNDS.forEach(function (s) {
      var on = playing && item.id === s[0], b = $('sound-' + s[0]);
      b.className = on ? 'choice is-current' : 'choice';
      b.setAttribute('aria-pressed', String(on));
      b.lastChild.textContent = on ? 'Playing' : 'Play';
    });
  }

  function link(item) {
    var a = make('a', 'choice', item[0]);
    a.href = item[1]; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.appendChild(make('span', 'choice-detail', 'Open'));
    return a;
  }
  SOUNDS.forEach(function (s) {
    var b = make('button', 'choice'); b.id = 'sound-' + s[0];
    b.appendChild(make('span', '', s[1])); b.appendChild(make('span', 'choice-detail', 'Play'));
    b.addEventListener('click', function () { playSound(s); });
    $('sounds').appendChild(b);
  });
  MUSIC.forEach(function (i) { $('music-links').appendChild(link(i)); });
  VIDEO.forEach(function (i) { $('video-links').appendChild(link(i)); });
  // Streaming services dropped Android versions this old, so links there would only disappoint.
  var tooOld = /Android [1-4]\./.test(navigator.userAgent);
  $('streaming').hidden = tooOld; $('too-old').hidden = !tooOld;

  $('files').addEventListener('change', function () {
    var picked = Array.prototype.slice.call(this.files);
    if (picked.length) {
      queue = picked.map(function (f) { return { file: f, name: f.name.replace(/\.[^.]+$/, '') }; }); at = 0; playItem();
    }
    this.value = '';
  });
  $('player-toggle').addEventListener('click', toggle);
  $('player-next').addEventListener('click', next);
  $('player-stop').addEventListener('click', stop);
  ['play', 'pause'].forEach(function (n) { audio.addEventListener(n, draw); });
  audio.addEventListener('ended', function () { if (queue.length) { next(); } });
  audio.addEventListener('error', function () { if (queue.length && audio.getAttribute('src')) { fail(); } });
  draw();

  // Lock screen and headphone buttons.
  if ('mediaSession' in navigator && navigator.mediaSession.setActionHandler) {
    [['play', toggle], ['pause', toggle], ['nexttrack', function () { if (queue.length > 1) { next(); } }]].forEach(function (a) {
      try { navigator.mediaSession.setActionHandler(a[0], a[1]); } catch (e) {}
    });
  }

  // Browsers only allow sound that follows a tap, so Start plays the chime silently once.
  var ringing = 0, primed = false;
  function prime() {
    if (primed) { return; }
    primed = true; chime.muted = true;
    function reset() { if (!ringing) { chime.pause(); try { chime.currentTime = 0; } catch (e) {} } chime.muted = false; }
    var p = begin(chime, reset);
    if (p && p.then) { p.then(reset, function () { primed = false; }); } else { setTimeout(reset, 300); }
  }
  // Three rounds at the end of a session, which also stops the music. One when it's time for the heat.
  function ring(times) {
    if (times > 1) { stop(); }
    ringing = times; chime.muted = false;
    try { chime.currentTime = 0; } catch (e) {}
    begin(chime);
    if (navigator.vibrate) { navigator.vibrate([400, 200, 400]); }
  }
  function silence() { ringing = 0; chime.pause(); }
  chime.addEventListener('ended', function () { ringing -= 1; if (ringing > 0) { begin(chime); } });

  return { prime: prime, ring: ring, silence: silence, state: function () { return { ringing: ringing, playing: !audio.paused, at: audio.currentTime }; } };
}());
