// Music theory utilities, transposition, Circle of Fifths, and guitar chord voicings.

export const NOTES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const NOTES_FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const NOTE_TO_INDEX = {
  C: 0, 'B#': 0,
  'C#': 1, Db: 1,
  D: 2,
  'D#': 3, Eb: 3,
  E: 4, Fb: 4,
  F: 5, 'E#': 5,
  'F#': 6, Gb: 6,
  G: 7,
  'G#': 8, Ab: 8,
  A: 9,
  'A#': 10, Bb: 10,
  B: 11, Cb: 11,
};

const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

export const CHORD_QUALITIES = [
  { id: '', label: 'Maj' },
  { id: 'm', label: 'm' },
  { id: '7', label: '7' },
  { id: 'maj7', label: 'maj7' },
  { id: 'm7', label: 'm7' },
  { id: 'sus2', label: 'sus2' },
  { id: 'sus4', label: 'sus4' },
  { id: 'add9', label: 'add9' },
  { id: '6', label: '6' },
  { id: 'm6', label: 'm6' },
  { id: 'dim', label: 'dim' },
  { id: 'aug', label: 'aug' },
  { id: '5', label: '5' },
  { id: '9', label: '9' },
];

export function noteToIndex(note) {
  if (!note) return -1;
  const clean = note.charAt(0).toUpperCase() + note.slice(1).replace('♭', 'b').replace('♯', '#');
  return Object.prototype.hasOwnProperty.call(NOTE_TO_INDEX, clean) ? NOTE_TO_INDEX[clean] : -1;
}

export function prefersFlats(key) {
  if (!key) return false;
  return FLAT_KEYS.has(key);
}

export function indexToNote(idx, useFlats = false) {
  const n = ((idx % 12) + 12) % 12;
  return useFlats ? NOTES_FLAT[n] : NOTES_SHARP[n];
}

