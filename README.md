# Watch Collection

A local web app for your watch collection: photos, a rotating 3D model of each watch, and a tracker for everything that needs checking or syncing.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` makes a static copy in `dist/`, and `npm test` runs the tests.

What's planned next (3D model import, a searchable watch catalog) is in [ROADMAP.md](ROADMAP.md).

## On your phone

The app is a Progressive Web App: once it's served over HTTPS you can add it to the home screen, where it opens full screen with its own icon, works offline, and on phones that support it shows a badge with the number of watches needing attention.

- **iPhone (Safari):** open the address, tap **Share**, then **Add to Home Screen**.
- **Android (Chrome):** open the address and tap **Install** in the banner at the top, or **Add to Home screen** in the ⋮ menu.

Hosting: `.github/workflows/deploy.yml` builds the app and publishes it on GitHub Pages on every push to `main` (enable Pages with source "GitHub Actions" in the repository settings). Any static host works too: upload the `dist/` folder.

Each device keeps its own copy of the collection. To move it, use **Export backup** on one device (on a phone it opens the share sheet) and **Import backup** on the other.

To try it on a phone on the same Wi-Fi without hosting: `npm run build`, then `npm run preview -- --host` and open the address it prints. Plain http on the local network can't install the app or work offline, but everything else works.

`npm run icons` redraws the icons in `public/icons/` (from `scripts/make-icons.mjs`).

## What it does

- **Collection**: every watch as a card, with its cover photo or a rendering of its dial, a status pill and a power-reserve bar.
- **3D model**: each watch is built from its description (case shape and size, metal, bezel, dial colour and finish, markers, hands, strap or bracelet). You can spin it, drag it around, zoom in, and look at the front, side or engraved caseback. The hands show the time your watch is **actually** showing: mechanical seconds sweep, quartz seconds tick, and a stopped watch's hands are frozen. The date window shows the date your watch would show.
- **Photos**: drag and drop or pick images. They are downscaled, kept in the browser, and one can be the cover.
- **Functions and trackers**: you tick what a watch does (date, moonphase, GMT, chronograph…) and it gets the trackers that go with it. Each watch lists what's being tracked and why, with a switch for each.
- **Checks & sync**: the app works out the state of each watch from what you record (when you set it, wound it, wore it):
  - mechanical watch stopped, or about to run out of power reserve
  - date wrong after a 30-day month or February (simple date and day-date wheels), or after February (annual calendars); perpetual calendars are left alone, but get step-by-step reset instructions if they stop
  - time an hour off after a daylight-saving change, plus estimated drift from the watch's s/day rate
  - clock changes in the place your GMT hand follows
  - moonphase drift, with the number of clicks to correct it
  - solar, kinetic and smartwatches that have gone without light, movement or a charge
  - yearly pressure tests for dive watches
  - battery due (quartz), service due, your own repeating reminders
  - watches you haven't worn for 30 days
- **Accuracy**: tap as the seconds hand passes 12, and again a day or more later, and the app works out the s/day rate.
- **Reference clock** with seconds, today's moon phase, the next DST change and the next month-end correction.
- **Calendar export** (`.ics`) with a year of reminders for your phone's calendar.
- **Backup**: export and import everything, photos included, as one JSON file.

Radio, GPS and smartwatches count as "sets itself", so they are left out of time and date checks. Radio and GPS ones ask you to confirm they followed each clock change.

## Where the data lives

Everything is stored in the browser's IndexedDB on this computer. Nothing is uploaded. Use **Export backup** in the footer now and then, and **Import backup** to move the collection to another browser or device.

## Code map

- `src/lib/functions.ts`: the list of watch functions
- `src/lib/trackers.ts`: one rule per tracker: which functions bring it in, what it checks, what its button does
- `src/lib/simulate.ts`: works out what each watch is showing (running, hands offset, date wheel, moon disc)
- `src/lib/checks.ts`: runs the rules to produce the checks and upcoming events
- `src/lib/migrate.ts`: upgrades watches and backups saved by older versions
- `src/lib/accuracy.ts`: turns seconds-hand taps into a rate
- `src/lib/time.ts`: moon age, DST detection, date helpers
- `src/three/`: the procedural 3D watch (`WatchModel.tsx`), the viewer and lighting (`WatchViewer.tsx`), canvas-drawn dial, bezel, caseback and strap textures
- `src/pages/`: collection, watch detail, editor, checks & sync
- `src/store.ts`: IndexedDB storage for watches and photos, backup import/export
- `tests/`: tests for the checks, moon, functions, trackers, backups and accuracy; they also run before every deploy
