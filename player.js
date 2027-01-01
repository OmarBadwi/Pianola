import * as Tone from 'tone';
import { loadPianoSamples } from './piano-samples.js';
import { createWait } from './wait.js';

const transport = Tone.getTransport();
// Takes the edge off the recordings, for the soft piano.
const softener = new Tone.Filter(900, 'lowpass').toDestination();
// A long fade uses up voices, which drops notes in dense songs, so the releases are short.
// The volumes make them about equally loud, with room for big chords.
const SOUNDS = {
  grand: (urls) => new Tone.Sampler({ urls, release: 0.3, volume: -4 }).toDestination(),
  soft: (urls) => new Tone.Sampler({ urls, attack: 0.01, release: 0.5, volume: -5 }).connect(softener),
  electric: () =>
    new Tone.PolySynth({
      voice: Tone.FMSynth,
      maxPolyphony: 128,
      volume: -13,
      options: {
        harmonicity: 2,
        modulationIndex: 4,
        envelope: { attack: 0.003, decay: 1.5, sustain: 0.1, release: 0.3 },
        modulation: { type: 'sine' },
        modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0.05, release: 0.3 },
      },
    }).toDestination(),
  synth: () =>
    new Tone.PolySynth({
      voice: Tone.Synth,
      maxPolyphony: 128,
      volume: -16,
      options: { envelope: { release: 0.3 } },
    }).toDestination(),
};
// The beep of a metronome, higher on the first beat of a bar.
const metronome = new Tone.Synth({
  volume: -6,
  oscillator: { type: 'sine' },
  envelope: { attack: 0.003, decay: 0.1, sustain: 0, release: 0.02 },
}).toDestination();
const tick = (strong, at) => metronome.triggerAttackRelease(strong ? 'A6' : 'A5', 0.1, at);

let makeInstrument = SOUNDS.synth;
let instrument = makeInstrument();

// Stops all song sound by swapping in a fresh instrument, since a Sampler cannot cut short notes
// whose end is already scheduled.
function silence() {
  const old = instrument;
  instrument = makeInstrument();
  old.volume.rampTo(-100, 0.05);
  setTimeout(() => old.dispose(), 300);
}

// name is a key of SOUNDS. Throws if the piano recordings cannot be loaded, and keeps the old sound.
export async function setSound(name) {
  const urls = name === 'grand' || name === 'soft' ? await loadPianoSamples() : undefined;
  makeInstrument = () => SOUNDS[name](urls);
  silence();
}

let audible = true;

// Off keeps the song moving in silence, so only your own playing is heard.
export function setAudible(on) {
  audible = on;
  if (!on) silence();
}

// What is being practised: these notes, from start to end, in seconds of the song. clicks is the
// count-in, from countIn in song.js, and start is at the first of them.
let part = { notes: [], clicks: [], start: 0, end: 0 };
let speed = 1;
let repeat = false;
// Set in wait mode. It then keeps the song position instead of the transport, which plans sound
// ahead and so cannot stop exactly on a note. Only the count-in sounds: you are playing the song.
let wait = null;
let waitPlaying = false;
let notify = () => {};

// Song time to transport time.
const toTransport = (time) => (time - part.start) / speed;

// The transport makes a move slightly in the future, or not at all until the browser allows sound.
// Until then songTime answers with this.
let moved = { time: 0, at: 0 };

function moveTransport(time) {
  transport.seconds = toTransport(time);
  moved = { time, at: Tone.now() };
}

function setWaitPlaying(playing) {
  waitPlaying = playing;
  notify(playing);
}

function schedule() {
  transport.cancel();
  for (const { note, time, duration } of part.notes) {
    const pitch = Tone.Frequency(note, 'midi').toFrequency();
    transport.schedule(
      (at) => audible && instrument.triggerAttackRelease(pitch, duration / speed, at),
      toTransport(time),
    );
  }
  for (const { time, strong } of part.clicks) transport.schedule((at) => tick(strong, at), toTransport(time));
  transport.setLoopPoints(0, toTransport(part.end));
  // Events are rounded down to a tick and the loop is not, so this can come just before the song repeats.
  transport.schedule((at) => repeat || transport.stop(at), toTransport(part.end));
}

export function setPart(notes, clicks, start, end) {
  transport.stop();
  silence();
  // A moment early, so nothing is at the transport's 0: it plays what is there again when it stops.
  part = { notes, clicks, start: start - 0.05, end };
  schedule();
  if (!wait) moveTransport(part.start);
  if (wait) restartWait();
}

// Keeps the song position.
export function setSpeed(value) {
  const time = songTime();
  speed = value;
  silence();
  schedule();
  if (!wait) moveTransport(time);
}

// Moves to a time in the part, and keeps playing if it was.
export function seek(time) {
  // Just short of the end, so the song still ends there instead of running past it.
  const target = Math.min(Math.max(time, part.start), part.end - 0.05);
  if (wait) {
    wait = createWait(part.notes, target);
    return;
  }
  if (transport.state === 'started') silence();
  moveTransport(target);
}

export function setRepeat(on) {
  repeat = on;
  transport.loop = on;
}

const waitFromStart = () => createWait(part.notes, part.start);

function restartWait() {
  wait = waitFromStart();
  setWaitPlaying(false);
}

// Keeps the song position, and pauses.
export function setWaitMode(on) {
  const time = songTime();
  if (on) {
    transport.pause();
    silence();
    wait = createWait(part.notes, time);
  } else {
    wait = null;
    moveTransport(time);
  }
  setWaitPlaying(false);
}

// Right now: onPlayingChange hears of a pause or start slightly late.
export const isPlaying = () => (wait ? waitPlaying : transport.state === 'started');

export async function togglePlay() {
  if (wait) {
    Tone.start(); // for the count-in
    return setWaitPlaying(!waitPlaying);
  }
  if (transport.state === 'started') {
    transport.pause();
    silence();
    return;
  }
  await Tone.start();
  transport.start();
}

export function onPlayingChange(callback) {
  notify = callback;
  transport.on('start', () => callback(true));
  for (const event of ['pause', 'stop']) transport.on(event, () => wait || callback(false));
}

// Moves the song on in wait mode, and returns the keys it is stopped for.
export function advance(seconds) {
  if (!wait || !waitPlaying) return [];
  const before = wait.time;
  wait.advance(seconds * speed);
  const click = part.clicks.find(({ time }) => time >= before && time < wait.time);
  if (click) tick(click.strong);
  if (wait.time >= part.end) {
    if (repeat) wait = waitFromStart();
    else restartWait();
  }
  return wait.waitingFor;
}

export function pressKey(note) {
  if (waitPlaying) wait.press(note);
}

export function releaseKey(note) {
  wait?.release(note);
}

// Song position in seconds, before the first note during the count-in. Uses the time being heard
// now: transport.seconds runs ahead of the sound by Tone's scheduling buffer.
export function songTime() {
  if (wait) return wait.time;
  const at = Tone.immediate();
  if (at < moved.at) return moved.time;
  return transport.getSecondsAtTime(at) * speed + part.start;
}
