// A song row's left header (piece 3; look picked 2026-12-02 from /mockups/speed-volume/, then
// changed the same day: Speed became a slider too). Three lines, stacked: the name; Volume (speaker
// icon, a slider 0-100%, its value on the right); Speed (dial icon, a slider 50-100% in 10% steps,
// its value on the right: click the value to type any whole percentage; outside 50-100 = 100%). Double-click a slider to put it
// back to 100%. A value other than 100% shows in yellow so a changed song stands out.
//
// Each change is one undo step: a whole slider drag or a typed number.
//
// Under Speed, the BPM chip (piece 4, /mockups/bpm-grid/, picked 2026-12-02): the BPM the app found
// when the song was opened ("Finding BPM…" meanwhile). It doesn't move with Speed (the grid does).
// Click it to type a fix: 40-250, anything else changes nothing.
//
// On the right, like REAPER (layout 1 of /mockups/mute-solo/, picked 2026-12-02): a level meter
// (left and right bars, what's heard) and Mute over Solo. Mute and Solo are for listening only:
// not saved, not undo steps, not in the export. The meter is filled in by EditorApp's frame loop,
// which sets each bar's --level directly (no React redraw per frame).

import { useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import { formatBpm, typedBpm } from '../project/grid';
import { MAX_SPEED, MIN_SPEED, typedSpeed, type Song } from '../project/project';
import { formatTime } from './format';
import { Icon } from './icons';

/** How the header changes the project (EditorApp turns these into undo steps). */
export interface SongEdits {
  /** A change that goes on (a slider drag) begins; ends with onEnd. */
  onBegin: () => void;
  /** Show a song change without an undo step yet (between onBegin and onEnd). */
  onVolume: (songId: string, volume: number) => void;
  onSpeed: (songId: string, speed: number) => void;
  onEnd: () => void;
  /** A BPM typed on the chip (one undo step by itself). */
  onBpm: (songId: string, bpm: number) => void;
}

/** Where finding the song's BPM is: still going, done (song.bpm is set), or failed (song.bpm stays null). */
export type BpmStatus = 'finding' | 'done' | 'failed';

/** The speed slider's steps (decided 2026-12-02); a typed speed can be any whole percent. */
const SPEED_STEP = 10;

const percent = (v: number) => Math.round(v * 100);

interface Props {
  song: Song;
  color: string;
  mute: boolean;
  solo: boolean;
  onMute: () => void;
  onSolo: () => void;
  /** The header's width, in pixels (the timeline's HEAD_WIDTH). */
  width: number;
  edits: SongEdits;
  bpmStatus: BpmStatus;
}

export default function SongHead({ song, color, mute, solo, onMute, onSolo, width, edits, bpmStatus }: Props) {
  const [typing, setTyping] = useState<string | null>(null);
  const [typingBpm, setTypingBpm] = useState<string | null>(null);
  /** True while the BPM typing box is open (closed once, by Enter, Esc or leaving it). */
  const bpmOpen = useRef(false);
  /** True while the typing box is open (Enter, Esc and leaving the box each close it once). */
  const open = useRef(false);
  const volume = percent(song.volume);
  const speed = percent(song.speed);

  /** A one-step change (typed number, double-click reset). */
  const once = (change: () => void) => {
    edits.onBegin();
    change();
    edits.onEnd();
  };

  function startTyping() {
    open.current = true;
    setTyping(String(speed));
  }

  /** Closes the typing box; with `apply`, the typed speed is set (see typedSpeed: outside 50-100 = 100%). */
  function finishTyping(apply: boolean, text: string) {
    if (!open.current) return;
    open.current = false;
    setTyping(null);
    const value = Number(text.replace('%', '').trim());
    // Text that isn't a number changes nothing; a number outside 50-100 means 100%.
    if (apply && text.trim() !== '' && Number.isFinite(value)) once(() => edits.onSpeed(song.id, typedSpeed(value)));
  }

  function startTypingBpm() {
    bpmOpen.current = true;
    setTypingBpm(song.bpm === null ? '' : formatBpm(song.bpm));
  }

  /** Closes the BPM box; with `apply`, a BPM of 40-250 is set (anything else changes nothing). */
  function finishTypingBpm(apply: boolean, text: string) {
    if (!bpmOpen.current) return;
    bpmOpen.current = false;
    setTypingBpm(null);
    const bpm = typedBpm(text);
    if (apply && bpm !== null && bpm !== song.bpm) edits.onBpm(song.id, bpm);
  }

  /** What every slider shares: a drag (or arrow keys) is one undo step, and it never keeps focus. */
  const sliderEvents = (reset: () => void) => ({
    onPointerDown: edits.onBegin,
    onPointerUp: (e: PointerEvent<HTMLInputElement>) => {
      edits.onEnd();
      e.currentTarget.blur(); // so Space means Play / Stop again
    },
    onKeyDown: edits.onBegin,
    onKeyUp: edits.onEnd,
    onBlur: (_: FocusEvent<HTMLInputElement>) => edits.onEnd(),
    onDoubleClick: () => once(reset),
  });

  return (
    <div className="rowhead" style={{ width, ['--c' as string]: color }}>
      <div className="sh-main">
        <div className="rh-name" title={`${song.name} · ${formatTime(song.duration)} long`}>
          <span className="dot" />
          {song.name}
        </div>
        <div className="sh-line" title="Volume (double-click the slider: back to 100%)">
          <Icon name="volume" size={18} />
          <input
            type="range"
            className="sh-slider"
            aria-label="Volume"
            min="0"
            max="100"
            step="1"
            value={volume}
            onChange={(e) => edits.onVolume(song.id, Number(e.target.value) / 100)}
            {...sliderEvents(() => edits.onVolume(song.id, 1))}
          />
          <span className={volume !== 100 ? 'sh-num changed' : 'sh-num'}>{volume}%</span>
        </div>
        <div className="sh-line" title="Speed, same pitch (double-click the slider: back to 100%)">
          <Icon name="speed" size={18} />
          <input
            type="range"
            className="sh-slider"
            aria-label="Speed"
            min={percent(MIN_SPEED)}
            max={percent(MAX_SPEED)}
            step={SPEED_STEP}
            value={speed}
            onChange={(e) => edits.onSpeed(song.id, Number(e.target.value) / 100)}
            {...sliderEvents(() => edits.onSpeed(song.id, 1))}
          />
          {typing !== null ? (
            <input
              className="sh-type"
              aria-label="Speed in percent"
              value={typing}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setTyping(e.target.value)}
              onBlur={(e) => finishTyping(true, e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') finishTyping(true, e.currentTarget.value);
                if (e.key === 'Escape') finishTyping(false, '');
              }}
            />
          ) : (
            <span
              className={speed !== 100 ? 'sh-num sh-click changed' : 'sh-num sh-click'}
              role="button"
              tabIndex={0}
              title="Click to type a speed (50-100%)"
              onClick={startTyping}
              onKeyDown={(e) => e.key === 'Enter' && startTyping()}
            >
              {speed}%
            </span>
          )}
        </div>
        <div className="sh-line">
          {typingBpm !== null ? (
            <span className="bpm-chip">
              <Icon name="note" size={13} />
              <input
                className="sh-type bpm-type"
                aria-label="BPM"
                value={typingBpm}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setTypingBpm(e.target.value)}
                onBlur={(e) => finishTypingBpm(true, e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') finishTypingBpm(true, e.currentTarget.value);
                  if (e.key === 'Escape') finishTypingBpm(false, '');
                }}
              />
              BPM
            </span>
          ) : bpmStatus === 'finding' ? (
            <span className="bpm-chip busy">
              <Icon name="note" size={13} />
              Finding BPM…
            </span>
          ) : (
            <span
              className={song.bpm === null ? 'bpm-chip missing' : 'bpm-chip'}
              role="button"
              tabIndex={0}
              title={
                song.bpm === null
                  ? "The app couldn't find a steady beat. Click to type the BPM."
                  : 'The BPM the app found when the song was opened. Click to type a fix (40-250).'
              }
              onClick={startTypingBpm}
              onKeyDown={(e) => e.key === 'Enter' && startTypingBpm()}
            >
              <Icon name="note" size={13} />
              {song.bpm === null ? 'BPM?' : `${formatBpm(song.bpm)} BPM`}
            </span>
          )}
        </div>
      </div>
      <div className="sh-side">
        <div className="meter" data-meter={song.id} aria-hidden="true">
          <div className="meter-bar" />
          <div className="meter-bar" />
        </div>
        <div className="sh-ms">
          <button
            type="button"
            className={mute ? 'ms m on' : 'ms m'}
            onClick={onMute}
            title="Mute: don't hear this song (listening only)"
            aria-pressed={mute}
          >
            M
          </button>
          <button
            type="button"
            className={solo ? 'ms s on' : 'ms s'}
            onClick={onSolo}
            title="Solo: hear only the soloed songs (listening only)"
            aria-pressed={solo}
          >
            S
          </button>
        </div>
      </div>
    </div>
  );
}
