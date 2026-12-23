# Sauna

A web app for an infrared sauna: session timer, preheat planner, sounds, streaming shortcuts and history.

**https://sscully2324.github.io/sauna/**

It does **not** control the heaters. Set the heat, and turn it off, on the sauna's own panel.
Not affiliated with Sunlighten.

On an iPhone or iPad: Share, then Add to Home Screen. On Android: Install.

## Good to know

- Nothing is uploaded. History, plans and programs stay on each device. Use Save a backup and Restore a backup, under History, to move them.
- The chime needs the page open and the screen on. The app keeps the screen on during a session where the browser allows it.
- Preheat reminders come from the phone's calendar. Times are estimates, at about 1°F a minute.
- After the first visit it opens offline. Each sound works offline once it has been played.
- The sounds were generated for this project. No streaming radio is included: SomaFM asks sites not to link to it.

## Code

No build step. ES5 and older CSS, to suit Android 4.4.

- `core.js`: limits (60 minutes, 158°F), timing, plans, calendar files, backups. No page code.
- `app.js` session, programs, history. `plan.js` planner. `media.js` player and chime. `extras.js` sharing, backups, install tip. `ui.js` shared helpers. `sw.js` offline copy.
- Tests: `node --test test/`
- Run locally: `python3 -m http.server 8123`
- The site is served from the `gh-pages` branch. When adding a file, list it in `sw.js` and raise the cache number.

Barlow font: SIL Open Font License, see `fonts/LICENSE.txt`.
