import * as Tone from 'tone';
import { createDamper } from './damper.js';
import { loadPianoSamples } from './piano-samples.js';

const switchEl = document.querySelector('#sound');
const volumeEl = document.querySelector('#volume');
const statusEl = document.querySelector('#sound-status');

const output = new Tone.Volume().toDestination();
let piano = null;
let failed = false;

const damper = createDamper((note) => piano.triggerRelease(toPitch(note), Tone.immediate()));
const toPitch = (note) => Tone.Frequency(note, 'midi').toFrequency();

const isRunning = () => Tone.getContext().state === 'running';

function showStatus() {
  let message = '';
  if (switchEl.checked) {
    if (failed) message = 'Could not load the piano sound. Check your internet connection, then switch it off and on.';
    else if (!piano) message = 'Loading piano sound…';
    else if (!isRunning()) message = 'Click anywhere on the page to start the sound.';
  }
  statusEl.textContent = message;
}

async function applySwitch() {
  if (!switchEl.checked) {
    damper.stopAll();
    return showStatus();
  }
  failed = false;
  showStatus();
  try {
    const urls = await loadPianoSamples();
    piano ??= new Tone.Sampler({ urls, release: 0.3 }).connect(output);
  } catch {
    failed = true;
  }
  showStatus();
}

const applyVolume = () => (output.volume.value = Tone.gainToDb(volumeEl.value / 50)); // 50 is as recorded

export function playKey(note, velocity) {
  if (!switchEl.checked || !piano || !isRunning()) return;
  damper.press(note);
  // immediate() skips the delay Tone adds to scheduled sound.
  piano.triggerAttack(toPitch(note), Tone.immediate(), velocity / 127);
}

export const stopKey = damper.release;
export const setPedal = damper.setPedal;

// For when the piano is unplugged, since it never sends its releases.
export function stopAllKeys() {
  damper.setPedal(false);
  damper.stopAll();
}

switchEl.checked = localStorage.getItem('laptopSound') === 'on';
volumeEl.value = localStorage.getItem('laptopVolume') ?? 50;
applyVolume();
applySwitch();

// Browsers keep sound off until the page is clicked, and piano keys do not count as a click.
const startAudio = () => {
  if (switchEl.checked && !isRunning()) Tone.start();
};
document.addEventListener('click', startAudio);
document.addEventListener('keydown', startAudio);
Tone.getContext().on('statechange', showStatus);

switchEl.addEventListener('change', () => {
  localStorage.setItem('laptopSound', switchEl.checked ? 'on' : 'off');
  startAudio();
  applySwitch();
});
volumeEl.addEventListener('input', () => {
  localStorage.setItem('laptopVolume', volumeEl.value);
  applyVolume();
});
