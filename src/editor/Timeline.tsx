// The timeline (option A, docs/design/editor.md): a time ruler on top, one row per song with its
// name beside it, the song's clips drawn as waveforms, and the playhead.
//
// Mouse: click the ruler or an empty part of a row to move the playhead; drag in the ruler to
// select time (for Loop). Click a clip to pick it (and move the playhead there). On a clip, like
// REAPER (decided 2026-12-02): drag a top corner inward to make a fade, drag a fade's faint white
// line to change its length, drag a side to trim, drag anywhere else (fades included) to move.
// The pointer shows which one a drag will do. The Editor turns drags into edits (EditorApp.tsx).
// Censored stretches (played backward) show red stripes and a red name strip; click one to pick
// it, then drag its white edges to adjust it.
// The project's grid (piece 4): measure numbers in the ruler under the time, and grid lines across
// the rows behind the pieces. With Snap on, clicking or selecting time lands on a grid line (the
// Editor snaps the drags of pieces).
// Zoom (2026-12-02): the mouse wheel over the waveforms or the ruler zooms in time around the
// playhead; Ctrl + wheel makes all rows taller or shorter; Shift + wheel moves sideways (the
// browser does that); the wheel over the song headers scrolls up and down. The math is in zoom.ts.

import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { TimeRange } from '../audio/loop';
import { peakBetween, type Peaks } from '../audio/peaks';
import { BEATS_PER_MEASURE, beatLength, gridDensity, type GridSize } from '../project/grid';
import { clipLength, mixLength, volumeGain, type Censor, type Clip, type Project, type Song } from '../project/project';
import { formatTime, rulerStep } from './format';
import SongHead, { type BpmStatus, type SongEdits } from './SongHead';
import { fitSelection, wheelFactor, zoomRows, zoomTime } from './zoom';

/** 260 px since the meter and Mute / Solo came in (was 220), so the sliders aren't squeezed. */
export const HEAD_WIDTH = 260;
/** The ruler's height (editor.css, .ruler-row). */
const RULER_HEIGHT = 44;
const CLIP_TOP = 18; // the colored name bar on each clip
/** Canvases are drawn in tiles no wider than this (browsers limit a canvas's size). */
const TILE_WIDTH = 2048;
/** A press that moves less than this many pixels is a click, not a drag. */
const DRAG_START = 3;
/** Clip hot spots, in pixels: the top corners (fades), the sides (trim), around a fade's line. */
const CORNER = 14;
const SIDE = 8;
const FADE_LINE = 5;

/** Bright song colors on the dark background (option A). */
export const SONG_COLORS = ['#4f8cff', '#ff9f43', '#2ed47a', '#c86bfa', '#ff5e7e', '#22c7d6'];

/** What the toolbar's zoom buttons call (Timeline fills it in). */
export interface TimelineControls {
  /** Zoom in time by this much, around the playhead. */
  zoomBy: (factor: number) => void;
  /** The time selection fills the width; the songs with audio in it fill the height. */
  fitSelection: () => void;
}

/** What part of a clip is being dragged. */
export type DragKind = 'move' | 'trimStart' | 'trimEnd' | 'fadeIn' | 'fadeOut' | 'censorStart' | 'censorEnd';

