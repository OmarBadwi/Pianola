// Decides when a played note stops: on release, or when the sustain pedal comes up if that is later.
export function createDamper(stop) {
  const held = new Set();
  const ringing = new Set();
  let pedal = false;

  const damp = (note) => {
    if (ringing.delete(note)) stop(note);
  };

  return {
    press(note) {
      damp(note); // striking a key again replaces its old sound
      held.add(note);
      ringing.add(note);
    },
    release(note) {
      held.delete(note);
      if (!pedal) damp(note);
    },
    setPedal(down) {
      pedal = down;
      if (!down) [...ringing].filter((note) => !held.has(note)).forEach(damp);
    },
    stopAll() {
      held.clear();
      [...ringing].forEach(damp);
    },
  };
}
