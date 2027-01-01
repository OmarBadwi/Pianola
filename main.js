// Pianola. Copyright (C) 2027 OmarBadwi. SPDX-License-Identifier: GPL-3.0-or-later
import { Midi } from '@tonejs/midi';
import { coverHue, findCover, shrinkPhoto } from './covers.js';
import { playKey, setPedal, stopAllKeys, stopKey } from './laptop-sound.js';
import { addSong, getSong, listSongs, removeSong, updateSong } from './library.js';
import { noteName, readKey, readPedal } from './midi.js';
import {
  advance,
  isPlaying,
  onPlayingChange,
  pressKey,
  releaseKey,
  seek,
  setAudible,
  setPart,
  setRepeat,
  setSound,
  setSpeed,
  setWaitMode,
  songTime,
  togglePlay,
} from './player.js';
import { barAt, barStarts, countIn, isExpected, listNotes, moveEdge, moveSection, pickNotes } from './song.js';
import { drawTimeline } from './timeline.js';
import { draw, keyRange, setHandColor } from './view.js';

const statusEl = document.querySelector('#status');
const notesEl = document.querySelector('#notes');
const held = new Map(); // key held down -> 'right', 'wrong', or 'free' when no song is playing
let playing = false;
let saved = null; // the open song, as in library.js
let header = null; // its tempos and time signatures
let notes = []; // all its notes
let bars = []; // when its bars start
let section = null; // the one chosen from saved.sections, null for the whole song
let song = []; // the notes being practised
let range = keyRange([]);

const names = (notes) => notes.sort((a, b) => a - b).map(noteName).join(' ');

function onMessage({ data }) {
  const pedal = readPedal(data);
  if (pedal !== null) setPedal(pedal);
  const key = readKey(data);
  if (!key) return;
  if (!key.on) {
    stopKey(key.note);
    held.delete(key.note);
    releaseKey(key.note);
    return; // leave the name up so a quick tap is still readable
  }
  playKey(key.note, key.velocity);
  // Judged once, when pressed, so holding a right key too long does not turn it wrong.
  const right = isExpected(song, key.note, songTime());
  held.set(key.note, !playing ? 'free' : right ? 'right' : 'wrong');
  pressKey(key.note);
  if (saved) range = keyRange([...range, key.note]); // make room to show a key beyond the song's
  notesEl.textContent = names([...held.keys()]);
}

function listen(access) {
  const inputs = [...access.inputs.values()].filter((input) => input.state === 'connected');
  for (const input of inputs) input.onmidimessage = onMessage;
  // An unplugged piano never sends its releases.
  for (const note of held.keys()) releaseKey(note);
  held.clear();
  stopAllKeys();
  statusEl.textContent = inputs.length
    ? `Connected: ${inputs.map((input) => input.name).join(', ')}. Press a key.`
    : 'No piano found. Connect it by USB and turn it on.';
}

const $ = (selector) => document.querySelector(selector);
const libraryEl = $('#library');
const addEl = $('#add'); // the last tile in the library
const libraryStatusEl = $('#library-status');
const sectionsEl = $('#sections');
const sectionStatusEl = $('#section-status');
const sectionForm = $('#section-form');
const newSectionEl = $('#new-section');
const listEl = $('#list');
const canvas = $('#falling');
const timelineEl = $('#timeline');
const trackEl = $('#track');
const cropEl = $('#crop');
const playheadEl = $('#playhead');
const barEl = $('#bar');
const playEl = $('#play');
const restartEl = $('#restart');
const waitEl = $('#wait');
const waitingEl = $('#waiting');
const namesEl = $('#names');
const keyNamesEl = $('#key-names');
const speedEl = $('#speed');
const repeatEl = $('#repeat');
const handsEl = $('#hands');
const countInEl = $('#count-in');
const audibleEl = $('#song-audible');
const songSoundEl = $('#song-sound');
const songSoundStatusEl = $('#song-sound-status');

