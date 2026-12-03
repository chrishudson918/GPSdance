// The song's audio as it's meant to be heard, before any speed change: forward, except censored
// stretches, which are backward (with a 4 ms dip at each censor edge so the switch doesn't click).
//
// Used to feed the speed tool (stretchVoice.ts) a piece at a time when a song plays at a speed other
// than 100%. At 100% the Editor plays the song file directly instead (playback.ts), with the same
// backward stretches and dips, so both sound the same.

import { censorPieces, type Censor } from '../project/project';

/** The dip at a censor edge, seconds each side (the same as playback.ts). */
export const SEAM = 0.004;

/**
 * Song seconds from..to of `channels` as heard: censored stretches backward. A dip goes at every
 * censor edge strictly inside `within` (the song seconds the whole play covers), not at its ends.
 * Returns new arrays (their own memory, so they can be handed to the audio thread).
 */
export function readMaterial(
  channels: Float32Array[],
  sampleRate: number,
  from: number,
  to: number,
  censors: Censor[],
  within: [number, number],
): Float32Array[] {
  const total = channels[0]?.length ?? 0;
  const first = Math.floor(from * sampleRate);
  const length = Math.max(0, Math.min(total, Math.floor(to * sampleRate)) - first);
  const out = channels.map(() => new Float32Array(length));

  for (const piece of censorPieces(from, to, censors)) {
    const a = Math.max(first, Math.floor(piece.from * sampleRate));
    const b = Math.min(first + length, Math.floor(piece.to * sampleRate));
    if (b <= a) continue;
    channels.forEach((src, ch) => {
      const dst = out[ch];
      if (!piece.censor) {
        dst.set(src.subarray(a, b), a - first);
        return;
      }
      // Backward, sample for sample the same as playback.ts's reversed copy of the stretch.
      const cFrom = Math.floor(piece.censor.start * sampleRate);
      const cLen = Math.max(1, Math.min(total, Math.ceil(piece.censor.end * sampleRate)) - cFrom);
      for (let s = a; s < b; s++) {
        const k = s - cFrom;
        dst[s - first] = src[Math.max(0, Math.min(total - 1, cFrom + cLen - 1 - k))];
      }
    });
  }

  // The dips at censor edges inside the play.
  const seam = SEAM * sampleRate;
  const edges = censors.flatMap((c) => [c.start, c.end]).filter((t) => t > within[0] && t < within[1]);
  for (const edge of edges) {
    const e = edge * sampleRate;
    const a = Math.max(first, Math.ceil(e - seam));
    const b = Math.min(first + length, Math.floor(e + seam) + 1);
    for (let s = a; s < b; s++) {
      const g = Math.min(1, Math.abs(s - e) / seam);
      for (const dst of out) dst[s - first] *= g;
    }
  }
  return out;
}
