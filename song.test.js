import { test } from 'node:test';
import assert from 'node:assert/strict';
import midiPkg from '@tonejs/midi';
import { barAt, barStarts, countIn, isExpected, listNotes, moveEdge, moveSection, pickNotes } from './song.js';

test('merges tracks in time order, follows tempo changes, skips drums and notes off the keyboard, lengthens empty notes', () => {
  const song = new midiPkg.Midi();
  const beat = song.header.ppq;
  song.header.tempos = [{ ticks: 0, bpm: 120 }, { ticks: beat * 2, bpm: 60 }];
  song.header.update();
  const right = song.addTrack();
  right.addNote({ midi: 64, ticks: beat * 2, durationTicks: beat });
  right.addNote({ midi: 67, ticks: 0, durationTicks: beat });
  song.addTrack().addNote({ midi: 48, ticks: 0, durationTicks: beat * 2 });
  right.addNote({ midi: 109, ticks: 0, durationTicks: beat });
  right.addNote({ midi: 20, ticks: 0, durationTicks: beat });
  right.addNote({ midi: 72, ticks: beat * 3, durationTicks: 0 });
  const drums = song.addTrack();
  drums.channel = 9;
  drums.addNote({ midi: 36, ticks: 0, durationTicks: beat });

  // Through real file bytes, as the app gets them.
  assert.deepEqual(listNotes(new midiPkg.Midi(song.toArray())), [
    { note: 48, time: 0, duration: 1, hand: 'left' },
    { note: 67, time: 0, duration: 0.5, hand: 'right' },
    { note: 64, time: 1, duration: 1, hand: 'right' },
    { note: 72, time: 2, duration: 0.05, hand: 'right' },
  ]);
});

// Each argument is [track name, ...notes]. Returns the hand of each note, by pitch.
function hands(...tracks) {
  const song = new midiPkg.Midi();
  for (const [name, ...notes] of tracks) {
    const track = song.addTrack();
    track.name = name;
    for (const midi of notes) track.addNote({ midi, time: 0, duration: 1 });
  }
  return Object.fromEntries(listNotes(song).map(({ note, hand }) => [note, hand]));
}

test('tells the hands apart by track name, then by pitch', () => {
  assert.deepEqual(hands(['Left Hand', 72], ['RH', 50]), { 72: 'left', 50: 'right' });
  assert.deepEqual(hands(['', 64, 67], ['', 72, 76]), { 64: 'left', 67: 'left', 72: 'right', 76: 'right' });
  // One track for both hands splits between the low and high groups, not at middle C.
  assert.deepEqual(hands(['Piano', 41, 58, 62, 67, 79, 82]), { 41: 'left', 58: 'left', 62: 'left', 67: 'right', 79: 'right', 82: 'right' });
  assert.deepEqual(hands(['Melody', 64, 67, 72]), { 64: 'right', 67: 'right', 72: 'right' });
  assert.deepEqual(hands(['', 40], ['', 65], ['', 80]), { 40: 'left', 65: 'right', 80: 'right' });
});

test('keeps a melody note that dips below the split in the right hand, but not one in a left-hand chord', () => {
  const song = new midiPkg.Midi();
  const track = song.addTrack();
  const notes = [[57, 0], [62, 0], [65, 0.2], [57, 0.4], [67, 0.4], [53, 3], [57, 3], [65, 3], [81, 3]];
  for (const midi of [62, 63, 64, 69, 70, 72, 74, 76]) notes.push([midi, 5]); // these put the split at 67
  for (const [midi, time] of notes) track.addNote({ midi, time, duration: 0.2 });
  const found = listNotes(song).filter(({ note }) => note === 65).map(({ hand }) => hand);
  assert.deepEqual(found, ['right', 'left']);
});

test('expects a key from just before its note until the note ends', () => {
  const notes = [{ note: 60, time: 2, duration: 1 }];
  assert.deepEqual([1.6, 1.8, 2, 2.9, 3.1].map((now) => isExpected(notes, 60, now)), [false, true, true, true, false]);
  assert.equal(isExpected(notes, 61, 2), false);
  assert.equal(isExpected([{ note: 60, time: 2, duration: 0.05 }], 60, 2.2), true); // late on a short note
});

test('finds where bars start, through time signature and tempo changes', () => {
  const song = new midiPkg.Midi();
  const beat = song.header.ppq;
  song.header.tempos = [{ ticks: 0, bpm: 60 }, { ticks: beat * 7, bpm: 120 }];
  song.header.timeSignatures = [{ ticks: 0, timeSignature: [4, 4] }, { ticks: beat * 4, timeSignature: [3, 4] }];
  song.header.update();
  song.addTrack().addNote({ midi: 60, ticks: beat * 9, durationTicks: beat });
  assert.deepEqual(barStarts(song), [0, 4, 7, 8.5]);
  assert.deepEqual(barStarts(new midiPkg.Midi()), [0, 2]);
});

