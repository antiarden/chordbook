# ChordBook

A zero-dependency, offline-first, mobile-first Progressive Web App (PWA) for singer-songwriters — built with plain HTML, CSS, and ES modules (no build step required).

See [PROJECT_HISTORY.md](./PROJECT_HISTORY.md) for the full design decisions and phase-by-phase build log.

## Features
- **High-Contrast Chord Diary (scrolls away with text):** Auto-generates guitar chord diagrams (open, barre, `X`/`O` markers, fingerings, fret labels) from the chords in your song. Tap any inline chord to pop up its diagram, or pick a preferred voicing from the dictionary to display in the strip.
- **Separated `Play` and `Edit (Tap | Text)` Modes:**
  - **Play:** Distraction-free sheet with word-locked chord wrapping so chords stay pinned to the right word on narrow phones.
  - **Tap:** Tap any word to place, swap, or remove a chord, or tap `✎` to edit a line.
  - **Text:** Full raw ChordPro editor with a quick chord & directive bar.
- **`INSERT` (`Tab` · `Draw` · `Staff` · `Dir`):**
  - **Tab:** Horizontally scrollable monospace 6-string tab blocks (tap-grid builder or raw text).
  - **Draw:** Freehand HTML5 `<canvas>` tab drawing pad (finger, Apple Pencil, or mouse) with toggleable 6-string guide, colors, pen sizes, eraser, and undo.
  - **Staff:** Tap-on-staff SVG clef notation builder (treble/bass clef, key & time signatures, whole/half/quarter/eighth notes, sharps/flats, rests, bar lines).
  - **Dir:** Section headers (`[Intro]`, `[Verse]`, `[Chorus]`, etc.) and written performance/strum directions.
  - Every insert supports **`Move`** (tap-to-place target slots), **`Choose spot…`**, **`Edit`**, and **`Delete`**.
- **`DICT` (Rhyming Dictionary):** Instant offline songwriter rhyme dictionary + optional Datamuse online lookup with syllable counts and tap-to-copy.
- **`AID` (`Circle` · `Chords` · `Finder` · `Scales`):**
  - **Circle:** Interactive SVG Circle of Fifths, diatonic/color chords, and insertable progressions.
  - **Chords:** Multi-voicing guitar chord dictionary with per-song **`Use in song`** voicing override.
  - **Finder:** Reverse chord finder with an interactive 0–12 guitar fretboard.
  - **Scales:** Whole-song and per-section scale suggestions with fit percentages and a 0–12 guitar fretboard highlighting roots, chord tones, and scale notes.
- **`rec` (Voice Drafts):** Cross-platform `MediaRecorder` dock (`audio/mp4` on macOS/iOS Safari, `audio/webm` on Android Chrome) with live level meter, active input label, diagnostic error messages, and per-song IndexedDB playback/download/delete.
- **Lyric & Chord History:** Auto and manual snapshots with green/red inline diffs and safe Restore.
- **Library Organization:** Search, **`All` · `In Progress` · `Complete`** status tabs, and customizable user-created folders (starts empty — no preset names).
- **Retro Themes & Fonts:** **OLED Black**, **Terminal Green**, **Terminal Amber**, and **Windows 95**; fonts include **System Sans**, **Monospace**, **OpenDyslexic**, and **Notebook Serif**.
- **Portable Backups:** Export/import `.cho` ChordPro files and full JSON backups (including statuses, folders, custom voicings, and drawn tab sketches).

## Run Locally (no Node required)
```bash
cd /path/to/chordbook
python3 -m http.server 8123
```
Open `http://localhost:8123`.

## Install as a PWA (iOS & Android)
Host the folder over **HTTPS** (such as GitHub Pages, Netlify, Cloudflare Pages, or Vercel — zero build step):
- **iOS (Safari):** Open the site → **Share** → **Add to Home Screen**
- **Android (Chrome):** Open the site → **Menu (`⋮`)** → **Install app**

*(Microphone recording and Service Worker offline caching require HTTPS or `localhost`.)*