playEl.addEventListener('click', togglePlay);
// Plays from the start of the chosen section, or of the song, with the count-in.
restartEl.addEventListener('click', () => {
  seek(-Infinity);
  if (!isPlaying()) togglePlay();
});
// Space plays or pauses, and Enter goes to the beginning. A control reached with Tab, or in a form,
// keeps these keys for itself. One that was only clicked does not. (:focus-visible cannot tell: it
// starts to match a clicked control at the first key press.)
let tabbed = false;
document.addEventListener('pointerdown', () => (tabbed = false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') tabbed = true;
  if (event.key !== ' ' && event.key !== 'Enter') return;
  if (document.body.dataset.page !== 'player' || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest('form') || (tabbed && event.target.matches('a, button, input, select, summary'))) return;
  event.preventDefault();
  if (event.repeat || playEl.disabled) return;
  if (event.key === ' ') togglePlay();
  else seek(-Infinity);
});
waitEl.addEventListener('change', () => setWaitMode(waitEl.checked));
repeatEl.addEventListener('change', () => setRepeat(repeatEl.checked));
handsEl.addEventListener('change', practise);
countInEl.value = localStorage.getItem('countIn') ?? '1';
countInEl.addEventListener('change', () => {
  localStorage.setItem('countIn', countInEl.value);
  practise();
});
const showSpeed = () => ($('#speed-value').textContent = `${speedEl.value}%`);
speedEl.addEventListener('input', showSpeed);
speedEl.addEventListener('change', () => setSpeed(speedEl.value / 100));
onPlayingChange((now) => {
  playing = now;
  playEl.querySelector('span').textContent = playing ? 'Pause' : 'Play';
  playEl.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
});

async function applySongSound() {
  const sound = songSoundEl.value;
  playEl.disabled = restartEl.disabled = true; // so the song does not start with the previous sound
  songSoundStatusEl.textContent = 'Loading the sound…';
  let message = '';
  try {
    await setSound(sound);
  } catch {
    message = 'Could not load the piano. Check your internet connection, then choose it again.';
    if (songSoundEl.value === sound) songSoundEl.value = 'synth';
    await setSound(songSoundEl.value);
  }
  songSoundStatusEl.textContent = message;
  playEl.disabled = restartEl.disabled = false;
}
songSoundEl.value = localStorage.getItem('songSound') ?? 'grand';
songSoundEl.addEventListener('change', () => {
  localStorage.setItem('songSound', songSoundEl.value);
  applySongSound();
});
applySongSound();

audibleEl.checked = localStorage.getItem('songAudible') !== 'off';
setAudible(audibleEl.checked);
audibleEl.addEventListener('change', () => {
  localStorage.setItem('songAudible', audibleEl.checked ? 'on' : 'off');
  setAudible(audibleEl.checked);
});

// The browser may restore these on reload.
setWaitMode(waitEl.checked);
setRepeat(repeatEl.checked);
setSpeed(speedEl.value / 100);
showSpeed();

keyNamesEl.checked = localStorage.getItem('keyNames') === 'on';
keyNamesEl.addEventListener('change', () =>
  localStorage.setItem('keyNames', keyNamesEl.checked ? 'on' : 'off'),
);
namesEl.checked = localStorage.getItem('noteNames') !== 'off';
namesEl.addEventListener('change', () =>
  localStorage.setItem('noteNames', namesEl.checked ? 'on' : 'off'),
);

const sidebarToggleEl = $('#sidebar-toggle');
function showSidebar(open) {
  document.body.dataset.sidebar = open ? 'open' : 'closed';
  sidebarToggleEl.ariaExpanded = open;
}
showSidebar(localStorage.getItem('sidebar') !== 'closed');
sidebarToggleEl.addEventListener('click', () => {
  const open = document.body.dataset.sidebar === 'closed';
  localStorage.setItem('sidebar', open ? 'open' : 'closed');
  showSidebar(open);
});

const lookEl = $('#look');
const colorEls = [...lookEl.querySelectorAll('[type=color]')]; // named after their hands
function showLook() {
  for (const { name, value } of colorEls) {
    setHandColor(name, value);
    document.documentElement.style.setProperty(`--${name}`, value);
  }
  drawTimeline(trackEl.querySelector('canvas'), notes, bars);
}
for (const input of colorEls) {
  input.value = localStorage.getItem(`color-${input.name}`) ?? input.defaultValue;
  input.addEventListener('input', () => {
    localStorage.setItem(`color-${input.name}`, input.value);
    showLook();
  });
}
$('#reset-colors').addEventListener('click', () => {
  for (const input of colorEls) {
    input.value = input.defaultValue;
    localStorage.removeItem(`color-${input.name}`);
  }
  showLook();
});
const filledEl = lookEl.querySelector('[value=filled]');
lookEl.querySelector(`[value=${localStorage.getItem('noteStyle') === 'filled' ? 'filled' : 'neon'}]`).checked = true;
lookEl.addEventListener('change', () => localStorage.setItem('noteStyle', filledEl.checked ? 'filled' : 'neon'));
showLook();

