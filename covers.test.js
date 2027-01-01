import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchSong, searchText } from './covers.js';

test('searches for the song, not the file name extras', () => {
  assert.equal(searchText('Hotline_Bling - Easy Piano (1)'), 'hotline bling');
  assert.equal(searchText('Für Elise v2'), 'fur elise');
  assert.equal(searchText('Piano'), 'piano');
  assert.equal(searchText('يا طيور'), 'يا طيور');
});

test('matches the song, preferring the named artist, and rejects other songs', () => {
  const results = [
    { trackName: 'Blinging', artistName: 'Drake' },
    { trackName: 'Hotline Bling (Remix)', artistName: 'Someone' },
    { trackName: 'Hotline Bling', artistName: 'Drake' },
  ];
  assert.equal(matchSong(results, 'hotline bling'), results[1]);
  assert.equal(matchSong(results, 'Drake - Hotline Bling'), results[2]);
  assert.equal(matchSong(results, 'Bling'), undefined);
});
