// ChordPro parser/serializer + guitar tab & direction blocks + line/word diff for lyric history.
import { transposeChord } from './music.js?v=9';

/**
 * Parses song body text (ChordPro + {start_of_tab}/{end_of_tab} + {comment:...})
 * into structured blocks:
 *  - { type: 'blank', lineIndex }
 *  - { type: 'comment', text, lineIndex }
 *  - { type: 'section', text, lineIndex }
 *  - { type: 'tab', label, lines: string[], startLine, endLine }
 *  - { type: 'lyric', raw, lineIndex, segments: [{ chord, text }] }
 *  - { type: 'chords_only', raw, lineIndex, chords: string[] }
 */
export function parseSongBody(body = '') {
  const rawLines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    // Tab block
    const sotMatch = trimmed.match(/^\{(?:start_of_tab|sot)(?::\s*([^}]*))?\}$/i);
    if (sotMatch) {
      const startLine = i;
      const label = (sotMatch[1] || '').trim();
      const tabLines = [];
      i++;
      while (i < rawLines.length && !/^\{(?:end_of_tab|eot)\}$/i.test(rawLines[i].trim())) {
        tabLines.push(rawLines[i]);
        i++;
      }
      blocks.push({ type: 'tab', label, lines: tabLines, startLine, endLine: i });
      i++;
      continue;
    }

    // Clef / Staff notation block
    const staffMatch = trimmed.match(/^\{start_of_staff(?::\s*([^}]*))?\}$/i);
    if (staffMatch) {
      const startLine = i;
      const meta = (staffMatch[1] || '').trim();
      const bodyLines = [];
      i++;
      while (i < rawLines.length && !/^\{end_of_staff\}$/i.test(rawLines[i].trim())) {
        bodyLines.push(rawLines[i]);
        i++;
      }
      blocks.push({ type: 'staff', meta, body: bodyLines.join(' ').trim(), startLine, endLine: i });
      i++;
      continue;
    }

    // Freehand tab sketch block
    const sketchMatch = trimmed.match(/^\{start_of_sketch(?::\s*([^}]*))?\}$/i);
    if (sketchMatch) {
      const startLine = i;
      const parts = (sketchMatch[1] || '').split('|').map(p => p.trim());
      i++;
      while (i < rawLines.length && !/^\{end_of_sketch\}$/i.test(rawLines[i].trim())) {
        i++;
      }
      // Single-line directive fallback
      const endLine = (i < rawLines.length && /^\{end_of_sketch\}$/i.test(rawLines[i].trim())) ? i : startLine;
      blocks.push({
        type: 'sketch',
        id: parts[0] || '',
        label: parts[1] || 'Tab Sketch',
        guide: parts[2] !== 'blank',
        startLine,
        endLine,
      });
      i = endLine + 1;
      continue;
    }

    // Comment / written direction directive
    const cMatch = trimmed.match(/^\{(?:comment|c|comment_italic|ci|comment_box|cb):\s*([^}]*)\}$/i);
    if (cMatch) {
      blocks.push({ type: 'comment', text: cMatch[1].trim(), lineIndex: i });
      i++;
      continue;
    }

    // Metadata directives embedded in body (skip visual rendering here)
    if (/^\{(?:title|t|subtitle|st|key|capo|tempo|time):/i.test(trimmed)) {
      i++;
      continue;
    }

    // Section heading written as [Verse], [Chorus], [Bridge], etc. (non-chord label alone on a line)
    if (/^\[(?:Intro|Verse|Pre-?Chorus|Chorus|Post-?Chorus|Bridge|Solo|Interlude|Outro|Refrain|Hook|Tag)(?:\s+[^\]]*)?\]$/i.test(trimmed)) {
      blocks.push({ type: 'section', text: trimmed.slice(1, -1), lineIndex: i });
      i++;
      continue;
    }

    if (trimmed === '') {
      blocks.push({ type: 'blank', lineIndex: i });
      i++;
      continue;
    }

    // Parse inline [Chord] lyrics
    const segments = parseLyricLine(line);
    const hasText = segments.some(s => s.text.trim().length > 0);
    const hasChords = segments.some(s => Boolean(s.chord));

    if (hasChords && !hasText) {
      blocks.push({
        type: 'chords_only',
        raw: line,
        lineIndex: i,
        chords: segments.filter(s => s.chord).map(s => s.chord),
      });
    } else {
      blocks.push({
        type: 'lyric',
        raw: line,
        lineIndex: i,
        segments,
      });
    }
    i++;
  }

  return blocks;
}

/**
 * Splits a single ChordPro line into [{ chord: string|null, text: string }]
 */
export function parseLyricLine(line) {
  const regex = /\[([^\]]+)\]/g;
  const segments = [];
  let lastIndex = 0;
  let pendingChord = null;
  let match;

  while ((match = regex.exec(line)) !== null) {
    const before = line.slice(lastIndex, match.index);
    if (before.length > 0 || pendingChord !== null) {
      segments.push({ chord: pendingChord, text: before });
      pendingChord = null;
    }
    pendingChord = match[1].trim();
    lastIndex = regex.lastIndex;
  }

  const tail = line.slice(lastIndex);
  if (tail.length > 0 || pendingChord !== null) {
    segments.push({ chord: pendingChord, text: tail });
  }
  return segments;
}