interface Props {
  project: Project;
  peaks: Map<string, Peaks>;
  /** Zoom: pixels per second of the mix. */
  pixelsPerSecond: number;
  /** Height of every song row, in pixels (110 normally; Ctrl + wheel and Fit selection change it). */
  rowHeight: number;
  /** A new zoom or row height (the Editor keeps them). */
  onView: (pixelsPerSecond: number, rowHeight: number) => void;
  /** Filled in with the zoom buttons' actions. */
  controls: RefObject<TimelineControls | null>;
  position: number;
  /** Keep the playhead in view (while playing or rewinding / fast forwarding). */
  follow: boolean;
  /** The time selection, if any. */
  selection: TimeRange | null;
  selectedId: string | null;
  /** The picked censored stretch, if any. */
  censorId: string | null;
  onSeek: (seconds: number) => void;
  onPickCensor: (censorId: string | null) => void;
  /** A time selection being dragged in the ruler; `done` once the mouse is let go. */
  onSelectTime: (range: TimeRange, done: boolean) => void;
  onSelect: (clipId: string | null) => void;
  onDragStart: () => void;
  /** `by` = seconds the mouse has moved since the drag began (not since the last call). */
  onDrag: (kind: DragKind, clipId: string, by: number, censorId: string | null) => void;
  onDragEnd: () => void;
  /** Volume and Speed in each song's header. */
  songEdits: SongEdits;
  /** Mute and Solo (listening only): which songs have each turned on. */
  muted: Set<string>;
  soloed: Set<string>;
  onToggleListen: (songId: string, which: 'mute' | 'solo') => void;
  /** Where finding each song's BPM is (by song ID). */
  bpmStatus: Map<string, BpmStatus>;
  /** The grid's BPM as heard (null: no BPM yet, no grid) and its size. */
  gridBpm: number | null;
  gridSize: GridSize;
  /** A clicked or selected time, put on the nearest grid line when Snap is on (as it is otherwise). */
  snap: (seconds: number) => number;
}

