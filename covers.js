// Words that describe the arrangement in a file name, not the song.
const EXTRAS = /\b(piano|easy|midi?|tutorial|sheet|cover|version|arrangement|solo|beginner|intermediate|advanced|v\d+)\b/g;

// Lower case words only, without accents or anything in brackets: "Für Elise (Easy)" -> "fur elise".
const plain = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function searchText(name) {
  const text = plain(name);
  return text.replace(EXTRAS, ' ').replace(/\s+/g, ' ').trim() || text;
}

// The result for this song, or undefined. Prefers one whose artist is in the name too.
export function matchSong(results, name) {
  const song = ` ${searchText(name)} `;
  const has = (text) => text && song.includes(` ${text} `);
  const matches = results.filter(({ trackName = '' }) => has(searchText(trackName)));
  return matches.find(({ artistName = '' }) => has(plain(artistName))) ?? matches[0];
}

// Finds the album cover with Apple's public music search, which gets the song name.
// Returns an image, or null if there is no match. Throws if the search itself fails.
export async function findCover(name) {
  const query = new URLSearchParams({ media: 'music', entity: 'song', limit: 25, term: searchText(name) });
  const response = await fetch(`https://itunes.apple.com/search?${query}`);
  if (!response.ok) throw new Error(`Cover search failed (${response.status})`);
  const match = matchSong((await response.json()).results, name);
  if (!match?.artworkUrl100) return null;
  const image = await fetch(match.artworkUrl100.replace('100x100', '600x600'));
  if (!image.ok) throw new Error(`Cover download failed (${image.status})`);
  return image.blob();
}

// A colour for a song without a cover, always the same one for the same name.
export const coverHue = (name) =>
  [...name].reduce((hue, letter) => (hue * 31 + letter.codePointAt(0)) % 360, 0);

const PHOTO_SIZE = 800; // pixels on the longer side: sharp on a card, and small to store

// Shrinks a chosen photo for the library. Throws if the browser cannot read it.
export async function shrinkPhoto(file) {
  const photo = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_SIZE / Math.max(photo.width, photo.height));
  const canvas = new OffscreenCanvas(Math.ceil(photo.width * scale), Math.ceil(photo.height * scale));
  canvas.getContext('2d').drawImage(photo, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
}
