// Live playback of the project in the Editor: decoded songs plus the clip list, on the browser's
// audio clock. The playhead is read from that clock, so the picture and the sound never drift apart.
//
// Looping (src/audio/loop.ts): the mix is played in stretches ("segments"). Each pass of the loop
// is scheduled on the audio clock about a second before it's due, so there's no gap at the seam.
//
// Memory (docs/LESSONS.md, "Audio"): about 23 MB per decoded stereo minute. Step 1 holds one whole
// song (a 4-minute song is about 85 MB at 44.1 kHz); with many songs (step 2) only the parts in use
// may be kept.

import { censorPieces, clipsFrom, fadePoints, mixLength, type Censor, type Project } from '../project/project';
import { loopPlan, mixTimeAt, type Segment, type TimeRange } from './loop';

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

/** Reversed copies of censored stretches, made once per song and stretch (each a few seconds of audio). */
const reversedCache = new WeakMap<AudioBuffer, Map<string, AudioBuffer>>();

/** A censored stretch of a song, backward: its first sample is the stretch's last. */
function reversed(song: AudioBuffer, censor: Censor): AudioBuffer {
  let forSong = reversedCache.get(song);
  if (!forSong) reversedCache.set(song, (forSong = new Map()));
  const key = `${censor.start}|${censor.end}`;
  let copy = forSong.get(key);
  if (!copy) {
    const from = Math.floor(censor.start * song.sampleRate);
    const length = Math.max(1, Math.min(song.length, Math.ceil(censor.end * song.sampleRate)) - from);
    copy = audioContext().createBuffer(song.numberOfChannels, length, song.sampleRate);
    for (let ch = 0; ch < song.numberOfChannels; ch++) {
      const src = song.getChannelData(ch).subarray(from, from + length);
      const dst = copy.getChannelData(ch);
      for (let i = 0; i < length; i++) dst[i] = src[length - 1 - i];
    }
    forSong.set(key, copy);
  }
  return copy;
}

/** A very short dip at a loop's seam, so the jump back doesn't click (4 ms each side). */
const SEAM = 0.004;
/** How far ahead of time the next pass of a loop is scheduled. */
const LOOK_AHEAD = 1;

export class Playback {
  /** One loop-seam node per scheduled stretch, in the same order as `segments`. */
  private seams: AudioNode[] = [];
  private sources = new Set<AudioBufferSourceNode>();
  private segments: Segment[] = [];
  private pausedAt = 0;
  private playing = false;
  private endTimer: number | undefined;
  private loopTimer: number | undefined;

  /** Called when playback stops by itself at the end of the mix. */
  onEnded: () => void = () => {};

  get isPlaying(): boolean {
    return this.playing;
  }

  /** The playhead, in seconds of the mix. */
  position(): number {
    return this.playing ? mixTimeAt(this.segments, audioContext().currentTime) : this.pausedAt;
  }

  /**
   * Starts playing `project` from `from` (mix seconds), with the decoded songs by song ID.
   * With `loop` set, playback repeats that stretch once it gets there (see loopPlan).
   */
  async play(project: Project, songs: Map<string, AudioBuffer>, from: number, loop: TimeRange | null = null): Promise<void> {
    this.stopSources();
    const ctx = audioContext();
    if (ctx.state !== 'running') await ctx.resume();
    const end = mixLength(project);
    if (from >= end) from = 0;
    const plan = loopPlan(from, end, loop);
    // A short lead so every clip is scheduled before its first sample is due.
    const startAt = ctx.currentTime + 0.05;
    this.schedule(project, songs, { at: startAt, from, to: plan.firstTo }, false, !!plan.loop);
    this.playing = true;

    const repeat = plan.loop;
    if (!repeat) {
      this.endTimer = window.setTimeout(() => this.finish(end), (end - from) * 1000 + 100);
      return;
    }
    let next = startAt + (plan.firstTo - from);
    const scheduleAhead = () => {
      while (next - ctx.currentTime < LOOK_AHEAD) {
        this.schedule(project, songs, { at: next, from: repeat.start, to: repeat.end }, true, true);
        next += repeat.end - repeat.start;
      }
      // Stretches that are over aren't needed to find the playhead, and their seam nodes can go
      // (one seam node per stretch, in the same order).
      const now = ctx.currentTime;
      while (this.segments.length > 2 && this.segments[1].at <= now) {
        this.segments.shift();
        this.seams.shift()?.disconnect();
      }
    };
    scheduleAhead();
    this.loopTimer = window.setInterval(scheduleAhead, 250);
  }

  /** Schedules one stretch of the mix; `seamIn` / `seamOut` add the short dip at a loop's seam. */
  private schedule(project: Project, songs: Map<string, AudioBuffer>, seg: Segment, seamIn: boolean, seamOut: boolean): void {
    const ctx = audioContext();
    const duration = seg.to - seg.from;
    const seam = ctx.createGain();
    seam.connect(ctx.destination);
    this.seams.push(seam);
    if (duration > 4 * SEAM) {
      if (seamIn) {
        seam.gain.setValueAtTime(0, seg.at);
        seam.gain.linearRampToValueAtTime(1, seg.at + SEAM);
      }
      if (seamOut) {
        seam.gain.setValueAtTime(1, seg.at + duration - SEAM);
        seam.gain.linearRampToValueAtTime(0, seg.at + duration);
      }
    }
    for (const play of clipsFrom(project, seg.from)) {
      if (play.delay >= duration) continue;
      const buffer = songs.get(play.clip.songId);
      if (!buffer) continue;
      // Fades: the clip's loudness over time, as straight lines between points.
      const gain = ctx.createGain();
      const begin = seg.at + play.delay;
      const into = play.offset - play.clip.srcIn;
      fadePoints(play.clip, into).forEach(([t, value], i) => {
        if (i === 0) gain.gain.setValueAtTime(value, begin);
        else gain.gain.linearRampToValueAtTime(value, begin + t);
      });
      gain.connect(seam);
      // Censored stretches play backward: the clip is played in forward and backward pieces, with
      // a 4 ms dip where they meet so the switch doesn't click.
      const length = Math.min(play.length, duration - play.delay);
      const censors = project.songs.find((s) => s.id === play.clip.songId)?.censors ?? [];
      const pieces = censorPieces(play.offset, play.offset + length, censors);
      pieces.forEach((piece, i) => {
        const source = ctx.createBufferSource();
        source.buffer = piece.censor ? reversed(buffer, piece.censor) : buffer;
        const at = begin + (piece.from - play.offset);
        const span = piece.to - piece.from;
        let out: AudioNode = gain;
        if (pieces.length > 1 && span > 4 * SEAM) {
          const dip = ctx.createGain();
          if (i > 0) {
            dip.gain.setValueAtTime(0, at);
            dip.gain.linearRampToValueAtTime(1, at + SEAM);
          }
          if (i < pieces.length - 1) {
            dip.gain.setValueAtTime(1, at + span - SEAM);
            dip.gain.linearRampToValueAtTime(0, at + span);
          }
          dip.connect(gain);
          out = dip;
        }
        source.connect(out);
        source.start(at, piece.censor ? piece.from - piece.censor.start : piece.from, span);
        source.onended = () => {
          source.disconnect();
          if (out !== gain) out.disconnect();
          this.sources.delete(source);
        };
        this.sources.add(source);
      });
    }
    this.segments.push(seg);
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
    window.clearInterval(this.loopTimer);
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    }
    for (const node of this.seams) node.disconnect();
    this.sources.clear();
    this.seams = [];
    this.segments = [];
    this.playing = false;
  }
}
