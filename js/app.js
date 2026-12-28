import {
  NOTES_SHARP,
  NOTES_FLAT,
  CHORD_QUALITIES,
  CHORD_FORMULAS,
  CIRCLE_OF_FIFTHS,
  STRING_LABELS,
  SCALES,
  parseChord,
  noteToIndex,
  indexToNote,
  transposeChord,
  transposeKey,
  getDiatonicChords,
  getCapoSuggestions,
  getChordVoicings,
  getFretboardNoteIdx,
  getScaleNoteIndices,
  identifyChordsFromFrets,
  suggestScalesForChords,
  prefersFlats,
} from './music.js?v=9';
import { renderChordSvg } from './chord-svg.js?v=9';
import {
  parseSongBody,
  tokenizeLyricLineForTap,
  extractUniqueChords,
  extractSectionsWithChords,
  setChordAtLineToken,
  replaceLine,
  deleteLineRange,
  replaceTabBlock,
  insertBlockAt,
  moveBlockRange,
  stripChords,
  countLyricWords,
  toChordProDocument,
  parseChordProDocument,
  diffLines,
} from './chordpro.js?v=9';
import {
  requestPersistentStorage,
  getAllSongs,
  putSong,
  deleteSong,
  getAllRecordingsMeta,
  getRecordingsForSong,
  putRecording,
  deleteRecording,
  recordingToBlob,
  loadFolders,
  saveFolders,
  exportBackupJson,
  importBackupJson,
  triggerFileDownload,
} from './storage.js?v=15';
import { lookupRhymes } from './rhymes.js?v=9';
import { DraftRecorder, describeMicError, extForMime, formatDuration } from './recorder.js?v=15';
import { SEED_SONGS } from './seed.js?v=14';
import {
  STAFF_KEYS,
  STAFF_TIMES,
  STAFF_DURS,
  stepToPitch,
  parseStaffTokens,
  serializeStaffTokens,
  parseStaffHeader,
  formatStaffHeader,
  renderStaffSvg,
} from './staff.js?v=12';
import { TabSketchPad } from './sketch.js?v=12';

// ==================== HELPERS ====================

const ICONS = {
  library: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`,
  more: `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  scroll: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m7 14 5 5 5-5"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>`,
};

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function relTime(ts) {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

function formatDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function uid(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function safeFileName(str = 'song') {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'song';
}

// ==================== APP STATE ====================

const recorder = new DraftRecorder();
const TAB_STRINGS = ['e', 'B', 'G', 'D', 'A', 'E'];

const state = {
  view: 'song', // 'song' | 'library'
  songs: [],
  folders: [], // user-created only (no predetermined folders!)
  recordingsBySong: {}, // songId -> meta[]
  currentSongId: null,
  editMode: 'play', // 'play' | 'tap' | 'text'
  statusFilter: 'all', // 'all' | 'in_progress' | 'complete'
  folderFilter: 'all', // 'all' | 'unfiled' | folderId
  pendingPlacement: null, // null | { kind: 'move', startLine, endLine, label } | { kind: 'insert', lines, label }
  transpose: 0, // visual transpose offset in semitones
  lyricSize: parseInt(localStorage.getItem('cb_lyric_size') || '16', 10),
  searchQuery: '',
  autoScroll: false,
  autoScrollSpeed: 1,
  autoScrollTimer: null,
  wakeLock: null,

  // Active sheet / modal
  sheet: null, // null | { type: 'chord_popover'|'chord_picker'|'line_edit'|'insert'|'dict'|'aid'|'history'|'menu'|'recordings', ... }

  // Recorder state
  recDockOpen: false,
  recRecording: false,
  recSeconds: 0,
  recLevel: 0,
  recDeviceLabel: '',
  recError: '',
  recPending: null, // { blob, mimeType, durationSec }
  recLabel: '',
  recAudioUrls: [],

  // Rhyme dictionary state
  rhymeQuery: '',
  rhymeOnline: true,
  rhymeLoading: false,
  rhymeResult: { perfect: [], near: [], source: 'offline' },

  // Aid (Circle / Chords / Finder / Scales) state
  aidTab: 'circle', // 'circle' | 'chords' | 'finder' | 'scales'
  aidKey: 'E',
  aidPreviewChord: 'E',
  dictRoot: 'E',
  dictQual: '',
  finderFrets: [-1, -1, -1, -1, -1, -1], // [E, A, D, G, B, e] (-1 = muted, 0..12 = fret)
  scaleSectionIdx: 0,
  scaleSelectedId: '', // `${rootIdx}:${scaleId}` override
  scaleManualRoot: null,
  scaleManualId: 'min_pent',

  // Theme & font preferences
  theme: localStorage.getItem('cb_theme') || 'default',
  font: localStorage.getItem('cb_font') || 'sans',

  // Tab builder state
  tabEditTarget: null, // { startLine, endLine } when editing existing tab
  tabLabel: 'Lead Lick',
  tabMode: 'grid', // 'grid' | 'raw'
  tabCols: 16,
  tabSelectedFret: '0',
  tabGrid: makeEmptyTabGrid(16),
  tabRawText: '',

  // Phase 3: Staff notation builder state
  staffEditTarget: null, // { startLine, endLine }
  staffLabel: 'Vocal Melody',
  staffClef: 'treble',
  staffKey: 'C',
  staffTime: '4/4',
  staffDur: 'q',
  staffAcc: '', // '' | '#' | 'b'
  staffItems: [],

  // Phase 3: Freehand tab drawing pad state
  sketchEditTarget: null, // { id, startLine, endLine }
  sketchLabel: 'Tab Sketch',
  sketchGuide: true,
  sketchColor: '#f2c94c',
  sketchSize: 3,
  sketchEraser: false,
  sketchInitialData: null,
  activeSketchPad: null,

  // Debounce timers
  saveTimer: null,
  historyTimer: null,
  lastSnapshotBody: '',
};

function makeEmptyTabGrid(cols = 16) {
  return TAB_STRINGS.map(() => Array(cols).fill(''));
}

function gridToTabLines(grid) {
  return grid.map((row, rIdx) => {
    const cells = row.map(v => {
      if (!v) return '--';
      if (v.length === 1) return v + '-';
      return v.slice(0, 2);
    });
    return `${TAB_STRINGS[rIdx]}|-${cells.join('')}|`;
  });
}

function tabLinesToGrid(lines) {
  const maxLen = Math.max(...lines.map(l => {
    const bar = l.indexOf('|');
    return bar >= 0 ? l.slice(bar + 1).replace(/\|$/, '').length : l.length;
  }), 16);
  const cols = Math.max(8, Math.min(32, Math.ceil(maxLen / 2)));
  const grid = makeEmptyTabGrid(cols);
  for (let r = 0; r < 6; r++) {
    const raw = lines[r] || '';
    const bar = raw.indexOf('|');
    const body = (bar >= 0 ? raw.slice(bar + 1) : raw).replace(/\|$/, '');
    for (let c = 0; c < cols; c++) {
      const chunk = body.slice(c * 2, c * 2 + 2).replace(/-/g, '').trim();
      grid[r][c] = chunk;
    }
  }
  return grid;
}

function getCurrentSong() {
  return state.songs.find(s => s.id === state.currentSongId) || null;
}

function getDisplayKey(song) {
  if (!song) return 'E';
  return state.transpose ? transposeKey(song.key || 'E', state.transpose) : (song.key || 'E');
}

function getChordAtDisplay(chord, song) {
  if (!state.transpose) return chord;
  return transposeChord(chord, state.transpose, getDisplayKey(song));
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2100);
}

// ==================== PERSISTENCE ====================

const THEMES = [
  { id: 'default',    name: 'OLED Black',      desc: 'Black + gold chords',        swatch: 'linear-gradient(135deg,#000 55%,#f2c94c 55%)' },
  { id: 'term_green', name: 'Terminal Green',  desc: 'CRT phosphor green',         swatch: 'linear-gradient(135deg,#040a04 55%,#39ff6a 55%)' },
  { id: 'term_amber', name: 'Terminal Amber',  desc: 'CRT warm amber',             swatch: 'linear-gradient(135deg,#0a0602 55%,#ffb000 55%)' },
  { id: 'win95',      name: 'Windows 95',      desc: 'Gray bevels + Notepad page', swatch: 'linear-gradient(135deg,#c0c0c0 45%,#000080 45%,#000080 72%,#fff 72%)' },
  { id: 'unicorn',    name: 'Unicorn Notebook', desc: 'Pastel rainbow stationery', swatch: 'linear-gradient(135deg,#f472b6 0%,#a855f7 50%,#38bdf8 100%)' },
];

const FONTS = [
  { id: 'sans',     name: 'System Sans',  sample: 'Clean modern readability' },
  { id: 'mono',     name: 'Monospace',    sample: 'Classic tab / terminal feel' },
  { id: 'dyslexic', name: 'OpenDyslexic', sample: 'Weighted bottom for clarity' },
  { id: 'serif',    name: 'Notebook Serif', sample: 'Warm lyric book style' },
];

const THEME_VARS = {
  default: {
    '--bg': '#000000', '--bg-elev': '#141418', '--bg-elev-2': '#1b1b20', '--bg-elev-3': '#26262e',
    '--border': '#2a2a32', '--border-subtle': '#1e1e24', '--text': '#f4f4f5', '--text-muted': '#9a9aa6',
    '--text-dim': '#686875', '--chord': '#f2c94c', '--chord-soft': 'rgba(242,201,76,0.14)',
    '--accent': '#f2c94c', '--accent-ink': '#0a0a0a',
  },
  term_green: {
    '--bg': '#030b04', '--bg-elev': '#071608', '--bg-elev-2': '#0c240e', '--bg-elev-3': '#123615',
    '--border': '#25a344', '--border-subtle': '#145424', '--text': '#b7ffca', '--text-muted': '#56cf74',
    '--text-dim': '#36874a', '--chord': '#39ff6a', '--chord-soft': 'rgba(57,255,106,0.18)',
    '--accent': '#39ff6a', '--accent-ink': '#021205',
  },
  term_amber: {
    '--bg': '#0c0702', '--bg-elev': '#170e04', '--bg-elev-2': '#241606', '--bg-elev-3': '#362209',
    '--border': '#996419', '--border-subtle': '#593a0f', '--text': '#ffe3ab', '--text-muted': '#d99b38',
    '--text-dim': '#94651f', '--chord': '#ffb000', '--chord-soft': 'rgba(255,176,0,0.2)',
    '--accent': '#ffb000', '--accent-ink': '#1a0d00',
  },
  win95: {
    '--bg': '#ffffff', '--bg-elev': '#c0c0c0', '--bg-elev-2': '#c0c0c0', '--bg-elev-3': '#dfdfdf',
    '--border': '#808080', '--border-subtle': '#a8a8a8', '--text': '#000000', '--text-muted': '#333333',
    '--text-dim': '#555555', '--chord': '#000080', '--chord-soft': 'rgba(0,0,128,0.14)',
    '--accent': '#000080', '--accent-ink': '#ffffff',
  },
  unicorn: {
    '--bg': '#fff6fc', '--bg-elev': '#ffffff', '--bg-elev-2': '#fdf0ff', '--bg-elev-3': '#f3e2ff',
    '--border': '#d8b4fe', '--border-subtle': '#efd9ff', '--text': '#3b1d5e', '--text-muted': '#7c4d9c',
    '--text-dim': '#a078bd', '--chord': '#c026d3', '--chord-soft': 'rgba(192,38,211,0.14)',
    '--accent': '#c026d3', '--accent-ink': '#ffffff',
  },
};

function applyLook() {
  const html = document.documentElement;
  const body = document.body;
  if (state.theme && state.theme !== 'default') {
    html.setAttribute('data-theme', state.theme);
    if (body) body.setAttribute('data-theme', state.theme);
  } else {
    html.removeAttribute('data-theme');
    if (body) body.removeAttribute('data-theme');
  }
  if (state.font && state.font !== 'sans') {
    html.setAttribute('data-font', state.font);
    if (body) body.setAttribute('data-font', state.font);
  } else {
    html.removeAttribute('data-font');
    if (body) body.removeAttribute('data-font');
  }
  // Also apply CSS variables directly on :root so theme colors always update immediately
  const vars = THEME_VARS[state.theme] || THEME_VARS.default;
  for (const [k, v] of Object.entries(vars)) {
    html.style.setProperty(k, v);
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const map = { default: '#000000', term_green: '#030b04', term_amber: '#0c0702', win95: '#008080', unicorn: '#ffeaf7' };
    metaTheme.setAttribute('content', map[state.theme] || '#000000');
  }
}

function getPreferredVoicing(song, chordName) {
  if (!song || !song.voicings || !song.voicings[chordName]) return null;
  return song.voicings[chordName];
}

async function initData() {
  applyLook();
  requestPersistentStorage();
  state.folders = loadFolders();
  try {
    let songs = await getAllSongs();
    if (!songs.length) {
      for (const s of SEED_SONGS) {
        await putSong({ ...s, status: s.status || 'in_progress', folderId: s.folderId || null });
      }
      songs = await getAllSongs();
    }
    state.songs = songs.map(s => ({
      ...s,
      status: s.status === 'complete' ? 'complete' : 'in_progress',
      folderId: s.folderId || null,
    }));
    const metas = await getAllRecordingsMeta();
    const map = {};
    for (const m of metas) {
      if (!map[m.songId]) map[m.songId] = [];
      map[m.songId].push(m);
    }
    state.recordingsBySong = map;
  } catch (err) {
    console.warn('IndexedDB fallback to memory:', err);
    state.songs = JSON.parse(JSON.stringify(SEED_SONGS));
  }

  const lastId = localStorage.getItem('cb_last_song');
  const match = state.songs.find(s => s.id === lastId) || state.songs[0];
  if (match) {
    state.currentSongId = match.id;
    state.lastSnapshotBody = match.body;
    state.aidKey = match.key || 'E';
    state.aidPreviewChord = match.key || 'E';
  } else {
    state.view = 'library';
  }

  document.documentElement.style.setProperty('--lyric-size', `${state.lyricSize}px`);
  render();
  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (isLocal) {
    // Never let a stale dev service worker trap localhost/LAN tabs
    navigator.serviceWorker.getRegistrations()
      .then(regs => regs.forEach(r => r.unregister()))
      .catch(() => {});
    if (window.caches) {
      caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
    }
    return;
  }
  navigator.serviceWorker.register('./sw.js?v=9', { updateViaCache: 'none' })
    .then((reg) => {
      if (reg && reg.update) reg.update().catch(() => {});
    })
    .catch(() => {});
}

function scheduleSave(song, { immediate = false, snapshotNote = null } = {}) {
  song.updatedAt = Date.now();
  clearTimeout(state.saveTimer);
  const doSave = () => {
    putSong(song).catch(() => {});
  };
  if (immediate) doSave();
  else state.saveTimer = setTimeout(doSave, 250);

  if (snapshotNote) {
    pushHistorySnapshot(song, snapshotNote);
  } else {
    clearTimeout(state.historyTimer);
    state.historyTimer = setTimeout(() => {
      if (song.body !== state.lastSnapshotBody) {
        pushHistorySnapshot(song, 'Auto-saved revision');
      }
    }, 6000);
  }
}

function pushHistorySnapshot(song, note = 'Saved revision') {
  if (!song) return;
  if (!Array.isArray(song.history)) song.history = [];
  const last = song.history[song.history.length - 1];
  if (last && last.body === song.body) return;
  song.history.push({
    id: uid('hist'),
    ts: Date.now(),
    note,
    body: song.body,
  });
  // Keep latest 60 snapshots per song
  if (song.history.length > 60) {
    song.history = song.history.slice(-60);
  }
  state.lastSnapshotBody = song.body;
  putSong(song).catch(() => {});
}

// ==================== AUTO-SCROLL & WAKE LOCK ====================

function stopAutoScroll() {
  state.autoScroll = false;
  if (state.autoScrollTimer) {
    clearInterval(state.autoScrollTimer);
    state.autoScrollTimer = null;
  }
  if (state.wakeLock) {
    state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
  }
}

async function toggleAutoScroll() {
  if (state.autoScroll) {
    stopAutoScroll();
    render();
    return;
  }
  state.autoScroll = true;
  if ('wakeLock' in navigator) {
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // optional
    }
  }
  state.autoScrollTimer = setInterval(() => {
    window.scrollBy(0, state.autoScrollSpeed * 0.7);
  }, 35);
  render();
}

// ==================== AUDIO RECORDER HELPERS ====================

function cleanupRecAudioUrls() {
  for (const u of state.recAudioUrls) URL.revokeObjectURL(u);
  state.recAudioUrls = [];
}

async function refreshRecordingsMeta(songId) {
  try {
    const recs = await getRecordingsForSong(songId);
    state.recordingsBySong[songId] = recs.map(({ blob, data, ...meta }) => meta);
  } catch {
    // ignore
  }
}

