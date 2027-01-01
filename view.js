import { pitchName } from './midi.js';

const WINDOW = 3; // seconds of music visible above the keyboard
export const HANDS = {
  left: { white: '#6ea8ff', black: '#4a86e0', glow: '110, 168, 255' },
  right: { white: '#e6c883', black: '#c9a552', glow: '230, 200, 131' },
};
// How a key you are holding looks. The marks tell them apart without relying on colour.
const HELD = {
  right: { color: '#2fd07a', mark: '✓' },
  wrong: { color: '#ff6b6b', mark: '✕' },
  free: { color: '#a8afbb', mark: '' },
};
// How strong the glow is from its centre to its rim. It thins out gradually, so no circle edge shows.
const GLOW = [[0, 0.3], [0.3, 0.17], [0.6, 0.05], [0.8, 0.012], [1, 0]];
const DARK = '#171310';
const LIGHT = '#f3eee4';

// The 88 piano keys by MIDI number. x and width are in white-key widths.
export const KEYS = new Map();
let whites = 0;
for (let note = 21; note <= 108; note++) {
  const black = [1, 3, 6, 8, 10].includes(note % 12);
  KEYS.set(note, black ? { black, x: whites - 0.3, width: 0.6 } : { black, x: whites++, width: 1 });
}

// The first and last key to show, so that all these notes fit: whole octaves, at least three.
export function keyRange(notes) {
  let low = 60;
  let high = 71;
  for (const note of notes) {
    while (note < low) low -= 12;
    while (note > high) high += 12;
  }
  while (high - low < 35) {
    if (60 - low <= high - 71) low -= 12;
    else high += 12;
  }
  return [Math.max(low, 21), Math.min(high, 108)];
}

// Where a falling note is at time `now`: its bottom edge touches hitY exactly when it starts.
export function noteSpan({ time, duration }, now, hitY) {
  const speed = hitY / WINDOW;
  const bottom = hitY - (time - now) * speed;
  return { bottom, height: Math.max(duration * speed - 2, 2) }; // the 2px gap separates repeated notes
}

export const isSounding = ({ time, duration }, now) => time <= now && now < time + duration;

// Moves a glow's level (0 to 1) towards lit or unlit: in quickly, out slowly. elapsed is in seconds.
export const fadeGlow = (level, isLit, elapsed) =>
  (isLit ? 1 : 0) + (level - (isLit ? 1 : 0)) * Math.exp(-elapsed / (isLit ? 0.07 : 0.18));

const glows = new Map(); // key -> { hand, level }, kept between frames so that glows can fade
let lastDraw = 0;

// range: from keyRange. waitingFor: the keys the song is stopped for, in wait mode. held: see main.js.
export function draw(canvas, { notes, now, range, waitingFor, held, showNames }) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = devicePixelRatio;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const [low, high] = range;
  const first = KEYS.get(low).x;
  const unit = width / (KEYS.get(high).x + 1 - first);
  const left = (key) => (key.x - first) * unit;
  const keyboardHeight = height * 0.24;
  const hitY = height - keyboardHeight;
  const box = (x, y, w, h, radius) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
  };

  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  // The outline in the colour behind keeps a name readable where it is taller than a short note.
  const write = (note, key, bottom, color, behind, mark = '') => {
    const size = Math.min(16, unit * 0.55);
    const name = showNames ? pitchName(note) : '';
    // When black keys are too narrow for "F#", its letters are stacked.
    const lines = [mark, ...(unit < 40 ? name : [name])].filter(Boolean);
    ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.strokeStyle = behind;
    ctx.lineWidth = 3;
    lines.reverse().forEach((text, line) => {
      const at = [text, left(key) + (key.width * unit) / 2, bottom - line * size * 1.05];
      ctx.strokeText(...at);
      ctx.fillText(...at);
    });
  };

  ctx.save();
  box(0.5, 0.5, width - 1, height - 1, [14, 14, 8, 8]);
  ctx.fillStyle = '#100f0d';
  ctx.fill();
  ctx.strokeStyle = '#2a2723';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();

  const visible = [];
  const lit = new Map(); // key to light up -> its hand
  for (const note of notes) {
    if (note.time > now + WINDOW) break; // notes are in time order
    const span = noteSpan(note, now, hitY);
    if (span.bottom - span.height <= hitY) visible.push([note, span]);
    // While the song is stopped, only the keys it needs light up. A chord's notes can start slightly apart.
    const active = waitingFor.length
      ? waitingFor.includes(note.note) && note.time >= now - 0.001 && note.time < now + 0.05
      : isSounding(note, now);
    if (active) lit.set(note.note, note.hand);
  }

  // By the clock, not the song, so glows also fade while the song is stopped.
  const elapsed = (performance.now() - lastDraw) / 1000;
  lastDraw += elapsed * 1000;
  for (const [note, hand] of lit) glows.set(note, { hand, level: glows.get(note)?.level ?? 0 });
  for (const [note, glowing] of glows) {
    glowing.level = fadeGlow(glowing.level, lit.has(note), elapsed);
    if (glowing.level < 0.01 && !lit.has(note)) {
      glows.delete(note);
      continue;
    }
    const key = KEYS.get(note);
    const x = left(key) + (key.width * unit) / 2;
    const radius = Math.max(unit * 1.8, 60);
    const glow = ctx.createRadialGradient(x, hitY, 0, x, hitY, radius);
    for (const [at, strength] of GLOW) {
      glow.addColorStop(at, `rgba(${HANDS[glowing.hand].glow}, ${strength * glowing.level})`);
    }
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, hitY - radius, radius * 2, radius);
  }

  for (const [note, { bottom, height: length }] of visible) {
    const key = KEYS.get(note.note);
    const color = HANDS[note.hand][key.black ? 'black' : 'white'];
    const inset = unit * 0.06;
    box(left(key) + inset, bottom - length, key.width * unit - inset * 2, length, Math.min(8, length / 2));
    ctx.fillStyle = color;
    ctx.fill();
    write(note.note, key, bottom - 7, DARK, color);
  }

  // Drawn over the notes, so each one disappears behind its key. Black keys go on top of white.
  ctx.fillStyle = '#0a0908';
  ctx.fillRect(0, hitY, width, keyboardHeight);
  for (const black of [false, true]) {
    for (let note = low; note <= high; note++) {
      const key = KEYS.get(note);
      if (key.black !== black) continue;
      // A held key can be needed again, for a repeated note, so waiting comes first.
      const press = waitingFor.includes(note) ? undefined : HELD[held.get(note)];
      const hand = HANDS[lit.get(note)];
      const color = press?.color ?? hand?.[black ? 'black' : 'white'] ?? (black ? DARK : LIGHT);
      const keyHeight = black ? keyboardHeight * 0.62 : keyboardHeight;
      const gap = black ? 0 : 1;
      box(left(key) + gap, hitY, key.width * unit - gap * 2, keyHeight, [0, 0, black ? 5 : 8, black ? 5 : 8]);
      ctx.fillStyle = color;
      ctx.fill();
      if (black) {
        // A dark edge, so a coloured black key stands out from coloured keys beside it.
        ctx.strokeStyle = '#0a0908';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      write(note, key, hitY + keyHeight - 10, color === DARK ? LIGHT : DARK, color, press?.mark);
    }
  }
  ctx.restore();
  ctx.fillStyle = HANDS.right.white;
  ctx.fillRect(0, hitY - 1, width, 2);
}
