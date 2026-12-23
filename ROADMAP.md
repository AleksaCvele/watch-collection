# Roadmap

_Last updated: 13 December 2026_

Where the app is going next: **real 3D models you can import**, **a watch catalog you can search and pull watches in from**, and **trackers set up automatically from each watch's functions**.

Sizes are relative: **S** is a small change, **M** a solid feature, **L** a multi-part project.

---

## Where we are (v0.1, live)

Live at <https://aleksacvele.github.io/watch-collection/>.

- Collection with photos, dial thumbnails and status pills
- A procedural 3D model built from about 15 look settings (case, bezel, dial, hands, strap). The hands show what the watch is actually showing.
- Checks: stopped or low power reserve, month-end date, daylight saving, drift, moonphase, battery, service, custom reminders, unworn
- Reference clock, a 60-day timeline, `.ics` calendar export, JSON backup and import
- Installable phone app (PWA) that works offline. Data stays on each device.

**Gaps this roadmap closes:** every watch has to be typed in by hand. The 3D model is only an approximation. Trackers come from a fixed set of checkboxes rather than from what the watch actually does.

---

## Guiding decisions

1. **Local-first and private.** Your collection, photos and models stay on your device. The catalog is public, read-only reference data.
2. **Load lazily. Never download "all the watches".** Search uses a small index. A watch's full details load only when you open it, and a 3D file only when you add it.
3. **The procedural model is the instant preview.** Catalog entries carry a look preset, so a preview costs a few hundred bytes instead of a multi-megabyte 3D file. A real 3D model is an optional upgrade per watch.
4. **Functions drive trackers.** There is one shared list of watch functions (date, moonphase, GMT…). Each function knows which trackers it needs. Catalog import, manual entry and external sources all fill the same list.

---

## Phase 1: Functions → trackers (foundation) · M

The catalog depends on this: once a watch's functions are known, its trackers set themselves up.

- [ ] **Function vocabulary.** One list with labels and icons. It covers:
  - Display: `hours`, `minutes`, `seconds`, `small-seconds`
  - Calendar: `date`, `big-date`, `day-date`, `annual-calendar`, `perpetual-calendar`
  - Astronomy and travel: `moonphase`, `precision-moonphase`, `gmt`, `world-time`
  - Timing: `chronograph`, `flyback`, `tachymeter`
  - Power: `power-reserve-indicator`, `solar`, `kinetic`, `radio-controlled`, `smart`
  - Other: `alarm`, `dive-bezel`, `tourbillon`, `minute-repeater`
- [ ] **Tracker rules.** Move today's hard-coded checks into small rules. Each rule declares which functions it applies to, how it computes its state, and which button resolves it. Existing rules move over unchanged. New ones:
  - `gmt` / `world-time`: daylight-saving changes in the **second** time zone (needs a "home" and an "away" zone)
  - `precision-moonphase`: about 1 day of drift per 122 years instead of per 2.7 years
  - `perpetual-calendar`: no month-end checks. Once stopped, it shows a "full reset needed" guide.
  - `solar`: "hasn't seen light in N days" (charge level)
  - `radio-controlled`: "missed sync, check reception"
  - `smart`: charging reminder
  - `dive-bezel` / water resistance: yearly pressure test, suggested automatically
  - `chronograph`, `tourbillon`, `minute-repeater`: suggested service intervals
- [ ] **"Trackers for this watch" panel.** It lists what's being tracked and why, with a switch to turn any tracker off.
- [ ] **Data migration.** Add `functions[]` to every watch and fill it from today's fields (calendar type, moonphase, GMT, chronograph, movement). Add a schema version number so future changes can migrate safely.
- [ ] **Quick win: measure accuracy.** You tap when the watch's seconds hand passes 12. Do it again a day or more later and the app works out the s/day rate itself, so you don't have to guess it.

**Done when** adding a function in the editor creates its trackers automatically, and every existing check still behaves the same.

---

## Phase 2: Import your own 3D model · M

