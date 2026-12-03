// Toolbar icons: small inline drawings (24×24), the same ones as the option A mockup
// (public/mockups/editor/mock.js). Nothing is loaded from outside.

const PATHS = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />,
  toStart: (
    <>
      <path d="M5 5v14" />
      <path d="M19 6l-9 6 9 6z" fill="currentColor" />
    </>
  ),
  rewind: <path d="M11 6l-8 6 8 6zM21 6l-8 6 8 6z" fill="currentColor" />,
  forward: <path d="M3 6l8 6-8 6zM13 6l8 6-8 6z" fill="currentColor" />,
  loop: (
    <>
      <path d="M17 2l3 3-3 3" />
      <path d="M4 11V9a4 4 0 0 1 4-4h12" />
      <path d="M7 22l-3-3 3-3" />
      <path d="M20 13v2a4 4 0 0 1-4 4H4" />
    </>
  ),
  add: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  split: (
    <>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.6 7.6L20 18M8.6 16.4L20 6" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  fade: (
    <>
      <path d="M3 19L11 6v13z" />
      <path d="M13 6l8 13h-8z" />
    </>
  ),
  censor: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 3v6h6" />
      <path d="M8 12h8" />
    </>
  ),
  // Song row header (piece 3, mockup /mockups/speed-volume/): a speaker and a speed dial.
  volume: (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
    </>
  ),
  speed: (
    <>
      <path d="M4 18a8 8 0 1 1 16 0" />
      <path d="M12 18l4-6" />
    </>
  ),
  // Piece 4 (mockup /mockups/bpm-grid/): Snap's magnet, the click track's metronome, the BPM chip's note.
  magnet: (
    <>
      <path d="M6 4v8a6 6 0 0 0 12 0V4" />
      <path d="M6 4h4v8a2 2 0 0 0 4 0V4h4" />
      <path d="M6 8h4M14 8h4" strokeWidth="3" />
    </>
  ),
  metronome: (
    <>
      <path d="M9 3h6l4 18H5z" />
      <path d="M12 16l5-9" />
      <path d="M7.5 16h9" />
    </>
  ),
  note: (
    <>
      <path d="M14 3v11.5a3.5 3.5 0 1 1-2-3.16V3h2z" fill="currentColor" stroke="none" />
      <path d="M14 3l5 2v3l-5-2z" fill="currentColor" stroke="none" />
    </>
  ),
  zoomIn: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21M7.5 10.5h6" />
    </>
  ),
  fit: (
    <>
      <path d="M3 8V4h4M21 8V4h-4M3 16v4h4M21 16v4h-4" />
      <circle cx="11" cy="11" r="4" />
      <path d="M14 14l3 3" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </>
  ),
  redo: (
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H10a6 6 0 0 0 0 12h3" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
