# Editor design

What's decided for the Editor screen. Requirements: [REQUIREMENTS.md](../REQUIREMENTS.md) §2–3. Build order and the first version: [build-plan.md](build-plan.md).

## Layout: option A (picked 2026-11-18)

Clickable mockups: https://chrishudson918.github.io/GPSdance/mockups/editor/ (source in `public/mockups/editor/`, no real audio). The user picked **option A**:

- Dark look, bright song colors.
- **One row per song**, staggered left to right.
- **Fixed toolbar across the top** (icon + label buttons).
- Song settings in each row's header: Volume and Speed stacked under the name (changed 2026-12-02, see "Speed and volume"), then the BPM chip (piece 4).
- Trim by dragging a song's edges; Split at the playhead; drag to move.
- Fades: REAPER-style handles (changed 2026-12-02, see "Editing rules as built"), or the Fade button.
- **Overlap = crossfade.** Dragging a song so it overlaps the one before makes a crossfade; the Transition button changes it to beat-matched or a sound-effect bridge.
- Censor: select time in the ruler, click Censor; that stretch plays backward (changed 2026-12-02, see below).
- **Transport bar under the timeline** (picked 2026-12-02, mockup `/mockups/transport/`): REAPER-like buttons without text, and the clock as its own display.

Which toolbar buttons to keep is **not** final: see "Review once it's running" below.

## BPM, measures and the grid (piece 4, decided and built 2026-12-02)

Interviewed and mocked up 2026-12-02 (`/mockups/bpm-grid/`). Code: [grid.ts](../../src/project/grid.ts) (the grid math), [bpm.ts](../../src/audio/bpm.ts) (finding the BPM), [clicks.ts](../../src/audio/clicks.ts) and `setClickTrack` in [playback.ts](../../src/audio/playback.ts) (the click track). A first plan (below, "Set aside") was mocked up and dropped by the user as too much; this simpler one replaces it:

- **The BPM is found when a song is opened** ("Finding BPM…" for a couple of seconds) and becomes **the project's BPM**. Stored twice: the project's BPM (`Project.bpm`, the grid) and the song's own found BPM (`Song.bpm`), so step 2 can decide what a second song at another BPM does without changing the file.
- **One grid for the project, like REAPER:** measure 1 starts at 0:00, 4/4 only. The song usually doesn't start on its "1", so **the user trims its start to the "1" and lines it up with a measure line** (Snap helps). The app doesn't guess the "1".
- **The grid follows Speed:** 120 BPM at 80% = grid lines at 96 BPM, so the lines stay on the music.
- **BPM chip** on its own line under the Speed slider ("♩ 120 BPM"): the BPM found. It doesn't move with Speed. **Click it to open the BPM window** (below); a new BPM sets the song's and the project's BPM and is one undo step. Rows are 110 px tall for the fourth line.
- **BPM window** (mockup `/mockups/bpm-tap/`, option A, picked 2026-12-02; [BpmDialog.tsx](../../src/editor/BpmDialog.tsx)): a dialog in the middle of the screen. Opening it stops the Editor's playback.
  - **Mini player:** Play / Pause and a timeline that follows playback and can be dragged. It plays the **whole song file at 100%** (trims, Speed and censors don't apply), so a tap gives the song's own BPM.
  - **Tap:** a big button (or the T key) beside a large BPM readout. The BPM shows after 4 taps, as a **whole number**, from the average gap of the latest 16 taps; a 2-second pause starts a new count. Outside 40-250 shows nothing.
  - **Or type it:** 40-250, one decimal kept; typed text wins over taps until the next tap. "Now:" shows the current BPM.
  - **Nothing changes until "Use this BPM"** (Enter works too); Cancel, Esc or clicking outside closes it unchanged. Space plays / pauses the mini player.
- **Grid lines are drawn over the waveforms too** (2026-12-02, the user: that's where they help find the "1"), under the playhead and selection; clicks go through them.
- **Ruler:** the time on top, measure numbers below. **Clock:** the measure before the time, like REAPER (`4.3.00` = measure 4, beat 3, hundredths of a beat).
- **Snap:** a toolbar button with a **magnet**, **off by default**, and the grid size as four buttons **1/2 · 1/4 · 1/8 · 1/16** (1/4 = a beat). With Snap on: moving a piece (its left edge), trimming either edge, clicking the ruler and dragging a time selection land on grid lines. Censor edges and fades don't snap. Snap and the grid size are view settings: not saved, not undo steps.
- **Click track:** a metronome button by the clock, with a small click-volume slider; a high click on each measure's first beat, a lower one on the other beats. A bright square-wave beep; the slider starts at 80% and reaches full volume at the top (made much louder 2026-12-02 at the user's request). **Listening only:** off when the app opens, not saved, never in the export.

### Set aside (2026-12-02, the user: "too confusing")

From the first plan: 8-counts on the timeline (a switch, or a third ruler band); 3/4 and 6/8; a per-song "Beat" panel; a "1" flag fixed with ◀ / ▶, dragging or tap along; the header BPM tied to Speed (typing a BPM to set Speed); a grid per song with tempo flags and a "which grid during an overlap" switch. Each can come back later (the first mockup was replaced before it was saved; this list is its record).

## Editing rules as built (step 1, pieces 1–2 plus the 2026-12-02 rounds)

- **Pick a piece** by clicking it (white outline); the click also moves the playhead there. Clicking empty timeline clears the pick.
- **Hot spots on a piece, like REAPER** (the pointer shows which): a **top corner** (the name strip, 14 px in) = drag inward to make a fade; a **fade's faint white line** = drag left/right to change its length; a **side** (8 px) = trim; **anywhere else, inside fades too** = pick and move. Fade pointer = a small ramp; trim pointer = ↔.
- **Trim:** never past the song's start or end, never shorter than 0.1 s. No line is drawn on the edge while trimming, so the waveform can be lined up with a beat (removed 2026-12-02 at the user's request; the ↔ pointer shows the grab). **Move:** never before 0:00.
- **Split** (S) cuts at the playhead: the picked piece, or with nothing picked, the one piece under the playhead. The first half keeps the fade-in, the second half keeps the fade-out.
- **Fades:** lengths in tenths of a second, each at most half the piece (a bigger number is capped, not refused); also set by number in the Fade dialog. Straight-line fades (fade shapes are on the roadmap, Later).
- **Undo/Redo:** unlimited; a whole drag is one step; the project name and the time selection aren't part of undo. Opening a different song starts a fresh undo list.
- Edits made while playing are heard right away (playback restarts from the same spot).

