import * as Tone from 'tone';
import { noteName } from './midi.js';

// Salamander Grand Piano, recorded every third key. Tone.Sampler shifts the pitch for the keys between.
// shortcut: loaded from the Tone.js site, copy the files into public/ if the app must work offline
const SAMPLES = 'https://tonejs.github.io/audio/salamander/';

let loading = null;

// The recordings start with about 10 ms of silence, which would delay every note.
function trimStart(buffer) {
  const samples = buffer.getChannelData(0);
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  const start = samples.findIndex((sample) => Math.abs(sample) > peak * 0.01);
  return buffer.slice(start / buffer.sampleRate);
}

async function load() {
  const urls = {};
  const loadKey = async (note) => {
    const file = `${noteName(note).replace('#', 's')}.mp3`;
    urls[note] = trimStart(await Tone.ToneAudioBuffer.fromUrl(SAMPLES + file));
  };
  const notes = [];
  for (let note = 21; note <= 108; note += 3) notes.push(note);
  await Promise.all(notes.map(loadKey));
  return urls;
}

// The recordings for Tone.Sampler's `urls`. Downloaded once; after a failure, the next call tries again.
export function loadPianoSamples() {
  loading ??= load().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}