export function parseChord(chordStr) {
  if (!chordStr || typeof chordStr !== 'string') return null;
  const m = chordStr.trim().match(/^([A-Ga-g])([#b♯♭]?)(.*?)(?:\/([A-Ga-g][#b♯♭]?))?$/);
  if (!m) return null;
  const root = m[1].toUpperCase() + (m[2] ? m[2].replace('♯', '#').replace('♭', 'b') : '');
  const rootIdx = noteToIndex(root);
  if (rootIdx === -1) return null;
  const quality = m[3] || '';
  let bass = null;
  let bassIdx = -1;
  if (m[4]) {
    bass = m[4].charAt(0).toUpperCase() + m[4].slice(1).replace('♯', '#').replace('♭', 'b');
    bassIdx = noteToIndex(bass);
  }
  return { raw: chordStr.trim(), root, rootIdx, quality, bass, bassIdx };
}

export function normalizeEnharmonic(root) {
  const map = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };
  return map[root] || root;
}

export function transposeChord(chordStr, semitones, targetKey = '') {
  if (!semitones) return chordStr;
  const parsed = parseChord(chordStr);
  if (!parsed) return chordStr;
  const useFlats = targetKey ? prefersFlats(targetKey) : chordStr.includes('b') && !chordStr.includes('#');
  const newRoot = indexToNote(parsed.rootIdx + semitones, useFlats);
  const newBass = parsed.bassIdx >= 0 ? '/' + indexToNote(parsed.bassIdx + semitones, useFlats) : '';
  return `${newRoot}${parsed.quality}${newBass}`;
}

export function transposeKey(keyStr, semitones) {
  if (!keyStr || !semitones) return keyStr;
  const m = keyStr.match(/^([A-G][#b]?)(m?)$/);
  if (!m) return keyStr;
  const idx = noteToIndex(m[1]);
  if (idx === -1) return keyStr;
  const minor = m[2] === 'm';
  const sharp = indexToNote(idx + semitones, false) + (minor ? 'm' : '');
  const flat = indexToNote(idx + semitones, true) + (minor ? 'm' : '');
  return FLAT_KEYS.has(flat) ? flat : sharp;
}

// Voicing format:
// { frets: [E, A, D, G, B, e] (-1 = muted, 0 = open, >0 = fret),
//   fingers: [fE, fA, fD, fG, fB, fe] (0 = none, 1-4 = finger),
//   baseFret: number (default 1),
//   barres: [{ fret, fromString (0=lowE..5=highE), toString, finger }] }
const OPEN_VOICINGS = {
  // Majors
  C:   { frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0] },
  D:   { frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2] },
  E:   { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0] },
  F:   { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barres: [{ fret: 1, from: 0, to: 5, finger: 1 }] },
  G:   { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3] },
  A:   { frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0] },
  B:   { frets: [-1, 2, 4, 4, 4, 2], fingers: [0, 1, 2, 3, 4, 1], baseFret: 1, barres: [{ fret: 2, from: 1, to: 5, finger: 1 }] },

  // Minors
  Am:  { frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0] },
  Bm:  { frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], baseFret: 1, barres: [{ fret: 2, from: 1, to: 5, finger: 1 }] },
  'C#m': { frets: [-1, 4, 6, 6, 5, 4], fingers: [0, 1, 3, 4, 2, 1], baseFret: 4, barres: [{ fret: 4, from: 1, to: 5, finger: 1 }] },
  Dm:  { frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1] },
  Em:  { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0] },
  'F#m': { frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1], baseFret: 2, barres: [{ fret: 2, from: 0, to: 5, finger: 1 }] },
  'G#m': { frets: [4, 6, 6, 4, 4, 4], fingers: [1, 3, 4, 1, 1, 1], baseFret: 4, barres: [{ fret: 4, from: 0, to: 5, finger: 1 }] },

  // Dominant 7ths
  A7:  { frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0] },
  B7:  { frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4] },
  C7:  { frets: [-1, 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0] },
  D7:  { frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3] },
  E7:  { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0] },
  G7:  { frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1] },

  // Major 7ths
  Amaj7: { frets: [-1, 0, 2, 1, 2, 0], fingers: [0, 0, 2, 1, 3, 0] },
  Cmaj7: { frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0] },
  Dmaj7: { frets: [-1, -1, 0, 2, 2, 2], fingers: [0, 0, 0, 1, 2, 3] },
  Emaj7: { frets: [0, 2, 1, 1, 0, 0], fingers: [0, 3, 1, 2, 0, 0] },
  Fmaj7: { frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0] },
  Gmaj7: { frets: [3, 2, 0, 0, 0, 2], fingers: [3, 2, 0, 0, 0, 1] },

  // Minor 7ths
  Am7: { frets: [-1, 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0] },
  Bm7: { frets: [-1, 2, 4, 2, 3, 2], fingers: [0, 1, 3, 1, 2, 1], baseFret: 1, barres: [{ fret: 2, from: 1, to: 5, finger: 1 }] },
  Dm7: { frets: [-1, -1, 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], barres: [{ fret: 1, from: 4, to: 5, finger: 1 }] },
  Em7: { frets: [0, 2, 0, 0, 0, 0], fingers: [0, 2, 0, 0, 0, 0] },

  // Sus / Add9
  Asus2: { frets: [-1, 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0] },
  Asus4: { frets: [-1, 0, 2, 2, 3, 0], fingers: [0, 0, 1, 2, 3, 0] },
  Dsus2: { frets: [-1, -1, 0, 2, 3, 0], fingers: [0, 0, 0, 1, 2, 0] },
  Dsus4: { frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3] },
  Esus4: { frets: [0, 2, 2, 2, 0, 0], fingers: [0, 2, 3, 4, 0, 0] },
  Cadd9: { frets: [-1, 3, 2, 0, 3, 0], fingers: [0, 2, 1, 0, 3, 0] },
  Gadd9: { frets: [3, 2, 0, 2, 0, 3], fingers: [2, 1, 0, 3, 0, 4] },
  Eadd9: { frets: [0, 2, 2, 1, 0, 2], fingers: [0, 2, 3, 1, 0, 4] },

  // Power / 5
  E5: { frets: [0, 2, 2, -1, -1, -1], fingers: [0, 1, 2, 0, 0, 0] },
  A5: { frets: [-1, 0, 2, 2, -1, -1], fingers: [0, 0, 1, 2, 0, 0] },
  D5: { frets: [-1, -1, 0, 2, 3, -1], fingers: [0, 0, 0, 1, 3, 0] },

  // Diminished / Augmented
  Cdim: { frets: [-1, 3, 4, 2, 4, -1], fingers: [0, 2, 3, 1, 4, 0] },
  Ddim: { frets: [-1, -1, 0, 1, 0, 1], fingers: [0, 0, 0, 1, 0, 2] },
  Edim: { frets: [0, 1, 2, 0, 2, 0], fingers: [0, 1, 2, 0, 3, 0] },
  Bdim: { frets: [-1, 2, 3, 4, 3, -1], fingers: [0, 1, 2, 4, 3, 0] },
  Caug: { frets: [-1, 3, 2, 1, 1, 0], fingers: [0, 4, 3, 1, 2, 0] },
  Eaug: { frets: [0, 3, 2, 1, 1, 0], fingers: [0, 4, 3, 1, 2, 0] },
  Aaug: { frets: [-1, 0, 3, 2, 2, 1], fingers: [0, 0, 4, 2, 3, 1] },

  // 6ths / 9ths
  C6:  { frets: [-1, 3, 2, 2, 1, 0], fingers: [0, 4, 2, 3, 1, 0] },
  D6:  { frets: [-1, -1, 0, 2, 0, 2], fingers: [0, 0, 0, 1, 0, 2] },
  E6:  { frets: [0, 2, 2, 1, 2, 0], fingers: [0, 2, 3, 1, 4, 0] },
  G6:  { frets: [3, 2, 0, 0, 0, 0], fingers: [2, 1, 0, 0, 0, 0] },
  A6:  { frets: [-1, 0, 2, 2, 2, 2], fingers: [0, 0, 1, 1, 1, 1], barres: [{ fret: 2, from: 2, to: 5, finger: 1 }] },
  A9:  { frets: [-1, 0, 2, 4, 2, 3], fingers: [0, 0, 1, 3, 1, 2], baseFret: 1 },
  E9:  { frets: [0, 2, 0, 1, 0, 2], fingers: [0, 2, 0, 1, 0, 3] },
  D9:  { frets: [-1, -1, 0, 2, 1, 0], fingers: [0, 0, 0, 2, 1, 0] },
  G9:  { frets: [3, 2, 0, 2, 0, 1], fingers: [4, 2, 0, 3, 0, 1] },
  C9:  { frets: [-1, 3, 2, 3, 3, -1], fingers: [0, 2, 1, 3, 3, 0] },

  // Common slash chords
  'C/G':  { frets: [3, 3, 2, 0, 1, 0], fingers: [3, 4, 2, 0, 1, 0] },
  'C/E':  { frets: [0, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0] },
  'D/F#': { frets: [2, -1, 0, 2, 3, 2], fingers: [1, 0, 0, 2, 4, 3] },
  'G/B':  { frets: [-1, 2, 0, 0, 0, 3], fingers: [0, 1, 0, 0, 0, 3] },
  'E/G#': { frets: [4, -1, 2, 4, 5, 4], fingers: [1, 0, 1, 2, 4, 3], baseFret: 2 },
  'Am/G': { frets: [3, 0, 2, 2, 1, 0], fingers: [3, 0, 2, 3, 1, 0] },
  'F/C':  { frets: [-1, 3, 3, 2, 1, 1], fingers: [0, 3, 4, 2, 1, 1], barres: [{ fret: 1, from: 4, to: 5, finger: 1 }] },
};