export default function Timeline(props: Props) {
  const { project, peaks, pixelsPerSecond: pps, rowHeight, position, follow, selection, selectedId, onSeek, onSelect } = props;
  const scroller = useRef<HTMLDivElement>(null);
  /** Where to scroll once a new zoom or row height has been drawn. */
  const pendingScroll = useRef<{ left?: number; top?: number } | null>(null);
  /** Heard, like REAPER: with any song soloed only soloed songs are; otherwise every song not muted. */
  const isHeard = (songId: string) => (props.soloed.size > 0 ? props.soloed.has(songId) : !props.muted.has(songId));
  /** A press in the ruler: a click moves the playhead, a drag selects time. */
  const rulerPress = useRef<{ x0: number; t0: number; moved: boolean } | null>(null);
  const end = mixLength(project);
  // A minute of empty space after the mix, and at least the width of the screen.
  const viewWidth = (scroller.current?.clientWidth ?? 1000) - HEAD_WIDTH;
  const total = Math.max(end + 60, viewWidth / pps);
  const width = Math.ceil(total * pps);

  // Keep the playhead in view: while playing, page forward when it reaches the right edge; when it
  // jumps (W, Stop, a Speed change), scroll to it if it's off screen (the user, 2026-12-02). A zoom
  // alone doesn't scroll to it: zooming keeps the middle still when the playhead is off screen.
  const lastPosition = useRef(position);
  useEffect(() => {
    const el = scroller.current;
    const moved = position !== lastPosition.current;
    lastPosition.current = position;
    if (!el || (!follow && !moved)) return;
    const x = position * pps;
    const visible = el.clientWidth - HEAD_WIDTH;
    if (x > el.scrollLeft + visible - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 40);
  }, [position, follow, pps]);

  /** Change the zoom and/or row height, then scroll to `left` / `top` once they're drawn. */
  function setView(next: { pps?: number; rowHeight?: number; left?: number; top?: number }) {
    const el = scroller.current;
    if (!el) return;
    const nextPps = next.pps ?? pps;
    const nextRow = next.rowHeight ?? rowHeight;
    if (nextPps === pps && nextRow === rowHeight) {
      if (next.left !== undefined) el.scrollLeft = next.left;
      if (next.top !== undefined) el.scrollTop = next.top;
      return;
    }
    pendingScroll.current = { left: next.left, top: next.top };
    props.onView(nextPps, nextRow);
  }

  useLayoutEffect(() => {
    const el = scroller.current;
    const scroll = pendingScroll.current;
    pendingScroll.current = null;
    if (!el || !scroll) return;
    if (scroll.left !== undefined) el.scrollLeft = scroll.left;
    if (scroll.top !== undefined) el.scrollTop = scroll.top;
  }, [pps, rowHeight]);

  /** The waveform area's size on screen (not the song headers or the ruler). */
  const viewSize = (el: HTMLDivElement) => ({ width: el.clientWidth - HEAD_WIDTH, height: el.clientHeight - RULER_HEIGHT });

  function zoomBy(factor: number) {
    const el = scroller.current;
    if (!el) return;
    const next = zoomTime({ pps, scrollLeft: el.scrollLeft, width: viewSize(el).width }, factor, position);
    setView({ pps: next.pps, left: next.scrollLeft });
  }

  function fitToSelection() {
    const el = scroller.current;
    if (!el || !selection) return;
    const rowsIn = project.songs.flatMap((song, i) =>
      project.clips.some(
        (c) => c.songId === song.id && c.start < selection.end && c.start + clipLength(c, song.speed) > selection.start,
      )
        ? [i]
        : [],
    );
    const { width, height } = viewSize(el);
    const fit = fitSelection(selection, rowsIn, width, height);
    setView({ pps: fit.pps, rowHeight: fit.rowHeight, left: fit.scrollLeft, top: fit.scrollTop });
  }

  // The toolbar's buttons and the wheel use the latest of these (they change every render).
  const actions = useRef({ zoomBy, fitToSelection, setView, rowHeight });
  actions.current = { zoomBy, fitToSelection, setView, rowHeight };
  useEffect(() => {
    props.controls.current = {
      zoomBy: (factor) => actions.current.zoomBy(factor),
      fitSelection: () => actions.current.fitToSelection(),
    };
  }, [props.controls]);

  // The mouse wheel. A native listener, since React's wheel events can't stop the page from scrolling.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      const factor = wheelFactor(event.deltaY, event.deltaMode);
      if (event.ctrlKey) {
        // All rows taller or shorter (and not the browser's page zoom).
        event.preventDefault();
        const { height } = viewSize(el);
        const mouseY = event.clientY - el.getBoundingClientRect().top - RULER_HEIGHT;
        const next = zoomRows(actions.current.rowHeight, factor, el.scrollTop, mouseY, height);
        actions.current.setView({ rowHeight: next.rowHeight, top: next.scrollTop });
        return;
      }
      if (event.shiftKey) return; // the browser moves sideways
      if (event.target instanceof Element && event.target.closest('.rowhead, .corner')) return; // scroll up/down
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return; // a trackpad swiping sideways
      event.preventDefault();
      actions.current.zoomBy(factor);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const timeAt = (event: PointerEvent<HTMLElement>) =>
    props.snap(Math.max(0, (event.clientX - event.currentTarget.getBoundingClientRect().left) / pps));
  const gridLines = props.gridBpm ? gridBackground(props.gridBpm, props.gridSize, pps) : undefined;

  function rulerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    rulerPress.current = { x0: event.clientX, t0: timeAt(event), moved: false };
  }

  function rulerMove(event: PointerEvent<HTMLDivElement>) {
    const press = rulerPress.current;
    if (!press) return;
    if (!press.moved && Math.abs(event.clientX - press.x0) < DRAG_START) return;
    press.moved = true;
    const t = timeAt(event);
    props.onSelectTime({ start: Math.min(press.t0, t), end: Math.max(press.t0, t) }, false);
  }

  function rulerUp(event: PointerEvent<HTMLDivElement>) {
    const press = rulerPress.current;
    if (!press) return;
    rulerPress.current = null;
    if (!press.moved) return onSeek(press.t0);
    const t = timeAt(event);
    props.onSelectTime({ start: Math.min(press.t0, t), end: Math.max(press.t0, t) }, true);
  }

  function seekFromClick(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    onSeek(timeAt(event));
  }

  return (
    <div className="tl-scroll" ref={scroller}>
      <div className="tl-inner" style={{ width: HEAD_WIDTH + width }}>
        <div className="ruler-row">
          <div className="corner" style={{ width: HEAD_WIDTH }} />
          <div
            className="ruler"
            style={{ width }}
            onPointerDown={rulerDown}
            onPointerMove={rulerMove}
            onPointerUp={rulerUp}
            onPointerCancel={rulerUp}
            title="Click to move the playhead, drag to select time"
          >
            {selection && (
              <div className="sel-band" style={{ left: selection.start * pps, width: (selection.end - selection.start) * pps }} />
            )}
            <Ruler total={total} pps={pps} />
            {props.gridBpm && <Measures total={total} pps={pps} bpm={props.gridBpm} />}
            <div className="ph-head" style={{ left: position * pps }} />
          </div>
        </div>

        {project.songs.map((song, i) => (
          <div className={isHeard(song.id) ? 'row' : 'row silent'} key={song.id} style={{ height: rowHeight }}>
            <SongHead
              song={song}
              color={SONG_COLORS[i % SONG_COLORS.length]}
              mute={props.muted.has(song.id)}
              solo={props.soloed.has(song.id)}
              onMute={() => props.onToggleListen(song.id, 'mute')}
              onSolo={() => props.onToggleListen(song.id, 'solo')}
              width={HEAD_WIDTH}
              edits={props.songEdits}
              bpmStatus={props.bpmStatus.get(song.id) ?? 'done'}
            />
            <div
              className={gridLines ? 'lane grid' : 'lane'}
              style={{ width, ['--grid' as string]: gridLines }}
              onPointerDown={(event) => {
                onSelect(null);
                seekFromClick(event);
              }}
            >
              {project.clips
                .filter((clip) => clip.songId === song.id)
                .map((clip) => (
                  <ClipView
                    key={clip.id}
                    clip={clip}
                    song={song}
                    peaks={peaks.get(song.id)}
                    pps={pps}
                    color={SONG_COLORS[i % SONG_COLORS.length]}
                    selected={clip.id === selectedId}
                    timeline={props}
                  />
                ))}
              {/* The grid again, over the waveforms, so the "1" can be lined up with a measure line. */}
              {gridLines && <div className="grid-over" style={{ ['--grid' as string]: gridLines }} />}
            </div>
          </div>
        ))}

        {selection && (
          <div
            className="sel-tint"
            style={{
              left: HEAD_WIDTH + selection.start * pps,
              width: (selection.end - selection.start) * pps,
              height: project.songs.length * (rowHeight + 1),
            }}
          />
        )}
        <div
          className="ph-line"
          style={{ left: HEAD_WIDTH + position * pps, height: project.songs.length * (rowHeight + 1) }}
        />
      </div>
    </div>
  );
}