For watches where the procedural model isn't close enough.

- [ ] **Import `.glb`** (and self-contained `.gltf`) from the watch page or the editor. The file is stored on-device in IndexedDB, next to the photos.
- [ ] **Fit it automatically.** Center the model, scale it to the case size in mm, and offer a "turn to face front" adjuster. The existing studio lighting, shadows and turntable stay.
- [ ] **Animated hands.** If the model's hand objects are named (`hand_hour`, `hand_minute`, `hand_second`, `hand_gmt`), the app turns them to show the watch's real or simulated time. Without names, a "pick the hour hand" step lets you tap the right part. Otherwise the model stays static and the status card shows the time and date.
- [ ] **Compressed models.** Draco and meshopt decoders ship with the app so they work offline. Show the file size and warn above about 15 MB.
- [ ] **Toggle per watch:** "3D: procedural / imported". You can export the imported file again later.
- [ ] **Where models can come from** (in-app help):
  - Phone scanning apps that export GLB. Shiny steel and crystal scan badly, so scanning the watch on a matte spray or in a light tent helps.
  - AI image-to-3D tools fed with your photos
  - Bought or commissioned models
  - Sketchfab (in Phase 4)
- [ ] **Later: view in AR** with Google's `<model-viewer>` (Scene Viewer on Android, Quick Look on iPhone), to see it on your wrist or desk.

**Done when** a GLB imported on a phone shows up on the watch page, survives a backup and restore, and turns its hands when they are named.

---

## Phase 3: Watch catalog (search → preview → add) · L

The flow you described: search by model, preview it, add it, trackers included.

### The flow
1. **Add watch → search.** Type a brand, model, reference or nickname (`diver 300`, `SD-300`). Results appear as you type, each with a dial thumbnail, the key specs and the function icons.
2. **Preview sheet.**
   - The 3D procedural model from the entry's look preset. If the entry has a real 3D model, a "Load 3D model (2.4 MB)" button appears.
   - Specs: case, movement, power reserve, water resistance
   - The functions, and the **trackers that will be set up**, each with a switch
3. **Add to collection.** This opens the editor pre-filled, so you only add your own details (strap, purchase date, photos, when you last set it). The watch keeps a `catalogRef` so later catalog corrections can be offered as updates.
4. **Not found?**
   - **"Start from a similar watch"** copies the closest entry and lets you edit it.
   - **"Suggest it for the catalog"** opens a pre-filled GitHub issue.

### How it stays small ("having all of them would be too much")
- `catalog/index.json`: one short line per watch (id, brand, model, references, aliases), loaded once and cached offline. About 100 bytes per watch, so 5,000 watches is about 0.5 MB, or roughly 100 KB gzipped.
- `catalog/brands/<brand>.json`: full entries, fetched only when you open a result
- 3D files: fetched only when you ask for them, then kept on-device
- Search runs on the device (for example with MiniSearch: typo-tolerant and fast), so it keeps working offline.

### Catalog entry (sketch)
```json
{
  "id": "sample-diver-300",
  "brand": "Sample",
  "model": "Diver 300",
  "references": ["SD-300"],
  "aliases": ["the black diver"],
  "movement": { "type": "automatic", "caliber": "A-28", "powerReserveHours": 70, "frequencyVph": 28800 },
  "functions": ["hours", "minutes", "seconds", "date", "dive-bezel"],
  "case": { "diameterMm": 41, "shape": "round", "material": "steel", "waterResistanceM": 300 },
  "look": { "bezel": "diver", "dialColor": "#111317", "indexStyle": "dot", "handStyle": "sword", "strap": "bracelet" },
  "model3d": null,
  "sources": ["https://…"]
}
```

### Tasks
- [ ] Catalog JSON schema, plus a CI check that validates every entry on each pull request
- [ ] Build step that generates `index.json` and the brand shards from the source files
- [ ] Search page, preview sheet, and editor pre-fill
- [ ] Seed the catalog with your own watches first, then the most common models
- [ ] "Update available" prompt when a catalog entry changes after you added it
- [ ] "Suggest a watch" issue template

