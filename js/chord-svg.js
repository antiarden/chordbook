// Crisp high-contrast light-card SVG guitar chord diagram renderer.
import { getChordVoicing } from './music.js?v=9';

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderChordSvg(chordName, { width = 76, height = 98, showName = true, voicing: customVoicing = null } = {}) {
  const voicing = customVoicing || getChordVoicing(chordName);
  const label = escapeXml(chordName);

  // Coordinate space
  const vbW = 84;
  const vbH = showName ? 110 : 90;
  const topY = showName ? 34 : 16;
  const leftX = 16;
  const gridW = 50; // 5 intervals -> 6 strings (10px apart)
  const gridH = 60; // 5 frets (12px apart)
  const stringGap = gridW / 5;
  const fretGap = gridH / 5;

  if (!voicing) {
    return `<svg viewBox="0 0 ${vbW} ${vbH}" width="${width}" height="${height}" class="chord-svg" role="img" aria-label="${label} chord">
      ${showName ? `<text x="${vbW / 2}" y="17" text-anchor="middle" font-size="14" font-weight="700" fill="#111">${label}</text>` : ''}
      <rect x="${leftX}" y="${topY}" width="${gridW}" height="${gridH}" fill="none" stroke="#999" stroke-dasharray="3 3" rx="2"/>
      <text x="${leftX + gridW / 2}" y="${topY + gridH / 2 + 4}" text-anchor="middle" font-size="10" fill="#666">No chart</text>
    </svg>`;
  }

  const { frets, fingers, baseFret, barres } = voicing;
  const showNut = baseFret === 1;
  const parts = [];

  if (showName) {
    const fontSize = chordName.length > 5 ? 11.5 : chordName.length > 4 ? 13 : 14.5;
    parts.push(`<text x="${leftX + gridW / 2}" y="17" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Inter', sans-serif" font-size="${fontSize}" font-weight="700" fill="#111111">${label}</text>`);
  }

  // Nut or top fret line
  if (showNut) {
    parts.push(`<rect x="${leftX - 0.8}" y="${topY - 2.5}" width="${gridW + 1.6}" height="3.2" fill="#111111" rx="0.5"/>`);
  } else {
    parts.push(`<line x1="${leftX}" y1="${topY}" x2="${leftX + gridW}" y2="${topY}" stroke="#222222" stroke-width="1.2"/>`);
    // Starting fret label on right side (matches user mockup!)
    parts.push(`<text x="${leftX + gridW + 6}" y="${topY + fretGap * 0.72}" text-anchor="start" font-family="-apple-system, sans-serif" font-size="10.5" font-weight="700" fill="#222222">${baseFret}</text>`);
  }

  // Horizontal fret lines (5 rows)
  for (let f = 1; f <= 5; f++) {
    const y = topY + f * fretGap;
    parts.push(`<line x1="${leftX}" y1="${y}" x2="${leftX + gridW}" y2="${y}" stroke="#444444" stroke-width="0.9"/>`);
  }

  // Vertical strings (6 strings)
  for (let s = 0; s < 6; s++) {
    const x = leftX + s * stringGap;
    parts.push(`<line x1="${x}" y1="${topY}" x2="${x}" y2="${topY + gridH}" stroke="#333333" stroke-width="${s < 2 ? 1.15 : 0.9}"/>`);
  }

  // Muted (X) and Open (O) markers above grid
  const markerY = topY - 7.5;
  for (let s = 0; s < 6; s++) {
    const x = leftX + s * stringGap;
    if (frets[s] === -1) {
      const r = 2.6;
      parts.push(`<line x1="${x - r}" y1="${markerY - r}" x2="${x + r}" y2="${markerY + r}" stroke="#222222" stroke-width="1.2"/>`);
      parts.push(`<line x1="${x + r}" y1="${markerY - r}" x2="${x - r}" y2="${markerY + r}" stroke="#222222" stroke-width="1.2"/>`);
    } else if (frets[s] === 0) {
      parts.push(`<circle cx="${x}" cy="${markerY}" r="2.7" fill="none" stroke="#222222" stroke-width="1.15"/>`);
    }
  }

  // Barres
  const barreSet = new Set();
  for (const b of barres) {
    const relFret = b.fret - baseFret + 1;
    if (relFret < 1 || relFret > 5) continue;
    const x1 = leftX + b.from * stringGap;
    const x2 = leftX + b.to * stringGap;
    const y = topY + (relFret - 0.5) * fretGap;
    parts.push(`<rect x="${x1 - 4.4}" y="${y - 4.3}" width="${x2 - x1 + 8.8}" height="8.6" rx="4.3" fill="#111111"/>`);
    if (b.finger) {
      const midX = (x1 + x2) / 2;
      parts.push(`<text x="${midX}" y="${y + 2.8}" text-anchor="middle" font-family="-apple-system, sans-serif" font-size="7.5" font-weight="700" fill="#FFFFFF">${b.finger}</text>`);
    }
    for (let s = b.from; s <= b.to; s++) {
      if (frets[s] === b.fret) barreSet.add(`${s}:${b.fret}`);
    }
  }

  // Finger dots
  for (let s = 0; s < 6; s++) {
    const fret = frets[s];
    if (fret <= 0) continue;
    if (barreSet.has(`${s}:${fret}`)) continue;
    const relFret = fret - baseFret + 1;
    if (relFret < 1 || relFret > 5) continue;
    const x = leftX + s * stringGap;
    const y = topY + (relFret - 0.5) * fretGap;
    const finger = fingers[s] || 0;
    parts.push(`<circle cx="${x}" cy="${y}" r="4.6" fill="#111111"/>`);
    if (finger > 0) {
      parts.push(`<text x="${x}" y="${y + 2.7}" text-anchor="middle" font-family="-apple-system, sans-serif" font-size="7.4" font-weight="700" fill="#FFFFFF">${finger}</text>`);
    }
  }

  return `<svg viewBox="0 0 ${vbW} ${vbH}" width="${width}" height="${height}" class="chord-svg" role="img" aria-label="${label} guitar chord diagram">${parts.join('')}</svg>`;
}
