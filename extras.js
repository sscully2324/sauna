/* Sharing, backups and the install tip. ES5 only. */
window.SaunaExtras = function (app) {
  'use strict';
  var C = window.SaunaCore, UI = window.SaunaUI, $ = UI.$;
  function say(message) { UI.text('extras-message', message); }
  function quiet() {}

  $('share-app').addEventListener('click', function () {
    var url = location.href.split('#')[0];
    if (navigator.share) { navigator.share({ title: 'Sauna', url: url })['catch'](quiet); return; }
    if (navigator.clipboard) { navigator.clipboard.writeText(url).then(function () { say('Link copied.'); }, function () { say(url); }); return; }
    say(url);
  });

  $('backup').addEventListener('click', function () {
    var content = C.toBackup(app.state(), Date.now()), name = 'sauna-backup-' + new Date().toISOString().slice(0, 10) + '.json', file = null;
    try { file = new File([content], name, { type: 'application/json' }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] })['catch'](quiet); return; }
    var a = UI.make('a'), url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    a.href = url; a.setAttribute('download', name); document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    say('Backup saved to your downloads.');
  });

  $('restore').addEventListener('change', function () {
    var file = this.files[0], input = this, reader = new FileReader();
    if (!file) { return; }
    reader.onload = function () {
      var before = app.state().history.length, merged = C.mergeBackup(app.state(), reader.result, Date.now());
      input.value = '';
      if (!merged) { say('That file isn\u2019t a sauna backup.'); return; }
      app.restore(merged);
      var added = merged.history.length - before;
      say('Backup restored. ' + (added === 1 ? '1 session' : added + ' sessions') + ' added.');
    };
    reader.onerror = function () { say('Couldn\u2019t read that file.'); };
    reader.readAsText(file);
  });

  // Install tip: once, and never inside the installed version.
  var installed = navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  var isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var prompt = null;
  function tip(message) { UI.text('install-text', message); $('install').hidden = false; }
  function close() { $('install').hidden = true; UI.save('tipClosed', true); }
  if (!installed && !UI.load('tipClosed')) {
    if (isApple) { tip('To open this like an app, tap Share, then Add to Home Screen.'); }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); prompt = e; $('install-go').hidden = false; tip('Add this to your device and open it like an app.');
    });
  }
  $('install-go').addEventListener('click', function () { if (prompt) { prompt.prompt(); } close(); });
  $('install-close').addEventListener('click', close);
};