// Movable E-shape (root on low E, fret = (idx - 4 + 12) % 12) and A-shape (root on A, fret = (idx - 9 + 12) % 12)
const E_SHAPES = {
  '':     { offsets: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], barre: { from: 0, to: 5 } },
  m:      { offsets: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], barre: { from: 0, to: 5 } },
  '7':    { offsets: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1], barre: { from: 0, to: 5 } },
  m7:     { offsets: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1], barre: { from: 0, to: 5 } },
  maj7:   { offsets: [0, -1, 1, 1, 0, -1], fingers: [1, 0, 3, 4, 2, 0] },
  sus4:   { offsets: [0, 2, 2, 2, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: { from: 0, to: 5 } },
  '5':    { offsets: [0, 2, 2, -1, -1, -1], fingers: [1, 3, 4, 0, 0, 0] },
  dim:    { offsets: [0, -1, -1, 0, -1, -1], fingers: [1, 0, 0, 2, 0, 0] },
  m6:     { offsets: [0, -1, -1, 0, 2, 0], fingers: [1, 0, 0, 2, 4, 1] },
  '6':    { offsets: [0, 2, 2, 1, 2, 0], fingers: [1, 3, 3, 2, 4, 1] },
  add9:   { offsets: [0, 2, 2, 1, 0, 2], fingers: [1, 3, 3, 2, 1, 4], barre: { from: 0, to: 4 } },
  '9':    { offsets: [0, 2, 0, 1, 0, 2], fingers: [1, 3, 1, 2, 1, 4], barre: { from: 0, to: 4 } },
  aug:    { offsets: [0, -1, 2, 1, 1, -1], fingers: [1, 0, 4, 2, 3, 0] },
};

const A_SHAPES = {
  '':     { offsets: [-1, 0, 2, 2, 2, 0], fingers: [0, 1, 2, 3, 4, 1], barre: { from: 1, to: 5 } },
  m:      { offsets: [-1, 0, 2, 2, 1, 0], fingers: [0, 1, 3, 4, 2, 1], barre: { from: 1, to: 5 } },
  '7':    { offsets: [-1, 0, 2, 0, 2, 0], fingers: [0, 1, 3, 1, 4, 1], barre: { from: 1, to: 5 } },
  m7:     { offsets: [-1, 0, 2, 0, 1, 0], fingers: [0, 1, 3, 1, 2, 1], barre: { from: 1, to: 5 } },
  maj7:   { offsets: [-1, 0, 2, 1, 2, 0], fingers: [0, 1, 3, 2, 4, 1], barre: { from: 1, to: 5 } },
  sus2:   { offsets: [-1, 0, 2, 2, 0, 0], fingers: [0, 1, 3, 4, 1, 1], barre: { from: 1, to: 5 } },
  sus4:   { offsets: [-1, 0, 2, 2, 3, 0], fingers: [0, 1, 2, 3, 4, 1], barre: { from: 1, to: 5 } },
  '5':    { offsets: [-1, 0, 2, 2, -1, -1], fingers: [0, 1, 3, 4, 0, 0] },
  dim:    { offsets: [-1, 0, 1, 2, 1, -1], fingers: [0, 1, 2, 4, 3, 0] },
  m7b5:   { offsets: [-1, 0, 1, 0, 1, -1], fingers: [0, 1, 2, 1, 3, 0] },
  aug:    { offsets: [-1, 0, 3, 2, 2, 1], fingers: [0, 0, 4, 2, 3, 1] },
  '9':    { offsets: [-1, 1, 0, 1, 1, -1], fingers: [0, 2, 1, 3, 4, 0] },
  add9:   { offsets: [-1, 0, 2, 2, 0, 0], fingers: [0, 1, 3, 4, 1, 1], barre: { from: 1, to: 5 } },
  '6':    { offsets: [-1, 0, 2, 2, 2, 2], fingers: [0, 1, 3, 3, 3, 3] },
  m6:     { offsets: [-1, 0, 2, -1, 1, 2], fingers: [0, 1, 3, 0, 2, 4] },
};

