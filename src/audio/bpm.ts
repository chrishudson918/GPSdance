// Finding a song's BPM (piece 4, 2026-12-02): web-audio-beat-detector, the library tried in the
// November tests (8 of 8 real songs right by ear). It runs in a background worker that comes with
// the library, so nothing loads from outside.
//
// analyze() gives the exact tempo; guess() rounds it to a whole number (docs/LESSONS.md, "Audio").
// The whole song is analyzed: steadier than a part ("BbY WOW" came out 160 from the whole song and
// 120 from a part; which is right is still open). The library first makes a filtered copy of the
// song, so memory briefly rises by about the song's size; fine for step 1's one song.
//
// It looks for 90-180 BPM, so a slower or faster song may come out at double or half: the user
// types the fix on the BPM chip.

import { analyze } from 'web-audio-beat-detector';
import { tidyBpm } from '../project/grid';

/** The song's BPM, tidied (a whole number when it's close to one). Throws if none can be found. */
export async function findBpm(song: AudioBuffer): Promise<number> {
  const found = await analyze(song);
  if (!Number.isFinite(found) || found <= 0) throw new Error('No steady beat found');
  return tidyBpm(found);
}
