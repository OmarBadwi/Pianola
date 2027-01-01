import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HANDS, KEYS, fadeGlow, inkOn, isSounding, keyRange, noteSpan, setHandColor } from './view.js';

test('lays out 88 keys with black keys between the right white keys', () => {
  assert.equal(KEYS.size, 88);
  assert.equal([...KEYS.values()].filter((key) => !key.black).length, 52);
  assert.equal(KEYS.get(21).x, 0);
  assert.equal(KEYS.get(108).x, 51);
  const [c, cSharp, d] = [60, 61, 62].map((note) => KEYS.get(note));
  assert.ok(c.x < cSharp.x && cSharp.x < d.x && d.x === c.x + 1);
});

test('a note reaches its key exactly when it starts', () => {
  const note = { note: 60, time: 5, duration: 1 };
  assert.equal(noteSpan(note, 2, 300).bottom, 0);
  assert.equal(noteSpan(note, 5, 300).bottom, 300);
  assert.deepEqual([4.99, 5, 5.99, 6].map((now) => isSounding(note, now)), [false, true, true, false]);
});

test('shows whole octaves around the song, at least three, within the 88 keys', () => {
  assert.deepEqual(keyRange([60, 67]), [48, 83]);
  assert.deepEqual(keyRange([36, 72]), [36, 83]);
  assert.deepEqual(keyRange([21, 108]), [21, 108]);
  assert.deepEqual(keyRange([100, 108]), [60, 108]);
  for (const note of KEYS.keys()) {
    const [low, high] = keyRange([note]);
    assert.ok(low <= note && note <= high && !KEYS.get(low).black && !KEYS.get(high).black);
  }
});

test('a glow fades in and out gradually, at the same pace at any frame rate', () => {
  const rising = fadeGlow(0, true, 0.016);
  assert.ok(rising > 0 && rising < 0.5);
  const falling = fadeGlow(1, false, 0.016);
  assert.ok(falling > 0.5 && falling < 1);
  assert.ok(Math.abs(fadeGlow(fadeGlow(1, false, 0.01), false, 0.01) - fadeGlow(1, false, 0.02)) < 1e-9);
  assert.ok(fadeGlow(1, false, 1) < 0.01);
});

test('a hand takes the chosen colour, with text that can be read on it', () => {
  setHandColor('left', '#ffee00');
  assert.equal(HANDS.left, '255, 238, 0');
  const onBright = inkOn('left');
  setHandColor('left', '#200060');
  assert.notEqual(inkOn('left'), onBright);
});
