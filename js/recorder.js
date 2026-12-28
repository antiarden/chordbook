// Cross-platform MediaRecorder helper (hardened for macOS/iOS Safari + Android Chrome).

export function isSafariLike() {
  const ua = navigator.userAgent || '';
  return /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/i.test(ua);
}

export function getMimeCandidates() {
  if (typeof MediaRecorder === 'undefined') return [''];
  const safariOrder = [
    'audio/mp4',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/aac',
  ];
  const defaultOrder = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/aac',
  ];
  const order = isSafariLike() ? safariOrder : defaultOrder;
  const supported = [];
  if (typeof MediaRecorder.isTypeSupported === 'function') {
    for (const type of order) {
      try {
        if (MediaRecorder.isTypeSupported(type)) supported.push(type);
      } catch {
        // continue
      }
    }
  }
  // Always try the browser's native default (no mimeType option) as final fallback
  supported.push('');
  return supported;
}

export function pickSupportedMimeType() {
  return getMimeCandidates()[0] || '';
}

export function extForMime(mime = '') {
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('aac')) return 'aac';
  return 'webm';
}

export function describeMicError(err) {
  if (!window.isSecureContext) {
    return 'Microphone access requires HTTPS or http://localhost (not a local IP address).';
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return 'This browser does not expose microphone capture (navigator.mediaDevices.getUserMedia).';
  }
  if (typeof MediaRecorder === 'undefined') {
    return 'This browser does not support MediaRecorder audio capture.';
  }
  const name = err?.name || '';
  const msg = err?.message || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone access denied. In Safari, go to Settings → Websites → Microphone and set localhost to Allow, and check macOS System Settings → Privacy & Security → Microphone.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone detected. A Mac mini has no built-in mic — connect a USB/interface mic or select an input in System Settings → Sound → Input.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is unavailable or in use by another app. Check System Settings → Sound → Input and retry.';
  }
  if (name === 'OverconstrainedError') {
    return 'Selected microphone did not accept audio constraints. Try another input device in System Settings.';
  }
  if (name === 'NotSupportedError') {
    return `Audio recording format not supported by this browser (${msg || name}).`;
  }
  return msg ? `Could not start recording (${name || 'Error'}: ${msg}).` : 'Could not start microphone recording.';
}

async function openAudioStream() {
  // Music-friendly raw capture first; fall back to plain { audio: true } for virtual/USB mics
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      },
    });
  } catch (err) {
    if (err?.name === 'OverconstrainedError' || err?.name === 'TypeError') {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    throw err;
  }
}

export class DraftRecorder {
  constructor() {
    this.stream = null;
    this.mediaRecorder = null;
    this.chunks = [];
    this.mimeType = '';
    this.deviceLabel = '';
    this.startedAt = 0;
    this.timerId = null;
    this.audioCtx = null;
    this.analyser = null;
    this.rafId = null;
    this.isRecording = false;
  }

  static isSupported() {
    return Boolean(
      window.isSecureContext &&
      navigator.mediaDevices &&
      navigator.mediaDevices.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  async start({ onTick, onLevel, onError } = {}) {
    if (!DraftRecorder.isSupported()) {
      const err = new Error(describeMicError(null));
      err.name = 'UnsupportedError';
      throw err;
    }

    this.cleanup();
    this.stream = await openAudioStream();
    const audioTrack = this.stream.getAudioTracks()[0];
    this.deviceLabel = (audioTrack && audioTrack.label) || 'Default microphone';

    // Try MIME candidates + native default; Safari does best without timeslice on mp4
    const candidates = getMimeCandidates();
    const preferNoTimeslice = isSafariLike();
    let lastErr = null;
    let started = false;

    for (const candidate of candidates) {
      try {
        const mr = candidate ? new MediaRecorder(this.stream, { mimeType: candidate }) : new MediaRecorder(this.stream);
        this.chunks = [];
        mr.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) this.chunks.push(e.data);
        };
        mr.onerror = (ev) => {
          if (onError) onError(ev?.error || new Error('MediaRecorder error'));
        };

        try {
          if (preferNoTimeslice) mr.start();
          else mr.start(250);
        } catch (startErr) {
          // Retry once without timeslice if timeslice was rejected
          if (!preferNoTimeslice) {
            mr.start();
          } else {
            throw startErr;
          }
        }

        this.mediaRecorder = mr;
        this.mimeType = mr.mimeType || candidate || (preferNoTimeslice ? 'audio/mp4' : 'audio/webm');
        started = true;
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!started) {
      this.cleanup();
      throw lastErr || new Error('Could not initialize MediaRecorder.');
    }

    this.isRecording = true;
    this.startedAt = Date.now();

    if (onTick) {
      onTick(0);
      this.timerId = setInterval(() => {
        onTick(Math.floor((Date.now() - this.startedAt) / 1000));
      }, 250);
    }

    // Subtle live level pulse (resume AudioContext for Safari autoplay policy)
    if (onLevel) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.audioCtx = new AudioCtx();
          if (this.audioCtx.state === 'suspended') {
            this.audioCtx.resume().catch(() => {});
          }
          const source = this.audioCtx.createMediaStreamSource(this.stream);
          this.analyser = this.audioCtx.createAnalyser();
          this.analyser.fftSize = 64;
          source.connect(this.analyser);
          const data = new Uint8Array(this.analyser.frequencyBinCount);
          const loop = () => {
            if (!this.isRecording) return;
            this.analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const level = Math.min(1, sum / (data.length * 140));
            onLevel(level);
            this.rafId = requestAnimationFrame(loop);
          };
          loop();
        }
      } catch {
        // Level meter is optional
      }
    }

    return { mimeType: this.mimeType, deviceLabel: this.deviceLabel };
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.mediaRecorder || !this.isRecording) {
        this.cleanup();
        resolve(null);
        return;
      }

      const mr = this.mediaRecorder;
      const durationSec = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
      const rawMime = mr.mimeType || this.mimeType || (isSafariLike() ? 'audio/mp4' : 'audio/webm');
      // Strip ;codecs=... so iOS Safari <audio> always accepts the Blob MIME type
      const actualMime = rawMime.split(';')[0].trim() || (isSafariLike() ? 'audio/mp4' : 'audio/webm');
      let finished = false;
      let safetyTimer = null;

      const finish = () => {
        if (finished) return;
        finished = true;
        if (safetyTimer) clearTimeout(safetyTimer);
        const blob = new Blob(this.chunks, { type: actualMime });
        const chunkCount = this.chunks.length;
        this.cleanup();
        resolve({ blob, mimeType: actualMime, rawMime, chunkCount, durationSec });
      };

      mr.onstop = finish;
      this.isRecording = false;

      try {
        // Avoid calling requestData() right before stop() on Safari (causes empty/truncated mp4 chunks)
        if (!isSafariLike() && mr.state === 'recording' && typeof mr.requestData === 'function') {
          try { mr.requestData(); } catch { /* ignore */ }
        }
        mr.stop();
        // Safety timeout in case a WebKit build fails to fire onstop
        safetyTimer = setTimeout(finish, 2500);
      } catch {
        finish();
      }
    });
  }

  cancel() {
    this.isRecording = false;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.onstop = null;
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanup();
  }

  cleanup() {
    if (this.timerId) { clearInterval(this.timerId); this.timerId = null; }
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    this.mediaRecorder = null;
    this.chunks = [];
    this.isRecording = false;
  }
}

export function formatDuration(totalSec = 0) {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}