// A few notes that repeat for ever on the appearance page. Three rounds, so there are always more above.
const previewEl = $('#preview');
const ROUND = 4; // seconds
const PREVIEW = [0, 1, 2].flatMap((round) =>
  [
    [48, 0, 1.8, 'left'], [67, 0, 0.4, 'right'], [72, 0.5, 0.4, 'right'], [70, 1, 0.9, 'right'],
    [54, 2, 1.8, 'left'], [69, 2, 0.4, 'right'], [76, 2.5, 0.4, 'right'], [73, 3, 0.9, 'right'],
  ].map(([note, time, duration, hand]) => ({ note, time: time + round * ROUND, duration, hand })),
);
const PREVIEW_RANGE = keyRange(PREVIEW.map(({ note }) => note));
const previewTime = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? ROUND - 1 : ROUND + ((performance.now() / 1000) % ROUND);

let lastFrame = 0;
function frame(now) {
  // Capped, so the song does not jump ahead after this tab was in the background.
  const waitingFor = advance(Math.min((now - lastFrame) / 1000, 0.1));
  lastFrame = now;
  const message = waitingFor.length ? `Play ${names(waitingFor)}` : '';
  if (waitingEl.textContent !== message) waitingEl.textContent = message;
  const look = { waitingFor, held, showNames: namesEl.checked, showKeyNames: keyNamesEl.checked, filled: filledEl.checked };
  if (document.body.dataset.page === 'appearance') {
    const now = previewTime();
    // Shows a key played without a song too, when you are not playing one yourself.
    const shown = !held.size && now % ROUND > 1 && now % ROUND < 3.3 ? new Map([[60, 'free']]) : held;
    draw(previewEl, { ...look, held: shown, notes: PREVIEW, now, range: PREVIEW_RANGE });
  } else if (saved) {
    draw(canvas, { ...look, notes: song, now: songTime(), range });
    showPosition();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const percent = (time) => {
  const start = bars[0];
  return `${Math.min(Math.max((time - start) / (bars.at(-1) - start), 0), 1) * 100}%`;
};

function showPosition() {
  const time = songTime();
  playheadEl.style.left = percent(time);
  const bar = barAt(bars, time);
  const text = `Bar ${bar} of ${bars.length - 1}`;
  if (barEl.textContent === text) return;
  barEl.textContent = text;
  timelineEl.ariaValueNow = bar;
  timelineEl.ariaValueMax = bars.length - 1;
  timelineEl.ariaValueText = text;
}

// The bars lit on the timeline: the ones being cropped while making a section, else the chosen section.
function showCrop() {
  const cropping = !sectionForm.hidden;
  const { from, to } = cropping ? readCrop() : (section ?? { from: 1, to: bars.length - 1 });
  timelineEl.classList.toggle('cropping', cropping);
  if (!(from >= 1 && from <= to && to < bars.length)) return; // half-typed numbers
  cropEl.style.left = percent(bars[from - 1]);
  cropEl.style.right = `calc(100% - ${percent(bars[to])})`;
}

// Goes to a time anywhere in the song, leaving the chosen section if it is outside it.
function goTo(time) {
  if (section && (time < bars[section.from - 1] || time >= bars[section.to])) chooseSection(null);
  seek(time);
}

new ResizeObserver(() => drawTimeline(trackEl.querySelector('canvas'), notes, bars)).observe(trackEl);

timelineEl.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  const { edge } = event.target.dataset;
  const { left, width } = trackEl.getBoundingClientRect();
  const start = bars[0];
  const timeAt = (x) => start + Math.min(Math.max((x - left) / width, 0), 1) * (bars.at(-1) - start);
  // Handles sit beside their bar line, so keep that distance while dragging.
  const crop = cropEl.getBoundingClientRect();
  const offset = edge ? (edge === 'from' ? crop.left : crop.right) - event.clientX : 0;
  const resume = isPlaying();
  if (resume) togglePlay(); // paused while dragging, so the sound does not stutter

  const move = ({ clientX }) => {
    const time = timeAt(clientX + offset);
    if (!edge) return seek(time);
    const moved = moveEdge(readCrop(), edge, time, bars);
    writeCrop(moved);
    seek(edge === 'from' ? bars[moved.from - 1] : bars[moved.to]); // shows the notes at that edge
  };
  const stop = new AbortController();
  const end = () => {
    stop.abort();
    if (resume && !isPlaying()) togglePlay();
  };
  timelineEl.setPointerCapture(event.pointerId);
  timelineEl.addEventListener('pointermove', move, stop);
  timelineEl.addEventListener('pointerup', end, stop);
  timelineEl.addEventListener('pointercancel', end, stop);
  if (!edge) goTo(timeAt(event.clientX));
});
timelineEl.addEventListener('keydown', (event) => {
  const bar = barAt(bars, songTime());
  const last = bars.length - 1;
  const target = {
    ArrowLeft: bar - 1, ArrowDown: bar - 1, ArrowRight: bar + 1, ArrowUp: bar + 1, Home: 1, End: last,
  }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  goTo(bars[Math.min(Math.max(target, 1), last) - 1]);
});