export function getChordVoicing(chordStr) {
  if (!chordStr) return null;
  const trimmed = chordStr.trim();
  if (OPEN_VOICINGS[trimmed]) {
    return normalizeVoicing(OPEN_VOICINGS[trimmed]);
  }
  const parsed = parseChord(trimmed);
  if (!parsed) return null;

  const normRoot = normalizeEnharmonic(parsed.root);
  const normKey = `${normRoot}${parsed.quality}${parsed.bass ? '/' + normalizeEnharmonic(parsed.bass) : ''}`;
  if (OPEN_VOICINGS[normKey]) return normalizeVoicing(OPEN_VOICINGS[normKey]);

  const baseKey = `${normRoot}${parsed.quality}`;
  if (OPEN_VOICINGS[baseKey]) return normalizeVoicing(OPEN_VOICINGS[baseKey]);

  // Simplify exotic suffixes for fallback shape (e.g. m9 -> m7, maj9 -> maj7, 13 -> 7)
  let q = parsed.quality;
  if (!E_SHAPES[q] && !A_SHAPES[q]) {
    if (q.includes('m7b5') || q.includes('ø')) q = 'm7b5';
    else if (q.includes('dim')) q = 'dim';
    else if (q.includes('aug') || q.includes('+')) q = 'aug';
    else if (q.includes('maj7') || q.includes('maj9')) q = 'maj7';
    else if (q.startsWith('m') && q.includes('7')) q = 'm7';
    else if (q.startsWith('m')) q = 'm';
    else if (q.includes('sus4')) q = 'sus4';
    else if (q.includes('sus2')) q = 'sus2';
    else if (q.includes('7') || q.includes('11') || q.includes('13')) q = '7';
    else if (q.includes('5')) q = '5';
    else q = '';
  }

  // Choose whichever barre position is closer to nut (prefer E-shape for frets 1-5, A-shape otherwise)
  const eFret = ((parsed.rootIdx - 4) + 12) % 12;
  const aFret = ((parsed.rootIdx - 9) + 12) % 12;
  const tryA = (aFret > 0 && aFret <= eFret && A_SHAPES[q]) || !E_SHAPES[q];
  const shape = tryA ? A_SHAPES[q] : E_SHAPES[q];
  const rootFret = tryA ? aFret : eFret;
  if (!shape) return null;

  const frets = shape.offsets.map(o => (o < 0 ? -1 : o + rootFret));
  const posFrets = frets.filter(f => f > 0);
  const minFret = posFrets.length ? Math.min(...posFrets) : 1;
  const maxFret = posFrets.length ? Math.max(...posFrets) : 1;
  const baseFret = maxFret <= 4 ? 1 : minFret;
  const barres = shape.barre && rootFret > 0
    ? [{ fret: rootFret, from: shape.barre.from, to: shape.barre.to, finger: 1 }]
    : [];

  return normalizeVoicing({ frets, fingers: shape.fingers, baseFret, barres });
}

function normalizeVoicing(v) {
  const pos = v.frets.filter(f => f > 0);
  const minF = pos.length ? Math.min(...pos) : 1;
  const maxF = pos.length ? Math.max(...pos) : 1;
  const baseFret = v.baseFret || (maxF <= 4 ? 1 : minF);
  return {
    frets: v.frets,
    fingers: v.fingers || [0, 0, 0, 0, 0, 0],
    baseFret,
    barres: v.barres || [],
  };
}

// Circle of Fifths ordered clockwise starting at 12 o'clock (C / Am)
export const CIRCLE_OF_FIFTHS = [
  { major: 'C',  minor: 'Am',  sig: '0',  useFlats: false },
  { major: 'G',  minor: 'Em',  sig: '1♯', useFlats: false },
  { major: 'D',  minor: 'Bm',  sig: '2♯', useFlats: false },
  { major: 'A',  minor: 'F#m', sig: '3♯', useFlats: false },
  { major: 'E',  minor: 'C#m', sig: '4♯', useFlats: false },
  { major: 'B',  minor: 'G#m', sig: '5♯', useFlats: false },
  { major: 'F#', minor: 'D#m', sig: '6♯', useFlats: false },
  { major: 'Db', minor: 'Bbm', sig: '5♭', useFlats: true  },
  { major: 'Ab', minor: 'Fm',  sig: '4♭', useFlats: true  },
  { major: 'Eb', minor: 'Cm',  sig: '3♭', useFlats: true  },
  { major: 'Bb', minor: 'Gm',  sig: '2♭', useFlats: true  },
  { major: 'F',  minor: 'Dm',  sig: '1♭', useFlats: true  },
];

