# ChordBook — Project History

A concise record of how **ChordBook** was designed, built, and refined.

## Design Direction (from mockup)
- **Target:** Mobile-first offline Progressive Web App (PWA) for singer-songwriters using both iOS and Android (guitar, vocals, keyboard — prioritizing rhythm & lead guitar).
- **Layout:**
  - Minimal scrolling top bar (`Library`, editable title, `History`, `⋮` menu, `Key` pill, separated `Play` vs. `Edit: Tap | Text`).
  - Light high-contrast **white chord diagram strip** at the top that scrolls away with the text (auto-generated from the song's chords; tapping any inline chord pops up its diagram).
  - Pure OLED black song canvas with amber/yellow chords anchored directly above words so wrapping on narrow phone screens never breaks chord alignment.
  - Persistent 4-button bottom action bar: **`INSERT`** · **`DICT`** · **`AID`** · **`rec`**.
- **Storage:** Offline-first local storage (`IndexedDB` for songs, lyric history snapshots, voice recordings, and sketches; `localStorage` for theme/font preferences and custom folders) with portable `.cho` ChordPro & JSON backup export/import.

## Milestones

### MVP (Initial Build)
- Zero-build, zero-dependency HTML/CSS/ES module PWA (`index.html`, `manifest.webmanifest`, `sw.js`, PNG/SVG icons).
- Core modules: `music.js`, `chord-svg.js`, `chordpro.js`, `storage.js`, `rhymes.js`, `recorder.js`, `seed.js`, `app.js`.
- Play / Tap / Text modes (tap-a-word chord picker + raw ChordPro editor).
- Monospace horizontally scrollable guitar tab blocks with tap-to-edit 6-string grid.
- Offline songwriter rhyming dictionary + optional Datamuse online lookup.
- Interactive SVG Circle of Fifths with diatonic/color chords and insertable progressions.
- Cross-platform voice draft recorder (`MediaRecorder`) hovering above the bottom bar.
- Lyric & chord revision history with inline green/red LCS diffs and safe Restore.
- Starter demo song: *Porch Light (Tab Demo)*.
- Mobile viewport (`390×844`) browser verification: fixed `TAB_STRINGS` initialization order, darkened scrollbars, made bottom sheets fully opaque, expanded two-row top bar for unclipped titles, and prevented `+ New Song` wrapping.

### Safari / Mac mini Recorder Hardening
- Updated `recorder.js` for macOS/iOS Safari quirks:
  - Safari-first `audio/mp4` codec order with fallback to native default `MediaRecorder(stream)`.
  - Avoided `250ms` timeslice on Safari and added safe `requestData()` + `1.2s` stop safety timeout.
  - Added `{ audio: true }` fallback if raw music constraints are rejected.
  - Resumed `AudioContext` for live level meter feedback.
  - Added active mic device label readout and persistent diagnostic error banner inside the Voice Drafts sheet (`NotFoundError`, `NotAllowedError`, `NotReadableError`, 0-byte capture, insecure context).

### Phase 1 — Core UX & Organization
- Separated **`Play`** button from **`Edit: Tap | Text`** segmented control.
- Added **`Move`** mode for tabs, sections, and written directions with dashed **`↳ Place here`** target slots (`moveBlockRange` / `insertBlockAt`), plus **`Choose spot…`** on insert.
- Added Library status tabs (**`All` · `In Progress` · `Complete`**) and customizable user-created folders (**zero predetermined folder names**), plus **New Song** setup sheet and folder/status controls inside Song Options.

### Phase 2 — Guitar Knowledge & Retro Themes
- Expanded **`AID`** into 4 tabs while keeping the 4-button bottom bar:
  - **`Circle`** — Interactive Circle of Fifths & progressions.
  - **`Chords`** — Multi-voicing chord dictionary (Open, E/A/D/C-shape voicings up the neck) with per-song **`Use in song`** preferred voicing override rendered in the top Chord Diary strip.
  - **`Finder`** — Reverse chord finder with interactive 0–12 guitar fretboard (Exact, Inversion/slash, Shell matches).
  - **`Scales`** — Whole-song and per-section scale suggestions with ranked fit percentages and a 0–12 guitar fretboard highlighting Roots, Chord Tones, and Scale Notes.
- Added **Themes & Fonts** (`themes.css`):
  - Themes: **OLED Black**, **Terminal Green** (CRT phosphor + scanlines), **Terminal Amber** (CRT warm amber + scanlines), and **Windows 95** (teal desktop, gray 3D bevels, navy title bars, white Notepad canvas with maroon chords).
  - Fonts: **System Sans**, **Monospace**, **OpenDyslexic**, and **Notebook Serif**.

### Caching & Look Sheet Fixes (`v8` → `v11`)
- Switched `sw.js` from cache-first to **network-first** with cache fallback, added `?v=` cache-busting on ES module imports and stylesheets, and auto-unregistered stale service workers on `localhost` / LAN IPs while keeping full offline caching on HTTPS hosts.
- Fixed a crash in `renderLookSheet()` caused by unescaped backticks around `` `.woff2` `` inside a template literal (`<code>.woff2</code>`).
- Verified all views, sheets, and themes using Apple's Safari JavaScriptCore (`jsc`) engine.

### Phase 3 — Drawing Pad & Clef Notation (`v12`)
- Expanded **`INSERT`** into **`Tab` | `Draw` | `Staff` | `Dir`**, all supporting **`Move`**, **`Choose spot…`**, **`Edit`**, and **`Delete`**:
  - **`Draw` (`sketch.js`):** High-DPI HTML5 `<canvas>` freehand tab drawing pad with Pointer Events (finger, Apple Pencil, mouse), toggleable faint 6-string guide, 5 ink colors, 3 pen sizes, Eraser, Undo, and Clear. Saved in `song.sketches` and included in JSON backups.
  - **`Staff` (`staff.js`):** Theme-aware tap-on-staff SVG clef notation builder (treble/bass clef, key & time signatures, whole/half/quarter/eighth notes, sharps/flats/naturals, rests, bar lines, ledger lines, Undo/Clear). Stored as diff-friendly plaintext (`{start_of_staff}` / `{end_of_staff}`).
- Verified 10/10 JS modules, staff roundtrips, ChordPro block parsing, and 19/19 views & sheets in Safari `jsc` with 0 failures.
