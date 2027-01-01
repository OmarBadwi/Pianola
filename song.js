const average = (notes) => notes.reduce((sum, { midi }) => sum + midi, 0) / notes.length;

// Whether nearly all of a track's notes are also in the other track, at about the same time.
function isDouble(track, other) {
  const times = Map.groupBy(other.notes, ({ midi }) => midi);
  const shared = track.notes.filter(({ midi, time }) =>
    times.get(midi)?.some((note) => Math.abs(note.time - time) <= 0.2),
  );
  return shared.length >= track.notes.length * 0.95;
}

// Leaves out tracks that only thicken the sound by repeating another one, sometimes as an echo.
// Of two tracks that repeat each other, the first stays.
const dropDoubles = (tracks) =>
  tracks.filter(
    (track, i) =>
      !tracks.some((other, j) => i !== j && isDouble(track, other) && (j < i || !isDouble(other, track))),
  );

// The lowest right-hand pitch when both hands share a track: the cut that best separates the low
// notes from the high ones, moved a little to where the fewest notes are.
function splitPoint(notes) {
  const pitches = notes.map(({ midi }) => midi);
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  if (high - low < 20) return average(notes) < 60 ? high + 1 : low; // narrow enough for one hand
  let cut = 60;
  let best = -1;
  for (let pitch = low + 1; pitch <= high; pitch++) {
    const left = notes.filter(({ midi }) => midi < pitch);
    const right = notes.filter(({ midi }) => midi >= pitch);
    const score = left.length * right.length * (average(right) - average(left)) ** 2;
    if (score > best) [best, cut] = [score, pitch];
  }
  const crowding = (pitch) => pitches.filter((midi) => midi === pitch || midi === pitch - 1).length;
  return [0, -1, 1, -2, 2, -3, 3]
    .map((shift) => cut + shift)
    .reduce((quietest, pitch) => (crowding(pitch) < crowding(quietest) ? pitch : quietest));
}

// The note whose side of the split decides the hand. A note played alone close to the split goes with
// the nearest pitch around it, so a melody dipping below the split stays in the right hand.
function nearSplit(note, notes, split) {
  if (Math.abs(note.midi - split) > 3) return note;
  const gap = (other) => Math.abs(other.time - note.time);
  const around = notes.filter((other) => other !== note && gap(other) <= 0.5);
  if (!around.length || around.some((other) => gap(other) <= 0.03)) return note; // part of a chord
  const distance = ({ midi }) => Math.abs(midi - note.midi);
  return around.reduce((nearest, other) => (distance(other) < distance(nearest) ? other : nearest));
}

// MIDI files do not say which hand plays a note, so this goes by track name, then by pitch.
function handPicker(track, tracks) {
  if (/left|\blh\b/i.test(track.name)) return () => 'left';
  if (/right|\brh\b/i.test(track.name)) return () => 'right';
  const split = splitPoint(tracks.flatMap(({ notes }) => notes));
  if (tracks.length === 1) return (note) => (nearSplit(note, track.notes, split).midi < split ? 'left' : 'right');
  const pitch = average(track.notes);
  const isLeft =
    tracks.length === 2 ? pitch < Math.max(...tracks.map(({ notes }) => average(notes))) : pitch < split;
  return () => (isLeft ? 'left' : 'right');
}

// Every note an 88-key piano can play, in order. Times and durations are in seconds.
export function listNotes(midi) {
  // Drum hits are not piano keys.
  const tracks = dropDoubles(
    midi.tracks.filter((track) => track.notes.length && !track.instrument.percussion),
  );
  return tracks
    .flatMap((track) => {
      const handOf = handPicker(track, tracks);
      return track.notes.map((note) => ({
        note: note.midi,
        time: note.time,
        duration: Math.max(note.duration, 0.05), // some files have zero-length notes, too short to see or hear
        hand: handOf(note),
      }));
    })
    .filter(({ note }) => note >= 21 && note <= 108)
    .sort((a, b) => a.time - b.time || a.note - b.note);
}

const LEEWAY = 0.3; // seconds: a press this early still counts, as in wait mode, and so does one this late

// Whether the song wants this key pressed at time `now`.
export const isExpected = (notes, key, now) =>
  notes.some(
    ({ note, time, duration }) =>
      note === key && now >= time - LEEWAY && now <= time + Math.max(duration, LEEWAY),
  );

// When each bar starts, in seconds, plus the end of the last one: bar n runs from [n - 1] to [n].
export function barStarts({ header, durationTicks }) {
  const starts = [0];
  let tick = 0;
  do {
    const signature = header.timeSignatures.findLast(({ ticks }) => ticks <= tick)?.timeSignature;
    const [beats, unit] = signature?.every((part) => part > 0) ? signature : [4, 4];
    tick += (header.ppq * 4 * beats) / unit;
    starts.push(header.ticksToSeconds(tick));
  } while (tick < durationTicks);
  return starts;
}

// The number of the bar playing at `time`, from 1.
export const barAt = (bars, time) =>
  Math.min(Math.max(bars.findLastIndex((start) => start <= time + 0.001) + 1, 1), bars.length - 1);

// Moves one edge ('from' or 'to') of a range of bars to the bar line nearest to `time`, keeping at least one bar.
export function moveEdge({ from, to }, edge, time, bars) {
  const line = bars.reduce(
    (nearest, start, i) => (Math.abs(start - time) < Math.abs(bars[nearest] - time) ? i : nearest),
    0,
  );
  return edge === 'from' ? { from: Math.min(line + 1, to), to } : { from, to: Math.max(line, from) };
}

const EARLY_START = 0.03; // seconds: a note played just ahead of the bar line belongs to the new bar

// The number of the first bar with a note. The timeline leaves out the empty bars before it.
export const firstBarOf = (notes, bars) => barAt(bars, (notes[0]?.time ?? 0) + EARLY_START);

// The notes to practise between two times. hand is 'left', 'right' or 'both'.
export const pickNotes = (notes, { start, end, hand }) =>
  notes.filter(
    (note) =>
      note.time >= start - EARLY_START &&
      note.time < end - EARLY_START &&
      (hand === 'both' || note.hand === hand),
  );