/**
 * Converts parsed segments into word-level tokens so that chords remain locked
 * above their exact word even when a line wraps on a narrow phone screen.
 * Each token: { id, startOffset, chord, word, trailingSpace, rawStart, rawEnd }
 */
export function tokenizeLyricLineForTap(rawLine) {
  const segments = parseLyricLine(rawLine);
  const tokens = [];
  let tokenIdx = 0;

  for (const seg of segments) {
    const text = seg.text;
    if (!text) {
      if (seg.chord) {
        tokens.push({
          idx: tokenIdx++,
          chord: seg.chord,
          text: '',
          space: ' ',
          standalone: true,
        });
      }
      continue;
    }

    // Split text into alternating non-whitespace words and whitespace runs
    const parts = text.match(/(\S+|\s+)/g) || [];
    let chordUsed = false;

    for (let p = 0; p < parts.length; p++) {
      const part = parts[p];
      if (/^\s+$/.test(part)) {
        if (!chordUsed && seg.chord) {
          // Chord sat before a space
          tokens.push({ idx: tokenIdx++, chord: seg.chord, text: '', space: part, standalone: true });
          chordUsed = true;
        } else if (tokens.length > 0) {
          tokens[tokens.length - 1].space += part;
        } else {
          tokens.push({ idx: tokenIdx++, chord: null, text: '', space: part, standalone: false });
        }
      } else {
        tokens.push({
          idx: tokenIdx++,
          chord: !chordUsed ? seg.chord : null,
          text: part,
          space: '',
          standalone: false,
        });
        chordUsed = true;
      }
    }
  }

  return tokens;
}

/**
 * Groups consecutive word tokens so a single word with a mid-word chord stays intact on wrap.
 * Rebuilds a raw ChordPro line from edited tokens.
 */
export function serializeTokensToLine(tokens) {
  return tokens
    .map(t => `${t.chord ? `[${t.chord}]` : ''}${t.text}${t.space || ''}`)
    .join('');
}

/**
 * Extracts unique chords in order of first appearance (skips section headers & tab blocks).
 */
export function extractUniqueChords(body, transposeSemitones = 0, targetKey = '') {
  const blocks = parseSongBody(body);
  const seen = new Set();
  const list = [];

  for (const b of blocks) {
    if (b.type === 'chords_only') {
      for (const c of b.chords) {
        const tc = transposeSemitones ? transposeChord(c, transposeSemitones, targetKey) : c;
        if (!seen.has(tc)) {
          seen.add(tc);
          list.push(tc);
        }
      }
    } else if (b.type === 'lyric') {
      for (const seg of b.segments) {
        if (!seg.chord) continue;
        const tc = transposeSemitones ? transposeChord(seg.chord, transposeSemitones, targetKey) : seg.chord;
        if (!seen.has(tc)) {
          seen.add(tc);
          list.push(tc);
        }
      }
    }
  }
  return list;
}

/**
 * Updates the chord on a single word token of a specific line index in the song body.
 */
export function setChordAtLineToken(body, lineIndex, tokenIdx, newChord) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return body;
  const tokens = tokenizeLyricLineForTap(lines[lineIndex]);
  if (tokenIdx < 0 || tokenIdx >= tokens.length) return body;
  tokens[tokenIdx].chord = newChord || null;
  lines[lineIndex] = serializeTokensToLine(tokens);
  return lines.join('\n');
}

/**
 * Replaces the raw text of a single line index.
 */
export function replaceLine(body, lineIndex, newLineText) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return body;
  lines[lineIndex] = newLineText;
  return lines.join('\n');
}

/**
 * Deletes a single line or a tab block range [startLine, endLine].
 */
export function deleteLineRange(body, startLine, endLine = startLine) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  lines.splice(startLine, endLine - startLine + 1);
  return lines.join('\n');
}

/**
 * Replaces a tab block range with updated tab block content.
 */
export function replaceTabBlock(body, startLine, endLine, label, tabLines) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const openTag = label ? `{start_of_tab: ${label}}` : '{start_of_tab}';
  const block = [openTag, ...tabLines, '{end_of_tab}'];
  lines.splice(startLine, endLine - startLine + 1, ...block);
  return lines.join('\n');
}

/**
 * Inserts a block of lines right before insertBeforeLine (or at end if >= length),
 * keeping clean single blank-line spacing around it.
 */
export function insertBlockAt(body, blockLines, insertBeforeLine) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const cleanIdx = Math.max(0, Math.min(lines.length, insertBeforeLine));
  const before = lines.slice(0, cleanIdx);
  const after = lines.slice(cleanIdx);

  // Trim trailing blanks of before & leading blanks of after to avoid double gaps
  while (before.length && before[before.length - 1].trim() === '') before.pop();
  while (after.length && after[0].trim() === '') after.shift();

  const out = [];
  if (before.length) out.push(...before, '');
  out.push(...blockLines);
  if (after.length) out.push('', ...after);
  return out.join('\n');
}