async function openRecordingsSheet(songId) {
  cleanupRecAudioUrls();
  const recs = await getRecordingsForSong(songId).catch(() => []);
  const items = recs.map(r => {
    const b = recordingToBlob(r);
    const url = b ? URL.createObjectURL(b) : '';
    if (url) state.recAudioUrls.push(url);
    return { ...r, _url: url, _size: b ? b.size : 0 };
  });
  state.sheet = { type: 'recordings', items };
  render();
}

async function startRecording() {
  state.recError = '';
  state.recPending = null;
  state.recSeconds = 0;
  state.recLevel = 0;

  if (!DraftRecorder.isSupported()) {
    state.recError = describeMicError(null);
    state.recDockOpen = false;
    await openRecordingsSheet(state.currentSongId);
    return;
  }

  state.recDockOpen = true;
  try {
    const meta = await recorder.start({
      onTick: (sec) => {
        state.recSeconds = sec;
        const timerEl = document.querySelector('.rec-timer');
        if (timerEl) timerEl.textContent = formatDuration(sec);
      },
      onLevel: (lvl) => {
        state.recLevel = lvl;
        const fill = document.querySelector('.rec-meter-fill');
        if (fill) fill.style.width = `${Math.round(lvl * 100)}%`;
      },
      onError: async (err) => {
        state.recRecording = false;
        state.recDockOpen = false;
        state.recError = describeMicError(err);
        await openRecordingsSheet(state.currentSongId);
      },
    });
    state.recDeviceLabel = meta?.deviceLabel || '';
    state.recRecording = true;
    render();
  } catch (err) {
    state.recRecording = false;
    state.recDockOpen = false;
    state.recError = describeMicError(err);
    await openRecordingsSheet(state.currentSongId);
  }
}

async function stopRecording() {
  const result = await recorder.stop();
  state.recRecording = false;
  if (result && result.blob && result.blob.size > 0) {
    state.recError = '';
    state.recPending = result;
    const count = (state.recordingsBySong[state.currentSongId] || []).length + 1;
    state.recLabel = `Draft take ${count}`;
  } else {
    state.recDockOpen = false;
    const info = result ? ` (type: ${result.rawMime || result.mimeType}, chunks: ${result.chunkCount || 0})` : '';
    state.recError = `Recording captured no audio (0 bytes)${info}. Check your microphone permissions/input and retry.`;
    await openRecordingsSheet(state.currentSongId);
    return;
  }
  render();
}

async function savePendingRecording() {
  const song = getCurrentSong();
  if (!song || !state.recPending) return;
  try {
    const cleanMime = (state.recPending.mimeType || 'audio/mp4').split(';')[0].trim();
    const data = await state.recPending.blob.arrayBuffer();
    if (!data || data.byteLength === 0) {
      throw new Error('Captured audio buffer is empty (0 bytes).');
    }
    const rec = {
      id: uid('rec'),
      songId: song.id,
      label: (state.recLabel || 'Voice draft').trim(),
      mimeType: cleanMime,
      durationSec: state.recPending.durationSec,
      data,
      createdAt: Date.now(),
    };
    await putRecording(rec);
    await refreshRecordingsMeta(song.id);
    state.recPending = null;
    state.recDockOpen = false;
    state.recError = '';
    toast('Saved voice draft');
    render();
  } catch (err) {
    state.recDockOpen = false;
    state.recError = `Could not save recording on this device (${err?.name || 'Error'}: ${err?.message || err}).`;
    await openRecordingsSheet(song.id);
  }
}

// ==================== RENDERING ====================

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  if (state.view === 'library') {
    root.innerHTML = renderLibraryView() + renderActiveSheet();
    bindLibraryEvents();
    bindSheetEvents();
    return;
  }

  const song = getCurrentSong();
  if (!song) {
    state.view = 'library';
    render();
    return;
  }

  root.innerHTML = renderSongView(song) + renderRecorderDock() + renderBottomBar(song) + renderActiveSheet();
  bindSongEvents(song);
  bindBottomBarEvents(song);
  bindRecorderDockEvents();
  bindSheetEvents();
}

function getFolderName(folderId) {
  if (!folderId) return '';
  const f = state.folders.find(x => x.id === folderId);
  return f ? f.name : '';
}

function renderLibraryView() {
  const q = state.searchQuery.trim().toLowerCase();
  const inProgCount = state.songs.filter(s => s.status !== 'complete').length;
  const doneCount = state.songs.filter(s => s.status === 'complete').length;
  const hasUnfiled = state.songs.some(s => !s.folderId);

  const filtered = state.songs.filter(s => {
    if (state.statusFilter === 'in_progress' && s.status === 'complete') return false;
    if (state.statusFilter === 'complete' && s.status !== 'complete') return false;
    if (state.folderFilter === 'unfiled' && s.folderId) return false;
    if (state.folderFilter !== 'all' && state.folderFilter !== 'unfiled' && s.folderId !== state.folderFilter) return false;
    if (!q) return true;
    return (s.title || '').toLowerCase().includes(q) || stripChords(s.body).toLowerCase().includes(q);
  });

  const cards = filtered.map(s => {
    const chords = extractUniqueChords(s.body).slice(0, 6);
    const snippet = stripChords(s.body).split('\n').find(l => l.trim()) || 'Empty sheet — tap to start writing';
    const recCount = (state.recordingsBySong[s.id] || []).length;
    const isDone = s.status === 'complete';
    const fName = getFolderName(s.folderId);
    return `
      <button class="song-card" data-open-song="${esc(s.id)}">
        <div class="song-card-top">
          <div class="song-card-title">${esc(s.title || 'Untitled')}</div>
          <div class="song-card-time">${relTime(s.updatedAt)}</div>
        </div>
        <div class="song-card-snippet">${esc(snippet)}</div>
        <div class="song-card-meta">
          <span class="status-badge ${isDone ? 'complete' : 'in_progress'}">${isDone ? 'Complete' : 'In Progress'}</span>
          ${fName ? `<span class="folder-tag">${esc(fName)}</span>` : ''}
          <span class="tiny-meta-chip">Key ${esc(s.key || 'E')}${s.capo ? ` · Capo ${s.capo}` : ''}</span>
          ${chords.map(c => `<span class="tiny-chord-chip">${esc(c)}</span>`).join('')}
          ${recCount ? `<span class="tiny-meta-chip">● ${recCount} rec</span>` : ''}
        </div>
      </button>
    `;
  }).join('');

  const folderChipsHtml = `
    <div class="folder-strip" aria-label="Folders">
      ${state.folders.length ? `
        <button class="folder-pill ${state.folderFilter === 'all' ? 'active' : ''}" data-folder-filter="all">All Folders</button>
        ${hasUnfiled ? `<button class="folder-pill ${state.folderFilter === 'unfiled' ? 'active' : ''}" data-folder-filter="unfiled">Unfiled</button>` : ''}
        ${state.folders.map(f => `
          <button class="folder-pill ${state.folderFilter === f.id ? 'active' : ''}" data-folder-filter="${esc(f.id)}">
            <span>${esc(f.name)}</span>
          </button>
        `).join('')}
      ` : ''}
      <button class="folder-pill add" id="btn-new-folder">+ Folder</button>
      ${state.folderFilter !== 'all' && state.folderFilter !== 'unfiled' ? `<button class="folder-pill" id="btn-manage-folder">Edit Folder</button>` : ''}
    </div>
  `;

  return `
    <div class="library-page">
      <header class="library-header">
        <div class="library-brand">
          <img class="brand-mark brand-logo-img" src="./icons/icon-192.png?v=18" alt="unin unicorn logo">
          <div>
            <h1>unin</h1>
            <p>${state.songs.length} song${state.songs.length === 1 ? '' : 's'} · offline ready</p>
          </div>
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-lib-look">Theme</button>
      </header>

      <input id="lib-search" class="library-search" type="search" placeholder="Search titles or lyrics..." value="${esc(state.searchQuery)}">

      <div class="status-tabs" role="tablist" aria-label="Song status">
        <button class="status-tab ${state.statusFilter === 'all' ? 'active' : ''}" data-status-filter="all">All <span class="cnt">${state.songs.length}</span></button>
        <button class="status-tab ${state.statusFilter === 'in_progress' ? 'active' : ''}" data-status-filter="in_progress">In Progress <span class="cnt">${inProgCount}</span></button>
        <button class="status-tab ${state.statusFilter === 'complete' ? 'active' : ''}" data-status-filter="complete">Complete <span class="cnt">${doneCount}</span></button>
      </div>

      ${folderChipsHtml}

      <div class="song-list">
        ${cards || `<div class="song-empty">No matching songs in this view.</div>`}
      </div>

      <div class="library-actions-row">
        <button class="btn btn-secondary btn-sm" id="btn-import-file">Import .cho / JSON</button>
        <button class="btn btn-secondary btn-sm" id="btn-export-backup">Backup All (JSON)</button>
      </div>

      <button class="fab-new" id="btn-new-song">${ICONS.plus}<span>New Song</span></button>
    </div>
  `;
}

function renderSongView(song) {
  const displayKey = getDisplayKey(song);
  const uniqueChords = extractUniqueChords(song.body, state.transpose, displayKey);
  const blocks = parseSongBody(song.body);

  // White high-contrast scrolling Chord Diary strip (per user mockup)
  const chordDiaryHtml = uniqueChords.length
    ? uniqueChords.map(c => `
        <button class="chord-card" data-chord-pop="${esc(c)}" title="${esc(c)} diagram">
          ${renderChordSvg(c, { width: 70, height: 92, voicing: getPreferredVoicing(song, c) })}
        </button>
      `).join('')
    : `<div class="chord-diary-empty">Chords you add will appear here automatically</div>`;

  // Main black canvas content
  let canvasHtml = '';
  if (state.editMode === 'text') {
    const quickChords = Array.from(new Set([
      ...extractUniqueChords(song.body),
      ...getDiatonicChords(song.key || 'E').diatonic.slice(0, 6).map(d => d.chord),
    ])).slice(0, 12);

    canvasHtml = `
      <div class="raw-editor-wrap">
        <div class="raw-quick-bar">
          ${quickChords.map(c => `<button class="quick-chip" data-raw-insert="[${esc(c)}]">[${esc(c)}]</button>`).join('')}
          <button class="quick-chip neutral" data-raw-insert="\n[Verse]\n">[Verse]</button>
          <button class="quick-chip neutral" data-raw-insert="\n[Chorus]\n">[Chorus]</button>
          <button class="quick-chip neutral" data-raw-insert="\n{comment: }\n">{comment}</button>
        </div>
        <textarea id="raw-editor" class="raw-textarea" spellcheck="false" placeholder="Write lyrics with chords like: [E]Why don't you remind me...">${esc(song.body)}</textarea>
        <div class="raw-editor-foot">
          <span>ChordPro format · auto-saves offline</span>
          <span>${countLyricWords(song.body)} words</span>
        </div>
      </div>
    `;
  } else {
    const pp = state.pendingPlacement;
    const renderPlaceSlot = (targetLine, label = '↳ Place here') => {
      if (!pp) return '';
      if (pp.kind === 'move' && targetLine >= pp.startLine && targetLine <= pp.endLine + 1) return '';
      return `<button class="place-slot-btn" data-place-at="${targetLine}">${label}</button>`;
    };

    const renderedBlocks = [];
    if (pp) renderedBlocks.push(renderPlaceSlot(0, '↳ Place at top'));
    blocks.forEach((b) => {
      renderedBlocks.push(renderSheetBlock(b, song));
      if (pp && b.type !== 'blank') {
        const afterLine = (b.type === 'tab' || b.type === 'staff' || b.type === 'sketch') ? b.endLine + 1 : b.lineIndex + 1;
        renderedBlocks.push(renderPlaceSlot(afterLine));
      }
    });
    if (pp && !blocks.length) {
      renderedBlocks.push(renderPlaceSlot(0, '↳ Place here'));
    }

    canvasHtml = `
      ${pp ? `
        <div class="move-banner">
          <span>${pp.kind === 'move' ? `Moving “${esc(pp.label)}”` : `Choose where to insert “${esc(pp.label)}”`} — tap a slot</span>
          <button class="btn btn-secondary btn-sm" id="btn-cancel-placement">Cancel</button>
        </div>
      ` : (state.editMode === 'tap' ? `
        <div class="mode-hint">
          <span>Tap any word to place/edit a chord. Tap ✎ or Move on blocks.</span>
          <button id="btn-exit-tap">Play</button>
        </div>
      ` : '')}
      <main class="song-canvas">
        ${renderedBlocks.length ? renderedBlocks.join('') : `<div class="song-empty">Empty sheet. Switch to <strong>Text</strong> or tap <strong>INSERT</strong> to start writing.</div>`}
      </main>
    `;
  }

  return `
    <div class="song-page">
      <header class="top-bar">
        <div class="top-bar-row">
          <button class="icon-btn" id="btn-go-library" aria-label="Songs library">${ICONS.library}</button>
          <div class="top-title-wrap">
            <input id="song-title-input" class="top-title-input" type="text" value="${esc(song.title)}" placeholder="Untitled song" aria-label="Song title">
          </div>
          <button class="icon-btn" id="btn-open-history" aria-label="Lyric history">${ICONS.history}</button>
          <button class="icon-btn" id="btn-open-menu" aria-label="Song menu">${ICONS.more}</button>
        </div>
        <div class="top-bar-sub">
          <div class="mode-bar">
            <button class="play-mode-btn ${state.editMode === 'play' ? 'active' : ''}" data-mode="play" aria-label="Play view">Play</button>
            <button class="meta-pill" id="btn-open-aid-meta">Key <strong>${esc(displayKey)}</strong>${state.transpose ? ` (${state.transpose > 0 ? '+' : ''}${state.transpose})` : ''}</button>
            ${song.capo ? `<span class="meta-pill">Capo <strong>${song.capo}</strong></span>` : ''}
          </div>
          <div class="edit-switch-group" role="tablist" aria-label="Edit modes">
            <span class="edit-switch-label">Edit</span>
            <button class="edit-mode-pill ${state.editMode === 'tap' ? 'active' : ''}" data-mode="tap">Tap</button>
            <button class="edit-mode-pill ${state.editMode === 'text' ? 'active' : ''}" data-mode="text">Text</button>
          </div>
        </div>
      </header>

      <section class="chord-diary-wrap" aria-label="Chord diagrams">
        <div class="chord-diary">${chordDiaryHtml}</div>
      </section>

      ${canvasHtml}
    </div>
  `;
}

