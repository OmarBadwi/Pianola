import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDamper } from './damper.js';

function setup() {
  const stopped = [];
  return [createDamper((note) => stopped.push(note)), stopped];
}

test('without the pedal, a note stops when its key is released', () => {
  const [damper, stopped] = setup();
  damper.press(60);
  damper.press(64);
  damper.release(60);
  assert.deepEqual(stopped, [60]);
});

test('the pedal keeps released notes ringing, and lifting it spares held keys', () => {
  const [damper, stopped] = setup();
  damper.setPedal(true);
  damper.press(60);
  damper.press(64);
  damper.release(60);
  assert.deepEqual(stopped, []);
  damper.setPedal(false);
  assert.deepEqual(stopped, [60]);
  damper.release(64);
  assert.deepEqual(stopped, [60, 64]);
});

test('striking a ringing note again stops the old sound, and stopAll leaves nothing ringing', () => {
  const [damper, stopped] = setup();
  damper.setPedal(true);
  damper.press(60);
  damper.release(60);
  damper.press(60);
  assert.deepEqual(stopped, [60]);
  damper.stopAll();
  damper.release(60);
  damper.setPedal(false);
  assert.deepEqual(stopped, [60, 60]);
});
