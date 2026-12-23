'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('every file the page needs exists and is saved for offline use', () => {
  const saved = [...read('sw.js').match(/FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of saved.filter((f) => f !== './')) assert.ok(fs.existsSync(path.join(root, f)), f);
  const used = [...read('index.html').matchAll(/(?:src|href)="([^":]+)"/g)].map((m) => m[1]);
  for (const f of used) assert.ok(saved.includes(f), f + ' is not saved for offline use');
});
test('every sound in the player has a file', () => {
  for (const m of read('media.js').matchAll(/\['(\w+)', '[^']+'\](?=[,\]])/g)) {
    if (!/^[A-Z]/.test(m[1])) assert.ok(fs.existsSync(path.join(root, 'sounds', m[1] + '.m4a')), m[1]);
  }
  assert.ok(fs.existsSync(path.join(root, 'sounds/chime.m4a')));
  assert.match(read('sw.js'), /saveSound\(new URL\('sounds\/chime\.m4a'/, 'the chime must be saved for offline use');
});
