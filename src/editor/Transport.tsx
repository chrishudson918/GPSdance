// The transport bar under the timeline (picked 2026-12-02, mockup /mockups/transport/): real-looking
// buttons without text, like REAPER's, and the clock as its own little display.
//   Back to start (W) · Rewind / Fast forward (hold, or hold ← / →) · Play / Stop (Space) · Loop (L)
// The buttons never take keyboard focus (EditorApp stops that), so Space always means Play / Stop.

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
      <div className="clock" title="Playhead position">
        <span className="clock-time">
          {formatTime(position, true)} <span className="clock-of">/ {formatTime(length, true)}</span>
        </span>
        <span className={playing || gliding ? 'clock-state live' : 'clock-state'}>{state}</span>
      </div>
    </div>
  );
}