export function getDiatonicChords(keyStr) {
  const isMinor = keyStr.endsWith('m') && !keyStr.endsWith('dim');
  const rootStr = isMinor ? keyStr.slice(0, -1) : keyStr;
  const rootIdx = noteToIndex(rootStr);
  if (rootIdx === -1) return { diatonic: [], borrowed: [], progressions: [] };
  const useFlats = prefersFlats(keyStr);

  if (!isMinor) {
    const n = (semi) => indexToNote(rootIdx + semi, useFlats);
    const diatonic = [
      { roman: 'I',    chord: n(0),          role: 'Tonic (home)' },
      { roman: 'ii',   chord: n(2) + 'm',    role: 'Pre-dominant' },
      { roman: 'iii',  chord: n(4) + 'm',    role: 'Tonic color' },
      { roman: 'IV',   chord: n(5),          role: 'Subdominant' },
      { roman: 'V',    chord: n(7),          role: 'Dominant (pull home)' },
      { roman: 'vi',   chord: n(9) + 'm',    role: 'Relative minor' },
      { roman: 'vii°', chord: n(11) + 'dim', role: 'Leading tone' },
    ];
    const borrowed = [
      { roman: 'V7',   chord: n(7) + '7',    role: 'Stronger turn home' },
      { roman: 'II7',  chord: n(2) + '7',    role: 'Secondary dom → V' },
      { roman: 'III7', chord: n(4) + '7',    role: 'Secondary dom → vi' },
      { roman: 'iv',   chord: n(5) + 'm',    role: 'Bittersweet lift' },
      { roman: 'bVII', chord: n(10),         role: 'Rock / folk lift' },
      { roman: 'bIII', chord: n(3),          role: 'Bluesy color' },
    ];
    const progressions = [
      { name: 'Pop / Classic',     numerals: 'I – V – vi – IV',    chords: [n(0), n(7), n(9) + 'm', n(5)] },
      { name: 'Singer-Songwriter', numerals: 'vi – IV – I – V',    chords: [n(9) + 'm', n(5), n(0), n(7)] },
      { name: 'Folk Turnaround',   numerals: 'I – IV – I – V7',    chords: [n(0), n(5), n(0), n(7) + '7'] },
      { name: 'Indie / Lift',      numerals: 'I – iii – IV – iv',  chords: [n(0), n(4) + 'm', n(5), n(5) + 'm'] },
      { name: 'Blues / Rock',      numerals: 'I – bVII – IV – I',  chords: [n(0), n(10), n(5), n(0)] },
    ];
    return { diatonic, borrowed, progressions };
  }

  const n = (semi) => indexToNote(rootIdx + semi, useFlats);
  const diatonic = [
    { roman: 'i',    chord: n(0) + 'm',    role: 'Tonic (home)' },
    { roman: 'ii°',  chord: n(2) + 'dim',  role: 'Tension' },
    { roman: 'III',  chord: n(3),          role: 'Relative major' },
    { roman: 'iv',   chord: n(5) + 'm',    role: 'Subdominant' },
    { roman: 'v',    chord: n(7) + 'm',    role: 'Natural minor dom' },
    { roman: 'VI',   chord: n(8),          role: 'Warm lift' },
    { roman: 'VII',  chord: n(10),         role: 'Modal pull' },
  ];
  const borrowed = [
    { roman: 'V',    chord: n(7),          role: 'Harmonic minor pull' },
    { roman: 'V7',   chord: n(7) + '7',    role: 'Classic cadence → i' },
    { roman: 'IV',   chord: n(5),          role: 'Dorian brightness' },
    { roman: 'I',    chord: n(0),          role: 'Picardy major end' },
  ];
  const progressions = [
    { name: 'Minor Anthem',   numerals: 'i – VI – III – VII', chords: [n(0) + 'm', n(8), n(3), n(10)] },
    { name: 'Lament / Drama', numerals: 'i – VII – VI – V7',  chords: [n(0) + 'm', n(10), n(8), n(7) + '7'] },
    { name: 'Acoustic Mood',  numerals: 'i – iv – v – i',     chords: [n(0) + 'm', n(5) + 'm', n(7) + 'm', n(0) + 'm'] },
    { name: 'Dorian Groove',  numerals: 'i – IV – i – VII',   chords: [n(0) + 'm', n(5), n(0) + 'm', n(10)] },
  ];
  return { diatonic, borrowed, progressions };
}

export function getCapoSuggestions(chords, originalKey) {
  // Friendly guitar open-chord keys ranked by playability
  const openSet = new Set(['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm']);
  const results = [];
  for (let capo = 0; capo <= 7; capo++) {
    const shapes = chords.map(c => transposeChord(c, -capo));
    const openCount = shapes.filter(s => {
      const p = parseChord(s);
      return p && (openSet.has(p.root + p.quality) || openSet.has(p.root + (p.quality === '7' ? '' : p.quality)));
    }).length;
    results.push({ capo, playKey: transposeKey(originalKey, -capo), openCount });
  }
  return results;
}

// ==================== MULTI-VOICING CHORD DICTIONARY ====================

const EXTRA_QUALITIES = {
  m7b5:  [0, 3, 6, 10],
  '7#9': [0, 4, 7, 10, 3],
  '7b9': [0, 4, 7, 10, 1],
  '11':  [0, 4, 7, 10, 2, 5],
  '13':  [0, 4, 7, 10, 9],
};

