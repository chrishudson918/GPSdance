// A song row's left header (piece 3, look picked 2026-12-02 from /mockups/speed-volume/: "look 3
// with the speed icon"). Three lines, stacked: the name; Volume (speaker icon, a slider 0-100%);
// Speed (dial icon, a − 100% + pill: 1% a click, held = repeats, click the number to type it).
// Double-click the slider or the speed number to put it back to 100%. A value other than 100%
// shows in yellow so a changed song stands out.
//
// Each change is one undo step: a whole slider drag, a whole hold of − / +, or a typed number.

import { useEffect, useRef, useState } from 'react';
import { MAX_SPEED, MIN_SPEED, type Song } from '../project/project';
import { formatTime } from './format';
import { Icon } from './icons';

/** How the header changes the project (EditorApp turns these into undo steps). */
export interface SongEdits {
  /** A change that goes on (a drag or a hold) begins; ends with onEnd. */
  onBegin: () => void;
  /** Shows a song change without an undo step yet (between onBegin and onEnd). */
  onVolume: (songId: string, volume: number) => void;
  onSpeed: (songId: string, speed: (current: number) => number) => void;
  onEnd: () => void;
}

/** Hold − / + : the first repeat after this long, then one every REPEAT_MS. */
const HOLD_MS = 400;
const REPEAT_MS = 80;

const percent = (v: number) => Math.round(v * 100);

interface Props {
  song: Song;
  color: string;
  /** The header's width, in pixels (the timeline's HEAD_WIDTH). */
  width: number;
  edits: SongEdits;
}

export default function SongHead({ song, color, width, edits }: Props) {
  const [typing, setTyping] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const holding = useRef(false);
  /** A click on the speed number waits a moment, in case it's the first half of a double-click. */
  const clickTimer = useRef<number | undefined>(undefined);
  /** Esc while typing: the number is dropped, not applied (the box's blur comes after). */
  const cancelled = useRef(false);
  const volume = percent(song.volume);
  const speed = percent(song.speed);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(clickTimer.current);
    },
    [],
  );

  /** A one-step change (typed number, double-click reset). */
  const once = (change: () => void) => {
    edits.onBegin();
    change();
    edits.onEnd();
  };

  function holdStart(step: number) {
    holding.current = true;
    edits.onBegin();
    const bump = () => edits.onSpeed(song.id, (s) => s + step / 100);
    bump();
    const repeat = () => {
      bump();
      timer.current = window.setTimeout(repeat, REPEAT_MS);
    };
    timer.current = window.setTimeout(repeat, HOLD_MS);
  }

  function holdEnd() {
    if (!holding.current) return;
    holding.current = false;
    window.clearTimeout(timer.current);
    edits.onEnd();
  }

  function finishTyping() {
    if (typing === null) return;
    if (cancelled.current) {
      cancelled.current = false;
      setTyping(null);
      return;
    }
    const value = Number(typing.replace('%', ''));
    setTyping(null);
    if (Number.isFinite(value) && typing.trim() !== '') once(() => edits.onSpeed(song.id, () => value / 100));
  }

  const pm = (step: number, label: string) => (
    <button
      type="button"
      className="sh-pm nofocus"
      aria-label={step < 0 ? 'Slower' : 'Faster'}
      disabled={step < 0 ? song.speed <= MIN_SPEED : song.speed >= MAX_SPEED}
      onPointerDown={(e) => e.button === 0 && holdStart(step)}
      onPointerUp={holdEnd}
      onPointerLeave={holdEnd}
      onPointerCancel={holdEnd}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          once(() => edits.onSpeed(song.id, (s) => s + step / 100));
        }
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="rowhead" style={{ width, ['--c' as string]: color }}>
      <div className="rh-name" title={`${song.name} · ${formatTime(song.duration)} long`}>
        <span className="dot" />
        {song.name}
      </div>
      <div className="sh-line" title="Volume (double-click: back to 100%)">
        <Icon name="volume" size={18} />
        <input
          type="range"
          className="sh-vol"
          aria-label="Volume"
          min="0"
          max="100"
          step="1"
          value={volume}
          onPointerDown={edits.onBegin}
          onChange={(e) => edits.onVolume(song.id, Number(e.target.value) / 100)}
          onPointerUp={(e) => {
            edits.onEnd();
            e.currentTarget.blur(); // so Space means Play / Stop again
          }}
          onKeyDown={edits.onBegin}
          onKeyUp={edits.onEnd}
          onBlur={edits.onEnd}
          onDoubleClick={() => once(() => edits.onVolume(song.id, 1))}
        />
        <span className={volume !== 100 ? 'sh-num changed' : 'sh-num'}>{volume}%</span>
      </div>
      <div className="sh-line" title="Speed, same pitch (double-click the number: back to 100%)">
        <Icon name="speed" size={18} />
        <span className="sh-pill">
          {pm(-1, '−')}
          {typing !== null ? (
            <input
              className="sh-type"
              aria-label="Speed in percent"
              value={typing}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setTyping(e.target.value)}
              onBlur={finishTyping}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  cancelled.current = true;
                  e.currentTarget.blur();
                }
              }}
            />
          ) : (
            <span
              className={speed !== 100 ? 'sh-num changed' : 'sh-num'}
              role="button"
              tabIndex={0}
              title="Click to type a speed (50-150%)"
              onClick={() => {
                window.clearTimeout(clickTimer.current);
                clickTimer.current = window.setTimeout(() => setTyping(String(speed)), 250);
              }}
              onKeyDown={(e) => e.key === 'Enter' && setTyping(String(speed))}
              onDoubleClick={() => {
                window.clearTimeout(clickTimer.current);
                once(() => edits.onSpeed(song.id, () => 1));
              }}
            >
              {speed}%
            </span>
          )}
          {pm(1, '+')}
        </span>
      </div>
    </div>
  );
}