function renderSheetBlock(block, song) {
  if (block.type === 'blank') {
    return `<div class="sheet-blank"></div>`;
  }

  const isMovingThis = (s, e) =>
    state.pendingPlacement && state.pendingPlacement.kind === 'move' &&
    state.pendingPlacement.startLine === s && state.pendingPlacement.endLine === e;

  if (block.type === 'section') {
    const movingCls = isMovingThis(block.lineIndex, block.lineIndex) ? 'moving-source' : '';
    return `
      <div class="sheet-section ${movingCls}">
        <span>${esc(block.text)}</span>
        ${state.editMode === 'tap' && !state.pendingPlacement ? `
          <div class="row-gap" style="gap:4px">
            <button class="line-edit-btn" data-move-range="${block.lineIndex}:${block.lineIndex}" data-move-label="${esc(block.text)}">Move</button>
            <button class="line-edit-btn" data-edit-line="${block.lineIndex}">✎</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  if (block.type === 'comment') {
    const movingCls = isMovingThis(block.lineIndex, block.lineIndex) ? 'moving-source' : '';
    return `
      <div class="sheet-comment ${movingCls}">
        <span>${esc(block.text)}</span>
        ${state.editMode === 'tap' && !state.pendingPlacement ? `
          <div class="row-gap" style="gap:4px">
            <button class="line-edit-btn" data-move-range="${block.lineIndex}:${block.lineIndex}" data-move-label="${esc(block.text.slice(0, 22))}">Move</button>
            <button class="line-edit-btn" data-edit-line="${block.lineIndex}">✎</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  if (block.type === 'tab') {
    const movingCls = isMovingThis(block.startLine, block.endLine) ? 'moving-source' : '';
    return `
      <div class="tab-block ${movingCls}">
        <div class="tab-block-head">
          <span class="tab-block-title">${esc(block.label || 'TAB')}</span>
          <div class="tab-block-actions">
            ${!state.pendingPlacement ? `<button data-move-range="${block.startLine}:${block.endLine}" data-move-label="${esc(block.label || 'TAB')}">Move</button>` : ''}
            <button data-edit-tab="${block.startLine}:${block.endLine}" data-tab-label="${esc(block.label || 'Lead Lick')}">Edit</button>
            ${state.editMode === 'tap' && !state.pendingPlacement ? `<button data-del-range="${block.startLine}:${block.endLine}">Delete</button>` : ''}
          </div>
        </div>
        <div class="tab-scroll"><pre class="tab-pre">${esc(block.lines.join('\n'))}</pre></div>
      </div>
    `;
  }

  if (block.type === 'staff') {
    const movingCls = isMovingThis(block.startLine, block.endLine) ? 'moving-source' : '';
    const hdr = parseStaffHeader(block.meta);
    const items = parseStaffTokens(block.body);
    return `
      <div class="tab-block ${movingCls}">
        <div class="tab-block-head">
          <span class="tab-block-title">${esc(hdr.label)} · ${hdr.clef === 'bass' ? 'Bass' : 'Treble'}</span>
          <div class="tab-block-actions">
            ${!state.pendingPlacement ? `<button data-move-range="${block.startLine}:${block.endLine}" data-move-label="${esc(hdr.label)}">Move</button>` : ''}
            <button data-edit-staff="${block.startLine}:${block.endLine}">Edit</button>
            ${state.editMode === 'tap' && !state.pendingPlacement ? `<button data-del-range="${block.startLine}:${block.endLine}">Delete</button>` : ''}
          </div>
        </div>
        <div class="staff-scroll">${renderStaffSvg({ clef: hdr.clef, key: hdr.key, time: hdr.time, items })}</div>
      </div>
    `;
  }

  if (block.type === 'sketch') {
    const movingCls = isMovingThis(block.startLine, block.endLine) ? 'moving-source' : '';
    const dataUrl = (song.sketches && song.sketches[block.id]) || '';
    const guideHtml = block.guide ? `
      <div class="sketch-pad-guide">
        ${TAB_STRINGS.map(s => `<div class="sketch-pad-guide-line" data-str="${s}"></div>`).join('')}
      </div>
    ` : '';
    return `
      <div class="tab-block ${movingCls}">
        <div class="tab-block-head">
          <span class="tab-block-title">${esc(block.label || 'Tab Sketch')}</span>
          <div class="tab-block-actions">
            ${!state.pendingPlacement ? `<button data-move-range="${block.startLine}:${block.endLine}" data-move-label="${esc(block.label || 'Sketch')}">Move</button>` : ''}
            <button data-edit-sketch="${block.startLine}:${block.endLine}" data-sketch-id="${esc(block.id)}" data-sketch-label="${esc(block.label)}" data-sketch-guide="${block.guide ? '1' : '0'}">Edit</button>
            ${state.editMode === 'tap' && !state.pendingPlacement ? `<button data-del-range="${block.startLine}:${block.endLine}">Delete</button>` : ''}
          </div>
        </div>
        <div class="sketch-render-wrap">
          ${guideHtml}
          ${dataUrl ? `<img class="sketch-render-img" src="${dataUrl}" alt="${esc(block.label)}">` : `<div class="song-empty" style="padding:18px">Sketch missing</div>`}
        </div>
      </div>
    `;
  }

  if (block.type === 'chords_only') {
    return `
      <div class="chords-only-line">
        ${block.chords.map(c => {
          const dc = getChordAtDisplay(c, song);
          return `<button class="chords-only-chip" data-chord-pop="${esc(dc)}">${esc(dc)}</button>`;
        }).join('')}
        ${state.editMode === 'tap' ? `<button class="line-edit-btn" data-edit-line="${block.lineIndex}">✎</button>` : ''}
      </div>
    `;
  }

  // Lyric line with token-locked chord placement
  const tokens = tokenizeLyricLineForTap(block.raw);
  const hasChords = tokens.some(t => Boolean(t.chord));

  const tokensHtml = tokens.map(t => {
    const dc = t.chord ? getChordAtDisplay(t.chord, song) : '';
    const isTap = state.editMode === 'tap';
    const chordInner = dc
      ? (isTap ? esc(dc) : `<button class="chord-btn" data-chord-pop="${esc(dc)}">${esc(dc)}</button>`)
      : '&nbsp;';

    return `<span class="word-token ${isTap ? 'tap-mode' : ''} ${t.standalone ? 'standalone' : ''}" ${isTap ? `data-tap-token="${block.lineIndex}:${t.idx}" data-orig-chord="${esc(t.chord || '')}" data-word="${esc(t.text)}"` : ''}><span class="chord-slot ${dc ? '' : 'empty'}">${chordInner}</span><span class="lyric-slot">${esc(t.text)}${esc(t.space)}</span></span>`;
  }).join('');

  return `
    <div class="lyric-line ${hasChords ? 'has-chords' : 'no-chords'}">
      ${tokensHtml}
      ${state.editMode === 'tap' ? `<button class="line-edit-btn" data-edit-line="${block.lineIndex}" aria-label="Edit line">✎</button>` : ''}
    </div>
  `;
}

function renderRecorderDock() {
  if (!state.recDockOpen && !state.recRecording && !state.recPending) return '';

  if (state.recRecording) {
    return `
      <div class="recorder-dock" role="region" aria-label="Recording draft">
        <div class="rec-dot pulse"></div>
        <div class="rec-info">
          <div style="display:flex;align-items:baseline;gap:8px;">
            <span class="rec-timer">${formatDuration(state.recSeconds)}</span>
            ${state.recDeviceLabel ? `<span style="font-size:11px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(state.recDeviceLabel)}</span>` : ''}
          </div>
          <div class="rec-meter"><div class="rec-meter-fill" style="width:${Math.round(state.recLevel * 100)}%"></div></div>
        </div>
        <button class="rec-dock-btn ghost" id="btn-rec-cancel">Cancel</button>
        <button class="rec-dock-btn primary" id="btn-rec-stop">Stop</button>
      </div>
    `;
  }

  if (state.recPending) {
    return `
      <div class="recorder-dock" role="region" aria-label="Save recorded draft">
        <div class="rec-info">
          <input id="rec-label-input" class="text-input" style="padding:6px 10px;font-size:13px;" value="${esc(state.recLabel)}" placeholder="Take name (e.g. Verse 2)">
          <div style="font-size:11px;color:var(--text-muted);margin-top:3px;">Length ${formatDuration(state.recPending.durationSec)} · attached to this song</div>
        </div>
        <button class="rec-dock-btn ghost" id="btn-rec-discard">Drop</button>
        <button class="rec-dock-btn save" id="btn-rec-save">Save</button>
      </div>
    `;
  }

  return '';
}

function renderBottomBar(song) {
  const recCount = (state.recordingsBySong[song.id] || []).length;
  const activeType = state.sheet ? state.sheet.type : '';
  return `
    <nav class="bottom-bar" aria-label="Songwriting tools">
      <button class="bottom-btn ${activeType === 'insert' ? 'active' : ''}" id="btn-nav-insert">
        <span>INSERT</span>
      </button>
      <button class="bottom-btn ${activeType === 'dict' ? 'active' : ''}" id="btn-nav-dict">
        <span>DICT</span>
      </button>
      <button class="bottom-btn ${activeType === 'aid' ? 'active' : ''}" id="btn-nav-aid">
        <span>AID</span>
      </button>
      <button class="bottom-btn rec-btn ${state.recRecording ? 'recording' : (activeType === 'recordings' ? 'active' : '')}" id="btn-nav-rec">
        <span>${state.recRecording ? '● rec' : 'rec'}</span>
        ${recCount && !state.recRecording ? `<span class="bottom-badge rec">${recCount}</span>` : ''}
      </button>
    </nav>
  `;
}

// ==================== SHEETS ====================

function renderActiveSheet() {
  if (!state.sheet) return '';
  switch (state.sheet.type) {
    case 'chord_popover': return renderChordPopover(state.sheet.chord);
    case 'chord_picker':  return renderChordPickerSheet(state.sheet);
    case 'line_edit':     return renderLineEditSheet(state.sheet);
    case 'insert':        return renderInsertSheet(state.sheet);
    case 'dict':          return renderDictSheet();
    case 'aid':           return renderAidSheet();
    case 'history':       return renderHistorySheet(state.sheet);
    case 'recordings':    return renderRecordingsSheet(state.sheet);
    case 'menu':          return renderMenuSheet();
    case 'new_song':      return renderNewSongSheet(state.sheet);
    case 'folder_edit':   return renderFolderEditSheet(state.sheet);
    case 'look':          return renderLookSheet();
    default: return '';
  }
}

function renderChordPopover(chord) {
  const song = getCurrentSong();
  return `
    <div class="sheet-backdrop center" data-close-sheet="1">
      <div class="popover-card">
        ${renderChordSvg(chord, { width: 150, height: 196, voicing: getPreferredVoicing(song, chord) })}
        <div class="popover-card-actions">
          <button class="popover-btn" data-open-dict-chord="${esc(chord)}">All voicings</button>
          <button class="popover-btn" data-close-sheet="1">Close</button>
        </div>
      </div>
    </div>
  `;
}

function renderChordPickerSheet(sh) {
  const song = getCurrentSong();
  const displayKey = getDisplayKey(song);
  const diatonic = getDiatonicChords(displayKey).diatonic.map(d => d.chord);
  const existing = extractUniqueChords(song.body);
  const quick = Array.from(new Set([...existing, ...diatonic])).slice(0, 12);
  const notes = prefersFlats(displayKey) ? NOTES_FLAT : NOTES_SHARP;
  const previewChord = `${sh.root}${sh.quality}`;

  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">Chord over “${esc(sh.word || 'space')}”</h2>
            <div class="sheet-subtitle">Tap a quick chord or build one below</div>
          </div>
          <button class="icon-btn" data-close-sheet="1" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <div class="chip-grid">
            ${quick.map(c => `<button class="chip chord ${c === sh.currentChord ? 'active' : ''}" data-pick-chord="${esc(c)}">${esc(c)}</button>`).join('')}
            ${sh.currentChord ? `<button class="chip" style="color:var(--danger)" data-pick-chord="">Remove</button>` : ''}
            ${sh.word ? `<button class="chip small" data-rhyme-from-word="${esc(sh.word)}">Rhyme “${esc(sh.word)}”</button>` : ''}
          </div>

          <div class="picker-preview-row">
            <div class="picker-white-box">${renderChordSvg(previewChord, { width: 72, height: 94 })}</div>
            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
              <div style="font-size:18px;font-weight:750;color:var(--chord)">${esc(previewChord)}</div>
              <button class="btn btn-primary btn-sm" data-pick-chord="${esc(previewChord)}">Place ${esc(previewChord)}</button>
            </div>
          </div>

          <div>
            <span class="field-label">Root Note</span>
            <div class="picker-note-grid">
              ${notes.map(n => `<button class="chip small ${sh.root === n ? 'active' : ''}" data-picker-root="${esc(n)}">${esc(n)}</button>`).join('')}
            </div>
          </div>

          <div>
            <span class="field-label">Quality</span>
            <div class="picker-qual-grid">
              ${CHORD_QUALITIES.map(q => `<button class="chip small ${sh.quality === q.id ? 'active' : ''}" data-picker-qual="${esc(q.id)}">${esc(q.label)}</button>`).join('')}
            </div>
          </div>

          <button class="btn btn-secondary btn-sm" data-open-line-from-picker="${sh.lineIndex}">Edit this line's words instead</button>
        </div>
      </div>
    </div>
  `;
}

function renderLineEditSheet(sh) {
  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">Edit Line</h2>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <div>
            <span class="field-label">ChordPro Line</span>
            <textarea id="line-edit-input" class="text-area mono" rows="3">${esc(sh.text)}</textarea>
          </div>
          <div class="row-gap">
            <button class="btn btn-danger btn-sm" id="btn-delete-line">Delete Line</button>
            <button class="btn btn-primary" style="flex:1" id="btn-save-line">Save Line</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderInsertSheet(sh) {
  const tab = sh.tab || 'guitar_tab';
  let contentHtml = '';

  if (tab === 'guitar_tab') {
    const gridRows = TAB_STRINGS.map((strName, r) => `
      <tr>
        <th>${strName}|</th>
        ${state.tabGrid[r].map((val, c) => `
          <td><button class="tab-cell-btn ${val ? 'has-val' : ''}" data-tab-cell="${r}:${c}">${esc(val || '-')}</button></td>
        `).join('')}
      </tr>
    `).join('');

    const fretChoices = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '12', 'h', 'p', '/', 'b', ''];

    contentHtml = `
      <div>
        <span class="field-label">Label (e.g. Solo, Intro Lick, Riff)</span>
        <input id="tab-label-input" class="text-input" value="${esc(state.tabLabel)}" placeholder="Lead Solo">
      </div>

      <div class="row-between">
        <div class="seg-tabs" style="width:160px">
          <button class="seg-tab ${state.tabMode === 'grid' ? 'active' : ''}" data-tab-mode="grid">Tap Grid</button>
          <button class="seg-tab ${state.tabMode === 'raw' ? 'active' : ''}" data-tab-mode="raw">Raw Text</button>
        </div>
        <div class="row-gap">
          <button class="btn btn-secondary btn-sm" id="btn-tab-clear">Clear</button>
          <button class="btn btn-secondary btn-sm" id="btn-tab-add-cols">+4 cols</button>
        </div>
      </div>

      ${state.tabMode === 'grid' ? `
        <div>
          <span class="field-label">Active Fret / Mark (tap cells below)</span>
          <div class="fret-pad">
            ${fretChoices.map(f => `<button class="${state.tabSelectedFret === f ? 'active' : ''}" data-tab-fret="${esc(f)}">${f === '' ? '⌫' : esc(f)}</button>`).join('')}
          </div>
        </div>
        <div class="tab-builder-scroll">
          <table class="tab-grid-table">${gridRows}</table>
        </div>
      ` : `
        <div>
          <span class="field-label">Monospace Guitar Tab</span>
          <textarea id="tab-raw-input" class="text-area mono" rows="7" spellcheck="false">${esc(state.tabRawText)}</textarea>
        </div>
      `}

      <div class="row-gap">
        ${state.tabEditTarget ? `<button class="btn btn-danger btn-sm" id="btn-tab-delete">Delete Tab</button>` : `<button class="btn btn-secondary btn-sm" id="btn-tab-choose-spot">Choose spot…</button>`}
        <button class="btn btn-primary" style="flex:1" id="btn-tab-insert">${state.tabEditTarget ? 'Update Tab Block' : 'Add at End'}</button>
      </div>
    `;
  } else if (tab === 'sketch') {
    const colors = [
      { id: '#f2c94c', label: 'Gold' },
      { id: '#f4f4f5', label: 'White' },
      { id: '#39ff6a', label: 'Green' },
      { id: '#f87171', label: 'Red' },
      { id: '#111111', label: 'Black' },
    ];
    const guideHtml = state.sketchGuide ? `
      <div class="sketch-pad-guide">
        ${TAB_STRINGS.map(s => `<div class="sketch-pad-guide-line" data-str="${s}"></div>`).join('')}
      </div>
    ` : '';
    contentHtml = `
      <div>
        <span class="field-label">Sketch Label</span>
        <input id="sketch-label-input" class="text-input" value="${esc(state.sketchLabel)}" placeholder="e.g. Chorus bend / picking pattern">
      </div>
      <div class="row-between" style="flex-wrap:wrap;gap:8px;">
        <div class="row-gap" style="gap:6px;">
          ${colors.map(c => `<button type="button" class="swatch-dot ${!state.sketchEraser && state.sketchColor === c.id ? 'active' : ''}" style="background:${c.id}" data-sketch-color="${c.id}" title="${c.label}"></button>`).join('')}
          <button type="button" class="chip small ${state.sketchEraser ? 'active' : ''}" id="btn-sketch-eraser">Erase</button>
        </div>
        <div class="row-gap" style="gap:5px;">
          <button type="button" class="chip small ${state.sketchSize === 2 ? 'active' : ''}" data-sketch-size="2">Fine</button>
          <button type="button" class="chip small ${state.sketchSize === 3 ? 'active' : ''}" data-sketch-size="3">Med</button>
          <button type="button" class="chip small ${state.sketchSize === 6 ? 'active' : ''}" data-sketch-size="6">Bold</button>
        </div>
      </div>
      <div class="row-between">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-sketch-guide">${state.sketchGuide ? '6-Line Guide: ON' : '6-Line Guide: OFF'}</button>
        <div class="row-gap" style="gap:6px;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-sketch-undo">Undo</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-sketch-clear">Clear</button>
        </div>
      </div>
      <div class="sketch-pad-wrap">
        ${guideHtml}
        <canvas id="sketch-canvas" class="sketch-canvas"></canvas>
      </div>
      <div class="row-gap">
        ${state.sketchEditTarget ? `<button class="btn btn-danger btn-sm" id="btn-sketch-delete">Delete</button>` : `<button class="btn btn-secondary btn-sm" id="btn-sketch-choose-spot">Choose spot…</button>`}
        <button class="btn btn-primary" style="flex:1" id="btn-sketch-insert">${state.sketchEditTarget ? 'Update Sketch' : 'Add at End'}</button>
      </div>
    `;
  } else if (tab === 'staff') {
    const seqText = serializeStaffTokens(state.staffItems);
    contentHtml = `
      <div>
        <span class="field-label">Staff Label</span>
        <input id="staff-label-input" class="text-input" value="${esc(state.staffLabel)}" placeholder="e.g. Vocal Melody, Synth Line">
      </div>
      <div class="row-gap" style="flex-wrap:wrap;">
        <div class="seg-tabs" style="width:140px">
          <button type="button" class="seg-tab ${state.staffClef === 'treble' ? 'active' : ''}" data-staff-clef="treble">𝄞 Treble</button>
          <button type="button" class="seg-tab ${state.staffClef === 'bass' ? 'active' : ''}" data-staff-clef="bass">𝄢 Bass</button>
        </div>
        <select id="staff-key-select" class="text-input" style="width:82px;padding:7px;">
          ${STAFF_KEYS.map(k => `<option value="${k}" ${state.staffKey === k ? 'selected' : ''}>Key ${k}</option>`).join('')}
        </select>
        <select id="staff-time-select" class="text-input" style="width:76px;padding:7px;">
          ${STAFF_TIMES.map(t => `<option value="${t}" ${state.staffTime === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="row-between" style="flex-wrap:wrap;gap:6px;">
        <div class="row-gap" style="gap:4px;">
          ${STAFF_DURS.map(d => `<button type="button" class="chip small ${state.staffDur === d.id ? 'active' : ''}" data-staff-dur="${d.id}" title="${d.title}">${d.label}</button>`).join('')}
        </div>
        <div class="row-gap" style="gap:4px;">
          <button type="button" class="chip small ${state.staffAcc === '' ? 'active' : ''}" data-staff-acc="">♮</button>
          <button type="button" class="chip small ${state.staffAcc === '#' ? 'active' : ''}" data-staff-acc="#">♯</button>
          <button type="button" class="chip small ${state.staffAcc === 'b' ? 'active' : ''}" data-staff-acc="b">♭</button>
        </div>
      </div>
      <div class="row-gap" style="flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-staff-rest">+ Rest</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-staff-bar">+ Bar |</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-staff-undo">Undo</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-staff-clear">Clear</button>
      </div>
      <div class="staff-editor-box">
        <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">Tap any line or space on the staff to place a note:</div>
        ${renderStaffSvg({ clef: state.staffClef, key: state.staffKey, time: state.staffTime, items: state.staffItems, interactive: true })}
      </div>
      ${seqText ? `<div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);word-break:break-word;">${esc(seqText)}</div>` : ''}
      <div class="row-gap">
        ${state.staffEditTarget ? `<button class="btn btn-danger btn-sm" id="btn-staff-delete">Delete Staff</button>` : `<button class="btn btn-secondary btn-sm" id="btn-staff-choose-spot">Choose spot…</button>`}
        <button class="btn btn-primary" style="flex:1" id="btn-staff-insert">${state.staffEditTarget ? 'Update Staff' : 'Add at End'}</button>
      </div>
    `;
  } else {
    const sections = ['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Solo', 'Interlude', 'Outro'];
    const directions = [
      'Palm mute, steady downstrokes',
      'Soft fingerpicking · let ring',
      'Build dynamics into chorus',
      'Strum: D  D-U  U-D-U',
      'Hold last chord · vocals only',
      'Double time feel',
    ];
    contentHtml = `
      <div>
        <span class="field-label">Section Marker</span>
        <div class="chip-grid">
          ${sections.map(s => `<button class="chip small" data-insert-section="${esc(s)}">[${esc(s)}]</button>`).join('')}
        </div>
      </div>
      <div>
        <span class="field-label">Written Direction / Cue</span>
        <input id="dir-text-input" class="text-input" placeholder="e.g. Play softly with thumb, strum D DU UDU...">
      </div>
      <div class="chip-grid">
        ${directions.map(d => `<button class="chip small" data-fill-dir="${esc(d)}">${esc(d)}</button>`).join('')}
      </div>
      <div class="row-gap">
        <button class="btn btn-secondary btn-sm" id="btn-dir-choose-spot">Choose spot…</button>
        <button class="btn btn-primary" style="flex:1" id="btn-insert-direction">Add Direction at End</button>
      </div>
    `;
  }

  const editingAny = Boolean(state.tabEditTarget || state.staffEditTarget || state.sketchEditTarget);
  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet" style="max-height:89dvh">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">${state.tabEditTarget ? 'Edit Tab Block' : state.staffEditTarget ? 'Edit Staff' : state.sketchEditTarget ? 'Edit Tab Sketch' : 'Insert'}</h2>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          ${!editingAny ? `
            <div class="seg-tabs">
              <button class="seg-tab ${tab === 'guitar_tab' ? 'active' : ''}" data-insert-tab="guitar_tab">Tab</button>
              <button class="seg-tab ${tab === 'sketch' ? 'active' : ''}" data-insert-tab="sketch">Draw</button>
              <button class="seg-tab ${tab === 'staff' ? 'active' : ''}" data-insert-tab="staff">Staff</button>
              <button class="seg-tab ${tab === 'direction' ? 'active' : ''}" data-insert-tab="direction">Dir</button>
            </div>
          ` : ''}
          ${contentHtml}
        </div>
      </div>
    </div>
  `;
}

function renderDictSheet() {
  const { perfect, near, source } = state.rhymeResult;
  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">Rhyming Dictionary</h2>
            <div class="sheet-subtitle">Tap any rhyme to copy</div>
          </div>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <form id="rhyme-form" class="rhyme-search-row">
            <input id="rhyme-input" class="text-input" type="search" placeholder="Enter a word (e.g. shame, touch, night)" value="${esc(state.rhymeQuery)}">
            <button class="btn btn-primary" type="submit">Find</button>
          </form>
          <div class="rhyme-source-row">
            <span>${state.rhymeLoading ? 'Searching…' : (source === 'online' ? 'Results: Datamuse (online)' : 'Results: Offline songwriter dictionary')}</span>
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
              <input type="checkbox" id="rhyme-online-toggle" ${state.rhymeOnline ? 'checked' : ''}> Online lookup
            </label>
          </div>
          ${!state.rhymeQuery ? `
            <div class="chip-grid">
              ${['shame', 'real', 'touch', 'angry', 'shown', 'spend', 'night', 'heart'].map(w => `<button class="rhyme-chip" data-rhyme-quick="${w}">${w}</button>`).join('')}
            </div>
          ` : ''}
          ${perfect.length ? `
            <div>
              <div class="rhyme-group-title">Perfect Rhymes (${perfect.length})</div>
              <div class="chip-grid">
                ${perfect.map(r => `<button class="rhyme-chip" data-copy-word="${esc(r.word)}"><span>${esc(r.word)}</span><span class="syl">${r.syllables}</span></button>`).join('')}
              </div>
            </div>
          ` : ''}
          ${near.length ? `
            <div>
              <div class="rhyme-group-title">Near / Slant Rhymes (${near.length})</div>
              <div class="chip-grid">
                ${near.map(r => `<button class="rhyme-chip" data-copy-word="${esc(r.word)}"><span>${esc(r.word)}</span><span class="syl">${r.syllables}</span></button>`).join('')}
              </div>
            </div>
          ` : ''}
          ${state.rhymeQuery && !state.rhymeLoading && !perfect.length && !near.length ? `
            <div class="muted-note">No matches found offline for “${esc(state.rhymeQuery)}”. Try toggling Online lookup when connected.</div>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderCircleOfFifthsSvg(selectedKey) {
  const cx = 150;
  const cy = 150;
  const rOuter = 138;
  const rMid = 94;
  const rInner = 54;
  const seg = (Math.PI * 2) / 12;

  const isSelected = (k) => k === selectedKey;
  const selIdx = CIRCLE_OF_FIFTHS.findIndex(e => e.major === selectedKey || e.minor === selectedKey);
  const diatonicSet = new Set(getDiatonicChords(selectedKey).diatonic.map(d => d.chord));

  const wedgePath = (i, r1, r2) => {
    const a0 = -Math.PI / 2 - seg / 2 + i * seg;
    const a1 = a0 + seg;
    const x0 = cx + r2 * Math.cos(a0), y0 = cy + r2 * Math.sin(a0);
    const x1 = cx + r2 * Math.cos(a1), y1 = cy + r2 * Math.sin(a1);
    const x2 = cx + r1 * Math.cos(a1), y2 = cy + r1 * Math.sin(a1);
    const x3 = cx + r1 * Math.cos(a0), y3 = cy + r1 * Math.sin(a0);
    return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r2},${r2} 0 0,1 ${x1.toFixed(2)},${y1.toFixed(2)} L${x2.toFixed(2)},${y2.toFixed(2)} A${r1},${r1} 0 0,0 ${x3.toFixed(2)},${y3.toFixed(2)} Z`;
  };

  const parts = [];
  CIRCLE_OF_FIFTHS.forEach((entry, i) => {
    const midA = -Math.PI / 2 + i * seg;
    const majSel = isSelected(entry.major);
    const minSel = isSelected(entry.minor);
    const majDia = diatonicSet.has(entry.major);
    const minDia = diatonicSet.has(entry.minor);

    const majFill = majSel ? '#f2c94c' : (majDia ? '#342e18' : '#18181f');
    const minFill = minSel ? '#f2c94c' : (minDia ? '#2b2615' : '#121217');

    const mx = cx + ((rOuter + rMid) / 2) * Math.cos(midA);
    const my = cy + ((rOuter + rMid) / 2) * Math.sin(midA);
    const nx = cx + ((rMid + rInner) / 2) * Math.cos(midA);
    const ny = cy + ((rMid + rInner) / 2) * Math.sin(midA);

    parts.push(`
      <g class="cof-wedge" data-cof-key="${esc(entry.major)}">
        <path d="${wedgePath(i, rMid, rOuter)}" fill="${majFill}" stroke="#000" stroke-width="2"/>
        <text x="${mx.toFixed(1)}" y="${(my + 4).toFixed(1)}" text-anchor="middle" font-size="13.5" font-weight="750" fill="${majSel ? '#111' : (majDia ? '#f2c94c' : '#d4d4d8')}">${esc(entry.major)}</text>
      </g>
      <g class="cof-wedge" data-cof-key="${esc(entry.minor)}">
        <path d="${wedgePath(i, rInner, rMid)}" fill="${minFill}" stroke="#000" stroke-width="2"/>
        <text x="${nx.toFixed(1)}" y="${(ny + 3.5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="650" fill="${minSel ? '#111' : (minDia ? '#e6c55c' : '#9a9aa6')}">${esc(entry.minor)}</text>
      </g>
    `);
  });

  const activeEntry = selIdx >= 0 ? CIRCLE_OF_FIFTHS[selIdx] : CIRCLE_OF_FIFTHS[4];
  parts.push(`
    <circle cx="${cx}" cy="${cy}" r="${rInner - 2}" fill="#0a0a0d" stroke="#2a2a32" stroke-width="1.5"/>
    <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="22" font-weight="800" fill="#f2c94c">${esc(selectedKey)}</text>
    <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="10.5" fill="#9a9aa6">${esc(activeEntry.sig)} sig</text>
  `);

  return `<svg viewBox="0 0 300 300" class="cof-svg" role="img" aria-label="Interactive Circle of Fifths">${parts.join('')}</svg>`;
}

function renderFretboardInteractive(selectedFrets, useFlats = false) {
  // Display top-down: high e (string 5) down to low E (string 0), matching guitar tab!
  const headerCells = Array.from({ length: 13 }, (_, f) => `<th>${f === 0 ? 'O' : f}</th>`).join('');
  const rows = [5, 4, 3, 2, 1, 0].map(sIdx => {
    const pickedFret = selectedFrets[sIdx];
    const muted = pickedFret === -1;
    const cells = Array.from({ length: 13 }, (_, f) => {
      const isPicked = pickedFret === f;
      const noteName = indexToNote(getFretboardNoteIdx(sIdx, f), useFlats);
      let inner = '';
      if (f === 0 && muted) {
        inner = `<span class="fret-dot muted-x">×</span>`;
      } else if (isPicked) {
        inner = `<span class="fret-dot ${f === 0 ? 'open-o' : 'picked'}">${esc(noteName)}</span>`;
      }
      return `<td class="fret-cell ${f === 0 ? 'nut' : ''}"><button class="fret-btn" data-finder-fret="${sIdx}:${f}" aria-label="${STRING_LABELS[sIdx]} string fret ${f}">${inner}</button></td>`;
    }).join('');
    return `<tr><td class="str-label">${STRING_LABELS[sIdx]}</td>${cells}</tr>`;
  }).join('');

  return `<div class="fretboard-scroll"><table class="fretboard-table"><thead><tr><th></th>${headerCells}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderScaleFretboard(rootIdx, scaleNoteIndices, targetToneIndices, useFlats = false) {
  const scaleSet = new Set(scaleNoteIndices);
  const targetSet = new Set(targetToneIndices);
  const headerCells = Array.from({ length: 13 }, (_, f) => `<th>${f === 0 ? 'O' : f}</th>`).join('');
  const rows = [5, 4, 3, 2, 1, 0].map(sIdx => {
    const cells = Array.from({ length: 13 }, (_, f) => {
      const pc = getFretboardNoteIdx(sIdx, f);
      let inner = '';
      if (scaleSet.has(pc)) {
        const cls = pc === rootIdx ? 'root' : (targetSet.has(pc) ? 'chord-tone' : 'scale-tone');
        const noteName = indexToNote(pc, useFlats);
        inner = `<span class="fret-dot ${cls}">${esc(noteName)}</span>`;
      }
      return `<td class="fret-cell ${f === 0 ? 'nut' : ''}">${inner}</td>`;
    }).join('');
    return `<tr><td class="str-label">${STRING_LABELS[sIdx]}</td>${cells}</tr>`;
  }).join('');
  return `<div class="fretboard-scroll"><table class="fretboard-table"><thead><tr><th></th>${headerCells}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderAidSheet() {
  const song = getCurrentSong();
  const key = state.aidKey || (song && song.key) || 'E';
  const aidTab = state.aidTab || 'circle';
  const tabTitle = {
    circle: `Circle of Fifths · ${key}`,
    chords: 'Chord Dictionary',
    finder: 'Reverse Chord Finder',
    scales: 'Scale Suggestions',
  }[aidTab] || 'Music Aid';

  let bodyHtml = '';

  if (aidTab === 'circle') {
    const { diatonic, borrowed, progressions } = getDiatonicChords(key);
    const preview = state.aidPreviewChord || key;
    bodyHtml = `
      <div class="cof-wrap">${renderCircleOfFifthsSvg(key)}</div>

      <div class="picker-preview-row">
        <div class="picker-white-box">${renderChordSvg(preview, { width: 70, height: 92, voicing: getPreferredVoicing(song, preview) })}</div>
        <div style="flex:1;display:flex;flex-direction:column;gap:7px;">
          <div style="font-size:17px;font-weight:750;color:var(--chord)">${esc(preview)}</div>
          <div class="row-gap" style="flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" data-set-song-key="${esc(key)}">Set Song Key (${esc(key)})</button>
            <button class="btn btn-secondary btn-sm" data-copy-word="[${esc(preview)}]">Copy [${esc(preview)}]</button>
          </div>
        </div>
      </div>

      <div>
        <span class="field-label">Diatonic Chords in ${esc(key)}</span>
        <div class="diatonic-grid">
          ${diatonic.map(d => `
            <button class="diatonic-card ${preview === d.chord ? 'selected' : ''}" data-aid-preview="${esc(d.chord)}">
              <span class="roman">${esc(d.roman)}</span>
              <span class="name">${esc(d.chord)}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <span class="field-label">Color / Borrowed Chords</span>
        <div class="chip-grid">
          ${borrowed.map(b => `<button class="chip chord small" data-aid-preview="${esc(b.chord)}">${esc(b.chord)} <span style="color:var(--text-dim);font-weight:500">${esc(b.roman)}</span></button>`).join('')}
        </div>
      </div>

      <div>
        <span class="field-label">Common Progressions</span>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${progressions.map(p => `
            <div class="prog-card">
              <div class="prog-head">
                <span class="prog-name">${esc(p.name)}</span>
                <span class="prog-num">${esc(p.numerals)}</span>
              </div>
              <div class="row-between">
                <div class="chip-grid">
                  ${p.chords.map(c => `<button class="chip chord small" data-aid-preview="${esc(c)}">${esc(c)}</button>`).join('')}
                </div>
                <button class="btn btn-secondary btn-sm" data-insert-prog="${esc(p.chords.map(c => `[${c}]`).join('   '))}">Insert</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (aidTab === 'chords') {
    const useFlats = prefersFlats(key);
    const notes = useFlats ? NOTES_FLAT : NOTES_SHARP;
    const chordName = `${state.dictRoot}${state.dictQual}`;
    const voicings = getChordVoicings(chordName);
    const pref = getPreferredVoicing(song, chordName);
    const prefSig = pref ? pref.frets.join(',') : (voicings[0] ? voicings[0].frets.join(',') : '');
    const quals = Object.entries(CHORD_FORMULAS);

    bodyHtml = `
      <div class="row-between">
        <div>
          <div style="font-size:20px;font-weight:800;color:var(--chord)">${esc(chordName)}</div>
          <div style="font-size:12px;color:var(--text-muted)">${esc(CHORD_FORMULAS[state.dictQual]?.label || '')} · ${voicings.length} voicing${voicings.length === 1 ? '' : 's'}</div>
        </div>
        <button class="btn btn-secondary btn-sm" data-copy-word="[${esc(chordName)}]">Copy [${esc(chordName)}]</button>
      </div>

      <div>
        <span class="field-label">Root</span>
        <div class="picker-note-grid">
          ${notes.map(n => `<button class="chip small ${state.dictRoot === n ? 'active' : ''}" data-dict-root="${esc(n)}">${esc(n)}</button>`).join('')}
        </div>
      </div>

      <div>
        <span class="field-label">Quality</span>
        <div class="picker-qual-grid">
          ${quals.map(([q, info]) => `<button class="chip small ${state.dictQual === q ? 'active' : ''}" data-dict-qual="${esc(q)}">${esc(q === '' ? 'Maj' : info.label)}</button>`).join('')}
        </div>
      </div>

      <div>
        <span class="field-label">Voicings up the neck (tap to set for this song)</span>
        <div class="voicing-grid">
          ${voicings.map((v, idx) => {
            const isPref = v.frets.join(',') === prefSig;
            return `
              <div class="voicing-card ${isPref ? 'preferred' : ''}">
                <div class="voicing-white">${renderChordSvg(chordName, { width: 72, height: 94, voicing: v })}</div>
                <div class="voicing-label">${esc(v.label || `Shape ${idx + 1}`)}</div>
                ${song ? `<button class="voicing-use-btn" data-use-voicing="${idx}" data-voicing-chord="${esc(chordName)}">${isPref ? 'Active' : 'Use in song'}</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  } else if (aidTab === 'finder') {
    const useFlats = prefersFlats(key);
    const result = identifyChordsFromFrets(state.finderFrets, useFlats);
    bodyHtml = `
      <div class="row-between">
        <div style="font-size:12px;color:var(--text-muted)">
          ${result.notes.length ? `Notes: <strong style="color:var(--chord)">${esc(result.notes.join(' · '))}</strong>` : 'Tap frets (O = open, tap again to mute)'}
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-finder-clear">Clear</button>
      </div>

      ${renderFretboardInteractive(state.finderFrets, useFlats)}

      <div>
        <span class="field-label">Matching Chords (${result.matches.length})</span>
        ${result.matches.length ? `
          <div style="display:flex;flex-direction:column;gap:7px;">
            ${result.matches.map(m => `
              <div class="finder-match-card">
                <div>
                  <div style="font-size:15px;font-weight:750;color:var(--chord)">${esc(m.name)} <span style="font-size:11px;font-weight:600;color:var(--text-muted)">· ${esc(m.kind)}</span></div>
                  <div style="font-size:11.5px;color:var(--text-muted)">${esc(m.qualityLabel)} · ${esc(m.tones.join(' '))}</div>
                </div>
                <div class="row-gap">
                  <button class="btn btn-secondary btn-sm" data-open-dict-chord="${esc(m.baseChord)}">Voicings</button>
                  <button class="btn btn-primary btn-sm" data-copy-word="[${esc(m.name)}]">Copy</button>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `<div class="muted-note">Tap at least 2 strings on the fretboard to identify matching chords and inversions.</div>`}
      </div>
    `;
  } else if (aidTab === 'scales') {
    const displayKey = song ? getDisplayKey(song) : key;
    const useFlats = prefersFlats(displayKey);
    const sections = song ? extractSectionsWithChords(song.body, state.transpose, displayKey) : [{ label: 'Whole Song', chords: [key] }];
    const secIdx = Math.min(state.scaleSectionIdx, sections.length - 1);
    const activeSec = sections[secIdx] || sections[0];
    const { targetToneIndices, suggestions } = suggestScalesForChords(activeSec.chords, displayKey);

    let activeScale = suggestions.find(s => `${s.rootIdx}:${s.scaleId}` === state.scaleSelectedId) || suggestions[0];
    if (state.scaleManualRoot !== null) {
      const rIdx = noteToIndex(state.scaleManualRoot);
      const scObj = SCALES.find(s => s.id === state.scaleManualId) || SCALES[0];
      const nIdxs = getScaleNoteIndices(rIdx, scObj.id);
      activeScale = {
        root: indexToNote(rIdx, useFlats),
        rootIdx: rIdx,
        scaleId: scObj.id,
        name: `${indexToNote(rIdx, useFlats)} ${scObj.name}`,
        vibe: scObj.vibe,
        fitPct: null,
        notes: nIdxs.map(i => indexToNote(i, useFlats)),
        noteIndices: nIdxs,
      };
    }

    bodyHtml = `
      <div>
        <span class="field-label">Analyze Song Section</span>
        <div class="chip-grid">
          ${sections.map((sec, idx) => `<button class="chip small ${secIdx === idx ? 'active' : ''}" data-scale-sec="${idx}">${esc(sec.label)} <span style="opacity:.7">(${sec.chords.length})</span></button>`).join('')}
        </div>
        ${activeSec.chords.length ? `<div style="font-size:12px;color:var(--text-muted);margin-top:6px;">Chords: <strong style="color:var(--chord)">${esc(activeSec.chords.join(' · '))}</strong></div>` : ''}
      </div>

      ${activeScale ? `
        <div>
          <div class="row-between" style="margin-bottom:6px;">
            <div>
              <div style="font-size:15px;font-weight:750;color:var(--chord)">${esc(activeScale.name)}</div>
              <div style="font-size:11.5px;color:var(--text-muted)">${esc(activeScale.notes.join(' · '))} — ${esc(activeScale.vibe)}</div>
            </div>
            ${activeScale.fitPct !== null ? `<span class="tiny-chord-chip">${activeScale.fitPct}% fit</span>` : ''}
          </div>
          ${renderScaleFretboard(activeScale.rootIdx, activeScale.noteIndices, targetToneIndices, useFlats)}
          <div class="scale-legend" style="margin-top:6px;">
            <span><i class="fret-dot root" style="width:13px;height:13px;"></i>Root</span>
            <span><i class="fret-dot chord-tone" style="width:13px;height:13px;"></i>Chord tone</span>
            <span><i class="fret-dot scale-tone" style="width:13px;height:13px;"></i>Scale note</span>
          </div>
        </div>
      ` : ''}

      <div>
        <span class="field-label">Recommended Scales for ${esc(activeSec.label)}</span>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${suggestions.map(s => {
            const id = `${s.rootIdx}:${s.scaleId}`;
            const isSel = state.scaleManualRoot === null && activeScale && `${activeScale.rootIdx}:${activeScale.scaleId}` === id;
            return `
              <button class="scale-card ${isSel ? 'active' : ''}" data-pick-scale="${id}">
                <div class="row-between">
                  <strong style="font-size:13.5px;color:var(--chord)">${esc(s.name)}</strong>
                  <span class="tiny-meta-chip">${s.fitPct}% fit</span>
                </div>
                <span style="font-size:11.5px;color:var(--text-muted)">${esc(s.notes.join(' · '))} · ${esc(s.vibe)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div>
        <span class="field-label">Or Explore Any Scale</span>
        <div class="row-gap" style="flex-wrap:wrap;">
          <select id="scale-manual-root" class="text-input" style="width:82px;padding:7px;">
            ${(useFlats ? NOTES_FLAT : NOTES_SHARP).map(n => `<option value="${n}" ${(state.scaleManualRoot || activeScale?.root || key) === n ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
          <select id="scale-manual-id" class="text-input" style="flex:1;padding:7px;">
            ${SCALES.map(sc => `<option value="${sc.id}" ${(state.scaleManualId || activeScale?.scaleId) === sc.id ? 'selected' : ''}>${sc.name}</option>`).join('')}
          </select>
          <button class="btn btn-secondary btn-sm" id="btn-scale-apply-manual">Show</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet" style="max-height:89dvh">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">${esc(tabTitle)}</h2>
            <div class="sheet-subtitle">${aidTab === 'circle' ? 'Tap wheel to switch key' : aidTab === 'chords' ? 'Multi-voicing guitar dictionary' : aidTab === 'finder' ? 'Build a shape on the neck' : 'Lead & melody scales by section'}</div>
          </div>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <div class="seg-tabs">
            <button class="seg-tab ${aidTab === 'circle' ? 'active' : ''}" data-aid-tab="circle">Circle</button>
            <button class="seg-tab ${aidTab === 'chords' ? 'active' : ''}" data-aid-tab="chords">Chords</button>
            <button class="seg-tab ${aidTab === 'finder' ? 'active' : ''}" data-aid-tab="finder">Finder</button>
            <button class="seg-tab ${aidTab === 'scales' ? 'active' : ''}" data-aid-tab="scales">Scales</button>
          </div>
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;
}

function renderLookSheet() {
  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">Theme & Font</h2>
            <div class="sheet-subtitle">Saved automatically on this device</div>
          </div>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <div>
            <span class="field-label">Theme</span>
            <div class="theme-grid">
              ${THEMES.map(t => `
                <button class="theme-card ${state.theme === t.id ? 'active' : ''}" data-pick-theme="${t.id}">
                  <span class="theme-swatch" style="background:${t.swatch}"></span>
                  <div>
                    <div style="font-size:13px;font-weight:700">${esc(t.name)}</div>
                    <div style="font-size:10.5px;color:var(--text-muted)">${esc(t.desc)}</div>
                  </div>
                </button>
              `).join('')}
            </div>
          </div>

          <div>
            <span class="field-label">Font</span>
            <div style="display:flex;flex-direction:column;gap:7px;">
              ${FONTS.map(f => {
                const ff = f.id === 'mono' ? 'var(--font-mono)' : f.id === 'dyslexic' ? "'OpenDyslexic', sans-serif" : f.id === 'serif' ? "Georgia, serif" : 'system-ui, sans-serif';
                return `
                  <button class="scale-card ${state.font === f.id ? 'active' : ''}" data-pick-font="${f.id}">
                    <div class="row-between">
                      <strong style="font-family:${ff};font-size:14.5px">${esc(f.name)}</strong>
                      ${state.font === f.id ? `<span class="tiny-chord-chip">Active</span>` : ''}
                    </div>
                    <span style="font-family:${ff};font-size:12px;color:var(--text-muted)">${esc(f.sample)}</span>
                  </button>
                `;
              }).join('')}
            </div>
            <div class="muted-note" style="margin-top:8px;">OpenDyslexic (Regular, Italic, Bold, Bold-Italic) is bundled locally as <code>.woff2</code> files for 100% offline use.</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderHistorySheet(sh) {
  const song = getCurrentSong();
  const history = [...(song.history || [])].reverse();
  const selectedId = sh.selectedId || (history[0] && history[0].id);
  const selected = history.find(h => h.id === selectedId) || null;
  const diff = selected ? diffLines(selected.body, song.body) : [];
  const hasChanges = diff.some(d => d.type !== 'same');

  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">Lyric & Chord History</h2>
            <div class="sheet-subtitle">${history.length} saved snapshot${history.length === 1 ? '' : 's'}</div>
          </div>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <form id="snap-form" class="rhyme-search-row">
            <input id="snap-note-input" class="text-input" placeholder="Milestone note (e.g. Chorus v2)">
            <button class="btn btn-primary btn-sm" type="submit">Snapshot</button>
          </form>

          ${selected ? `
            <div>
              <div class="row-between" style="margin-bottom:6px;">
                <span class="field-label" style="margin:0">${hasChanges ? 'Diff: Snapshot → Current' : 'Matches current version'}</span>
                <button class="btn btn-secondary btn-sm" data-restore-snap="${esc(selected.id)}">Restore This</button>
              </div>
              <div class="diff-box">
                ${diff.map(d => `<div class="diff-line ${d.type}">${d.type === 'add' ? '+ ' : d.type === 'del' ? '− ' : '  '}${esc(d.text || ' ')}</div>`).join('')}
              </div>
            </div>
          ` : ''}

          <div class="hist-list">
            ${history.length ? history.map(h => `
              <button class="hist-item ${h.id === selectedId ? 'selected' : ''}" data-select-snap="${esc(h.id)}">
                <div>
                  <div class="hist-item-title">${esc(h.note || 'Saved revision')}</div>
                  <div class="hist-item-sub">${formatDateTime(h.ts)} · ${countLyricWords(h.body)} words</div>
                </div>
                <span style="font-size:11.5px;color:var(--text-dim)">${relTime(h.ts)}</span>
              </button>
            `).join('') : `<div class="muted-note">No snapshots yet. Edits are auto-saved here as you write.</div>`}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderRecordingsSheet(sh) {
  const recs = sh.items || [];
  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">Voice Drafts</h2>
            <div class="sheet-subtitle">${recs.length} take${recs.length === 1 ? '' : 's'} stored locally</div>
          </div>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <button class="btn btn-primary btn-block" id="btn-sheet-start-rec">● Record New Draft</button>
          ${state.recError ? `<div class="muted-note" style="color:var(--danger);border-color:rgba(248,113,113,0.45);background:var(--danger-bg);border-style:solid;">${esc(state.recError)}</div>` : ''}
          ${recs.length ? recs.map(r => `
            <div class="rec-item">
              <div class="rec-item-top">
                <div>
                  <div class="rec-item-name">${esc(r.label)}</div>
                  <div class="rec-item-meta">${formatDateTime(r.createdAt)} · ${formatDuration(r.durationSec)}</div>
                </div>
                <div class="row-gap">
                  <button class="btn btn-secondary btn-sm" data-download-rec="${esc(r.id)}">Save</button>
                  <button class="btn btn-danger btn-sm" data-delete-rec="${esc(r.id)}">${ICONS.trash}</button>
                </div>
              </div>
              <audio controls preload="metadata" src="${esc(r._url)}"></audio>
            </div>
          `).join('') : `<div class="muted-note">Tap Record to capture a vocal melody or guitar riff while reading your lyrics & chords.</div>`}
        </div>
      </div>
    </div>
  `;
}

function renderMenuSheet() {
  const song = getCurrentSong();
  const displayKey = getDisplayKey(song);
  const chords = extractUniqueChords(song.body);
  const capoSuggestions = getCapoSuggestions(chords, song.key || 'E')
    .filter(s => s.capo === 0 || s.openCount >= Math.max(1, chords.length - 1))
    .slice(0, 5);

  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">Song Options</h2>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <div class="menu-list">
            <div class="menu-row">
              <span>Status</span>
              <div class="seg-tabs" style="width:190px">
                <button class="seg-tab ${song.status !== 'complete' ? 'active' : ''}" data-set-song-status="in_progress">In Progress</button>
                <button class="seg-tab ${song.status === 'complete' ? 'active' : ''}" data-set-song-status="complete">Complete</button>
              </div>
            </div>
            <div class="menu-row" style="flex-wrap:wrap;gap:8px;">
              <span>Folder</span>
              <div class="chip-grid" style="justify-content:flex-end;">
                <button class="chip small ${!song.folderId ? 'active' : ''}" data-set-song-folder="">None</button>
                ${state.folders.map(f => `<button class="chip small ${song.folderId === f.id ? 'active' : ''}" data-set-song-folder="${esc(f.id)}">${esc(f.name)}</button>`).join('')}
                <button class="chip small" id="btn-menu-new-folder">+ Folder</button>
              </div>
            </div>
            <div class="menu-row">
              <span>Transpose (${esc(displayKey)})</span>
              <div class="stepper">
                <button id="btn-tr-down">−</button>
                <span>${state.transpose > 0 ? '+' : ''}${state.transpose}</span>
                <button id="btn-tr-up">+</button>
              </div>
            </div>
            ${state.transpose ? `<button class="menu-row" id="btn-tr-apply"><span>Apply transpose permanently to song</span><span style="color:var(--chord);font-size:12px;">Save</span></button>` : ''}
            <div class="menu-row">
              <span>Capo</span>
              <div class="stepper">
                <button id="btn-capo-down">−</button>
                <span>${song.capo || 0}</span>
                <button id="btn-capo-up">+</button>
              </div>
            </div>
            <div class="menu-row">
              <span>Lyric Size</span>
              <div class="stepper">
                <button id="btn-font-down">A−</button>
                <span>${state.lyricSize}</span>
                <button id="btn-font-up">A+</button>
              </div>
            </div>
            <button class="menu-row" id="btn-toggle-autoscroll">
              <span>Auto-scroll & Keep Screen On</span>
              <span style="color:${state.autoScroll ? 'var(--chord)' : 'var(--text-muted)'};font-weight:700">${state.autoScroll ? 'ON' : 'OFF'}</span>
            </button>
            <button class="menu-row" id="btn-menu-look">
              <span>Theme & Font</span>
              <span style="color:var(--text-muted);font-size:12px;">${esc((THEMES.find(t => t.id === state.theme)?.name) || 'OLED')} · ${esc((FONTS.find(f => f.id === state.font)?.name) || 'Sans')}</span>
            </button>
          </div>

          ${capoSuggestions.length ? `
            <div>
              <span class="field-label">Easy Open-Chord Capo Ideas</span>
              <div class="chip-grid">
                ${capoSuggestions.map(cs => `<button class="chip small ${song.capo === cs.capo ? 'active' : ''}" data-set-capo="${cs.capo}">Capo ${cs.capo} (${esc(cs.playKey)} shapes)</button>`).join('')}
              </div>
            </div>
          ` : ''}

          <div class="menu-list">
            <button class="menu-row" id="btn-export-cho"><span>Export as ChordPro (.cho)</span><span style="color:var(--text-muted);font-size:12px;">Download</span></button>
            <button class="menu-row" id="btn-duplicate-song"><span>Duplicate Song</span></button>
            <button class="menu-row danger" id="btn-delete-song"><span>Delete Song</span></button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderNewSongSheet(sh) {
  const keys = ['C', 'G', 'D', 'A', 'E', 'B', 'F', 'Bb', 'Eb', 'Am', 'Em', 'Dm', 'Bm', 'F#m'];
  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">New Song</h2>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <form id="new-song-form" style="display:flex;flex-direction:column;gap:14px;">
            <div>
              <span class="field-label">Title</span>
              <input id="ns-title" class="text-input" value="${esc(sh.title || '')}" placeholder="Song title" autofocus>
            </div>
            <div>
              <span class="field-label">Status</span>
              <div class="seg-tabs">
                <button type="button" class="seg-tab ${sh.status !== 'complete' ? 'active' : ''}" data-ns-status="in_progress">In Progress</button>
                <button type="button" class="seg-tab ${sh.status === 'complete' ? 'active' : ''}" data-ns-status="complete">Complete</button>
              </div>
            </div>
            <div>
              <span class="field-label">Starting Key</span>
              <div class="chip-grid">
                ${keys.map(k => `<button type="button" class="chip small ${sh.key === k ? 'active' : ''}" data-ns-key="${k}">${k}</button>`).join('')}
              </div>
            </div>
            <div>
              <span class="field-label">Folder (Optional)</span>
              <div class="chip-grid">
                <button type="button" class="chip small ${!sh.folderId ? 'active' : ''}" data-ns-folder="">None</button>
                ${state.folders.map(f => `<button type="button" class="chip small ${sh.folderId === f.id ? 'active' : ''}" data-ns-folder="${esc(f.id)}">${esc(f.name)}</button>`).join('')}
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Create Song</button>
          </form>
        </div>
      </div>
    </div>
  `;
}

function renderFolderEditSheet(sh) {
  const isEdit = Boolean(sh.folderId);
  return `
    <div class="sheet-backdrop" data-close-sheet="1">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">${isEdit ? 'Edit Folder' : 'New Folder'}</h2>
          <button class="icon-btn" data-close-sheet="1">${ICONS.close}</button>
        </div>
        <div class="sheet-body">
          <form id="folder-form" style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <span class="field-label">Folder Name</span>
              <input id="folder-name-input" class="text-input" value="${esc(sh.name || '')}" placeholder="Name your folder…" autofocus>
            </div>
            <div class="row-gap">
              ${isEdit ? `<button type="button" class="btn btn-danger btn-sm" id="btn-delete-folder">Delete</button>` : ''}
              <button type="submit" class="btn btn-primary" style="flex:1">${isEdit ? 'Save Name' : 'Create Folder'}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;
}

// ==================== EVENT BINDING ====================

function bindLibraryEvents() {
  const search = document.getElementById('lib-search');
  if (search) {
    search.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      const pos = search.selectionStart;
      render();
      const next = document.getElementById('lib-search');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });
  }

  const libLookBtn = document.getElementById('btn-lib-look');
  if (libLookBtn) {
    libLookBtn.addEventListener('click', () => {
      state.sheet = { type: 'look' };
      render();
    });
  }

  document.querySelectorAll('[data-status-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.statusFilter;
      render();
    });
  });

  document.querySelectorAll('[data-folder-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.folderFilter = btn.dataset.folderFilter;
      render();
    });
  });

  const newFolderBtn = document.getElementById('btn-new-folder');
  if (newFolderBtn) {
    newFolderBtn.addEventListener('click', () => {
      state.sheet = { type: 'folder_edit', folderId: null, name: '' };
      render();
    });
  }

  const manageFolderBtn = document.getElementById('btn-manage-folder');
  if (manageFolderBtn) {
    manageFolderBtn.addEventListener('click', () => {
      const f = state.folders.find(x => x.id === state.folderFilter);
      if (!f) return;
      state.sheet = { type: 'folder_edit', folderId: f.id, name: f.name };
      render();
    });
  }

  document.querySelectorAll('[data-open-song]').forEach(btn => {
    btn.addEventListener('click', () => {
      stopAutoScroll();
      state.currentSongId = btn.dataset.openSong;
      localStorage.setItem('cb_last_song', state.currentSongId);
      const song = getCurrentSong();
      state.lastSnapshotBody = song ? song.body : '';
      state.aidKey = (song && song.key) || 'E';
      state.transpose = 0;
      state.editMode = 'play';
      state.pendingPlacement = null;
      state.view = 'song';
      state.sheet = null;
      window.scrollTo(0, 0);
      render();
    });
  });

  const newBtn = document.getElementById('btn-new-song');
  if (newBtn) {
    newBtn.addEventListener('click', () => {
      const defaultStatus = state.statusFilter === 'complete' ? 'complete' : 'in_progress';
      const defaultFolder = (state.folderFilter !== 'all' && state.folderFilter !== 'unfiled') ? state.folderFilter : null;
      state.sheet = { type: 'new_song', title: '', key: 'E', status: defaultStatus, folderId: defaultFolder };
      render();
    });
  }

  const impBtn = document.getElementById('btn-import-file');
  if (impBtn) {
    impBtn.addEventListener('click', () => {
      const fi = document.getElementById('import-file-input');
      if (fi) { fi.value = ''; fi.click(); }
    });
  }

  const expBtn = document.getElementById('btn-export-backup');
  if (expBtn) {
    expBtn.addEventListener('click', async () => {
      const json = await exportBackupJson(state.songs, state.folders);
      triggerFileDownload(json, `unin-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
      toast('Exported backup JSON');
    });
  }
}

function bindSongEvents(song) {
  const libBtn = document.getElementById('btn-go-library');
  if (libBtn) {
    libBtn.addEventListener('click', () => {
      stopAutoScroll();
      if (song.body !== state.lastSnapshotBody) pushHistorySnapshot(song, 'Saved before leaving');
      state.view = 'library';
      state.sheet = null;
      render();
    });
  }

  const titleInput = document.getElementById('song-title-input');
  if (titleInput) {
    titleInput.addEventListener('input', (e) => {
      song.title = e.target.value;
      scheduleSave(song);
    });
  }

  const aidMeta = document.getElementById('btn-open-aid-meta');
  if (aidMeta) {
    aidMeta.addEventListener('click', () => {
      state.aidKey = getDisplayKey(song);
      state.aidPreviewChord = state.aidKey;
      state.sheet = { type: 'aid' };
      render();
    });
  }

  document.querySelectorAll('[data-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode;
      if (state.editMode === 'text' && next !== 'text' && song.body !== state.lastSnapshotBody) {
        pushHistorySnapshot(song, 'Edited text');
      }
      state.editMode = next;
      if (next !== 'play') stopAutoScroll();
      render();
    });
  });

  const exitTap = document.getElementById('btn-exit-tap');
  if (exitTap) exitTap.addEventListener('click', () => { state.editMode = 'play'; render(); });

  const histBtn = document.getElementById('btn-open-history');
  if (histBtn) {
    histBtn.addEventListener('click', () => {
      state.sheet = { type: 'history', selectedId: null };
      render();
    });
  }

  const menuBtn = document.getElementById('btn-open-menu');
  if (menuBtn) {
    menuBtn.addEventListener('click', () => {
      state.sheet = { type: 'menu' };
      render();
    });
  }

  // Chord diagram popovers (top white strip + inline yellow chords)
  document.querySelectorAll('[data-chord-pop]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const chord = btn.dataset.chordPop;
      if (!chord) return;
      state.sheet = { type: 'chord_popover', chord };
      render();
    });
  });

  // Tap-to-place chord on words
  document.querySelectorAll('[data-tap-token]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const [lineIdxStr, tokIdxStr] = el.dataset.tapToken.split(':');
      const curChord = el.dataset.origChord || '';
      const parsed = parseChord(curChord) || parseChord(song.key || 'E') || { root: 'E', quality: '' };
      state.sheet = {
        type: 'chord_picker',
        lineIndex: parseInt(lineIdxStr, 10),
        tokenIdx: parseInt(tokIdxStr, 10),
        word: el.dataset.word || '',
        currentChord: curChord,
        root: parsed.root,
        quality: parsed.quality,
      };
      render();
    });
  });

  // Edit single line
  document.querySelectorAll('[data-edit-line]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const lineIndex = parseInt(btn.dataset.editLine, 10);
      const lines = song.body.replace(/\r\n/g, '\n').split('\n');
      state.sheet = { type: 'line_edit', lineIndex, text: lines[lineIndex] || '' };
      render();
    });
  });

  // Edit existing tab block
  document.querySelectorAll('[data-edit-tab]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [sStr, eStr] = btn.dataset.editTab.split(':');
      const startLine = parseInt(sStr, 10);
      const endLine = parseInt(eStr, 10);
      const lines = song.body.replace(/\r\n/g, '\n').split('\n').slice(startLine + 1, endLine);
      state.tabEditTarget = { startLine, endLine };
      state.tabLabel = btn.dataset.tabLabel || 'Lead Lick';
      state.tabRawText = lines.join('\n');
      state.tabGrid = tabLinesToGrid(lines);
      state.tabCols = state.tabGrid[0].length;
      state.tabMode = 'grid';
      state.sheet = { type: 'insert', tab: 'guitar_tab' };
      render();
    });
  });

  // Edit existing staff block
  document.querySelectorAll('[data-edit-staff]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [sStr, eStr] = btn.dataset.editStaff.split(':');
      const startLine = parseInt(sStr, 10);
      const endLine = parseInt(eStr, 10);
      const lines = song.body.replace(/\r\n/g, '\n').split('\n');
      const headerMatch = (lines[startLine] || '').match(/^\{start_of_staff(?::\s*([^}]*))?\}$/i);
      const hdr = parseStaffHeader(headerMatch ? headerMatch[1] : '');
      const bodyStr = lines.slice(startLine + 1, endLine).join(' ').trim();
      state.tabEditTarget = null;
      state.sketchEditTarget = null;
      state.staffEditTarget = { startLine, endLine };
      state.staffLabel = hdr.label;
      state.staffClef = hdr.clef;
      state.staffKey = hdr.key;
      state.staffTime = hdr.time;
      state.staffItems = parseStaffTokens(bodyStr);
      state.sheet = { type: 'insert', tab: 'staff' };
      render();
    });
  });

  // Edit existing sketch block
  document.querySelectorAll('[data-edit-sketch]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [sStr, eStr] = btn.dataset.editSketch.split(':');
      const id = btn.dataset.sketchId || '';
      state.tabEditTarget = null;
      state.staffEditTarget = null;
      state.sketchEditTarget = { id, startLine: parseInt(sStr, 10), endLine: parseInt(eStr, 10) };
      state.sketchLabel = btn.dataset.sketchLabel || 'Tab Sketch';
      state.sketchGuide = btn.dataset.sketchGuide !== '0';
      state.sketchColor = state.theme === 'win95' ? '#111111' : (state.theme === 'unicorn' ? '#c026d3' : (state.theme === 'term_green' ? '#39ff6a' : state.theme === 'term_amber' ? '#ffb000' : '#f2c94c'));
      state.sketchEraser = false;
      state.sketchInitialData = (song.sketches && song.sketches[id]) || null;
      state.sheet = { type: 'insert', tab: 'sketch' };
      render();
    });
  });

  // Move mode trigger & Place-here slots
  document.querySelectorAll('[data-move-range]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [sStr, eStr] = btn.dataset.moveRange.split(':');
      state.pendingPlacement = {
        kind: 'move',
        startLine: parseInt(sStr, 10),
        endLine: parseInt(eStr, 10),
        label: btn.dataset.moveLabel || 'block',
      };
      render();
    });
  });

  const cancelPlace = document.getElementById('btn-cancel-placement');
  if (cancelPlace) {
    cancelPlace.addEventListener('click', () => {
      state.pendingPlacement = null;
      render();
    });
  }

  document.querySelectorAll('[data-place-at]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetLine = parseInt(btn.dataset.placeAt, 10);
      const pp = state.pendingPlacement;
      if (!pp) return;
      if (pp.kind === 'move') {
        pushHistorySnapshot(song, `Before moving ${pp.label}`);
        song.body = moveBlockRange(song.body, pp.startLine, pp.endLine, targetLine);
        scheduleSave(song, { immediate: true, snapshotNote: `Moved ${pp.label}` });
        toast(`Moved “${pp.label}”`);
      } else if (pp.kind === 'insert') {
        pushHistorySnapshot(song, `Before inserting ${pp.label}`);
        song.body = insertBlockAt(song.body, pp.lines, targetLine);
        scheduleSave(song, { immediate: true, snapshotNote: `Inserted ${pp.label}` });
        toast(`Placed “${pp.label}”`);
      }
      state.pendingPlacement = null;
      render();
    });
  });

  document.querySelectorAll('[data-del-range]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [sStr, eStr] = btn.dataset.delRange.split(':');
      pushHistorySnapshot(song, 'Before deleting tab');
      song.body = deleteLineRange(song.body, parseInt(sStr, 10), parseInt(eStr, 10));
      scheduleSave(song, { immediate: true });
      toast('Deleted tab block');
      render();
    });
  });

  // Raw ChordPro editor
  const raw = document.getElementById('raw-editor');
  if (raw) {
    raw.addEventListener('input', (e) => {
      song.body = e.target.value;
      scheduleSave(song);
    });
  }

  document.querySelectorAll('[data-raw-insert]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ta = document.getElementById('raw-editor');
      if (!ta) return;
      const snippet = btn.dataset.rawInsert;
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? start;
      ta.value = ta.value.slice(0, start) + snippet + ta.value.slice(end);
      song.body = ta.value;
      ta.focus();
      ta.setSelectionRange(start + snippet.length, start + snippet.length);
      scheduleSave(song);
    });
  });
}

function bindBottomBarEvents(song) {
  const ins = document.getElementById('btn-nav-insert');
  if (ins) {
    ins.addEventListener('click', () => {
      state.tabEditTarget = null;
      state.staffEditTarget = null;
      state.sketchEditTarget = null;
      state.tabLabel = 'Solo / Riff';
      state.tabGrid = makeEmptyTabGrid(16);
      state.tabCols = 16;
      state.tabRawText = gridToTabLines(state.tabGrid).join('\n');
      state.tabMode = 'grid';
      state.staffLabel = 'Vocal Melody';
      state.staffClef = 'treble';
      state.staffKey = STAFF_KEYS.includes((song.key || 'C').replace('m', '')) ? (song.key || 'C').replace('m', '') : 'C';
      state.staffItems = [];
      state.sketchLabel = 'Tab Sketch';
      state.sketchGuide = true;
      state.sketchColor = state.theme === 'win95' ? '#111111' : (state.theme === 'unicorn' ? '#c026d3' : (state.theme === 'term_green' ? '#39ff6a' : state.theme === 'term_amber' ? '#ffb000' : '#f2c94c'));
      state.sketchEraser = false;
      state.sketchInitialData = null;
      state.sheet = { type: 'insert', tab: 'guitar_tab' };
      render();
    });
  }

  const dict = document.getElementById('btn-nav-dict');
  if (dict) {
    dict.addEventListener('click', () => {
      state.sheet = { type: 'dict' };
      render();
    });
  }

  const aid = document.getElementById('btn-nav-aid');
  if (aid) {
    aid.addEventListener('click', () => {
      state.aidKey = getDisplayKey(song);
      state.aidPreviewChord = state.aidKey;
      state.sheet = { type: 'aid' };
      render();
    });
  }

  const rec = document.getElementById('btn-nav-rec');
  if (rec) {
    rec.addEventListener('click', async () => {
      if (state.recRecording) {
        await stopRecording();
        return;
      }
      await openRecordingsSheet(song.id);
    });
  }
}

function bindRecorderDockEvents() {
  const stopBtn = document.getElementById('btn-rec-stop');
  if (stopBtn) stopBtn.addEventListener('click', stopRecording);

  const cancelBtn = document.getElementById('btn-rec-cancel');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      recorder.cancel();
      state.recRecording = false;
      state.recPending = null;
      state.recDockOpen = false;
      render();
    });
  }

  const labelInp = document.getElementById('rec-label-input');
  if (labelInp) labelInp.addEventListener('input', (e) => { state.recLabel = e.target.value; });

  const discardBtn = document.getElementById('btn-rec-discard');
  if (discardBtn) {
    discardBtn.addEventListener('click', () => {
      state.recPending = null;
      state.recDockOpen = false;
      render();
    });
  }

  const saveBtn = document.getElementById('btn-rec-save');
  if (saveBtn) saveBtn.addEventListener('click', savePendingRecording);
}

function bindSheetEvents() {
  if (!state.sheet) return;
  const song = getCurrentSong();

  // Close sheet on backdrop or X button
  document.querySelectorAll('[data-close-sheet]').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target === el || el.tagName === 'BUTTON') {
        cleanupRecAudioUrls();
        state.sheet = null;
        render();
      }
    });
  });

  // Popover -> open Circle of Fifths
  document.querySelectorAll('[data-open-aid-chord]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.aidKey = (song && getDisplayKey(song)) || 'E';
      state.aidPreviewChord = btn.dataset.openAidChord;
      state.sheet = { type: 'aid' };
      render();
    });
  });

  // Chord Picker
  document.querySelectorAll('[data-picker-root]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.sheet.root = btn.dataset.pickerRoot;
      render();
    });
  });
  document.querySelectorAll('[data-picker-qual]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.sheet.quality = btn.dataset.pickerQual;
      render();
    });
  });
  document.querySelectorAll('[data-pick-chord]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!song) return;
      const chordVal = btn.dataset.pickChord;
      song.body = setChordAtLineToken(song.body, state.sheet.lineIndex, state.sheet.tokenIdx, chordVal);
      scheduleSave(song, { immediate: true });
      state.sheet = null;
      toast(chordVal ? `Set ${chordVal}` : 'Removed chord');
      render();
    });
  });
  document.querySelectorAll('[data-rhyme-from-word]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const w = btn.dataset.rhymeFromWord.replace(/[^a-zA-Z'-]/g, '');
      state.rhymeQuery = w;
      state.sheet = { type: 'dict' };
      render();
      await runRhymeSearch(w);
    });
  });
  document.querySelectorAll('[data-open-line-from-picker]').forEach(btn => {
    btn.addEventListener('click', () => {
      const lineIndex = parseInt(btn.dataset.openLineFromPicker, 10);
      const lines = song.body.replace(/\r\n/g, '\n').split('\n');
      state.sheet = { type: 'line_edit', lineIndex, text: lines[lineIndex] || '' };
      render();
    });
  });

  // Line Edit
  const saveLine = document.getElementById('btn-save-line');
  if (saveLine) {
    saveLine.addEventListener('click', () => {
      const val = document.getElementById('line-edit-input').value;
      song.body = replaceLine(song.body, state.sheet.lineIndex, val);
      scheduleSave(song, { immediate: true, snapshotNote: 'Edited lyric line' });
      state.sheet = null;
      render();
    });
  }
  const delLine = document.getElementById('btn-delete-line');
  if (delLine) {
    delLine.addEventListener('click', () => {
      pushHistorySnapshot(song, 'Before deleting line');
      song.body = deleteLineRange(song.body, state.sheet.lineIndex);
      scheduleSave(song, { immediate: true });
      state.sheet = null;
      render();
    });
  }

  // Insert Sheet tabs & Tab builder
  document.querySelectorAll('[data-insert-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.sheet.tab = btn.dataset.insertTab;
      render();
    });
  });
  const tabLabelInp = document.getElementById('tab-label-input');
  if (tabLabelInp) tabLabelInp.addEventListener('input', (e) => { state.tabLabel = e.target.value; });

  document.querySelectorAll('[data-tab-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.tabMode;
      if (mode === 'raw' && state.tabMode === 'grid') {
        state.tabRawText = gridToTabLines(state.tabGrid).join('\n');
      } else if (mode === 'grid' && state.tabMode === 'raw') {
        state.tabGrid = tabLinesToGrid(state.tabRawText.split('\n'));
      }
      state.tabMode = mode;
      render();
    });
  });
  document.querySelectorAll('[data-tab-fret]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.tabSelectedFret = btn.dataset.tabFret;
      render();
    });
  });
  document.querySelectorAll('[data-tab-cell]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [rStr, cStr] = btn.dataset.tabCell.split(':');
      const r = parseInt(rStr, 10);
      const c = parseInt(cStr, 10);
      const cur = state.tabGrid[r][c];
      state.tabGrid[r][c] = cur === state.tabSelectedFret ? '' : state.tabSelectedFret;
      render();
    });
  });
  const tabRaw = document.getElementById('tab-raw-input');
  if (tabRaw) tabRaw.addEventListener('input', (e) => { state.tabRawText = e.target.value; });

  const tabClear = document.getElementById('btn-tab-clear');
  if (tabClear) {
    tabClear.addEventListener('click', () => {
      state.tabGrid = makeEmptyTabGrid(state.tabGrid[0].length);
      state.tabRawText = gridToTabLines(state.tabGrid).join('\n');
      render();
    });
  }
  const tabAddCols = document.getElementById('btn-tab-add-cols');
  if (tabAddCols) {
    tabAddCols.addEventListener('click', () => {
      state.tabGrid.forEach(row => row.push('', '', '', ''));
      state.tabRawText = gridToTabLines(state.tabGrid).join('\n');
      render();
    });
  }
  const tabInsertBtn = document.getElementById('btn-tab-insert');
  if (tabInsertBtn) {
    tabInsertBtn.addEventListener('click', () => {
      const lines = state.tabMode === 'grid'
        ? gridToTabLines(state.tabGrid)
        : state.tabRawText.replace(/\r\n/g, '\n').split('\n');
      const label = (state.tabLabel || 'TAB').trim();
      if (state.tabEditTarget) {
        song.body = replaceTabBlock(song.body, state.tabEditTarget.startLine, state.tabEditTarget.endLine, label, lines);
        scheduleSave(song, { immediate: true, snapshotNote: `Updated tab: ${label}` });
        toast('Tab updated');
      } else {
        const block = `\n\n{start_of_tab: ${label}}\n${lines.join('\n')}\n{end_of_tab}`;
        song.body = (song.body.trimEnd() + block).replace(/^\n+/, '');
        scheduleSave(song, { immediate: true, snapshotNote: `Inserted tab: ${label}` });
        toast('Tab inserted');
      }
      state.tabEditTarget = null;
      state.sheet = null;
      render();
    });
  }
  const tabChooseSpot = document.getElementById('btn-tab-choose-spot');
  if (tabChooseSpot) {
    tabChooseSpot.addEventListener('click', () => {
      const lines = state.tabMode === 'grid'
        ? gridToTabLines(state.tabGrid)
        : state.tabRawText.replace(/\r\n/g, '\n').split('\n');
      const label = (state.tabLabel || 'TAB').trim();
      state.pendingPlacement = {
        kind: 'insert',
        label,
        lines: [`{start_of_tab: ${label}}`, ...lines, '{end_of_tab}'],
      };
      state.tabEditTarget = null;
      state.sheet = null;
      if (state.editMode === 'text') state.editMode = 'play';
      render();
    });
  }
  const tabDelBtn = document.getElementById('btn-tab-delete');
  if (tabDelBtn && state.tabEditTarget) {
    tabDelBtn.addEventListener('click', () => {
      pushHistorySnapshot(song, 'Before deleting tab');
      song.body = deleteLineRange(song.body, state.tabEditTarget.startLine, state.tabEditTarget.endLine);
      scheduleSave(song, { immediate: true });
      state.tabEditTarget = null;
      state.sheet = null;
      toast('Tab deleted');
      render();
    });
  }

  // Freehand tab drawing pad initialization & controls
  const sketchCanvas = document.getElementById('sketch-canvas');
  if (sketchCanvas && state.sheet?.type === 'insert' && state.sheet?.tab === 'sketch') {
    if (state.activeSketchPad) {
      try { state.activeSketchPad.destroy(); } catch { /* ignore */ }
    }
    state.activeSketchPad = new TabSketchPad(sketchCanvas, {
      guide: state.sketchGuide,
      color: state.sketchColor,
      size: state.sketchSize,
      eraser: state.sketchEraser,
      initialDataUrl: state.sketchInitialData,
    });
  } else if (state.activeSketchPad) {
    try { state.activeSketchPad.destroy(); } catch { /* ignore */ }
    state.activeSketchPad = null;
  }

  const preserveSketch = () => {
    if (state.activeSketchPad) {
      try { state.sketchInitialData = state.activeSketchPad.toDataUrl(); } catch { /* ignore */ }
    }
    const lbl = document.getElementById('sketch-label-input');
    if (lbl) state.sketchLabel = lbl.value;
  };

  document.getElementById('sketch-label-input')?.addEventListener('input', (e) => { state.sketchLabel = e.target.value; });
  document.querySelectorAll('[data-sketch-color]').forEach(btn => {
    btn.addEventListener('click', () => {
      preserveSketch();
      state.sketchColor = btn.dataset.sketchColor;
      state.sketchEraser = false;
      render();
    });
  });
  document.querySelectorAll('[data-sketch-size]').forEach(btn => {
    btn.addEventListener('click', () => {
      preserveSketch();
      state.sketchSize = parseInt(btn.dataset.sketchSize, 10) || 3;
      render();
    });
  });
  document.getElementById('btn-sketch-eraser')?.addEventListener('click', () => {
    preserveSketch();
    state.sketchEraser = !state.sketchEraser;
    render();
  });
  document.getElementById('btn-sketch-guide')?.addEventListener('click', () => {
    preserveSketch();
    state.sketchGuide = !state.sketchGuide;
    render();
  });
  document.getElementById('btn-sketch-undo')?.addEventListener('click', () => {
    state.activeSketchPad?.undo();
  });
  document.getElementById('btn-sketch-clear')?.addEventListener('click', () => {
    state.activeSketchPad?.clear();
    state.sketchInitialData = null;
  });
  const saveSketchToSong = (chooseSpot = false) => {
    if (!song) return;
    const dataUrl = state.activeSketchPad ? state.activeSketchPad.toDataUrl() : (state.sketchInitialData || '');
    const label = (document.getElementById('sketch-label-input')?.value || state.sketchLabel || 'Tab Sketch').trim();
    if (!song.sketches) song.sketches = {};
    const id = state.sketchEditTarget?.id || uid('sk');
    song.sketches[id] = dataUrl;
    const guideFlag = state.sketchGuide ? 'guide' : 'blank';
    const lines = [`{start_of_sketch: ${id} | ${label} | ${guideFlag}}`, '{end_of_sketch}'];

    if (state.sketchEditTarget) {
      const bodyLines = song.body.replace(/\r\n/g, '\n').split('\n');
      bodyLines.splice(state.sketchEditTarget.startLine, state.sketchEditTarget.endLine - state.sketchEditTarget.startLine + 1, ...lines);
      song.body = bodyLines.join('\n');
      scheduleSave(song, { immediate: true, snapshotNote: `Updated sketch: ${label}` });
      toast('Sketch updated');
    } else if (chooseSpot) {
      scheduleSave(song, { immediate: true });
      state.pendingPlacement = { kind: 'insert', label, lines };
      if (state.editMode === 'text') state.editMode = 'play';
    } else {
      song.body = `${song.body.trimEnd()}\n\n${lines.join('\n')}`.replace(/^\n+/, '');
      scheduleSave(song, { immediate: true, snapshotNote: `Inserted sketch: ${label}` });
      toast('Sketch inserted');
    }
    state.sketchEditTarget = null;
    state.sketchInitialData = null;
    state.sheet = null;
    render();
  };
  document.getElementById('btn-sketch-insert')?.addEventListener('click', () => saveSketchToSong(false));
  document.getElementById('btn-sketch-choose-spot')?.addEventListener('click', () => saveSketchToSong(true));
  document.getElementById('btn-sketch-delete')?.addEventListener('click', () => {
    if (!song || !state.sketchEditTarget) return;
    pushHistorySnapshot(song, 'Before deleting sketch');
    song.body = deleteLineRange(song.body, state.sketchEditTarget.startLine, state.sketchEditTarget.endLine);
    if (song.sketches && state.sketchEditTarget.id) delete song.sketches[state.sketchEditTarget.id];
    scheduleSave(song, { immediate: true });
    state.sketchEditTarget = null;
    state.sketchInitialData = null;
    state.sheet = null;
    toast('Sketch deleted');
    render();
  });

  // Tap-on-Staff clef notation builder controls
  document.getElementById('staff-label-input')?.addEventListener('input', (e) => { state.staffLabel = e.target.value; });
  document.querySelectorAll('[data-staff-clef]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.staffClef = btn.dataset.staffClef;
      render();
    });
  });
  document.getElementById('staff-key-select')?.addEventListener('change', (e) => { state.staffKey = e.target.value; render(); });
  document.getElementById('staff-time-select')?.addEventListener('change', (e) => { state.staffTime = e.target.value; render(); });
  document.querySelectorAll('[data-staff-dur]').forEach(btn => {
    btn.addEventListener('click', () => { state.staffDur = btn.dataset.staffDur; render(); });
  });
  document.querySelectorAll('[data-staff-acc]').forEach(btn => {
    btn.addEventListener('click', () => { state.staffAcc = btn.dataset.staffAcc; render(); });
  });
  document.querySelectorAll('[data-staff-step]').forEach(rect => {
    rect.addEventListener('click', () => {
      const step = parseInt(rect.getAttribute('data-staff-step'), 10);
      const pitch = stepToPitch(state.staffClef, step);
      const m = pitch.match(/^([A-G])(-?\d)$/);
      if (!m) return;
      state.staffItems.push({ kind: 'note', letter: m[1], acc: state.staffAcc, octave: parseInt(m[2], 10), dur: state.staffDur });
      render();
    });
  });
  document.getElementById('btn-staff-rest')?.addEventListener('click', () => {
    state.staffItems.push({ kind: 'rest', dur: state.staffDur });
    render();
  });
  document.getElementById('btn-staff-bar')?.addEventListener('click', () => {
    state.staffItems.push({ kind: 'bar' });
    render();
  });
  document.getElementById('btn-staff-undo')?.addEventListener('click', () => {
    state.staffItems.pop();
    render();
  });
  document.getElementById('btn-staff-clear')?.addEventListener('click', () => {
    state.staffItems = [];
    render();
  });
  const saveStaffToSong = (chooseSpot = false) => {
    if (!song) return;
    const label = (document.getElementById('staff-label-input')?.value || state.staffLabel || 'Melody').trim();
    const header = formatStaffHeader({ label, clef: state.staffClef, key: state.staffKey, time: state.staffTime });
    const seq = serializeStaffTokens(state.staffItems);
    const lines = [`{start_of_staff: ${header}}`, seq, '{end_of_staff}'];
    if (state.staffEditTarget) {
      const bodyLines = song.body.replace(/\r\n/g, '\n').split('\n');
      bodyLines.splice(state.staffEditTarget.startLine, state.staffEditTarget.endLine - state.staffEditTarget.startLine + 1, ...lines);
      song.body = bodyLines.join('\n');
      scheduleSave(song, { immediate: true, snapshotNote: `Updated staff: ${label}` });
      toast('Staff updated');
    } else if (chooseSpot) {
      state.pendingPlacement = { kind: 'insert', label, lines };
      if (state.editMode === 'text') state.editMode = 'play';
    } else {
      song.body = `${song.body.trimEnd()}\n\n${lines.join('\n')}`.replace(/^\n+/, '');
      scheduleSave(song, { immediate: true, snapshotNote: `Inserted staff: ${label}` });
      toast('Staff inserted');
    }
    state.staffEditTarget = null;
    state.sheet = null;
    render();
  };
  document.getElementById('btn-staff-insert')?.addEventListener('click', () => saveStaffToSong(false));
  document.getElementById('btn-staff-choose-spot')?.addEventListener('click', () => saveStaffToSong(true));
  document.getElementById('btn-staff-delete')?.addEventListener('click', () => {
    if (!song || !state.staffEditTarget) return;
    pushHistorySnapshot(song, 'Before deleting staff');
    song.body = deleteLineRange(song.body, state.staffEditTarget.startLine, state.staffEditTarget.endLine);
    scheduleSave(song, { immediate: true });
    state.staffEditTarget = null;
    state.sheet = null;
    toast('Staff deleted');
    render();
  });

  // Insert directions & sections
  document.querySelectorAll('[data-insert-section]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sec = btn.dataset.insertSection;
      song.body = `${song.body.trimEnd()}\n\n[${sec}]\n`.replace(/^\n+/, '');
      scheduleSave(song, { immediate: true, snapshotNote: `Added [${sec}]` });
      state.sheet = null;
      toast(`Added [${sec}]`);
      render();
    });
  });
  document.querySelectorAll('[data-fill-dir]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById('dir-text-input');
      if (inp) inp.value = btn.dataset.fillDir;
    });
  });
  const insDirBtn = document.getElementById('btn-insert-direction');
  if (insDirBtn) {
    insDirBtn.addEventListener('click', () => {
      const val = (document.getElementById('dir-text-input')?.value || '').trim();
      if (!val) return;
      song.body = `${song.body.trimEnd()}\n\n{comment: ${val}}`.replace(/^\n+/, '');
      scheduleSave(song, { immediate: true, snapshotNote: 'Added direction' });
      state.sheet = null;
      toast('Direction inserted');
      render();
    });
  }
  const dirChooseSpot = document.getElementById('btn-dir-choose-spot');
  if (dirChooseSpot) {
    dirChooseSpot.addEventListener('click', () => {
      const val = (document.getElementById('dir-text-input')?.value || '').trim();
      if (!val) { toast('Enter a direction first'); return; }
      state.pendingPlacement = {
        kind: 'insert',
        label: val.slice(0, 22),
        lines: [`{comment: ${val}}`],
      };
      state.sheet = null;
      if (state.editMode === 'text') state.editMode = 'play';
      render();
    });
  }

  // Rhyming dictionary
  const rhymeForm = document.getElementById('rhyme-form');
  if (rhymeForm) {
    rhymeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = document.getElementById('rhyme-input').value.trim();
      state.rhymeQuery = q;
      await runRhymeSearch(q);
    });
  }
  const rhymeToggle = document.getElementById('rhyme-online-toggle');
  if (rhymeToggle) {
    rhymeToggle.addEventListener('change', async (e) => {
      state.rhymeOnline = e.target.checked;
      if (state.rhymeQuery) await runRhymeSearch(state.rhymeQuery);
    });
  }
  document.querySelectorAll('[data-rhyme-quick]').forEach(btn => {
    btn.addEventListener('click', async () => {
      state.rhymeQuery = btn.dataset.rhymeQuick;
      await runRhymeSearch(state.rhymeQuery);
    });
  });

  // Copy word / chord helper
  document.querySelectorAll('[data-copy-word]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const w = btn.dataset.copyWord;
      try { await navigator.clipboard.writeText(w); } catch { /* ignore */ }
      toast(`Copied “${w}”`);
    });
  });

  // AID tabs & tools (Circle / Chords / Finder / Scales)
  document.querySelectorAll('[data-aid-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.aidTab = btn.dataset.aidTab;
      render();
    });
  });

  document.querySelectorAll('[data-open-dict-chord]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = parseChord(btn.dataset.openDictChord);
      if (p) {
        state.dictRoot = p.root;
        state.dictQual = Object.prototype.hasOwnProperty.call(CHORD_FORMULAS, p.quality) ? p.quality : '';
      }
      state.aidTab = 'chords';
      state.sheet = { type: 'aid' };
      render();
    });
  });

  document.querySelectorAll('[data-dict-root]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.dictRoot = btn.dataset.dictRoot;
      render();
    });
  });

  document.querySelectorAll('[data-dict-qual]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.dictQual = btn.dataset.dictQual;
      render();
    });
  });

  document.querySelectorAll('[data-use-voicing]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!song) return;
      const chordName = btn.dataset.voicingChord;
      const idx = parseInt(btn.dataset.useVoicing, 10);
      const voicings = getChordVoicings(chordName);
      const chosen = voicings[idx];
      if (!chosen) return;
      if (!song.voicings) song.voicings = {};
      song.voicings[chordName] = {
        frets: chosen.frets,
        fingers: chosen.fingers,
        baseFret: chosen.baseFret,
        barres: chosen.barres || [],
      };
      scheduleSave(song, { immediate: true });
      toast(`Using ${chosen.label} for ${chordName}`);
      render();
    });
  });

  // Reverse chord finder fretboard
  document.querySelectorAll('[data-finder-fret]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [sStr, fStr] = btn.dataset.finderFret.split(':');
      const s = parseInt(sStr, 10);
      const f = parseInt(fStr, 10);
      state.finderFrets[s] = state.finderFrets[s] === f ? -1 : f;
      render();
    });
  });

  const finderClear = document.getElementById('btn-finder-clear');
  if (finderClear) {
    finderClear.addEventListener('click', () => {
      state.finderFrets = [-1, -1, -1, -1, -1, -1];
      render();
    });
  }

  // Scales tab
  document.querySelectorAll('[data-scale-sec]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.scaleSectionIdx = parseInt(btn.dataset.scaleSec, 10) || 0;
      state.scaleSelectedId = '';
      state.scaleManualRoot = null;
      render();
    });
  });

  document.querySelectorAll('[data-pick-scale]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.scaleSelectedId = btn.dataset.pickScale;
      state.scaleManualRoot = null;
      render();
    });
  });

  const applyManualScale = document.getElementById('btn-scale-apply-manual');
  if (applyManualScale) {
    applyManualScale.addEventListener('click', () => {
      state.scaleManualRoot = document.getElementById('scale-manual-root')?.value || 'E';
      state.scaleManualId = document.getElementById('scale-manual-id')?.value || 'min_pent';
      render();
    });
  }

  // Theme & Font Look sheet
  const menuLookBtn = document.getElementById('btn-menu-look');
  if (menuLookBtn) {
    menuLookBtn.addEventListener('click', () => {
      state.sheet = { type: 'look' };
      render();
    });
  }

  document.querySelectorAll('[data-pick-theme]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.theme = btn.dataset.pickTheme;
      try { localStorage.setItem('cb_theme', state.theme); } catch { /* ignore */ }
      applyLook();
      toast(`Theme: ${THEMES.find(t => t.id === state.theme)?.name || state.theme}`);
      render();
    });
  });

  document.querySelectorAll('[data-pick-font]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.font = btn.dataset.pickFont;
      try { localStorage.setItem('cb_font', state.font); } catch { /* ignore */ }
      applyLook();
      toast(`Font: ${FONTS.find(f => f.id === state.font)?.name || state.font}`);
      render();
    });
  });

  // Circle of Fifths (AID)
  document.querySelectorAll('[data-cof-key]').forEach(el => {
    el.addEventListener('click', () => {
      const k = el.dataset.cofKey;
      state.aidKey = k;
      state.aidPreviewChord = k;
      render();
    });
  });
  document.querySelectorAll('[data-aid-preview]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.aidPreviewChord = btn.dataset.aidPreview;
      render();
    });
  });
  document.querySelectorAll('[data-set-song-key]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!song) return;
      song.key = btn.dataset.setSongKey;
      state.transpose = 0;
      scheduleSave(song, { immediate: true });
      toast(`Song key set to ${song.key}`);
      render();
    });
  });
  document.querySelectorAll('[data-insert-prog]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!song) return;
      song.body = `${song.body.trimEnd()}\n\n${btn.dataset.insertProg}`.replace(/^\n+/, '');
      scheduleSave(song, { immediate: true, snapshotNote: 'Inserted progression' });
      state.sheet = null;
      toast('Inserted chord progression');
      render();
    });
  });

  // History
  const snapForm = document.getElementById('snap-form');
  if (snapForm) {
    snapForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const note = (document.getElementById('snap-note-input')?.value || '').trim() || 'Manual snapshot';
      const last = song.history[song.history.length - 1];
      if (last && last.body === song.body) {
        last.note = note;
        putSong(song).catch(() => {});
        toast('Updated latest snapshot note');
      } else {
        pushHistorySnapshot(song, note);
        toast('Snapshot saved');
      }
      render();
    });
  }
  document.querySelectorAll('[data-select-snap]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.sheet.selectedId = btn.dataset.selectSnap;
      render();
    });
  });
  document.querySelectorAll('[data-restore-snap]').forEach(btn => {
    btn.addEventListener('click', () => {
      const snap = (song.history || []).find(h => h.id === btn.dataset.restoreSnap);
      if (!snap) return;
      pushHistorySnapshot(song, 'Backup before restore');
      song.body = snap.body;
      state.lastSnapshotBody = snap.body;
      scheduleSave(song, { immediate: true });
      state.sheet = null;
      toast('Restored snapshot');
      render();
    });
  });

  // Recordings drawer
  const startRecBtn = document.getElementById('btn-sheet-start-rec');
  if (startRecBtn) {
    startRecBtn.addEventListener('click', () => {
      cleanupRecAudioUrls();
      state.sheet = null;
      startRecording();
    });
  }
  document.querySelectorAll('[data-download-rec]').forEach(btn => {
    btn.addEventListener('click', () => {
      const rec = (state.sheet.items || []).find(r => r.id === btn.dataset.downloadRec);
      const blob = recordingToBlob(rec);
      if (!rec || !blob) return;
      const ext = extForMime(rec.mimeType);
      triggerFileDownload(blob, `${safeFileName(song.title)}-${safeFileName(rec.label)}.${ext}`, rec.mimeType);
      toast('Downloading audio take');
    });
  });
  document.querySelectorAll('[data-delete-rec]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.deleteRec;
      await deleteRecording(id);
      await refreshRecordingsMeta(song.id);
      state.sheet.items = state.sheet.items.filter(r => r.id !== id);
      toast('Deleted draft');
      render();
    });
  });

  // Song Menu
  document.querySelectorAll('[data-set-song-status]').forEach(btn => {
    btn.addEventListener('click', () => {
      song.status = btn.dataset.setSongStatus;
      scheduleSave(song, { immediate: true });
      toast(song.status === 'complete' ? 'Marked Complete' : 'Marked In Progress');
      render();
    });
  });
  document.querySelectorAll('[data-set-song-folder]').forEach(btn => {
    btn.addEventListener('click', () => {
      song.folderId = btn.dataset.setSongFolder || null;
      scheduleSave(song, { immediate: true });
      toast(song.folderId ? `Moved to ${getFolderName(song.folderId)}` : 'Removed from folder');
      render();
    });
  });
  const menuNewFolder = document.getElementById('btn-menu-new-folder');
  if (menuNewFolder) {
    menuNewFolder.addEventListener('click', () => {
      state.sheet = { type: 'folder_edit', folderId: null, name: '', assignToCurrent: true };
      render();
    });
  }

  // New Song sheet
  document.querySelectorAll('[data-ns-status]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.sheet.title = document.getElementById('ns-title')?.value || '';
      state.sheet.status = btn.dataset.nsStatus;
      render();
    });
  });
  document.querySelectorAll('[data-ns-key]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.sheet.title = document.getElementById('ns-title')?.value || '';
      state.sheet.key = btn.dataset.nsKey;
      render();
    });
  });
  document.querySelectorAll('[data-ns-folder]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.sheet.title = document.getElementById('ns-title')?.value || '';
      state.sheet.folderId = btn.dataset.nsFolder || null;
      render();
    });
  });
  const newSongForm = document.getElementById('new-song-form');
  if (newSongForm) {
    newSongForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = (document.getElementById('ns-title')?.value || '').trim() || 'Untitled Song';
      const k = state.sheet.key || 'E';
      const songObj = {
        id: uid('song'),
        title,
        key: k,
        capo: 0,
        status: state.sheet.status === 'complete' ? 'complete' : 'in_progress',
        folderId: state.sheet.folderId || null,
        body: `[Verse]\n[${k}]Write your first line here\n\n[Chorus]\n`,
        history: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await putSong(songObj);
      state.songs.unshift(songObj);
      state.currentSongId = songObj.id;
      localStorage.setItem('cb_last_song', songObj.id);
      state.lastSnapshotBody = songObj.body;
      state.aidKey = k;
      state.editMode = 'text';
      state.pendingPlacement = null;
      state.transpose = 0;
      state.sheet = null;
      state.view = 'song';
      toast(`Created “${title}”`);
      render();
    });
  }

  // Folder create / rename / delete sheet
  const folderForm = document.getElementById('folder-form');
  if (folderForm) {
    folderForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = (document.getElementById('folder-name-input')?.value || '').trim();
      if (!name) { toast('Enter a folder name'); return; }
      if (state.sheet.folderId) {
        const f = state.folders.find(x => x.id === state.sheet.folderId);
        if (f) f.name = name;
        saveFolders(state.folders);
        toast(`Renamed to “${name}”`);
      } else {
        const f = { id: uid('fld'), name };
        state.folders.push(f);
        saveFolders(state.folders);
        if (state.sheet.assignToCurrent && song) {
          song.folderId = f.id;
          scheduleSave(song, { immediate: true });
        } else {
          state.folderFilter = f.id;
        }
        toast(`Created folder “${name}”`);
      }
      state.sheet = null;
      render();
    });
  }
  const delFolderBtn = document.getElementById('btn-delete-folder');
  if (delFolderBtn && state.sheet?.folderId) {
    delFolderBtn.addEventListener('click', () => {
      const fid = state.sheet.folderId;
      state.folders = state.folders.filter(f => f.id !== fid);
      saveFolders(state.folders);
      // Safely unfile songs instead of deleting them
      state.songs.forEach(s => {
        if (s.folderId === fid) {
          s.folderId = null;
          putSong(s).catch(() => {});
        }
      });
      if (state.folderFilter === fid) state.folderFilter = 'all';
      state.sheet = null;
      toast('Deleted folder (songs kept unfiled)');
      render();
    });
  }

  const trDown = document.getElementById('btn-tr-down');
  const trUp = document.getElementById('btn-tr-up');
  const trApply = document.getElementById('btn-tr-apply');
  if (trDown) trDown.addEventListener('click', () => { state.transpose -= 1; render(); });
  if (trUp) trUp.addEventListener('click', () => { state.transpose += 1; render(); });
  if (trApply) {
    trApply.addEventListener('click', () => {
      const newKey = transposeKey(song.key || 'E', state.transpose);
      song.body = song.body.replace(/\[([^\]]+)\]/g, (full, inner) => {
        if (/^(?:Intro|Verse|Pre-?Chorus|Chorus|Post-?Chorus|Bridge|Solo|Interlude|Outro|Refrain|Hook|Tag)/i.test(inner)) {
          return full;
        }
        return `[${transposeChord(inner, state.transpose, newKey)}]`;
      });
      song.key = newKey;
      state.transpose = 0;
      scheduleSave(song, { immediate: true, snapshotNote: `Transposed to ${newKey}` });
      toast(`Transposed to ${newKey}`);
      render();
    });
  }

  const capoDown = document.getElementById('btn-capo-down');
  const capoUp = document.getElementById('btn-capo-up');
  if (capoDown) capoDown.addEventListener('click', () => { song.capo = Math.max(0, (song.capo || 0) - 1); scheduleSave(song, { immediate: true }); render(); });
  if (capoUp) capoUp.addEventListener('click', () => { song.capo = Math.min(11, (song.capo || 0) + 1); scheduleSave(song, { immediate: true }); render(); });
  document.querySelectorAll('[data-set-capo]').forEach(btn => {
    btn.addEventListener('click', () => {
      song.capo = parseInt(btn.dataset.setCapo, 10) || 0;
      scheduleSave(song, { immediate: true });
      toast(`Capo set to ${song.capo}`);
      render();
    });
  });

  const fDown = document.getElementById('btn-font-down');
  const fUp = document.getElementById('btn-font-up');
  const setFont = (sz) => {
    state.lyricSize = Math.max(12, Math.min(24, sz));
    localStorage.setItem('cb_lyric_size', String(state.lyricSize));
    document.documentElement.style.setProperty('--lyric-size', `${state.lyricSize}px`);
    render();
  };
  if (fDown) fDown.addEventListener('click', () => setFont(state.lyricSize - 1));
  if (fUp) fUp.addEventListener('click', () => setFont(state.lyricSize + 1));

  const autoBtn = document.getElementById('btn-toggle-autoscroll');
  if (autoBtn) autoBtn.addEventListener('click', () => { state.sheet = null; toggleAutoScroll(); });

  const expCho = document.getElementById('btn-export-cho');
  if (expCho) {
    expCho.addEventListener('click', () => {
      triggerFileDownload(toChordProDocument(song), `${safeFileName(song.title)}.cho`, 'text/plain');
      toast('Exported .cho file');
    });
  }

  const dupBtn = document.getElementById('btn-duplicate-song');
  if (dupBtn) {
    dupBtn.addEventListener('click', async () => {
      const copy = {
        ...JSON.parse(JSON.stringify(song)),
        id: uid('song'),
        title: `${song.title} (Copy)`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await putSong(copy);
      state.songs.unshift(copy);
      state.currentSongId = copy.id;
      localStorage.setItem('cb_last_song', copy.id);
      state.sheet = null;
      toast('Duplicated song');
      render();
    });
  }

  const delBtn = document.getElementById('btn-delete-song');
  if (delBtn) {
    delBtn.addEventListener('click', async () => {
      if (!confirm(`Delete “${song.title}” and its recordings?`)) return;
      await deleteSong(song.id);
      state.songs = state.songs.filter(s => s.id !== song.id);
      delete state.recordingsBySong[song.id];
      state.currentSongId = state.songs[0]?.id || null;
      state.sheet = null;
      state.view = 'library';
      toast('Deleted song');
      render();
    });
  }
}

async function runRhymeSearch(query) {
  state.rhymeLoading = true;
  render();
  const res = await lookupRhymes(query, { allowOnline: state.rhymeOnline });
  state.rhymeResult = res;
  state.rhymeLoading = false;
  render();
}

// File import listener
document.getElementById('import-file-input')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    if (file.name.endsWith('.json')) {
      const imported = await importBackupJson(text);
      state.songs = await getAllSongs();
      toast(`Imported ${imported.length} song${imported.length === 1 ? '' : 's'}`);
    } else {
      const parsed = parseChordProDocument(text);
      const song = {
        id: uid('song'),
        title: parsed.title || file.name.replace(/\.[^.]+$/, ''),
        key: parsed.key || 'E',
        capo: parsed.capo || 0,
        body: parsed.body,
        history: [{ id: uid('hist'), ts: Date.now(), note: 'Imported file', body: parsed.body }],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await putSong(song);
      state.songs.unshift(song);
      state.currentSongId = song.id;
      state.view = 'song';
      toast('Imported ChordPro song');
    }
    render();
  } catch {
    toast('Could not import that file');
  }
});

initData();