export const CHORD_FORMULAS = {
  '':     { label: 'Major', intervals: [0, 4, 7] },
  m:      { label: 'Minor', intervals: [0, 3, 7] },
  '7':    { label: 'Dom 7', intervals: [0, 4, 7, 10] },
  maj7:   { label: 'Maj 7', intervals: [0, 4, 7, 11] },
  m7:     { label: 'Min 7', intervals: [0, 3, 7, 10] },
  sus2:   { label: 'Sus 2', intervals: [0, 2, 7] },
  sus4:   { label: 'Sus 4', intervals: [0, 5, 7] },
  add9:   { label: 'Add 9', intervals: [0, 4, 7, 2] },
  '6':    { label: '6th',   intervals: [0, 4, 7, 9] },
  m6:     { label: 'Min 6', intervals: [0, 3, 7, 9] },
  '9':    { label: '9th',   intervals: [0, 4, 7, 10, 2] },
  dim:    { label: 'Dim',   intervals: [0, 3, 6] },
  dim7:   { label: 'Dim 7', intervals: [0, 3, 6, 9] },
  aug:    { label: 'Aug',   intervals: [0, 4, 8] },
  '5':    { label: 'Power', intervals: [0, 7] },
  m7b5:   { label: 'm7♭5',  intervals: EXTRA_QUALITIES.m7b5 },
  maj9:   { label: 'Maj 9', intervals: [0, 4, 7, 11, 2] },
  m9:     { label: 'Min 9', intervals: [0, 3, 7, 10, 2] },
};

// D-shape (root on D string, open D = idx 2) & C-shape (root on A string, fret 3 = C -> idx 0)
const D_SHAPES = {
  '':   { offsets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2] },
  m:    { offsets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1] },
  '7':  { offsets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3] },
  m7:   { offsets: [-1, -1, 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1] },
  maj7: { offsets: [-1, -1, 0, 2, 2, 2], fingers: [0, 0, 0, 1, 2, 3] },
  sus4: { offsets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3] },
  sus2: { offsets: [-1, -1, 0, 2, 3, 0], fingers: [0, 0, 0, 1, 2, 0] },
};

const C_SHAPES = {
  '':   { offsets: [-1, 3, 2, 0, 1, 0], fingers: [0, 4, 3, 1, 2, 1], barre: { from: 3, to: 5 } },
  '7':  { offsets: [-1, 3, 2, 3, 1, -1], fingers: [0, 3, 2, 4, 1, 0] },
  maj7: { offsets: [-1, 3, 2, 0, 0, 0], fingers: [0, 4, 3, 1, 1, 1], barre: { from: 3, to: 5 } },
};

function voicingSignature(v) {
  return v.frets.join(',');
}

function shiftShape(shape, rootFret, label) {
  const frets = shape.offsets.map(o => (o < 0 ? -1 : o + rootFret));
  const pos = frets.filter(f => f > 0);
  if (pos.some(f => f > 15)) return null;
  const maxF = pos.length ? Math.max(...pos) : 1;
  const minF = pos.length ? Math.min(...pos) : 1;
  const baseFret = maxF <= 4 ? 1 : minF;
  const barres = shape.barre && rootFret > 0
    ? [{ fret: rootFret, from: shape.barre.from, to: shape.barre.to, finger: 1 }]
    : [];
  return {
    ...normalizeVoicing({ frets, fingers: shape.fingers, baseFret, barres }),
    label,
  };
}

/**
 * Returns multiple distinct guitar voicings up the neck for any chord name.
 */
export function getChordVoicings(chordStr) {
  const parsed = parseChord(chordStr);
  if (!parsed) return [];
  const results = [];
  const seen = new Set();

  const add = (v, label) => {
    if (!v) return;
    const sig = voicingSignature(v);
    if (seen.has(sig)) return;
    seen.add(sig);
    results.push({ ...v, label: v.label || label });
  };

  // 1. Primary voicing (open/canonical)
  const primary = getChordVoicing(chordStr);
  if (primary) {
    const lbl = primary.baseFret === 1 && primary.frets.includes(0) ? 'Open' : `Fret ${primary.baseFret}`;
    add(primary, lbl);
  }

  let q = parsed.quality;
  if (!E_SHAPES[q] && !A_SHAPES[q] && !D_SHAPES[q]) {
    if (q.includes('m7b5')) q = 'm7b5';
    else if (q.includes('dim')) q = 'dim';
    else if (q.includes('aug')) q = 'aug';
    else if (q.includes('maj7')) q = 'maj7';
    else if (q.startsWith('m') && q.includes('7')) q = 'm7';
    else if (q.startsWith('m')) q = 'm';
    else if (q.includes('7')) q = '7';
    else q = '';
  }

  // 2. E-shape barre (root on low E)
  if (E_SHAPES[q]) {
    const ef = ((parsed.rootIdx - 4) + 12) % 12;
    add(shiftShape(E_SHAPES[q], ef, ef === 0 ? 'Open E-shape' : `E-shape (fr ${ef})`));
    if (ef === 0) add(shiftShape(E_SHAPES[q], 12, 'E-shape (fr 12)'));
  }

  // 3. A-shape barre (root on A string)
  if (A_SHAPES[q]) {
    const af = ((parsed.rootIdx - 9) + 12) % 12;
    add(shiftShape(A_SHAPES[q], af, af === 0 ? 'Open A-shape' : `A-shape (fr ${af})`));
  }

  // 4. D-shape upper voicing (root on D string)
  if (D_SHAPES[q]) {
    const df = ((parsed.rootIdx - 2) + 12) % 12;
    add(shiftShape(D_SHAPES[q], df, df === 0 ? 'Open D-shape' : `D-shape (fr ${df})`));
  }

  // 5. C-shape movable voicing (root on A string shifted by -3)
  if (C_SHAPES[q]) {
    const cf = ((parsed.rootIdx - 0) + 12) % 12;
    if (cf >= 1 && cf <= 9) {
      add(shiftShape(C_SHAPES[q], cf, `C-shape (fr ${cf + 3})`));
    }
  }

  return results.sort((a, b) => a.baseFret - b.baseFret).slice(0, 6);
}

