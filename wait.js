const CHORD = 0.04; // seconds: notes starting this close together are one chord
const EARLY = 0.3; // seconds: how far ahead of a note its key press still counts

// Runs the song from `time`, stopping at each note or chord until its keys are held together.
export function createWait(notes, time) {
  const steps = [];
  for (const { note, time: start } of notes) {
    const last = steps.at(-1);
    if (last && start - last.time <= CHORD) last.keys.add(note);
    else steps.push({ time: start, keys: new Set([note]) });
  }
  // The 0.01 keeps the current note when switching modes, as the playback clock rounds its position.
  let next = steps.findIndex((step) => step.time >= time - 0.01);
  if (next < 0) next = steps.length;
  const pressed = new Set(); // held keys that have not been used for a note yet

  const missing = () => [...steps[next].keys].filter((key) => !pressed.has(key));

  function passPlayed() {
    while (next < steps.length && time >= steps[next].time - EARLY && !missing().length) {
      // Use the press up, so a repeated note needs a new one.
      for (const key of steps[next].keys) pressed.delete(key);
      next++;
    }
  }

  return {
    get time() {
      return time;
    },
    // The keys the song is stopped for, empty while it is moving.
    get waitingFor() {
      return next < steps.length && time >= steps[next].time ? missing() : [];
    },
    press(note) {
      pressed.add(note);
      passPlayed();
    },
    release(note) {
      pressed.delete(note);
    },
    advance(seconds) {
      time += seconds;
      passPlayed();
      if (next < steps.length) time = Math.min(time, steps[next].time);
    },
  };
}