### Transport, time selection and loop

- **Buttons** (bottom bar): Back to start · Rewind · Fast forward (joined), round Play/Stop, round Loop (glows yellow when on). The **clock** shows time / length and Stopped, Playing, Playing · loop, Rewinding or Fast forward.
- **Stop returns the playhead to where play started** (like REAPER). Clicking the ruler while playing jumps there, and that becomes the spot Stop returns to; so does where Rewind / Fast forward is let go. Playing to the end of the mix also returns there.
- **Rewind / Fast forward** work while held: the playhead glides silently, 4× at first, up to 12× after two seconds. If it was playing, play goes on from the new spot when let go.
- **Time selection:** drag in the ruler (a plain click moves the playhead). Shown yellow in the ruler and lightly over the rows. Esc clears it. **A Speed change moves it with the music** (slider, typed, undo, redo), and so does the playhead, playing or stopped, and the spot Stop returns to (the user, 2026-12-02): a loop keeps playing the same part of the song.
- **Loop:** play always starts at the playhead. Before the selection's end, play runs into the selection and then repeats it; after it, the loop is never heard (the user's rule, 2026-12-02). The seam has a 4 ms dip so it doesn't click (heard clean by the user).
- Toolbar and transport buttons never keep keyboard focus, so Space always means Play / Stop.

### Censor (built 2026-12-02, replaces the earlier zoom-and-box plan)

