import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWait } from './wait.js';

const at = (time, ...notes) => notes.map((note) => ({ note, time, duration: 0.5 }));

test('stops at a note until the right key is pressed', () => {
  const wait = createWait([...at(0, 60), ...at(1, 62)], -2);
  wait.advance(1);
  assert.deepEqual([wait.time, wait.waitingFor], [-1, []]);
  wait.advance(5);
  assert.deepEqual([wait.time, wait.waitingFor], [0, [60]]);
  wait.press(61);
  wait.advance(5);
  assert.equal(wait.time, 0);
  wait.press(60);
  wait.advance(0.5);
  assert.deepEqual([wait.time, wait.waitingFor], [0.5, []]);
  wait.advance(5);
  assert.deepEqual([wait.time, wait.waitingFor], [1, [62]]);
  wait.press(62);
  wait.advance(5);
  assert.equal(wait.time, 6); // nothing left to wait for
});

test('a chord needs all its keys held together, even if the file spreads them slightly', () => {
  const wait = createWait([...at(0, 60), ...at(0.02, 64), ...at(0.03, 67)], 0);
  wait.press(60);
  wait.release(60);
  wait.press(64);
  wait.press(67);
  wait.advance(1);
  assert.deepEqual([wait.time, wait.waitingFor], [0, [60]]);
  wait.press(60);
  wait.advance(1);
  assert.equal(wait.time, 1);
});

test('a repeated note needs a new press', () => {
  const wait = createWait([...at(0, 60), ...at(0.2, 60)], 0);
  wait.press(60);
  wait.advance(1);
  assert.deepEqual([wait.time, wait.waitingFor], [0.2, [60]]);
  wait.release(60);
  wait.press(60);
  wait.advance(1);
  assert.equal(wait.time, 1.2);
});

test('a slightly early tap counts, a much earlier one does not', () => {
  const tap = (wait) => (wait.press(60), wait.release(60), wait.advance(3));
  const early = createWait(at(1, 60), 0.8);
  tap(early);
  assert.equal(early.time, 3.8);
  const tooEarly = createWait(at(1, 60), 0);
  tap(tooEarly);
  assert.equal(tooEarly.time, 1);
});
