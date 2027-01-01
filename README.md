# Pianola

A browser piano trainer: load a MIDI file, watch the notes fall, and the song waits for you to play the right keys.

## Features

- **Wait mode:** the song stops at each note or chord until you play it.
- **Sections:** pick out a few bars, name them, and repeat them.
- **One hand at a time:** practise the left hand, the right hand or both. MIDI files rarely say which hand plays a note, so Pianola works it out from the track names and the pitch, and can get it wrong.
- **Speed:** from 25% to 150%.
- **Feedback:** the keys you press show as right or wrong while the song plays.
- **Song library:** your songs and sections are saved in your browser.

## Run it

You need [Node.js](https://nodejs.org) 20.19 or later in version 20, or 22.12 or later.

```bash
git clone https://github.com/OmarBadwi/Pianola.git
cd Pianola
npm install
npm run dev
```

Open the address it prints in Chrome, and allow MIDI when asked. Connect your piano by USB, turn it on, then add a `.mid` file. No songs are included.

You can watch and listen to songs without a piano, but wait mode needs one.

Run the tests with `npm test`.

## What goes online

Your MIDI files stay in your browser. Two things use the internet:

- The song's name is sent to Apple's iTunes search to find an album cover.
- The piano recordings are loaded from the Tone.js website.

## Credits

- [Tone.js](https://tonejs.github.io) and [@tonejs/midi](https://github.com/Tonejs/Midi)
- Salamander Grand Piano recordings by Alexander Holm

## License

Copyright (C) 2027 OmarBadwi

Pianola is free software under the [GNU General Public License](LICENSE), version 3 or later. You can use, change, share and sell it. If you distribute it, changed or not, you must make the source code available under the same license. It comes with no warranty.