// ==================== REVERSE CHORD FINDER ====================

// Standard tuning MIDI/pitch class offsets: [E, A, D, G, B, e]
export const STANDARD_TUNING = [4, 9, 2, 7, 11, 4];
export const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e'];

export function getFretboardNoteIdx(stringIdx, fret) {
  return (STANDARD_TUNING[stringIdx] + fret) % 12;
}

export function getChordToneIndices(chordStr) {
  const parsed = parseChord(chordStr);
  if (!parsed) return [];
  const formula = CHORD_FORMULAS[parsed.quality];
  let intervals = formula ? formula.intervals : null;
  if (!intervals) {
    const q = parsed.quality;
    if (q.includes('m7b5')) intervals = [0, 3, 6, 10];
    else if (q.includes('dim7')) intervals = [0, 3, 6, 9];
    else if (q.includes('dim')) intervals = [0, 3, 6];
    else if (q.includes('aug')) intervals = [0, 4, 8];
    else if (q.includes('maj7')) intervals = [0, 4, 7, 11];
    else if (q.startsWith('m') && q.includes('7')) intervals = [0, 3, 7, 10];
    else if (q.startsWith('m')) intervals = [0, 3, 7];
    else if (q.includes('sus2')) intervals = [0, 2, 7];
    else if (q.includes('sus4')) intervals = [0, 5, 7];
    else if (q.includes('7')) intervals = [0, 4, 7, 10];
    else if (q.includes('5')) intervals = [0, 7];
    else intervals = [0, 4, 7];
  }
  const tones = intervals.map(iv => (parsed.rootIdx + iv) % 12);
  if (parsed.bassIdx >= 0 && !tones.includes(parsed.bassIdx)) {
    tones.unshift(parsed.bassIdx);
  }
  return Array.from(new Set(tones));
}

/**
 * Given frets = [fE, fA, fD, fG, fB, fe] (-1 = muted, 0..15 = fret),
 * returns ranked chord matches with exact / inversion / partial labels.
 */
export function identifyChordsFromFrets(frets, useFlats = false) {
  const playedNotes = [];
  let bassIdx = -1;

  for (let s = 0; s < 6; s++) {
    const f = frets[s];
    if (f === null || f === undefined || f < 0) continue;
    const pc = getFretboardNoteIdx(s, f);
    if (bassIdx === -1) bassIdx = pc;
    playedNotes.push(pc);
  }

  const unique = Array.from(new Set(playedNotes));
  if (unique.length < 2) return { notes: unique.map(n => indexToNote(n, useFlats)), matches: [] };

  const matches = [];
  const qualPriority = { '': 10, m: 10, '7': 9, maj7: 9, m7: 9, sus4: 7, sus2: 7, add9: 6, '5': 6, '6': 5, m6: 5, dim: 5, aug: 5, m7b5: 5, dim7: 4, '9': 4, maj9: 3, m9: 3 };

  for (let root = 0; root < 12; root++) {
    for (const [qual, info] of Object.entries(CHORD_FORMULAS)) {
      const target = info.intervals.map(iv => (root + iv) % 12);
      const targetSet = new Set(target);
      const uniqueSet = new Set(unique);

      const allPlayedInChord = unique.every(n => targetSet.has(n));
      const allChordInPlayed = target.every(n => uniqueSet.has(n));
      if (!allPlayedInChord && !allChordInPlayed) continue;

      const rootName = indexToNote(root, useFlats);
      const isRootBass = bassIdx === root;
      const bassName = indexToNote(bassIdx, useFlats);

      let kind = '';
      let score = 0;
      if (allPlayedInChord && allChordInPlayed) {
        kind = isRootBass ? 'Exact' : 'Inversion';
        score = (isRootBass ? 100 : 88) + (qualPriority[qual] || 0);
      } else if (allPlayedInChord && unique.length >= 2) {
        // Missing a tone (e.g. omitted 5th)
        const missingCount = target.length - unique.length;
        if (missingCount > 1) continue;
        kind = isRootBass ? 'Shell / No 5th' : 'Partial inv.';
        score = (isRootBass ? 70 : 60) + (qualPriority[qual] || 0);
      } else {
        continue;
      }

      const name = isRootBass ? `${rootName}${qual}` : `${rootName}${qual}/${bassName}`;
      matches.push({
        name,
        baseChord: `${rootName}${qual}`,
        qualityLabel: info.label,
        kind,
        score,
        tones: target.map(n => indexToNote(n, useFlats)),
      });
    }
  }

  matches.sort((a, b) => b.score - a.score || a.name.length - b.name.length);
  const dedup = [];
  const seen = new Set();
  for (const m of matches) {
    if (seen.has(m.name)) continue;
    seen.add(m.name);
    dedup.push(m);
    if (dedup.length >= 12) break;
  }

  return {
    notes: unique.map(n => indexToNote(n, useFlats)),
    bass: bassIdx >= 0 ? indexToNote(bassIdx, useFlats) : '',
    matches: dedup,
  };
}

