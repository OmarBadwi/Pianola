import { pitchName } from './midi.js';
import { addSparks, drawSparks, moveSparks } from './sparks.js';

const WINDOW = 3; // seconds of music visible above the keyboard
// Each hand's colour, as "r, g, b". free is for keys you play without a song, when nothing says
// which hand it is. The user can change them.
export const HANDS = { left: '110, 168, 255', right: '230, 200, 131', free: '221, 228, 242' };
// color: "#rrggbb"
export function setHandColor(hand, color) {
  HANDS[hand] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)).join(', ');
}
// Dark or light text, whichever reads better on this hand's colour.
export function inkOn(hand) {
  const [r, g, b] = HANDS[hand].split(', ').map((part) => (part / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? DARK : LIGHT;
}
// How a key you hold during a song looks. The marks tell them apart without relying on colour.
// Without a song playing, your keys light up as the song's do, in the free colour.
const HELD = {
  right: { color: '#2fd07a', mark: '✓' },
  wrong: { color: '#ff6b6b', mark: '✕' },
};
const DARK = '#171310';
const LIGHT = '#f3eee4';
const BACKGROUND = '#08080b';
const IVORY = '#a8a5a8'; // white keys at rest: dim, as in a dark room, so the light on them shows
// How much a lit key lights the white keys one and two places away.
const SPILL = [0.34, 0.1];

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

const glows = new Map(); // key -> { hand, level, flash }, kept between frames so that glows can fade
const depths = new Map(); // key -> how far down it is, 0 to 1
const freeSeeds = new Map(); // key held without a song playing -> its smoke's seed
let sounding = new Set(); // the notes that were sounding when the song last moved
let lastDraw = 0;
let lastNow = 0;

// range: from keyRange. waitingFor: the keys the song is stopped for, in wait mode. held: see main.js.
// filled: draws solid notes instead of neon outlines.
export function draw(canvas, { notes, now, range, waitingFor, held, showNames, showKeyNames, filled }) {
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
  // On a falling note, or on a key when behind is null. The outline in the colour behind keeps a name readable where it is taller than a short note.
  const write = (note, key, bottom, color, behind, mark) => {
    // Small enough to fit inside the outline of a falling note.
    const size = Math.min(16, unit * 0.55, behind ? key.width * unit * 0.58 : Infinity);
    const name = (behind ? showNames : showKeyNames) ? pitchName(note) : '';
    // When black keys are too narrow for "F#", its letters are stacked.
    const lines = [mark, ...(unit < 40 ? name : [name])].filter(Boolean);
    ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.strokeStyle = behind ?? 'transparent';
    ctx.lineWidth = 3;
    lines.reverse().forEach((text, line) => {
      const at = [text, left(key) + (key.width * unit) / 2, bottom - line * size * 1.05];
      ctx.strokeText(...at);
      ctx.fillText(...at);
    });
  };

  ctx.save();
  box(0.5, 0.5, width - 1, height - 1, [14, 14, 8, 8]);
  ctx.fillStyle = BACKGROUND;
  ctx.fill();
  ctx.strokeStyle = '#2a2723';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();

  // A faint line at each C helps to follow a note down to its key.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let note = low + 12; note <= high; note += 12) ctx.fillRect(left(KEYS.get(note)), 0, 1, hitY);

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
  const free = [...held.keys()].filter((note) => held.get(note) === 'free' && KEYS.has(note));
  for (const note of free) lit.set(note, 'free');

  // By the clock, not the song, so the light also fades while the song is stopped.
  const elapsed = Math.min((performance.now() - lastDraw) / 1000, 0.1);
  lastDraw = performance.now();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const [note, hand] of lit) glows.set(note, { level: 0, flash: 0, ...glows.get(note), hand });

  // landed: the note starts now. Otherwise it is held, and keeps giving off a little smoke.
  const smoke = (note, hand, seed, landed) => {
    if (calm) return;
    const { x, width: keyWidth } = KEYS.get(note);
    const from = { x: x + keyWidth / 2, width: keyWidth, hand, seed };
    if (landed) {
      glows.get(note).flash = 1;
      addSparks(from, 9, 24);
    }
    // Chance, so the amount is the same at any frame rate.
    addSparks(from, Math.random() < elapsed * 16 ? 1 : 0, Math.random() < elapsed * 45 ? 1 : 0);
  };
  if (now !== lastNow && !waitingFor.length) {
    const before = sounding;
    sounding = new Set(visible.map(([note]) => note).filter((note) => isSounding(note, now)));
    for (const note of sounding) {
      // Not for notes already under way when the song jumps into the middle of them.
      const landed = !before.has(note) && now - note.time < 0.2;
      smoke(note.note, note.hand, note.time * 7 + note.note, landed);
    }
  }
  for (const note of freeSeeds.keys()) if (!free.includes(note)) freeSeeds.delete(note);
  for (const note of free) {
    const landed = !freeSeeds.has(note);
    if (landed) freeSeeds.set(note, Math.random() * 100);
    smoke(note, lit.get(note), freeSeeds.get(note), landed);
  }
  lastNow = now;
  moveSparks(elapsed);

  for (const [note, glowing] of glows) {
    glowing.level = fadeGlow(glowing.level, lit.has(note), elapsed);
    glowing.flash *= Math.exp(-elapsed / 0.14);
    if (glowing.level < 0.01 && !lit.has(note)) glows.delete(note);
  }

  // Filled, or hollow like neon tubes: a soft halo, a coloured rim, and a white line just inside it.
  for (const [note, { bottom, height: length }] of visible) {
    const key = KEYS.get(note.note);
    const tint = HANDS[note.hand];
    const inset = key.width * unit * 0.1;
    const tall = Math.max(length - 3, 8);
    const x = left(key) + inset;
    const w = key.width * unit - inset * 2;
    const y = bottom - 1.5 - tall;
    const radius = Math.min(7, w / 3, tall / 2);
    const nameY = bottom - Math.min(9, tall * (key.black ? 0.2 : 0.35));
    box(x, y, w, tall, radius);
    ctx.fillStyle = `rgba(${tint}, ${filled ? 1 : 0.08})`;
    ctx.fill();
    if (filled) {
      write(note.note, key, nameY, inkOn(note.hand), `rgb(${tint})`);
      continue;
    }
    for (const [lineWidth, strength] of [[11, 0.06], [7, 0.13], [3.5, 0.9]]) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = `rgba(${tint}, ${strength})`;
      ctx.stroke();
    }
    box(x + 0.75, y + 0.75, w - 1.5, tall - 1.5, Math.max(radius - 0.75, 0));
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.stroke();
    write(note.note, key, nameY, LIGHT, BACKGROUND);
  }

  drawSparks(ctx, { toX: (x) => (x - first) * unit, lineY: hitY, unit, tints: HANDS });

  // Drawn over the notes, so each one disappears behind its key. Black keys go on top of white.
  ctx.fillStyle = '#0a0908';
  ctx.fillRect(0, hitY, width, keyboardHeight);
  for (const black of [false, true]) {
    for (let note = low; note <= high; note++) {
      const key = KEYS.get(note);
      if (key.black !== black) continue;
      // A held key can be needed again, for a repeated note, so waiting comes first.
      const press = waitingFor.includes(note) ? undefined : HELD[held.get(note)];
      const own = glows.get(note);
      const gap = black ? 0 : 1;
      const depth = fadeGlow(depths.get(note) ?? 0, held.has(note) || lit.has(note), elapsed);
      depths.set(note, depth);
      // Seen from above, a key that goes down looks shorter.
      const fullHeight = black ? keyboardHeight * 0.62 : keyboardHeight;
      const keyHeight = fullHeight - 5 * depth;
      box(left(key) + gap, hitY, key.width * unit - gap * 2, keyHeight, [0, 0, black ? 5 : 8, black ? 5 : 8]);
      ctx.fillStyle = press?.color ?? (black ? DARK : IVORY);
      ctx.fill();
      // Light falls on the key from the line: its own all the way down, its neighbours' only near the top.
      const shine = (hand, strength, far) => {
        const light = ctx.createLinearGradient(0, hitY, 0, hitY + keyHeight);
        light.addColorStop(0, `rgba(255, 255, 255, ${strength})`);
        light.addColorStop(0.35, `rgba(${HANDS[hand]}, ${strength * 0.9})`);
        light.addColorStop(1, `rgba(${HANDS[hand]}, ${far})`);
        ctx.fillStyle = light;
        ctx.fill();
      };
      if (!press && !black) {
        for (const [other, { hand, level, flash }] of glows) {
          const away = Math.round(Math.abs(KEYS.get(other).x + KEYS.get(other).width / 2 - key.x - 0.5));
          const spill = other === note ? 0 : SPILL[Math.max(away, 1) - 1];
          if (spill) shine(hand, spill * level * (1 + flash), 0);
        }
      }
      if (!press && own) shine(own.hand, own.level, own.level * 0.85);
      // The keys beside it, now higher, cast a shadow along its sides.
      const keyWidth = key.width * unit - gap * 2;
      const shadow = ctx.createLinearGradient(left(key) + gap, 0, left(key) + gap + keyWidth, 0);
      for (const [at, strength] of [[0, 0.6], [0.2, 0], [0.8, 0], [1, 0.6]]) {
        shadow.addColorStop(at, `rgba(0, 0, 0, ${strength * depth})`);
      }
      ctx.fillStyle = shadow;
      ctx.fill();
      if (black) {
        // A dark edge, so a coloured black key stands out from coloured keys beside it.
        ctx.strokeStyle = '#0a0908';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      const ink = !press && own?.level > 0.5 ? inkOn(own.hand) : black && !press ? LIGHT : DARK;
      write(note, key, hitY + fullHeight - 12, ink, null, press?.mark);
    }
  }

  // The silver rail the notes land on, and the light where they touch it.
  const rail = ctx.createLinearGradient(0, hitY - 2, 0, hitY + 2);
  rail.addColorStop(0, '#d5d8e0');
  rail.addColorStop(1, '#4a4b52');
  ctx.fillStyle = rail;
  ctx.fillRect(0, hitY - 2, width, 4);
  ctx.globalCompositeOperation = 'lighter';
  for (const [note, { hand, level, flash }] of glows) {
    const key = KEYS.get(note);
    const light = (wide, tall, strength) => {
      ctx.save();
      ctx.translate(left(key) + (key.width * unit) / 2, hitY);
      ctx.scale(wide, tall);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      glow.addColorStop(0, `rgba(255, 255, 255, ${strength})`);
      glow.addColorStop(0.25, `rgba(${HANDS[hand]}, ${strength * 0.45})`);
      glow.addColorStop(0.6, `rgba(${HANDS[hand]}, ${strength * 0.1})`);
      glow.addColorStop(1, `rgba(${HANDS[hand]}, 0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    light(unit * (1.5 + flash), unit * (1.1 + flash), Math.min(level * 0.6 + flash * 0.5, 1));
    light(unit * (3 + flash * 2), 4, level * 0.9); // the streak along the rail
  }
  ctx.restore();
}
