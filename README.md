# Watch Collection

A local web app for your watch collection: photos, a rotating 3D model of each watch, and a tracker for everything that needs checking or syncing.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` makes a static copy in `dist/`.

What's planned next (3D model import, a searchable watch catalog, trackers set up from each watch's functions) is in [ROADMAP.md](ROADMAP.md).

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
- **Checks & sync**: the app works out the state of each watch from what you record (when you set it, wound it, wore it):
  - mechanical watch stopped, or about to run out of power reserve
  - date wrong after a 30-day month or February (simple date and day-date wheels), or after February (annual calendars); perpetual calendars are left alone
  - time an hour off after a daylight-saving change, plus estimated drift from the watch's s/day rate
  - moonphase drift, with the number of clicks to correct it
  - battery due (quartz), service due, your own repeating reminders (pressure test, cleaning…)
  - watches you haven't worn for 30 days
- **Reference clock** with seconds, today's moon phase, the next DST change and the next month-end correction.
- **Calendar export** (`.ics`) with a year of reminders for your phone's calendar.
- **Backup**: export and import everything, photos included, as one JSON file.

Radio, GPS and smartwatches can be marked as "sets itself", so they are left out of time and date checks.

## Where the data lives

Everything is stored in the browser's IndexedDB on this computer. Nothing is uploaded. Use **Export backup** in the footer now and then, and **Import backup** to move the collection to another browser or device.

## Code map

- `src/lib/checks.ts`: simulates each watch (running, hands offset, date wheel, moon disc) and produces the checks and upcoming events
- `src/lib/time.ts`: moon age, DST detection, date helpers
- `src/three/`: the procedural 3D watch (`WatchModel.tsx`), the viewer and lighting (`WatchViewer.tsx`), canvas-drawn dial, bezel, caseback and strap textures
- `src/pages/`: collection, watch detail, editor, checks & sync
- `src/store.ts`: IndexedDB storage for watches and photos, backup import/export
