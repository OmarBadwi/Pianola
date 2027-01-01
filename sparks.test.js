import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSparks, moveSparks } from './sparks.js';

test('smoke is limited, and is gone soon after the last note', () => {
  const note = { x: 10, width: 1, hand: 'left', seed: 1 };
  for (let i = 0; i < 100; i++) addSparks(note, 10, 20);
  assert.equal(moveSparks(0.01), 900);
  for (let time = 0; time < 2.2; time += 0.016) moveSparks(0.016);
  assert.equal(moveSparks(0.016), 0);
});
