// Live playback of the project in the Editor: decoded songs plus the clip list, on the browser's
// audio clock. The playhead is read from that clock, so the picture and the sound never drift apart.
//
// Looping (src/audio/loop.ts): the mix is played in stretches ("segments"). Each pass of the loop
// is scheduled on the audio clock about a second before it's due, so there's no gap at the seam.
//
// Speed (piece 3): a song at 100% plays straight from its decoded audio. At any other speed each
// clip plays through a live speed tool (stretchVoice.ts), fed a piece at a time. Volume is a gain
// per clip that follows the song's slider and its Mute / Solo, and changes while playing without a
// restart (setLevels). After it, each song feeds its meter (two level readers, left and right).
//
// Click track (piece 4): while playing, clicks on the project's grid are scheduled a little ahead on
// the audio clock (like the loop), straight to the speakers: never into a meter or the export.
//
// Memory (docs/LESSONS.md, "Audio"): about 23 MB per decoded stereo minute. Step 1 holds one whole
// song (a 4-minute song is about 85 MB at 44.1 kHz); with many songs (step 2) only the parts in use
// may be kept.

import { censorPieces, clipsFrom, fadePoints, mixLength, volumeGain, type Censor, type Project } from '../project/project';
import { clicksIn } from './clicks';
import { loopPlan, mixTimeAt, type Segment, type TimeRange } from './loop';
import { SEAM } from './material';
import { STRETCH_LEAD, StretchVoice } from './stretchVoice';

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

// SEAM (from material.ts): a very short dip at a loop's seam or a censor's edge, so it doesn't click.
/** How far ahead of time the next pass of a loop is scheduled. */
const LOOK_AHEAD = 1;

/** A song's meter: its sound split into left and right, each read by a level reader. */
interface Meter {
  input: ChannelSplitterNode;
  sides: AnalyserNode[];
}
/** Samples read per side each frame (the smallest useful size: the meter is for the eye only). */
const METER_SAMPLES = 256;
const meterBuffer = new Float32Array(METER_SAMPLES);

/** How far ahead clicks are scheduled, and how often more are added. */
const CLICK_AHEAD = 0.3;
const CLICK_EVERY = 100; // ms

/** The click track's settings: on or off, its volume slider (0..1), and a beat's length in mix seconds (null: no BPM yet). */
export interface ClickTrack {
  on: boolean;
  volume: number;
  beat: number | null;
}

/** Who's heard (Mute / Solo, decided 2026-12-02: listening only, not part of the project). */
export type Heard = (songId: string) => boolean;

/** What one scheduled stretch of the mix holds: its loop-seam node and each clip's volume node. */
interface Scheduled {
  seam: AudioNode;
  volumes: { songId: string; node: GainNode }[];
}

export class Playback {
  /** One per scheduled stretch, in the same order as `segments`. */
  private scheduled: Scheduled[] = [];
  private sources = new Set<AudioBufferSourceNode>();
  /** Clips playing through the speed tool (songs not at 100%). */
  private voices = new Set<StretchVoice>();
  /** Goes up at every stop, so a speed tool that's ready after a stop is let go at once. */
  private generation = 0;
  private feedTimer: number | undefined;
  private heard: Heard = () => true;
  private meters = new Map<string, Meter>();
  private segments: Segment[] = [];
  private pausedAt = 0;
  private playing = false;
  private endTimer: number | undefined;
  private loopTimer: number | undefined;
  private clickTimer: number | undefined;
  private clickTrack: ClickTrack = { on: false, volume: CLICK_VOLUME, beat: null };
  /** All clicks go through this, so turning the click track off or down is heard at once. */
  private clickGain: GainNode | undefined;
  /** Audio time up to which clicks have been scheduled. */
  private clicksUntil = 0;
  private clickNodes = new Set<OscillatorNode>();
  private played: Project | null = null;

  /** Called when playback stops by itself at the end of the mix. */
  onEnded: () => void = () => {};