// Scrolling the falling notes moves the song: pulling them down brings the next ones.
canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    if (isPlaying()) togglePlay();
    seek(songTime() - event.deltaY / 200);
  },
  { passive: false },
);

function makeButton(text, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'remove';
  button.textContent = text;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

const barsText = ({ from, to }) => (from === to ? `bar ${from}` : `bars ${from}–${to}`);

// Starts the chosen section from its first bar, or the whole song from the chosen hand's first note,
// after the count-in.
function practise() {
  const start = section ? bars[section.from - 1] : 0;
  const end = section ? bars[section.to] : Math.max(0, ...notes.map(endOf)) + 0.5;
  const hand = handsEl.querySelector(':checked').value;
  song = pickNotes(notes, { start, end, hand });
  const first = song[0]?.time ?? start;
  const from = section ? Math.min(start, first) : first; // a note can be slightly ahead of its bar
  const clicks = saved ? countIn(header, bars, from, Number(countInEl.value)) : [];
  setPart(song, clicks, clicks[0]?.time ?? from, end);
}

const endOf = ({ time, duration }) => time + duration;

function chooseSection(chosen) {
  section = chosen;
  showSections();
  practise();
}

function sectionRow(item, name, range) {
  const row = document.createElement('li');
  const choose = document.createElement('button');
  choose.type = 'button';
  choose.className = 'section';
  choose.setAttribute('aria-pressed', item === section);
  choose.addEventListener('click', () => chooseSection(item));
  const label = document.createElement('span');
  label.textContent = name;
  const detail = document.createElement('span');
  detail.className = 'muted';
  detail.textContent = barsText(range);
  choose.append(label, detail);
  row.append(choose);
  if (item) row.append(makeButton('✕', `Remove ${name}`, () => removeSection(item)));
  return row;
}

function showSections() {
  const whole = { from: 1, to: bars.length - 1 };
  sectionsEl.replaceChildren(
    sectionRow(null, 'Whole song', whole),
    ...(saved.sections ?? []).map((item) => sectionRow(item, item.name, item)),
  );
  showCrop();
  $('#section-label').textContent = section?.name ?? 'Whole song';
}

// Returns whether the sections were saved.
async function saveSections(sections) {
  const { id } = saved;
  try {
    await updateSong(id, { sections });
  } catch (error) {
    sectionStatusEl.textContent = `Could not save your sections (${error.message}).`;
    return false;
  }
  sectionStatusEl.textContent = '';
  if (saved?.id !== id) return false; // another page was opened meanwhile
  saved.sections = sections;
  return true;
}

async function removeSection(item) {
  if (!confirm(`Remove the section "${item.name}"?`)) return;
  if (!(await saveSections(saved.sections.filter((other) => other !== item)))) return;
  if (section === item) chooseSection(null);
  else showSections();
}

function showSectionForm(open) {
  sectionForm.hidden = !open;
  newSectionEl.hidden = open;
  showCrop();
}

function readCrop() {
  const { from, to } = sectionForm.elements;
  return { from: Number(from.value), to: Number(to.value) };
}

function writeCrop(crop) {
  const { from, to } = sectionForm.elements;
  from.value = crop.from;
  to.value = crop.to;
  to.min = crop.from;
  showCrop();
}

newSectionEl.addEventListener('click', () => {
  sectionForm.reset();
  const { name, from, to } = sectionForm.elements;
  from.max = to.max = bars.length - 1;
  const time = songTime();
  if (section) {
    chooseSection(null); // so the rest of the song can be reached
    seek(time);
  }
  // Starts from where the song is now, eight bars long.
  const start = barAt(bars, time);
  writeCrop({ from: start, to: Math.min(start + 7, bars.length - 1) });
  showSectionForm(true);
  name.focus();
});
$('#cancel-section').addEventListener('click', () => {
  showSectionForm(false);
  newSectionEl.focus();
});
sectionForm.addEventListener('input', () => {
  sectionForm.elements.to.min = sectionForm.elements.from.value || 1;
  showCrop();
});
sectionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { name, from, to } = sectionForm.elements;
  const added = { name: name.value.trim() || 'Section', from: Number(from.value), to: Number(to.value), fromMusic: true };
  const sections = [...(saved.sections ?? []), added].sort((a, b) => a.from - b.from || a.to - b.to);
  if (!(await saveSections(sections))) return;
  showSectionForm(false);
  chooseSection(added);
});

