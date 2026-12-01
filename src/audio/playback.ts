// Live playback of the project in the Editor: decoded songs plus the clip list, on the browser's
// audio clock. The playhead is read from that clock, so the picture and the sound never drift apart.
//
// Memory (docs/LESSONS.md, "Audio"): about 23 MB per decoded stereo minute. Step 1 holds one whole
// song (a 4-minute song is about 85 MB at 44.1 kHz); with many songs (step 2) only the parts in use
// may be kept.

import { clipsFrom, fadePoints, mixLength, type Project } from '../project/project';

let sharedContext: AudioContext | undefined;

/**
 * One audio context for the whole page (Chrome limits how many a page can open). It runs at
 * 44.1 kHz, the rate of most songs, so decoding doesn't also make a converted copy (found in the
 * long-show test, docs/design/tech-stack.md).
 */
export function audioContext(): AudioContext {
  sharedContext ??= new AudioContext({ sampleRate: 44100 });
  return sharedContext;
}

/** Decodes a song file's bytes into audio samples held in memory. */
export function decodeSong(bytes: Uint8Array): Promise<AudioBuffer> {
  // decodeAudioData takes the buffer over, so it gets its own copy (the bytes are still needed for saving).
  return audioContext().decodeAudioData(bytes.slice().buffer);
}

export class Playback {
  private sources: AudioBufferSourceNode[] = [];
  private gains: GainNode[] = [];
  /** Audio-clock time when "mix time 0" would have played, while playing. */
  private zero = 0;
  private pausedAt = 0;
  private playing = false;
  private endTimer: number | undefined;

  /** Called when playback stops by itself at the end of the mix. */
  onEnded: () => void = () => {};

  get isPlaying(): boolean {
    return this.playing;
  }

  /** The playhead, in seconds of the mix. */
  position(): number {
    return this.playing ? audioContext().currentTime - this.zero : this.pausedAt;
  }

  /** Starts playing `project` from `from` (mix seconds), with the decoded songs by song ID. */
  async play(project: Project, songs: Map<string, AudioBuffer>, from: number): Promise<void> {
    this.stopSources();
    const ctx = audioContext();
    if (ctx.state !== 'running') await ctx.resume();
    const end = mixLength(project);
    if (from >= end) from = 0;
    // A short lead so every clip is scheduled before its first sample is due.
    const startAt = ctx.currentTime + 0.05;
    for (const play of clipsFrom(project, from)) {
      const buffer = songs.get(play.clip.songId);
      if (!buffer) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      // Fades: the clip's loudness over time, as straight lines between points.
      const gain = ctx.createGain();
      const begin = startAt + play.delay;
      const into = play.offset - play.clip.srcIn;
      fadePoints(play.clip, into).forEach(([t, value], i) => {
        if (i === 0) gain.gain.setValueAtTime(value, begin);
        else gain.gain.linearRampToValueAtTime(value, begin + t);
      });
      source.connect(gain).connect(ctx.destination);
      source.start(begin, play.offset, play.length);
      this.sources.push(source);
      this.gains.push(gain);
    }
    this.zero = startAt - from;
    this.playing = true;
    this.endTimer = window.setTimeout(() => this.finish(end), (end - from) * 1000 + 100);
  }

  /** Stops and keeps the playhead where it is. */
  pause(): void {
    if (!this.playing) return;
    this.pausedAt = Math.max(0, this.position());
    this.stopSources();
  }

  /** Moves the playhead while stopped (while playing, call play() again from the new spot). */
  seek(to: number): void {
    this.pausedAt = Math.max(0, to);
  }

  private finish(end: number): void {
    this.pausedAt = end;
    this.stopSources();
    this.onEnded();
  }

  private stopSources(): void {
    window.clearTimeout(this.endTimer);
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    }
    for (const gain of this.gains) gain.disconnect();
    this.sources = [];
    this.gains = [];
    this.playing = false;
  }
}
