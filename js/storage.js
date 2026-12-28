// Offline-first IndexedDB storage for songs, lyric history, and microphone audio draft blobs.

const DB_NAME = 'chordbook_db';
const DB_VERSION = 1;
const STORE_SONGS = 'songs';
const STORE_RECORDINGS = 'recordings';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_SONGS)) {
        db.createObjectStore(STORE_SONGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_RECORDINGS)) {
        const recStore = db.createObjectStore(STORE_RECORDINGS, { keyPath: 'id' });
        recStore.createIndex('songId', 'songId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore on browsers that reject silently
  }
  return false;
}

export async function getAllSongs() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SONGS, 'readonly');
    const req = tx.objectStore(STORE_SONGS).getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function putSong(song) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SONGS, 'readwrite');
    const req = tx.objectStore(STORE_SONGS).put(song);
    req.onsuccess = () => resolve(song);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSong(songId) {
  const db = await openDb();
  const recs = await getRecordingsForSong(songId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SONGS, STORE_RECORDINGS], 'readwrite');
    tx.objectStore(STORE_SONGS).delete(songId);
    const recStore = tx.objectStore(STORE_RECORDINGS);
    for (const r of recs) recStore.delete(r.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function recordingToBlob(rec) {
  if (!rec) return null;
  const mime = (rec.mimeType || 'audio/mp4').split(';')[0].trim();
  if (rec.data instanceof ArrayBuffer) {
    return new Blob([rec.data], { type: mime });
  }
  if (rec.data && ArrayBuffer.isView(rec.data)) {
    return new Blob([rec.data], { type: mime });
  }
  if (rec.blob instanceof Blob) {
    return new Blob([rec.blob], { type: mime });
  }
  return null;
}

export async function getAllRecordingsMeta() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, 'readonly');
    const req = tx.objectStore(STORE_RECORDINGS).getAll();
    req.onsuccess = () => {
      const list = (req.result || []).map(({ blob, data, ...meta }) => meta);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getRecordingsForSong(songId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, 'readonly');
    const idx = tx.objectStore(STORE_RECORDINGS).index('songId');
    const req = idx.getAll(songId);
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function putRecording(recording) {
  const db = await openDb();
  // Store ArrayBuffer instead of raw Blob for 100% iOS Safari / Home Screen PWA reliability
  let record = { ...recording };
  if (!record.data && record.blob instanceof Blob) {
    record.data = await record.blob.arrayBuffer();
    delete record.blob;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, 'readwrite');
    const req = tx.objectStore(STORE_RECORDINGS).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error || req.error);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteRecording(recordingId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, 'readwrite');
    const req = tx.objectStore(STORE_RECORDINGS).delete(recordingId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

const FOLDERS_KEY = 'cb_folders';

export function loadFolders() {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFolders(folders) {
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // ignore quota issues
  }
}

export async function exportBackupJson(songs, folders = []) {
  const payload = {
    app: 'ChordBook',
    version: 2,
    exportedAt: new Date().toISOString(),
    folders,
    songs,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(text) {
  const parsed = JSON.parse(text);
  const songs = Array.isArray(parsed) ? parsed : parsed.songs;
  if (!Array.isArray(songs)) throw new Error('Invalid backup format');

  // Merge user-created folders if present
  if (parsed && Array.isArray(parsed.folders)) {
    const existing = loadFolders();
    const byId = new Map(existing.map(f => [f.id, f]));
    for (const f of parsed.folders) {
      if (f && f.id && f.name && !byId.has(f.id)) byId.set(f.id, f);
    }
    saveFolders(Array.from(byId.values()));
  }

  const imported = [];
  for (const s of songs) {
    if (!s || typeof s.body !== 'string') continue;
    const song = {
      id: s.id || `song-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: s.title || 'Untitled',
      key: s.key || 'E',
      capo: Number.isFinite(s.capo) ? s.capo : 0,
      status: s.status === 'complete' ? 'complete' : 'in_progress',
      folderId: s.folderId || null,
      voicings: s.voicings && typeof s.voicings === 'object' ? s.voicings : {},
      sketches: s.sketches && typeof s.sketches === 'object' ? s.sketches : {},
      body: s.body,
      history: Array.isArray(s.history) ? s.history : [],
      createdAt: s.createdAt || Date.now(),
      updatedAt: s.updatedAt || Date.now(),
    };
    await putSong(song);
    imported.push(song);
  }
  return imported;
}

export function triggerFileDownload(content, filename, mime = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}