function coverArt({ name, cover }) {
  if (cover) {
    const image = document.createElement('img');
    image.className = 'cover';
    image.alt = '';
    image.src = URL.createObjectURL(cover);
    image.addEventListener('load', () => URL.revokeObjectURL(image.src));
    return image;
  }
  const art = document.createElement('div');
  art.className = 'cover';
  art.ariaHidden = 'true'; // the name is in the card already
  art.style.setProperty('--hue', coverHue(name));
  return art;
}

const lookingUp = new Set(); // ids of songs whose cover is being looked up

async function lookUpCover(song) {
  if (lookingUp.has(song.id)) return;
  lookingUp.add(song.id);
  try {
    const cover = await findCover(song.name);
    if ((await getSong(song.id))?.cover !== undefined) return; // a photo was chosen meanwhile
    await updateSong(song.id, { cover });
    if (cover) libraryEl.querySelector(`[data-id="${song.id}"] .cover`)?.replaceWith(coverArt({ ...song, cover }));
  } catch (error) {
    console.warn(error); // most likely offline: keeps the plain cover, and tries again next time
  } finally {
    lookingUp.delete(song.id);
  }
}

function libraryRow(song) {
  const { id, name, seconds, sections = [] } = song;
  const row = document.createElement('li');
  row.dataset.id = id;
  if (song.cover === undefined) lookUpCover(song);
  const link = document.createElement('a');
  link.href = `#${id}`;
  link.textContent = name;
  link.title = name; // the card cuts long names short
  const length = document.createElement('span');
  const whole = Math.round(seconds);
  length.textContent = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  const edit = makeButton('Edit', `Edit ${name}`, () => openEdit(song));
  row.append(coverArt(song), link, length, edit);
  return row;
}

const editEl = $('#edit');
const editForm = editEl.querySelector('form');
const editStatusEl = $('#edit-status');
let editing = null; // the song in the dialog

function openEdit(song) {
  editing = song;
  editForm.reset();
  editForm.elements.title.value = song.name;
  editStatusEl.textContent = '';
  editEl.showModal();
}

editForm.addEventListener('submit', async (event) => {
  event.preventDefault(); // stays open until saving has worked
  const { title, photo } = editForm.elements;
  const { id, name, cover } = editing;
  const changes = { name: title.value.trim() || name };
  // A better title may find a cover that the old one did not.
  if (changes.name !== name && !cover) changes.cover = undefined;
  const [file] = photo.files;
  if (file) {
    try {
      changes.cover = await shrinkPhoto(file);
    } catch {
      editStatusEl.textContent = `Could not read ${file.name}. Choose a JPG, PNG or WebP photo.`;
      return;
    }
  }
  try {
    await updateSong(id, changes);
    await showLibrary();
    editEl.close();
  } catch (error) {
    editStatusEl.textContent = `Could not save your changes (${error.message}).`;
  }
});
$('#edit-cancel').addEventListener('click', () => editEl.close());
$('#edit-remove').addEventListener('click', async () => {
  if (!confirm(`Remove "${editing.name}" and its sections from your library?`)) return;
  try {
    await removeSong(editing.id);
    await showLibrary();
    editEl.close();
  } catch (error) {
    editStatusEl.textContent = `Could not remove the song (${error.message}).`;
  }
});

