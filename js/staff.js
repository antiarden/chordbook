// Lightweight zero-dependency Tap-on-Staff clef notation parser & SVG renderer.

const LETTER_ORDER = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

// Diatonic step index relative to bottom staff line (step 0)
// Treble bottom line = E4 (midi-like diatonic 4*7 + 2 = 30)
// Bass bottom line   = G2 (diatonic 2*7 + 4 = 18)
const CLEF_BOTTOM_DIATONIC = {
  treble: 4 * 7 + 2, // E4
  bass:   2 * 7 + 4, // G2
};

export const STAFF_KEYS = ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb'];
export const STAFF_TIMES = ['4/4', '3/4', '6/8', '2/4'];
export const STAFF_DURS = [
  { id: 'w', label: '𝅝', title: 'Whole' },
  { id: 'h', label: '𝅗𝅥', title: 'Half' },
  { id: 'q', label: '♩', title: 'Quarter' },
  { id: 'e', label: '♪', title: 'Eighth' },
];

// Sharp/flat key signature positions (as diatonic steps from bottom line)
const KEY_SIGS = {
  treble: {
    C: [],
    G: [{ type: '#', step: 8 }],
    D: [{ type: '#', step: 8 }, { type: '#', step: 5 }],
    A: [{ type: '#', step: 8 }, { type: '#', step: 5 }, { type: '#', step: 9 }],
    E: [{ type: '#', step: 8 }, { type: '#', step: 5 }, { type: '#', step: 9 }, { type: '#', step: 6 }],
    F: [{ type: 'b', step: 4 }],
    Bb: [{ type: 'b', step: 4 }, { type: 'b', step: 7 }],
    Eb: [{ type: 'b', step: 4 }, { type: 'b', step: 7 }, { type: 'b', step: 3 }],
  },
  bass: {
    C: [],
    G: [{ type: '#', step: 6 }],
    D: [{ type: '#', step: 6 }, { type: '#', step: 3 }],
    A: [{ type: '#', step: 6 }, { type: '#', step: 3 }, { type: '#', step: 7 }],
    E: [{ type: '#', step: 6 }, { type: '#', step: 3 }, { type: '#', step: 7 }, { type: '#', step: 4 }],
    F: [{ type: 'b', step: 2 }],
    Bb: [{ type: 'b', step: 2 }, { type: 'b', step: 5 }],
    Eb: [{ type: 'b', step: 2 }, { type: 'b', step: 5 }, { type: 'b', step: 1 }],
  },
};

export function stepToPitch(clef, step) {
  const base = CLEF_BOTTOM_DIATONIC[clef] ?? CLEF_BOTTOM_DIATONIC.treble;
  const dia = base + step;
  const octave = Math.floor(dia / 7);
  const letter = LETTER_ORDER[((dia % 7) + 7) % 7];
  return `${letter}${octave}`;
}

export function pitchToStep(clef, pitch) {
  const m = String(pitch || '').match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  const letterIdx = LETTER_ORDER.indexOf(m[1].toUpperCase());
  const octave = parseInt(m[3], 10);
  const base = CLEF_BOTTOM_DIATONIC[clef] ?? CLEF_BOTTOM_DIATONIC.treble;
  return {
    step: octave * 7 + letterIdx - base,
    acc: m[2] || '',
  };
}

/**
 * Parses compact token string into items:
 *   "E4:q G#4:e | r:q C5:h"
 */