test('picks the notes of one section and hand', () => {
  const notes = [[0, 'left'], [1.98, 'right'], [2, 'left'], [3.9, 'right'], [4, 'right']].map(([time, hand]) => ({ time, hand }));
  const times = (options) => pickNotes(notes, { start: 2, end: 4, ...options }).map(({ time }) => time);
  assert.deepEqual(times({ hand: 'both' }), [1.98, 2, 3.9]);
  assert.deepEqual(times({ hand: 'left' }), [2]);
});

test('leaves out tracks that double another one, but keeps both hands', () => {
  const song = new midiPkg.Midi();
  const add = (notes, delay = 0) => {
    const track = song.addTrack();
    for (const [midi, time] of notes) track.addNote({ midi, time: time + delay, duration: 0.4 });
  };
  const melody = [[72, 0.5], [74, 1.5], [76, 2.5]];
  add(melody, 0.1); // an echo, listed before the track it repeats
  add([[48, 0.5], ...melody]);
  add([[48, 0.5], ...melody]); // an exact copy
  add([[36, 0.5], [43, 1.5]]);
  const found = listNotes(song).map(({ note, time }) => [note, Math.round(time * 10) / 10]);
  assert.deepEqual(found, [[36, 0.5], [48, 0.5], [72, 0.5], [43, 1.5], [74, 1.5], [76, 2.5]]);
});

test('counts in on the beats before the music', () => {
  const { header } = new midiPkg.Midi();
  header.timeSignatures = [{ ticks: 0, timeSignature: [4, 4] }, { ticks: header.ppq * 8, timeSignature: [3, 4] }];
  const bars = [0, 2, 4, 5.5, 7]; // at 120 beats a minute
  // Each click's time, with a ! on the first beat of a bar.
  const clicks = (time, count) =>
    countIn(header, bars, time, count).map((click) => click.time.toFixed(1) + (click.strong ? '!' : '')).join(' ');
  assert.equal(clicks(2, 1), '0.0! 0.5 1.0 1.5');
  assert.equal(clicks(2.02, 1), '0.0! 0.5 1.0 1.5'); // played slightly late
  assert.equal(clicks(1.98, 1), '0.0! 0.5 1.0 1.5'); // and slightly early
  assert.equal(clicks(2.75, 1), '0.0! 0.5 1.0 1.5 2.0! 2.5'); // partway through a bar
  assert.equal(clicks(4, 2), '1.0! 1.5 2.0 2.5! 3.0 3.5'); // in 3/4 from here
  assert.equal(clicks(0, 1), '-2.0! -1.5 -1.0 -0.5');
  assert.equal(clicks(2, 0), '');
});

test('counts bars from the music, not from the silence before it', () => {
  const song = new midiPkg.Midi(); // at 120 beats a minute, so a bar is 2 seconds
  song.addTrack().addNote({ midi: 60, time: 9, duration: 1 });
  const from = (...notes) => barStarts(song, notes.map(([time, hand]) => ({ time, hand }))).slice(0, 3);
  assert.deepEqual(from([3.3, 'left']).map((time) => Math.round(time * 10) / 10), [3.3, 5.3, 7.3]);
  assert.deepEqual(from([4.02, 'right'], [4.5, 'left']), [4, 6, 8]); // on the file's own bar line
  assert.deepEqual(from([3.25, 'right'], [4, 'left']), [3.25, 4, 6]); // leads in to the first bar
  assert.deepEqual(from([3.25, 'right'], [7, 'left']), [3.25, 5.25, 7.25]);
});

test('keeps a section in place when the bar lines move', () => {
  const moved = moveSection({ name: 'Verse', from: 2, to: 3 }, [0, 2, 4, 6, 8], [1.5, 3.5, 5.5, 7.5]);
  assert.deepEqual(moved, { name: 'Verse', from: 1, to: 2 });
});

test('finds the bar at a time, and crops to whole bars', () => {
  const bars = [0, 2, 4, 6]; // three bars
  assert.deepEqual([-2, 0, 1.9, 2, 5.9, 9].map((time) => barAt(bars, time)), [1, 1, 1, 2, 3, 3]);
  const crop = { from: 1, to: 2 };
  assert.deepEqual(moveEdge(crop, 'from', 1.8, bars), { from: 2, to: 2 });
  assert.deepEqual(moveEdge(crop, 'from', 6, bars), { from: 2, to: 2 }); // not past the other edge
  assert.deepEqual(moveEdge(crop, 'to', 5.5, bars), { from: 1, to: 3 });
  assert.deepEqual(moveEdge(crop, 'to', -1, bars), { from: 1, to: 1 });
});