async function showLibrary() {
  const songs = await listSongs();
  libraryEl.replaceChildren(...songs.map(libraryRow), addEl);
  libraryStatusEl.textContent = songs.length ? '' : 'No songs yet. Add a MIDI file (.mid) to start.';
}

function showSong() {
  const midi = new Midi(saved.data);
  notes = listNotes(midi);
  header = midi.header;
  bars = barStarts(midi, notes);
  // Older sections, without fromMusic, are in the file's own bars.
  saved.sections = saved.sections?.map((item) =>
    item.fromMusic ? item : { ...moveSection(item, barStarts(midi), bars), fromMusic: true },
  );
  range = keyRange(notes.map(({ note }) => note));
  showSectionForm(false);
  sectionStatusEl.textContent = '';
  showSections();
  drawTimeline(trackEl.querySelector('canvas'), notes, bars);
  listEl.scrollTop = 0;
  listEl.querySelector('tbody').replaceChildren(
    ...notes.map(({ note, time, duration, hand }) => {
      const row = document.createElement('tr');
      for (const text of [time.toFixed(2), noteName(note), hand, duration.toFixed(2)]) {
        row.insertCell().textContent = text;
      }
      return row;
    }),
  );
}

// The address says what to show: #3 is the saved song with id 3, #settings and the pages under it the settings, anything else the library.
function showPageNamed(page, title) {
  $('#title').textContent = title ?? "Songs I'm learning";
  document.title = title ? `${title} · Pianola` : 'Pianola';
  document.body.dataset.page = page;
}

async function showPage() {
  const { hash } = location;
  if (hash === '#settings' || hash === '#settings/appearance') {
    if (isPlaying()) togglePlay();
    const inside = hash !== '#settings';
    // The song stays open behind these pages, so going back continues where it was.
    $('#settings-back').href = inside ? '#settings' : saved ? `#${saved.id}` : '#';
    $('#settings-back span').textContent = inside ? 'Settings' : (saved?.name ?? 'Library');
    return inside ? showPageNamed('appearance', 'Appearance') : showPageNamed('settings', 'Settings');
  }
  if (saved && hash === `#${saved.id}`) return showPageNamed('player', saved.name);
  let found = null;
  try {
    found = await getSong(Number(hash.slice(1)) || 0);
    if (!found) await showLibrary();
  } catch (error) {
    libraryStatusEl.textContent = `Could not open your library (${error.message}).`;
  }
  if (location.hash !== hash) return; // another page was opened meanwhile
  saved = found ?? null;
  section = null;
  notes = [];
  if (saved) showSong();
  practise();
  showPageNamed(saved ? 'player' : 'home', saved?.name);
}
window.addEventListener('hashchange', showPage);
showPage();

$('#file').addEventListener('change', async ({ target }) => {
  const [file] = target.files;
  if (!file) return;
  target.value = ''; // so the same file can be chosen again
  const data = await file.arrayBuffer();
  let found;
  try {
    found = listNotes(new Midi(data));
  } catch {
    libraryStatusEl.textContent = `Could not read ${file.name}. Choose a MIDI file (.mid).`;
    return;
  }
  if (!found.length) {
    libraryStatusEl.textContent = `${file.name} has no piano notes.`;
    return;
  }
  const seconds = Math.max(...found.map(endOf));
  try {
    location.hash = await addSong({ name: file.name.replace(/\.midi?$/i, ''), seconds, data });
  } catch (error) {
    libraryStatusEl.textContent = `Could not save ${file.name} (${error.message}).`;
  }
});

// Last, because it waits for the user to answer Chrome's prompt.
if (!navigator.requestMIDIAccess) {
  statusEl.textContent = 'This browser cannot read MIDI. Open this page in Chrome.';
} else {
  try {
    const access = await navigator.requestMIDIAccess();
    access.onstatechange = () => listen(access);
    listen(access);
  } catch (error) {
    statusEl.textContent = `Chrome could not open MIDI (${error.message}). Allow MIDI for this page in the site settings, then reload.`;
  }
}
