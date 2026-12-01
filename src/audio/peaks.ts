// Waveform summaries: the loudest point in each small slice of a song, so the timeline can draw a
// song's shape without holding (or scanning) its full audio every time it redraws.
// docs/design/tech-stack.md, "Waveforms": our own canvas drawing from small precomputed summaries.

/** Audio frames per summary point: about 5.8 ms at 44.1 kHz, 172 points per second. */
export const FRAMES_PER_PEAK = 256;

export interface Peaks {
  /** Summary points per second of the song. */
  perSecond: number;
  /** Loudest level (0..1) in each slice, all channels together. */
  values: Float32Array;
}

/** Works out a song's summary from its channels' samples. */
export function computePeaks(channels: Float32Array[], sampleRate: number): Peaks {
  const frames = channels[0]?.length ?? 0;
  const values = new Float32Array(Math.ceil(frames / FRAMES_PER_PEAK));
  for (const data of channels) {
    for (let p = 0; p < values.length; p++) {
      const end = Math.min(frames, (p + 1) * FRAMES_PER_PEAK);
      let max = values[p];
      for (let i = p * FRAMES_PER_PEAK; i < end; i++) {
        const v = data[i] < 0 ? -data[i] : data[i];
        if (v > max) max = v;
      }
      values[p] = max > 1 ? 1 : max;
    }
  }
  return { perSecond: sampleRate / FRAMES_PER_PEAK, values };
}

/** The loudest level between two song times (seconds), for one pixel column of the drawing. */
export function peakBetween(peaks: Peaks, from: number, to: number): number {
  const a = Math.max(0, Math.floor(from * peaks.perSecond));
  const b = Math.min(peaks.values.length, Math.max(a + 1, Math.ceil(to * peaks.perSecond)));
  let max = 0;
  for (let i = a; i < b; i++) if (peaks.values[i] > max) max = peaks.values[i];
  return max;
}
