const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const pitchName = (note) => NAMES[note % 12];

// Middle C (60) is C4, the same numbering @tonejs/midi uses.
export const noteName = (note) => pitchName(note) + (Math.floor(note / 12) - 1);

// Returns { note, on, velocity } for a key press or release, null for any other message.
export function readKey([status, note, velocity]) {
  const type = status & 0xf0;
  // Many pianos send a release as a note-on with velocity 0.
  if (type === 0x90) return { note, on: velocity > 0, velocity };
  if (type === 0x80) return { note, on: false, velocity };
  return null;
}

// Returns whether the sustain pedal is down, null for any other message.
export const readPedal = ([status, controller, value]) =>
  (status & 0xf0) === 0xb0 && controller === 64 ? value >= 64 : null;