/**
 * Moves line range [startLine, endLine] to sit before targetLine (index in original body).
 */
export function moveBlockRange(body, startLine, endLine, targetLine) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const s = Math.max(0, startLine);
  const e = Math.min(lines.length - 1, endLine);
  if (s > e) return body;
  // Moving into itself is a no-op
  if (targetLine >= s && targetLine <= e + 1) return body;

  const moving = lines.slice(s, e + 1);
  // Remove moving range (plus one adjacent blank if it leaves a double blank)
  const remaining = [...lines.slice(0, s), ...lines.slice(e + 1)];
  let adjustedTarget = targetLine > e ? targetLine - (e - s + 1) : targetLine;
  adjustedTarget = Math.max(0, Math.min(remaining.length, adjustedTarget));

  const before = remaining.slice(0, adjustedTarget);
  const after = remaining.slice(adjustedTarget);
  while (before.length && before[before.length - 1].trim() === '') before.pop();
  while (after.length && after[0].trim() === '') after.shift();

  const out = [];
  if (before.length) out.push(...before, '');
  out.push(...moving);
  if (after.length) out.push('', ...after);
  return out.join('\n');
}

/**
 * Strips inline chord brackets for plain lyric word count & snippet preview.
 */
export function stripChords(body = '') {
  return body
    .replace(/\{(?:start_of_tab|sot)[^}]*\}[\s\S]*?\{(?:end_of_tab|eot)\}/gi, '')
    .replace(/\{start_of_staff[^}]*\}[\s\S]*?\{end_of_staff\}/gi, '')
    .replace(/\{start_of_sketch[^}]*\}[\s\S]*?\{end_of_sketch\}/gi, '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function countLyricWords(body = '') {
  const plain = stripChords(body).trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

/**
 * Extracts song sections (e.g. Intro, Verse, Chorus) with their unique chords
 * so AID -> Scales can suggest lead/melody scales per section.
 */
export function extractSectionsWithChords(body = '', transposeSemitones = 0, targetKey = '') {
  const blocks = parseSongBody(body);
  const allChords = extractUniqueChords(body, transposeSemitones, targetKey);
  const sections = [];
  let current = { label: 'Whole Song', chords: new Set(allChords) };
  sections.push(current);

  let active = null;
  for (const b of blocks) {
    if (b.type === 'section') {
      active = { label: b.text, chords: new Set() };
      sections.push(active);
      continue;
    }
    if (!active) continue;
    if (b.type === 'chords_only') {
      for (const c of b.chords) {
        active.chords.add(transposeSemitones ? transposeChord(c, transposeSemitones, targetKey) : c);
      }
    } else if (b.type === 'lyric') {
      for (const seg of b.segments) {
        if (!seg.chord) continue;
        active.chords.add(transposeSemitones ? transposeChord(seg.chord, transposeSemitones, targetKey) : seg.chord);
      }
    }
  }

  return sections
    .map(s => ({ label: s.label, chords: Array.from(s.chords) }))
    .filter((s, i) => i === 0 || s.chords.length > 0);
}

/**
 * Exports a song into a portable ChordPro .cho file string.
 */
export function toChordProDocument(song) {
  const header = [
    `{title: ${song.title || 'Untitled'}}`,
    song.key ? `{key: ${song.key}}` : null,
    song.capo ? `{capo: ${song.capo}}` : null,
    '',
  ].filter(v => v !== null);
  return header.join('\n') + (song.body || '');
}

/**
 * Parses an imported .cho file into { title, key, capo, body }.
 */
export function parseChordProDocument(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let key = 'E';
  let capo = 0;
  const bodyLines = [];

  for (const line of lines) {
    const t = line.match(/^\{(?:title|t):\s*([^}]*)\}$/i);
    if (t) { title = t[1].trim(); continue; }
    const k = line.match(/^\{key:\s*([^}]*)\}$/i);
    if (k) { key = k[1].trim(); continue; }
    const c = line.match(/^\{capo:\s*(\d+)\}$/i);
    if (c) { capo = parseInt(c[1], 10) || 0; continue; }
    bodyLines.push(line);
  }
  while (bodyLines.length && bodyLines[0].trim() === '') bodyLines.shift();
  return { title: title || 'Imported Song', key, capo, body: bodyLines.join('\n') };
}

/**
 * Simple LCS line diff returning [{ type: 'same'|'add'|'del', text }]
 */
export function diffLines(oldText = '', newText = '') {
  const a = oldText.replace(/\r\n/g, '\n').split('\n');
  const b = newText.replace(/\r\n/g, '\n').split('\n');
  const m = a.length;
  const n = b.length;

  // Guard against huge files
  if (m * n > 250000) {
    return [
      ...a.map(text => ({ type: 'del', text })),
      ...b.map(text => ({ type: 'add', text })),
    ];
  }

  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'del', text: a[i] });
      i++;
    } else {
      result.push({ type: 'add', text: b[j] });
      j++;
    }
  }
  while (i < m) result.push({ type: 'del', text: a[i++] });
  while (j < n) result.push({ type: 'add', text: b[j++] });
  return result;
}