/**
 * The grid lines across a row, as repeating stripes (no element per line): measures brightest, then
 * beats, then the grid size's lines. Lines closer than about 6 px are left out (gridDensity).
 */
function gridBackground(bpm: number, size: GridSize, pps: number): string {
  const { step, beat, labelEvery } = gridDensity(bpm, size, pps);
  const beatPx = beatLength(bpm) * pps;
  const measurePx = beatPx * BEATS_PER_MEASURE;
  const stripes = (period: number, color: string) => `repeating-linear-gradient(to right, ${color} 0 1px, transparent 1px ${period}px)`;
  const layers = [stripes(measurePx * (measurePx >= 6 ? 1 : labelEvery), 'rgba(255,255,255,.22)')];
  if (beat) layers.push(stripes(beatPx, 'rgba(255,255,255,.09)'));
  if (step && step * pps < beatPx - 0.5) layers.push(stripes(step * pps, 'rgba(255,255,255,.045)'));
  return layers.join(', ');
}

/** Measure numbers in the ruler, under the time (only as many as fit), and a short tick per beat. */
const Measures = memo(function Measures({ total, pps, bpm }: { total: number; pps: number; bpm: number }) {
  const { beat: showBeats, labelEvery } = gridDensity(bpm, '1/4', pps);
  const beat = beatLength(bpm);
  const marks = [];
  for (let k = 0; k * beat <= total; k++) {
    const left = k * beat * pps;
    if (k % (BEATS_PER_MEASURE * labelEvery) === 0) {
      marks.push(
        <div key={k} className="mtick" style={{ left }}>
          {k / BEATS_PER_MEASURE + 1}
        </div>,
      );
    } else if (showBeats) marks.push(<div key={k} className="btick" style={{ left }} />);
  }
  return <>{marks}</>;
});

const Ruler = memo(function Ruler({ total, pps }: { total: number; pps: number }) {
  const { major, minor } = rulerStep(pps);
  const ticks = [];
  for (let i = 0; i * minor <= total; i++) {
    const t = i * minor;
    const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    ticks.push(
      <div key={i} className={isMajor ? 'tick' : 'tick minor'} style={{ left: t * pps }}>
        {isMajor ? formatTime(t) : ''}
      </div>,
    );
  }
  return <>{ticks}</>;
});

