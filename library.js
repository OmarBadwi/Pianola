// Songs saved in this browser: { id, name, seconds, data, sections, cover }. data is the MIDI file's
// bytes. sections is [{ name, from, to, fromMusic }] in bar numbers, missing until the first one is made.
// fromMusic is missing on older ones, whose bars count from the start of the file.
// cover is the album cover image, null if none was found, missing until it has been looked up.
const database = new Promise((resolve, reject) => {
  // The app's old name: changing it would lose everyone's saved songs.
  const request = indexedDB.open('piano-learning', 1);
  request.onupgradeneeded = () =>
    request.result.createObjectStore('songs', { keyPath: 'id', autoIncrement: true });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
database.catch(() => {}); // each call below reports the failure itself

async function run(mode, action) {
  const transaction = (await database).transaction('songs', mode);
  const request = action(transaction.objectStore('songs'));
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const listSongs = () => run('readonly', (songs) => songs.getAll());
export const getSong = (id) => run('readonly', (songs) => songs.get(id));

// Changes some fields and keeps the rest, in one step so that two changes cannot undo each other.
export const updateSong = (id, changes) =>
  run('readwrite', (songs) => {
    const request = songs.get(id);
    request.onsuccess = () => request.result && songs.put({ ...request.result, ...changes });
    return request;
  });

export const removeSong = (id) => run('readwrite', (songs) => songs.delete(id));

// Returns the new song's id.
export function addSong(song) {
  navigator.storage?.persist?.(); // asks the browser not to clear the library when space runs low
  return run('readwrite', (songs) => songs.add(song));
}