  get isPlaying(): boolean {
    return this.playing;
  }

  /** The project as it was when play last started (null before the first play). */
  get playedProject(): Project | null {
    return this.played;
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
    this.played = project;
    const ctx = audioContext();
    if (ctx.state !== 'running') await ctx.resume();
    const end = mixLength(project);
    if (from >= end) from = 0;
    const plan = loopPlan(from, end, loop);
    // A short lead so every clip is scheduled before its first sample is due; longer when a song
    // plays through the speed tool, which needs a head start.
    const stretched = project.songs.some((s) => s.speed !== 1);
    const startAt = ctx.currentTime + (stretched ? STRETCH_LEAD : 0.05);
    if (stretched) this.feedTimer = window.setInterval(() => this.feedVoices(), 250);
    this.schedule(project, songs, { at: startAt, from, to: plan.firstTo }, false, !!plan.loop);
    this.playing = true;
    this.clicksUntil = 0;
    this.scheduleClicks();
    this.clickTimer = window.setInterval(() => this.scheduleClicks(), CLICK_EVERY);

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
      // Stretches that are over aren't needed to find the playhead, and their nodes can go
      // (one entry per stretch, in the same order).
      const now = ctx.currentTime;
      while (this.segments.length > 2 && this.segments[1].at <= now) {
        this.segments.shift();
        this.scheduled.shift()?.seam.disconnect();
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
    const entry: Scheduled = { seam, volumes: [] };
    this.scheduled.push(entry);
    const generation = this.generation;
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
      const song = project.songs.find((s) => s.id === play.clip.songId);
      // Volume: the song's slider (and Mute / Solo), changed live by setLevels.
      const volume = ctx.createGain();
      volume.gain.value = this.heard(play.clip.songId) ? volumeGain(song?.volume ?? 1) : 0;
      volume.connect(seam);
      volume.connect(this.meter(play.clip.songId).input);
      entry.volumes.push({ songId: play.clip.songId, node: volume });
      // Fades: the clip's loudness over time, as straight lines between points (timeline seconds).
      const gain = ctx.createGain();
      const begin = seg.at + play.delay;
      fadePoints(play.clip, play.into, play.speed).forEach(([t, value], i) => {
        if (i === 0) gain.gain.setValueAtTime(value, begin);
        else gain.gain.linearRampToValueAtTime(value, begin + t);
      });
      gain.connect(volume);
      const length = Math.min(play.length, duration - play.delay);
      const censors = song?.censors ?? [];
      if (play.speed !== 1) {
        // Through the speed tool, fed the song as heard (censored stretches already backward).
        void StretchVoice.create(ctx, buffer, censors, play.offset, length * play.speed, begin, play.speed, gain).then(
          (voice) => (generation === this.generation ? this.voices.add(voice) : voice.stop()),
          (err: unknown) => console.error('Speed tool failed to start', err),
        );
        continue;
      }
      // Censored stretches play backward: the clip is played in forward and backward pieces, with
      // a 4 ms dip where they meet so the switch doesn't click.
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

  /** Keeps the speed tools fed ahead of what they're playing, and lets go of finished ones. */
  private feedVoices(): void {
    const now = audioContext().currentTime;
    for (const voice of this.voices) {
      if (voice.doneAt(now)) {
        voice.stop();
        this.voices.delete(voice);
      } else void voice.feed(voice.playedAt(now));
    }
  }

  /**
   * Follows each song's Volume slider and Mute / Solo while playing (a quick glide, so a drag
   * doesn't crackle), and remembers who's heard for what plays next.
   */
  setLevels(project: Project, heard: Heard): void {
    this.heard = heard;
    const now = audioContext().currentTime;
    for (const { volumes } of this.scheduled) {
      for (const { songId, node } of volumes) {
        const song = project.songs.find((s) => s.id === songId);
        if (song) node.gain.setTargetAtTime(heard(songId) ? volumeGain(song.volume) : 0, now, 0.02);
      }
    }
  }

  /** Changes the click track; heard at once (a click already scheduled is silenced when it's turned off). */
  setClickTrack(track: ClickTrack): void {
    this.clickTrack = track;
    if (this.clickGain) this.clickGain.gain.setTargetAtTime(clickLevel(track), audioContext().currentTime, 0.01);
  }

  /** Schedules the clicks due in the next moment, across every stretch of the mix (loop passes too). */
  private scheduleClicks(): void {
    const ctx = audioContext();
    const horizon = ctx.currentTime + CLICK_AHEAD;
    const { on, beat } = this.clickTrack;
    if (on && beat) {
      if (!this.clickGain) {
        this.clickGain = ctx.createGain();
        this.clickGain.connect(ctx.destination);
      }
      this.clickGain.gain.value = clickLevel(this.clickTrack);
      for (const seg of this.segments) {
        for (const click of clicksIn(seg, this.clicksUntil, horizon, beat)) this.click(click.at, click.accent);
      }
    }
    this.clicksUntil = horizon;
  }

  /** One short beep: higher on a measure's first beat. */
  private click(at: number, accent: boolean): void {
    const ctx = audioContext();
    const tone = ctx.createOscillator();
    // A square wave: brighter and punchier than a plain beep, so it cuts through loud music
    // (the user, 2026-12-02: "the click needs to get much louder").
    tone.type = 'square';
    tone.frequency.value = accent ? 1760 : 1100;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(1, at + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    tone.connect(env).connect(this.clickGain!);
    tone.start(at);
    tone.stop(at + 0.06);
    tone.onended = () => {
      env.disconnect();
      this.clickNodes.delete(tone);
    };
    this.clickNodes.add(tone);
  }

  /** A song's meter, made the first time it's needed and kept (a few small nodes per song). */
  private meter(songId: string): Meter {
    let meter = this.meters.get(songId);
    if (!meter) {
      const ctx = audioContext();
      const input = ctx.createChannelSplitter(2);
      const sides = [0, 1].map((side) => {
        const reader = ctx.createAnalyser();
        reader.fftSize = METER_SAMPLES;
        input.connect(reader, side);
        return reader;
      });
      meter = { input, sides };
      this.meters.set(songId, meter);
    }
    return meter;
  }

  /**
   * The loudest sample each song's meter heard just now, left and right (0..1). Read once per
   * screen frame while playing. (A splitter always takes two channels in, so a one-channel song
   * shows the same on both sides.)
   */
  levels(): Map<string, [number, number]> {
    const out = new Map<string, [number, number]>();
    for (const [songId, { sides }] of this.meters) {
      const [left, right] = sides.map((reader) => {
        reader.getFloatTimeDomainData(meterBuffer);
        let peak = 0;
        for (let i = 0; i < METER_SAMPLES; i++) {
          const v = Math.abs(meterBuffer[i]);
          if (v > peak) peak = v;
        }
        return peak;
      });
      out.set(songId, [left, right]);
    }
    return out;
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
    window.clearInterval(this.feedTimer);
    window.clearInterval(this.clickTimer);
    for (const tone of this.clickNodes) {
      tone.onended = null;
      try {
        tone.stop();
      } catch {
        // Already stopped.
      }
      tone.disconnect();
    }
    this.clickNodes.clear();
    this.generation++;
    for (const voice of this.voices) voice.stop();
    this.voices.clear();
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    }
    for (const { seam } of this.scheduled) seam.disconnect();
    this.sources.clear();
    this.scheduled = [];
    this.segments = [];
    this.playing = false;
  }
}

/** How loud the clicks are for the click-volume slider (squared, like Volume; at most half of full scale). */
/** The click slider's starting spot: 80% of the way up (full volume squared, so about 0.64). */
export const CLICK_VOLUME = 0.8;

/** The slider (0..1) as a gain: full volume at the top; squared so the slider's low end is usable. */
const clickLevel = ({ on, volume }: ClickTrack): number => (on ? volume * volume : 0);