interface ClipProps {
  clip: Clip;
  song: Song;
  peaks: Peaks | undefined;
  pps: number;
  color: string;
  selected: boolean;
  /** The timeline's callbacks (for picking, dragging and moving the playhead). */
  timeline: Props;
}

function ClipView({ clip, song, peaks, pps, color, selected, timeline }: ClipProps) {
  const drag = useRef<{ kind: DragKind; x0: number; moved: boolean; censorId: string | null } | null>(null);
  /** What a drag from under the pointer would do (sets the pointer's look). */
  const [hover, setHover] = useState<DragKind>('move');
  const speed = song.speed;
  const width = Math.max(4, clipLength(clip, speed) * pps);
  const height = timeline.rowHeight - 8 - 2 - CLIP_TOP;
  const fadeIn = clip.fadeIn * pps;
  const fadeOut = clip.fadeOut * pps;
  /** Song seconds → pixels from the clip's left edge (a timeline second plays `speed` song seconds). */
  const xOf = (t: number) => ((t - clip.srcIn) / speed) * pps;

  // The censored stretches seen in this clip, in pixels from its left edge.
  const shown = song.censors
    .filter((c) => c.end > clip.srcIn && c.start < clip.srcOut)
    .map((c) => ({ censor: c, x1: xOf(Math.max(c.start, clip.srcIn)), x2: xOf(Math.min(c.end, clip.srcOut)) }));
  const picked = shown.find((c) => c.censor.id === timeline.censorId);

  /** Which part of the clip is under the pointer. */
  function zone(event: PointerEvent<HTMLDivElement>): DragKind {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const w = rect.width;
    if (y < CLIP_TOP + 2 && x < Math.min(CORNER, w / 2)) return 'fadeIn';
    if (y < CLIP_TOP + 2 && x > w - Math.min(CORNER, w / 2)) return 'fadeOut';
    if (x < SIDE) return 'trimStart';
    if (x > w - SIDE) return 'trimEnd';
    // A picked censor's edges (only where the edge is the censor's own, not the clip's cut).
    if (picked && picked.censor.start >= clip.srcIn && Math.abs(x - picked.x1) <= FADE_LINE) return 'censorStart';
    if (picked && picked.censor.end <= clip.srcOut && Math.abs(x - picked.x2) <= FADE_LINE) return 'censorEnd';
    if (fadeIn > 0 && Math.abs(x - fadeIn) <= FADE_LINE) return 'fadeIn';
    if (fadeOut > 0 && Math.abs(x - (w - fadeOut)) <= FADE_LINE) return 'fadeOut';
    return 'move';
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.stopPropagation(); // not a click on the empty row
    const kind = zone(event);
    setHover(kind);
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const under = shown.find((c) => x >= c.x1 && x <= c.x2)?.censor.id ?? null;
    const censorId = kind === 'censorStart' || kind === 'censorEnd' ? (picked?.censor.id ?? null) : under;
    drag.current = { kind, x0: event.clientX, moved: false, censorId };
    event.currentTarget.setPointerCapture(event.pointerId);
    timeline.onSelect(clip.id);
    timeline.onPickCensor(censorId);
    timeline.onDragStart();
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) {
      const kind = zone(event);
      if (kind !== hover) setHover(kind);
      return;
    }
    const dx = event.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < DRAG_START) return;
    d.moved = true;
    timeline.onDrag(d.kind, clip.id, dx / pps, d.censorId);
  }

  function up(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    timeline.onDragEnd();
    // A plain click on the clip also moves the playhead there (handy before Split).
    if (!d.moved && d.kind === 'move') {
      const rect = event.currentTarget.getBoundingClientRect();
      timeline.onSeek(timeline.snap(clip.start + (event.clientX - rect.left) / pps));
    }
  }

  return (
    <div
      className={selected ? 'clip sel' : 'clip'}
      data-zone={hover}
      style={{ left: clip.start * pps, width, ['--c' as string]: color }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={() => !drag.current && setHover('move')}
    >
      <div className="clip-top">
        <span>{song.name}</span>
      </div>
      <Waveform
        peaks={peaks}
        width={width}
        height={height}
        srcIn={clip.srcIn}
        pps={pps / speed}
        gain={volumeGain(song.volume)}
        color={color}
        censors={song.censors}
      />
      {shown.map(({ censor, x1, x2 }) => (
        <div key={censor.id} className={censor === picked?.censor ? 'censor picked' : 'censor'} style={{ left: x1, width: Math.max(2, x2 - x1) }} />
      ))}
      <svg className="clip-fades" width={width} height={height}>
        {fadeIn > 0 && (
          <>
            <polygon points={`0,0 ${fadeIn},0 0,${height}`} fill="rgba(0,0,0,.55)" />
            <line x1="0" y1={height} x2={fadeIn} y2="0" stroke="#fff" strokeWidth="1.5" />
          </>
        )}
        {fadeOut > 0 && (
          <>
            <polygon points={`${width - fadeOut},0 ${width},0 ${width},${height}`} fill="rgba(0,0,0,.55)" />
            <line x1={width - fadeOut} y1="0" x2={width} y2={height} stroke="#fff" strokeWidth="1.5" />
          </>
        )}
      </svg>
      {/* The faint white line where each fade ends: drag it to change the fade's length. */}
      {fadeIn > 0 && <div className="fade-line in" style={{ left: fadeIn }} />}
      {fadeOut > 0 && <div className="fade-line out" style={{ left: width - fadeOut }} />}
    </div>
  );
}