// ==================== SCALE SUGGESTIONS ENGINE ====================

export const SCALES = [
  { id: 'major',      name: 'Major (Ionian)',     intervals: [0, 2, 4, 5, 7, 9, 11], vibe: 'Bright, resolved' },
  { id: 'minor',      name: 'Natural Minor',      intervals: [0, 2, 3, 5, 7, 8, 10], vibe: 'Moody, classic' },
  { id: 'maj_pent',   name: 'Major Pentatonic',   intervals: [0, 2, 4, 7, 9],        vibe: 'Open, vocal, melodic' },
  { id: 'min_pent',   name: 'Minor Pentatonic',   intervals: [0, 3, 5, 7, 10],       vibe: 'Rock, lead guitar staple' },
  { id: 'blues',      name: 'Blues Scale',        intervals: [0, 3, 5, 6, 7, 10],    vibe: 'Gritty, expressive bends' },
  { id: 'dorian',     name: 'Dorian',             intervals: [0, 2, 3, 5, 7, 9, 10], vibe: 'Warm minor, indie / funk' },
  { id: 'mixolydian', name: 'Mixolydian',         intervals: [0, 2, 4, 5, 7, 9, 10], vibe: 'Classic rock, dominant groove' },
  { id: 'lydian',     name: 'Lydian',             intervals: [0, 2, 4, 6, 7, 9, 11], vibe: 'Dreamy, floating lift' },
  { id: 'phrygian',   name: 'Phrygian',           intervals: [0, 1, 3, 5, 7, 8, 10], vibe: 'Dark, tension-rich' },
  { id: 'harm_min',   name: 'Harmonic Minor',     intervals: [0, 2, 3, 5, 7, 8, 11], vibe: 'Dramatic V7 → i pull' },
];

export function getScaleNoteIndices(rootIdx, scaleId) {
  const sc = SCALES.find(s => s.id === scaleId) || SCALES[0];
  return sc.intervals.map(iv => (rootIdx + iv) % 12);
}

/**
 * Ranks scales against a set of chords (e.g. an entire song OR one section like Chorus/Solo).
 */
export function suggestScalesForChords(chords = [], preferredKey = 'E') {
  const useFlats = prefersFlats(preferredKey);
  const keyParsed = parseChord(preferredKey) || { rootIdx: 4, quality: '' };
  const keyIsMinor = keyParsed.quality.startsWith('m');

  const chordToneWeights = new Map();
  const rootHints = new Set([keyParsed.rootIdx]);
  chords.forEach((c, idx) => {
    const p = parseChord(c);
    if (!p) return;
    if (idx === 0) rootHints.add(p.rootIdx);
    const tones = getChordToneIndices(c);
    tones.forEach((t, ti) => {
      // Weight root & 3rd slightly higher
      const w = ti === 0 ? 1.5 : ti === 1 ? 1.2 : 1.0;
      chordToneWeights.set(t, (chordToneWeights.get(t) || 0) + w);
    });
  });

  const totalWeight = Array.from(chordToneWeights.values()).reduce((a, b) => a + b, 0) || 1;
  const candidateRoots = Array.from(new Set([
    keyParsed.rootIdx,
    (keyParsed.rootIdx + (keyIsMinor ? 3 : 9)) % 12, // relative maj/min
    ...Array.from(rootHints),
  ]));

  const results = [];
  for (const rIdx of candidateRoots) {
    for (const sc of SCALES) {
      const notes = sc.intervals.map(iv => (rIdx + iv) % 12);
      const noteSet = new Set(notes);
      let covered = 0;
      for (const [tone, w] of chordToneWeights.entries()) {
        if (noteSet.has(tone)) covered += w;
      }
      const fitPct = chords.length ? Math.round((covered / totalWeight) * 100) : (rIdx === keyParsed.rootIdx ? 100 : 80);
      // Slight boost for song's home key and pentatonics for playability
      let rank = fitPct;
      if (rIdx === keyParsed.rootIdx) rank += 6;
      if (sc.id === 'major' && !keyIsMinor && rIdx === keyParsed.rootIdx) rank += 4;
      if (sc.id === 'minor' && keyIsMinor && rIdx === keyParsed.rootIdx) rank += 4;
      if (sc.id === 'min_pent' || sc.id === 'maj_pent') rank += 2;
      if (fitPct < 65 && chords.length > 0) continue;

      results.push({
        root: indexToNote(rIdx, useFlats),
        rootIdx: rIdx,
        scaleId: sc.id,
        name: `${indexToNote(rIdx, useFlats)} ${sc.name}`,
        vibe: sc.vibe,
        fitPct,
        rank,
        notes: notes.map(n => indexToNote(n, useFlats)),
        noteIndices: notes,
      });
    }
  }

  results.sort((a, b) => b.rank - a.rank || b.fitPct - a.fitPct);
  return {
    targetToneIndices: Array.from(chordToneWeights.keys()),
    suggestions: results.slice(0, 8),
  };
}
