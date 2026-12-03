// The transport bar under the timeline (picked 2026-12-02, mockup /mockups/transport/): real-looking
// buttons without text, like REAPER's, and the clock as its own little display.
//   Back to start (W) · Rewind / Fast forward (hold, or hold ← / →) · Play / Stop (Space) · Loop (L)
// The buttons never take keyboard focus (EditorApp stops that), so Space always means Play / Stop.
// Piece 4: the clock shows the measure before the time (REAPER's 4.3.00), and after the clock come
// the click track's metronome button and its volume (listening only).

import type { PointerEvent } from 'react';
import { formatTime } from './format';
import { Icon } from './icons';

interface Props {
  enabled: boolean;
  playing: boolean;
  /** -1 while Rewind is held, 1 while Fast forward is held, 0 otherwise. */
  gliding: -1 | 0 | 1;
  loop: boolean;
  /** Whether the loop will actually be heard (a time selection exists). */
  hasSelection: boolean;
  position: number;
  length: number;
  onToStart: () => void;
  onPlay: () => void;
  onGlide: (direction: -1 | 1) => void;
  onGlideEnd: () => void;
  onLoop: () => void;
  /** Where the playhead is on the grid ("4.3.00"), or null without a BPM. */
  place: string | null;
  clickOn: boolean;
  /** The click volume slider, 0..1. */
  clickVolume: number;
  onClick: () => void;
  onClickVolume: (volume: number) => void;
}

export default function Transport(props: Props) {
  const { enabled, playing, gliding, loop, hasSelection, position, length } = props;

  /** Rewind and Fast forward work while the button is held down. */
  const hold = (direction: -1 | 1) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || !enabled) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      props.onGlide(direction);
    },
    onPointerUp: props.onGlideEnd,
    onPointerCancel: props.onGlideEnd,
  });

  const state =
    gliding === -1
      ? 'Rewinding'
      : gliding === 1
        ? 'Fast forward'
        : playing
          ? loop && hasSelection
            ? 'Playing · loop'
            : 'Playing'
          : 'Stopped';

  return (
    <div className="transport">
      <span className="tk-group">
        <button type="button" className="tk" onClick={props.onToStart} disabled={!enabled} title="Back to start (W)" aria-label="Back to start">
          <Icon name="toStart" size={18} />
        </button>
        <button type="button" className={gliding === -1 ? 'tk held' : 'tk'} {...hold(-1)} disabled={!enabled} title="Rewind (hold down, or hold the ← key)" aria-label="Rewind">
          <Icon name="rewind" size={18} />
        </button>
        <button type="button" className={gliding === 1 ? 'tk held' : 'tk'} {...hold(1)} disabled={!enabled} title="Fast forward (hold down, or hold the → key)" aria-label="Fast forward">
          <Icon name="forward" size={18} />
        </button>
      </span>
      <button
        type="button"
        className={playing ? 'tk round play live' : 'tk round play'}
        onClick={props.onPlay}
        disabled={!enabled}
        title={playing ? 'Stop (Space): goes back to where play started' : 'Play (Space)'}
        aria-label={playing ? 'Stop' : 'Play'}
      >
        <Icon name={playing ? 'stop' : 'play'} size={22} />
      </button>
      <button
        type="button"
        className={loop ? 'tk round on' : 'tk round'}
        onClick={props.onLoop}
        disabled={!enabled}
        title={`Loop the selected time (L): ${loop ? 'on' : 'off'}${hasSelection ? '' : ' (drag in the ruler to select time)'}`}
        aria-label="Loop"
        aria-pressed={loop}
      >
        <Icon name="loop" size={18} />
      </button>
      <div className="clock" title={props.place ? 'Playhead position: measure.beat, then the time' : 'Playhead position'}>
        <span className="clock-time">
          {props.place && <span className="clock-meas">{props.place}</span>}
          {formatTime(position, true)} <span className="clock-of">/ {formatTime(length, true)}</span>
        </span>
        <span className={playing || gliding ? 'clock-state live' : 'clock-state'}>{state}</span>
      </div>
      <button
        type="button"
        className={props.clickOn ? 'tk round on' : 'tk round'}
        onClick={props.onClick}
        disabled={!enabled}
        title={`Click track: a click on every beat, higher on each measure's first (${props.clickOn ? 'on' : 'off'}). For listening only: never saved or exported.`}
        aria-label="Click track"
        aria-pressed={props.clickOn}
      >
        <Icon name="metronome" size={18} />
      </button>
      <label className="click-vol" title="How loud the clicks are">
        Click
        <input
          type="range"
          aria-label="Click volume"
          min="0"
          max="100"
          value={Math.round(props.clickVolume * 100)}
          disabled={!enabled}
          onChange={(e) => props.onClickVolume(Number(e.target.value) / 100)}
          onPointerUp={(e) => e.currentTarget.blur()}
        />
      </label>
    </div>
  );
}