interface WaveProps {
  peaks: Peaks | undefined;
  width: number;
  height: number;
  srcIn: number;
  /** Pixels per second of the song (the zoom ÷ the song's speed). */
  pps: number;
  /** The song's volume, so a turned-down song looks smaller. */
  gain: number;
  color: string;
  censors: Censor[];
}

/** The censor color (red), also in editor.css. */
const CENSOR_COLOR = '#ff5e7e';

/** A clip's waveform, in tiles (only redrawn when the clip's part of the song or the zoom changes). */
const Waveform = memo(function Waveform({ peaks, width, height, srcIn, pps, gain, color, censors }: WaveProps) {
  const tiles = [];
  for (let x = 0; x < width; x += TILE_WIDTH) {
    tiles.push(
      <WaveTile
        key={x}
        peaks={peaks}
        from={x}
        width={Math.min(TILE_WIDTH, width - x)}
        height={height}
        srcIn={srcIn}
        pps={pps}
        gain={gain}
        color={color}
        censors={censors}
      />,
    );
  }
  return <div className="clip-wave">{tiles}</div>;
});

interface TileProps {
  peaks: Peaks | undefined;
  /** Where this tile starts, in pixels from the clip's left edge. */
  from: number;
  width: number;
  height: number;
  srcIn: number;
  pps: number;
  gain: number;
  color: string;
  censors: Censor[];
}

/**
 * One piece of a clip's waveform: a bar per pixel column, mirrored around the middle.
 * Inside a censored stretch the waveform is drawn backward, in red (it plays backward).
 */
function WaveTile({ peaks, from, width, height, srcIn, pps, gain, color, censors }: TileProps) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !peaks) return;
    const scale = window.devicePixelRatio || 1;
    el.width = Math.ceil(width * scale);
    el.height = Math.ceil(height * scale);
    const g = el.getContext('2d');
    if (!g) return;
    g.scale(scale, scale);
    g.globalAlpha = 0.85;
    const middle = height / 2;
    for (let x = 0; x < width; x++) {
      let t = srcIn + (from + x) / pps;
      const censor = censors.find((c) => t >= c.start && t < c.end);
      if (censor) t = Math.max(censor.start, censor.end - (t - censor.start) - 1 / pps);
      g.fillStyle = censor ? CENSOR_COLOR : color;
      const level = Math.min(1, peakBetween(peaks, t, t + 1 / pps) * gain);
      const h = Math.max(0.5, level * (middle - 1));
      g.fillRect(x, middle - h, 1, h * 2);
    }
  }, [peaks, from, width, height, srcIn, pps, gain, color, censors]);

  return <canvas ref={canvas} style={{ left: from, width, height }} />;
}