**Done when** you can search, preview and add a watch in under a minute on a phone, offline after the first visit, with its trackers already set up.

---

## Phase 4: A bigger catalog and outside sources · L

- [ ] **Community additions.** Pull requests add entries. A contribution guide covers the look preset, plus a new "Copy as catalog entry" button in the editor that turns a watch you've set up into an entry.
- [ ] **WatchBase Data Feed (optional, paid).** It has search by keyword and by reference, plus caliber details. If the feed includes each caliber's functions (check this first), it can fill `functions[]` automatically. Its key can't live in a public app, so either you paste your own key (stored on-device only), or a small proxy (for example a Cloudflare Worker) holds the key and caches answers. Check their terms on caching and redistribution first.
- [ ] **Sketchfab 3D models.** Their download API needs each user to sign in with their own Sketchfab account, credit Sketchfab, and show each model's Creative Commons license in the app. Download links expire, so the file itself is stored rather than the link. This gives "find a 3D model for this watch" without the repo hosting the files.
- [ ] **Wikidata (free):** a short spike to test coverage. Probably only famous models, but useful for brand names, logos and aliases.
- [ ] **Out of scope:** scraping Chrono24, WatchBase or similar sites. It's against their terms and breaks without warning.

---

## Later / ideas

- **Sync between devices.** Today each device keeps its own copy. Options: an encrypted backup file in your own Google Drive or iCloud, or a small sync backend.
- **Real notifications.** Web push for "date correction tomorrow" needs a small server. The `.ics` export covers this for now.
- **Collection value.** The WatchCharts API has market prices, but it's paid and its standard license is internal use only, so it would only suit a personal key.
- **Timegrapher-lite:** estimate the rate from the tick sound through the phone's microphone
- **Strap library:** several straps per watch, with swap reminders
- **Wear stats and rotation suggestions:** "you haven't worn your dress watch this month"

---

## Open questions

1. **Catalog source to start with:** hand-curated and free (your watches first), or pay for WatchBase data from the start?
2. **Budget:** is a small proxy or hosting cost acceptable, or should everything stay free (bring-your-own-key only)?
3. **3D models in the public catalog:** realistic models of branded watches are designs the brands protect. The suggested default is that the public catalog ships specs and look presets only, and real 3D files stay on your device, imported by you or downloaded through your own Sketchfab account.
4. **Who edits the catalog:** just you, or open to pull requests from anyone?
5. **Sync:** does it need to come before the catalog, if you use the app on both phone and desktop?

---

## Risks

| Risk | Mitigation |
| --- | --- |
| Licensing of watch data and 3D models | Catalog holds facts and our own presets; 3D files are user-provided or fetched under the user's own account with the license shown |
| Big 3D files on phones (storage, memory) | Compressed formats, size warning, procedural model as the default |
| Imported models arrive with odd scale, orientation or unnamed parts | Auto-fit, a face-front adjuster, and a "pick the hand" step |
| Paid API keys exposed in a public app | Bring-your-own-key stored on-device, or a proxy that holds the key |
| Catalog mistakes become wrong trackers | Every tracker can be switched off, and entries list their sources |

---

## References

- WatchBase Data Feed API docs: <https://watchbase.com/manuals/datafeed> (search: <https://watchbase.com/manuals/datafeed/1/en/topic/search>, by reference: <https://watchbase.com/manuals/datafeed/1/en/topic/search-refnr>)
- WatchCharts API and license: <https://watchcharts.com/api>, <https://watchcharts.com/api/license>
- Sketchfab Download API guidelines and terms: <https://sketchfab.com/developers/download-api/guidelines>, <https://sketchfab.com/developers/terms>
- `<model-viewer>` (AR on the web): <https://modelviewer.dev/>
- Wikidata "product model" class: <https://www.wikidata.org/wiki/Q10929058>