export function parseStaffTokens(text = '') {
  const tokens = String(text).trim().split(/\s+/).filter(Boolean);
  const items = [];
  for (const tok of tokens) {
    if (tok === '|') {
      items.push({ kind: 'bar' });
      continue;
    }
    const [rawPitch, rawDur] = tok.split(':');
    const dur = ['w', 'h', 'q', 'e'].includes(rawDur) ? rawDur : 'q';
    if (rawPitch.toLowerCase() === 'r') {
      items.push({ kind: 'rest', dur });
      continue;
    }
    const m = rawPitch.match(/^([A-Ga-g])([#b]?)(-?\d)$/);
    if (!m) continue;
    items.push({
      kind: 'note',
      letter: m[1].toUpperCase(),
      acc: m[2] || '',
      octave: parseInt(m[3], 10),
      dur,
    });
  }
  return items;
}

export function serializeStaffTokens(items = []) {
  return items.map(it => {
    if (it.kind === 'bar') return '|';
    if (it.kind === 'rest') return `r:${it.dur || 'q'}`;
    return `${it.letter}${it.acc || ''}${it.octave}:${it.dur || 'q'}`;
  }).join(' ');
}

export function parseStaffHeader(metaStr = '') {
  const parts = String(metaStr).split('|').map(p => p.trim());
  return {
    label: parts[0] || 'Melody',
    clef: parts[1] === 'bass' ? 'bass' : 'treble',
    key: STAFF_KEYS.includes(parts[2]) ? parts[2] : 'C',
    time: STAFF_TIMES.includes(parts[3]) ? parts[3] : '4/4',
  };
}

export function formatStaffHeader({ label = 'Melody', clef = 'treble', key = 'C', time = '4/4' }) {
  return `${label.trim() || 'Melody'} | ${clef === 'bass' ? 'bass' : 'treble'} | ${key || 'C'} | ${time || '4/4'}`;
}

/**
 * Renders a theme-aware SVG musical staff.
 * When interactive=true, adds transparent click strips for steps -2..10 so users can tap notes directly!
 */
export function renderStaffSvg({ clef = 'treble', key = 'C', time = '4/4', items = [], interactive = false } = {}) {
  const lineGap = 10; // vertical pixels between adjacent staff lines
  const stepPx = lineGap / 2; // 5px per diatonic step (line or space)
  const topLineY = 34; // step 8 (top line)
  const bottomLineY = topLineY + 4 * lineGap; // step 0 (bottom line, 74px)
  const height = 108;

  const sigItems = (KEY_SIGS[clef] && KEY_SIGS[clef][key]) || [];
  const startX = 46;
  const sigEndX = startX + sigItems.length * 9 + (sigItems.length ? 4 : 0);
  const timeX = sigEndX + 10;
  const notesStartX = timeX + 26;

  // Estimate width from items
  let xCursor = notesStartX;
  const positions = items.map(it => {
    const x = xCursor;
    if (it.kind === 'bar') xCursor += 18;
    else if (it.dur === 'w') xCursor += 38;
    else if (it.dur === 'h') xCursor += 34;
    else xCursor += 28;
    return x;
  });
  const width = Math.max(interactive ? 320 : 220, xCursor + (interactive ? 44 : 18));
  const yForStep = (step) => bottomLineY - step * stepPx;

  const parts = [];

  // 5 staff lines (steps 0, 2, 4, 6, 8)
  for (let s = 0; s <= 8; s += 2) {
    const y = yForStep(s);
    parts.push(`<line x1="8" y1="${y}" x2="${width - 8}" y2="${y}" stroke="currentColor" stroke-opacity="0.48" stroke-width="1"/>`);
  }

  // Left barline
  parts.push(`<line x1="8" y1="${topLineY}" x2="8" y2="${bottomLineY}" stroke="currentColor" stroke-width="1.8"/>`);

  // Clef glyph
  if (clef === 'bass') {
    parts.push(`<text x="15" y="${topLineY + 30}" font-family="serif" font-size="36" fill="var(--chord, #f2c94c)">𝄢</text>`);
  } else {
    parts.push(`<text x="13" y="${bottomLineY - 2}" font-family="serif" font-size="48" fill="var(--chord, #f2c94c)">𝄞</text>`);
  }

  // Key signature accidentals
  sigItems.forEach((sig, i) => {
    const sx = startX + i * 9;
    const sy = yForStep(sig.step) + 4;
    parts.push(`<text x="${sx}" y="${sy}" font-size="13" font-weight="700" fill="currentColor" text-anchor="middle">${sig.type === '#' ? '♯' : '♭'}</text>`);
  });

  // Time signature
  const [num, den] = String(time || '4/4').split('/');
  parts.push(`<text x="${timeX}" y="${topLineY + 18}" font-family="serif" font-size="18" font-weight="700" fill="currentColor" text-anchor="middle">${num || '4'}</text>`);
  parts.push(`<text x="${timeX}" y="${bottomLineY - 2}" font-family="serif" font-size="18" font-weight="700" fill="currentColor" text-anchor="middle">${den || '4'}</text>`);

  // Notes, rests, and barlines
  items.forEach((it, idx) => {
    const x = positions[idx];
    if (it.kind === 'bar') {
      parts.push(`<line x1="${x + 4}" y1="${topLineY}" x2="${x + 4}" y2="${bottomLineY}" stroke="currentColor" stroke-width="1.3"/>`);
      return;
    }

    if (it.kind === 'rest') {
      const midY = topLineY + 2 * lineGap;
      if (it.dur === 'w') {
        parts.push(`<rect x="${x}" y="${topLineY + lineGap}" width="10" height="4.5" fill="currentColor"/>`);
      } else if (it.dur === 'h') {
        parts.push(`<rect x="${x}" y="${midY - 4.5}" width="10" height="4.5" fill="currentColor"/>`);
      } else if (it.dur === 'e') {
        parts.push(`<text x="${x + 5}" y="${midY + 6}" font-size="20" fill="currentColor" text-anchor="middle">𝄾</text>`);
      } else {
        parts.push(`<text x="${x + 5}" y="${midY + 7}" font-size="21" fill="currentColor" text-anchor="middle">𝄽</text>`);
      }
      return;
    }

    // Note head
    const pInfo = pitchToStep(clef, `${it.letter}${it.acc || ''}${it.octave}`);
    if (!pInfo) return;
    const step = pInfo.step;
    const y = yForStep(step);
    const nx = x + 8;

    // Ledger lines below/above staff
    if (step < 0) {
      for (let ls = -2; ls >= step; ls -= 2) {
        const ly = yForStep(ls);
        parts.push(`<line x1="${nx - 9}" y1="${ly}" x2="${nx + 9}" y2="${ly}" stroke="currentColor" stroke-opacity="0.7" stroke-width="1"/>`);
      }
    } else if (step > 8) {
      for (let ls = 10; ls <= step; ls += 2) {
        const ly = yForStep(ls);
        parts.push(`<line x1="${nx - 9}" y1="${ly}" x2="${nx + 9}" y2="${ly}" stroke="currentColor" stroke-opacity="0.7" stroke-width="1"/>`);
      }
    }

    // Accidental
    if (it.acc === '#' || it.acc === 'b') {
      parts.push(`<text x="${nx - 10}" y="${y + 4}" font-size="12" font-weight="700" fill="var(--chord, #f2c94c)" text-anchor="middle">${it.acc === '#' ? '♯' : '♭'}</text>`);
    }

    // Hollow for whole/half, filled for quarter/eighth
    const isHollow = it.dur === 'w' || it.dur === 'h';
    parts.push(`<ellipse cx="${nx}" cy="${y}" rx="5.5" ry="4.2" transform="rotate(-18 ${nx} ${y})" fill="${isHollow ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="1.7"/>`);

    // Stem + flag (not for whole note)
    if (it.dur !== 'w') {
      const stemUp = step < 4;
      const sx = stemUp ? nx + 4.9 : nx - 4.9;
      const sy2 = stemUp ? y - 28 : y + 28;
      parts.push(`<line x1="${sx}" y1="${y}" x2="${sx}" y2="${sy2}" stroke="currentColor" stroke-width="1.5"/>`);
      if (it.dur === 'e') {
        const flagPath = stemUp
          ? `M${sx},${sy2} Q${sx + 8},${sy2 + 4} ${sx + 5},${sy2 + 13}`
          : `M${sx},${sy2} Q${sx + 8},${sy2 - 4} ${sx + 5},${sy2 - 13}`;
        parts.push(`<path d="${flagPath}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`);
      }
    }
  });

  // Right ending barline
  parts.push(`<line x1="${width - 8}" y1="${topLineY}" x2="${width - 8}" y2="${bottomLineY}" stroke="currentColor" stroke-width="1.4"/>`);

  // Interactive tap hit-zones (steps -2 to 10) for adding notes by tapping line/space
  if (interactive) {
    for (let step = -2; step <= 10; step++) {
      const y = yForStep(step) - stepPx / 2;
      const pitch = stepToPitch(clef, step);
      parts.push(`<rect class="staff-hit-row" data-staff-step="${step}" x="8" y="${y}" width="${width - 16}" height="${stepPx}" fill="transparent"><title>${pitch}</title></rect>`);
    }
  }

  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" class="staff-svg" role="img" aria-label="${clef} clef melody staff">${parts.join('')}</svg>`;
}