- **Select time in the ruler, click Censor (C):** that stretch plays backward. It applies to the picked piece if the selection covers it, otherwise to every piece under the selection. A censor that overlaps or touches another joins it into one. The selection clears afterward.
- **Look (option 1 of `/mockups/censor/`, no label):** the name strip above it turns red, red stripes over it, and the waveform inside is drawn backward in red.
- **Click a censored stretch to pick it:** white outline; drag its white edges to adjust (never past a neighbor or the song's ends); Delete, C or the "Remove censor" button removes it. Undoable.
- **Stored per song, in the song's own seconds** (`Song.censors` in the project file), so a censor stays on its word when a piece is moved, trimmed or split, and applies wherever that song is used.
- Playback: each censored stretch plays from a small reversed copy of just that stretch, with a 4 ms dip at each edge. Heard right by the user on the desktop (2026-12-02).

### Speed and volume (piece 3, built 2026-12-02)

Interviewed and picked 2026-12-02. Mockup: `/mockups/speed-volume/` (the user picked look 3 with the speed icon, shown there as "Picked"; Speed then became a slider, no new mockup).

- **For the whole song:** one Speed and one Volume per song; every piece of it follows.
- **In the song row's left header, stacked** (the user's layout): the name; **Volume**, a speaker icon and a slider; **Speed**, a dial icon and a slider. Each slider shows its value to the right. The song's length moved into the name's tooltip. Rows are 84 px tall (were 72) so the three lines fit.
- **Volume: 0%–100%**, never louder than the file (the user's pick). What's heard is the slider squared, so equal slider steps sound like roughly equal changes (Claude's choice, easy to change: `volumeGain` in [project.ts](../../src/project/project.ts)). The waveform shrinks with it. Heard live while dragging, without a restart.
- **Speed: a slider in 10% steps, 50%–100%**, same pitch: never faster than the file (changed 2026-12-02 after the user saw it live; it was − / + by 1% to 150%, then a slider to 150%). **Click the percentage to type a speed:** whole percents; Enter applies, Esc cancels; **a number below 50 or above 100 resets the speed to 100%** (the user's rule); text that isn't a number changes nothing. A typed 87% shows as 87%, with the slider at its nearest step. While playing, a new speed is heard once the slider is let go.
- **Slowing a song makes its pieces longer, and each piece after the song's first slides** to where it would start at the new speed: pieces that touched still touch, gaps stretch with the speed.
- **Fades keep their length as heard** (a 2 s fade stays 2 s at any speed; still at most half the piece).
- Double-click a slider: back to 100%. A value other than 100% shows in yellow.
- **Undo:** a whole slider drag or a typed number is one step.
- **Stored per song:** `Song.speed` (1 = 100%) and `Song.volume` (0..1, the slider). Clips keep song seconds (`srcIn`/`srcOut`) and timeline seconds (`start`, fades); a timeline second plays `speed` song seconds.
- **Playback:** a song at 100% plays straight from its audio, as before. At any other speed each piece plays through the live speed tool, fed the song a piece at a time with censored stretches already backward ([stretchVoice.ts](../../src/audio/stretchVoice.ts), [material.ts](../../src/audio/material.ts)), like the long-show test. Checked in the browser: steady sound for 26 s at 80% (past the first 10 s piece), volume at 50% heard at a quarter of the level, loop at 80%. **Not heard by the user yet**, and not tried on the Dell or a Chromebook.
- Export (piece 5) will render the speed offline.

### Meter, Mute and Solo (built 2026-12-02)

Asked for by the user from REAPER's track header; interviewed, then layout 1 of `/mockups/mute-solo/` picked.

- **On the right of each song's header, like REAPER:** a level meter, then **M** (Mute) over **S** (Solo). The header is 260 px wide (was 220) so the sliders aren't squeezed.
- **Listening only:** Mute and Solo change what's heard while editing. They aren't saved in the project, aren't undo steps, and don't affect export. Opening a new song clears them.
- **Solo like REAPER:** with any song soloed, only soloed songs are heard; Solo wins over Mute. M turns red, S yellow.
- **A song that won't be heard** (muted, or another song soloed) has its pieces drawn faded.
- **The meter shows what's heard:** left and right bars, after Volume, fades and Mute; green, then yellow, then red near the top. A decibel scale, −60 dB at the bottom to 0 dB at the top; a bar falls back slowly (about 1.5 s top to bottom). Still when stopped.
- **Cost (the user asked that the eye candy stays cheap):** per song, one splitter and two level readers (`AnalyserNode`, 256 samples). The frame loop that already moves the playhead reads them and sets each bar's height with a CSS variable, with no React redraw. A read took well under a thousandth of a millisecond on the desktop. Nothing runs while stopped. Code: `levels()` in [playback.ts](../../src/audio/playback.ts), `drawMeters` in [EditorApp.tsx](../../src/editor/EditorApp.tsx).
- No keys for Mute / Solo for now (S is Split).

### Zoom (built 2026-12-02)

The user's picks; mockup option B of `/mockups/zoom/`. A view setting: not saved, not undone.

- **Mouse wheel** over the waveforms or the ruler zooms in time (about 20% a notch, 1–300 pixels per second; 300 since 2026-12-02, the user wanted a little closer). The playhead stays where it is on screen; if it's off screen, the middle of the view stays put.
- **Shift + wheel** moves sideways (the browser's own behavior). **The wheel over the song headers** (or the corner above them) scrolls up and down between songs.
- **Ctrl + wheel** makes all song rows taller or shorter together, from 110 px (the header needs it) up to the view's height, keeping the spot under the mouse still. It also catches a laptop trackpad's pinch, so a pinch changes row height, not time.
- **Toolbar, after Grid:** Zoom out, Zoom in (around the playhead, like the wheel) and **Fit selection**: the selected time fills the width (3% margin each side) and the songs with audio inside it fill the height, scrolled to the first. Greyed out with no time selection. Opening a song fits it to the width and sets rows back to 110 px.
- **The view follows the playhead:** while playing it pages forward at the right edge; when the playhead jumps off screen (W, Stop, a Speed change) the view scrolls to it, at the same zoom (the user, 2026-12-02). Zooming alone doesn't jump to it.
- Code: the math in [zoom.ts](../../src/editor/zoom.ts) (tested), the wheel and scrolling in [Timeline.tsx](../../src/editor/Timeline.tsx).

### Keys

Space play/stop (in the BPM window: its mini player; T taps) · W back to start · ← / → held = rewind / fast forward · L loop on/off · S split · C censor · Esc clear the time selection · Delete/Backspace delete the picked piece (or the picked censor) · Ctrl+Z undo · Ctrl+Y or Ctrl+Shift+Z redo.

Code: the edits are pure functions in [project.ts](../../src/project/project.ts); undo is [history.ts](../../src/editor/history.ts); the loop rule is [loop.ts](../../src/audio/loop.ts); playback is [playback.ts](../../src/audio/playback.ts); the bottom bar is [Transport.tsx](../../src/editor/Transport.tsx).

## Review once it's running

UX ideas from the user, to go over with real audio in the first build (none changes the project file):

- Drag a row's edge to make song rows taller or shorter.
- ~~Mouse wheel / trackpad zooms in and out; Shift + scroll moves sideways.~~ Built 2026-12-02 (see "Zoom").
- Which toolbar buttons to include (the user has thoughts).
