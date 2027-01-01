import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteName, readKey, readPedal } from './midi.js';

test('names the lowest, middle and highest piano keys', () => {
  assert.deepEqual([21, 60, 61, 108].map(noteName), ['A0', 'C4', 'C#4', 'C8']);
});

test('reads presses and releases on any channel, ignores the rest', () => {
  assert.deepEqual(readKey([0x93, 60, 80]), { note: 60, on: true, velocity: 80 });
  assert.deepEqual(readKey([0x90, 60, 0]), { note: 60, on: false, velocity: 0 });
  assert.deepEqual(readKey([0x80, 60, 64]), { note: 60, on: false, velocity: 64 });
  assert.equal(readKey([0xb0, 64, 127]), null); // sustain pedal
  assert.equal(readKey([0xfe]), null); // active sensing
});

test('reads the sustain pedal and ignores other controls', () => {
  assert.equal(readPedal([0xb2, 64, 127]), true);
  assert.equal(readPedal([0xb0, 64, 0]), false);
  assert.equal(readPedal([0xb0, 1, 127]), null);
  assert.equal(readPedal([0x90, 64, 127]), null);
});
