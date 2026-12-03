// The Fade button's dialog: set a picked clip's fade-in and fade-out lengths by number
// (the same thing as dragging the white dots on the clip).

import { useState } from 'react';
import { clipLength, type Clip } from '../project/project';

interface Props {
  clip: Clip;
  /** The clip's song speed (fades are in seconds as heard, so the clip's length depends on it). */
  speed: number;
  songName: string;
  onApply: (fadeIn: number, fadeOut: number) => void;
  onCancel: () => void;
}

export default function FadeDialog({ clip, speed, songName, onApply, onCancel }: Props) {
  const [fadeIn, setFadeIn] = useState(String(clip.fadeIn));
  const [fadeOut, setFadeOut] = useState(String(clip.fadeOut));
  const half = Math.floor((clipLength(clip, speed) / 2) * 10) / 10;
  const read = (text: string) => (Number.isFinite(Number(text)) ? Number(text) : 0);

  return (
    <div className="dlg-back" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        className="dlg"
        role="dialog"
        aria-label="Fades"
        // The project caps each fade at half the piece (setFades), so a bigger number isn't refused here.
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onApply(read(fadeIn), read(fadeOut));
        }}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      >
        <h2>Fades: {songName}</h2>
        <div className="dlg-body">
          <label className="field">
            Fade in
            <input className="num" type="number" min="0" max={half} step="0.5" value={fadeIn} autoFocus onChange={(e) => setFadeIn(e.target.value)} />
            <span className="muted">seconds</span>
          </label>
          <label className="field">
            Fade out
            <input className="num" type="number" min="0" max={half} step="0.5" value={fadeOut} onChange={(e) => setFadeOut(e.target.value)} />
            <span className="muted">seconds</span>
          </label>
          <p className="muted small" style={{ margin: 0 }}>
            0 = no fade. Each fade can be up to {half} seconds (half of this piece).
          </p>
        </div>
        <div className="dlg-foot">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            OK
          </button>
        </div>
      </form>
    </div>
  );
}
