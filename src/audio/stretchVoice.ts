// One clip playing at a speed other than 100%, same pitch, live (piece 3, 2026-12-02).
//
// The long-show approach (src/longshow/liveStretch.ts, docs/design/tech-stack.md): the speed tool
// (Signalsmith Stretch, with our fixed audio-thread code) runs on the playing audio clock and is
// fed the song a piece at a time, about 20 s ahead; pieces it has played are let go. Nothing slowed
// is kept, so memory stays small and a speed change is heard at once.
//
// What it's fed is the song as heard (material.ts): forward, with censored stretches backward.
// Fades and volume are applied after it, on the timeline (playback.ts).

import SignalsmithStretch, { type StretchNode } from 'signalsmith-stretch';
// Importing liveStretch also points the library at our fixed audio-thread code (its moduleUrl).
import { KEEP_BEHIND_SECONDS, nextPiece, PIECE_SECONDS } from '../longshow/liveStretch';
import type { Censor } from '../project/project';
import { readMaterial } from './material';

/**
 * How far ahead of the first sound a voice is started. The speed tool needs a short head start
 * (its own delay is about a tenth of a second); the long-show test used 0.3 s on the Dell.
 */
export const STRETCH_LEAD = 0.3;

export class StretchVoice {
  /** Material seconds handed over and let go of (0 = the voice's first sample). */
  private fedUntil = 0;
  private droppedUntil = 0;
  private busy = false;
  private stopped = false;

  private constructor(
    private readonly node: StretchNode,
    private readonly song: AudioBuffer,
    private readonly censors: Censor[],
    /** The song seconds this voice plays: from `offset`, `length` song seconds. */
    private readonly offset: number,
    private readonly length: number,
    /** Audio clock time of its first sample, and its speed. */
    readonly at: number,
    readonly rate: number,
  ) {}

  /**
   * Makes a voice that plays song seconds offset..offset+length of `song` at `rate`, its first
   * sample heard at clock time `at`, into `destination`. If it's ready late, it starts partway in,
   * so it stays in time with the rest of the mix.
   */
  static async create(
    ctx: BaseAudioContext,
    song: AudioBuffer,
    censors: Censor[],
    offset: number,
    length: number,
    at: number,
    rate: number,
    destination: AudioNode,
  ): Promise<StretchVoice> {
    const node = await SignalsmithStretch(ctx, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [song.numberOfChannels],
    });
    const voice = new StretchVoice(node, song, censors, offset, length, at, rate);
    node.connect(destination);
    await voice.feed(0);
    const late = Math.max(0, ctx.currentTime + 0.02 - at);
    await node.start(at + late, late * rate, undefined, rate);
    // Ends at the clip's end with our "alive" switch. Not the library's stop(when) or start()'s
    // duration: in 1.3.2 those throw away a start that's still in the future (docs/LESSONS.md).
    node.parameters.get('alive')?.setValueAtTime(0, at + length / rate);
    return voice;
  }

  /** Material seconds played by clock time `now`. */
  playedAt(now: number): number {
    return Math.max(0, (now - this.at) * this.rate);
  }

  /** True once its last sample has been heard (with a little to spare). */
  doneAt(now: number): boolean {
    return now > this.at + this.length / this.rate + 0.5;
  }

  /** Called a few times a second: keeps the speed tool fed ahead of `playing` and lets go of what has played. */
  async feed(playing: number): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      const piece = nextPiece(this.fedUntil, playing, this.length);
      if (piece) {
        const sr = this.song.sampleRate;
        const channels = Array.from({ length: this.song.numberOfChannels }, (_, c) => this.song.getChannelData(c));
        const range: [number, number] = [this.offset, this.offset + this.length];
        const audio = readMaterial(channels, sr, this.offset + piece.from, this.offset + piece.to, this.censors, range);
        if (this.stopped) return;
        await this.node.addBuffers(audio, audio.map((c) => c.buffer as ArrayBuffer));
        this.fedUntil = piece.to;
      }
      const dropTo = playing - KEEP_BEHIND_SECONDS;
      if (dropTo - this.droppedUntil >= PIECE_SECONDS) {
        await this.node.dropBuffers(dropTo);
        this.droppedUntil = dropTo;
      }
    } finally {
      this.busy = false;
    }
  }

  /** Silences it and stops it for good, so it stops using the processor (the "alive" switch). */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.node.parameters.get('alive')?.setValueAtTime(0, 0);
    this.node.disconnect();
  }
}
