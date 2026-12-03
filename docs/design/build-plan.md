# Build plan (R1)

> Interviewed with the user and approved 2026-12-01. Changes need the user's OK.

How the real app gets built: in what order, what the first runnable version holds, and how the user tries each piece. What each screen does is in [editor.md](editor.md) and [player.md](player.md); the libraries are in [tech-stack.md](tech-stack.md).

## Order

| Step | What | Done when |
|---|---|---|
| **1. One song, all tools** | The Editor with a single song: every editing tool, Drive in and out, export | An instructor can open a song from Drive, edit it with every tool, save, reopen, and export MP3/WAV |
| 2. Multi-song | Several songs on the timeline; overlap = crossfade; one tempo for the whole mix; make all songs the same loudness; section flags | A 10-song mix can be built, played, saved and exported on the Dell |
| 3. Player | Sections, loop, practice speed, count-in, Big view, set list = song order; reuses the long-show engine | A shared project opens play-only in the Player and a show runs start to end |
| 4. Transitions + effects | Beat-matched transitions, sound-effect bridges, the effect picker (built-in, own Drive, district folder) | Both transition kinds work across a song change |
| 5. Sharing extras | "Changed since you opened it" warning (keep both), restore an earlier save | Two people editing in turn never lose a save |

**The January 1 line is not set yet.** We build in this order and decide around **mid-December**, from the pace so far, what must be in by January 1 and what can come in early January.

## Step 1: the one-song version

**In:**

- **Address:** the app takes over `/GPSdance/`. The device check moves to `/GPSdance/device-check/`, linked from the app. The test pages (`/poc/`, `/long-show/`, `/drive-test/`) stay until the Player replaces them.
- **Drive in, Drive out:** sign in with Google, pick the song with Google's Picker, save the project as a `.gpsmix` in Drive, reopen it later. Export MP3 or WAV as a download or to Drive. Builds on the test-5 code in `src/google/`.
- **Trim, split, fades, undo:** drag the song's edges to trim; Split at the playhead and delete a piece; drag the fade dots; unlimited undo/redo.
- **Speed and volume:** sliders in each song's row header: Speed 50%–100% in 10% steps (same pitch; click the value to type one) and Volume 0%–100%; plus a level meter and Mute / Solo (listening only), added at the user's request. While editing, the speed plays live (the long-show approach); export renders it offline. Rules: [editor.md](editor.md).
- **BPM, ruler, snap (made simpler 2026-12-02):** the BPM found when the song opens becomes the project's grid (measure 1 at 0:00, 4/4, following Speed), fixable by typing; the user trims the song to start on its "1"; measures in the ruler and clock; snap on/off; grid lines 1/2–1/16; a click track. Rules: [editor.md](editor.md). 8-counts, 3/4 and 6/8 and fixing the "1" moved to later.
  - (If 8-counts come back: in 3/4 and 6/8 they count the felt beats, decided 2026-12-01: 6/8 has 2 counts per measure, 3/4 has 1.)
- **Censor:** select time in the ruler, click Censor; the slice plays backward. **Built early (2026-12-02),** replacing the zoom-and-box plan; see [editor.md](editor.md).
- **Transport and loop** (added 2026-12-02 from the user's piece-2 feedback): transport bar, Stop returns to the start point, time selection + Loop, hold Rewind / Fast forward. **Built.**
- **Look:** option A as mocked up, including its toolbar.

**Not in step 1:** a second song, crossfades and transitions, section flags, sound effects, the Player, the sharing extras.

**Built for many songs from the start:** the project file (`project.json`) and the edit model hold a list of songs even though step 1 shows only one, so step 2 adds to the screen and leaves the file alone. Audio follows the memory rule: only the parts in use are kept in memory, and the overview uses small pre-drawn waveforms.

**Reviewed after the user tries it with real audio** (from [editor.md](editor.md)): which toolbar buttons to keep, dragging row height. (Mouse-wheel zoom, Shift + scroll and row height by Ctrl + wheel were built 2026-12-02: editor.md "Zoom".)

### Pieces the user tries on the Dell

Each piece is checked here (`npm run check` and the browser), then pushed live after the user's OK. The user clicks through it on the Dell and says what they see.

1. Sign in, pick a song from Drive, see its waveform, play it, move the playhead. **Built and live; the user tried it with their personal Gmail (2026-12-01).**
2. Trim, split, delete, fades, undo/redo. **Built and live (2026-12-01); tried by the user on their desktop (2026-12-02).** Their feedback became a fixes round (transport, loop, REAPER-style fades, keys) and the censor, both live (2026-12-02).
3. Speed and volume. **Built and live (2026-12-02):** interviewed and mocked up (`/mockups/speed-volume/`), then changed twice after the user saw it (Speed became a 50–100% slider). The meter, Mute and Solo came in too (`/mockups/mute-solo/`, layout 1). Rules in [editor.md](editor.md). Not yet tried by ear or on the Dell.
4. BPM, the ruler (measures shown with the time), snap (magnet, off by default), grid lines (1/2–1/16) and the click track. **Interviewed and mocked up 2026-12-02** (`/mockups/bpm-grid/`); the first plan was made simpler (see [editor.md](editor.md)). **Built and live (2026-12-02);** not yet tried with real songs or on the Dell.
5. Save to Drive and reopen; export MP3 and WAV (the censor was built early).

## Steps 2–5

Each gets a short interview before it starts (what's in, the pieces to try), the same way as step 1.
