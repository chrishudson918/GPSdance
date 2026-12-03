# Status

**Updated:** 2026-12-02 · **Deadline:** January 1, 2027 (R1 features), 30 days away

## Where things stand

- **Building the real app.** The [build plan](design/build-plan.md) is approved: step 1 is the one-song Editor with all tools, tried in five pieces. Pieces 1–4 are done, plus zoom and a round of fixes from the user trying it. The January 1 line is decided around mid-December.
- **Live at https://chrishudson918.github.io/GPSdance/:** pieces 1–4, zoom, and the rounds after them:
  - Trim, split, delete, fades, undo/redo; transport bar, time selection + Loop; Censor.
  - Each song's header: Volume, Speed (50–100%), a level meter, Mute / Solo.
  - Piece 4: the BPM found on opening becomes the project's grid (measure 1 at 0:00, 4/4, following Speed); measures in the ruler and clock; Snap with 1/2–1/16; a click track.
  - Zoom: the wheel zooms in time (1–300 px a second), Ctrl + wheel makes rows taller, Fit selection.
  - **New this session:** no line on a clip's edge while trimming; a much louder, sharper click (slider starts at 80%); a Speed change keeps the time selection, the playhead and Stop's return spot on the same music; the view scrolls to the playhead when it jumps off screen (same zoom); grid lines over the waveforms; **clicking the BPM chip opens a BPM window** with a mini player (whole song at 100%), a big Tap button (or T), and a box to type a BPM. Rules: [design/editor.md](design/editor.md).
- **Sign in with the personal Gmail** for now: the Google test project only lets its test users in ([LESSONS.md](LESSONS.md), "Google"). The sign-in screen still says "district Google account".
- Other live pages: `/device-check/`, `/poc/`, `/drive-test/`, `/long-show/`, mockups under `/mockups/` (editor, player, transport, censor, speed-volume, mute-solo, bpm-grid, zoom, bpm-tap).

## Next

1. **Build piece 5: save / reopen `.gpsmix`, export MP3/WAV.** Interview first. Export renders speed offline; mind the speed tool's `stop()` bug ([LESSONS.md](LESSONS.md), "Audio"). The project also stores `Project.bpm` and `Song.bpm`. Zoom and row height are view settings: ask whether they're saved in the file.
2. Mid-December: decide the January 1 line from the pace so far.
3. Full 40-minute long-show run on the Dell at 75% (Quick start on, all 9 song changes, Task Manager peak; pass = tab under 500 MB, no late songs, nothing heard).
4. Work out the Picker key's website restriction before the district's real key is made.

## Waiting on the user (no rush)

- **Try this session's changes with real songs:** is the click loud enough now, or too harsh; does a looped section stay put when slowed; does tapping in the BPM window give the right BPM ("BbY WOW": 160 or 120?); are the grid lines easy to see over the waveform when lining up the "1"?
- **Zoom with a real mouse:** is about 20% a wheel notch right; do tall rows look OK (Mute / Solo sit in the middle; the toolbar hint gets squeezed)? A trackpad pinch changes row height, not time.
- **Listen on the Dell:** a slowed song (80% and 50%), a censored word on a slowed song, the meters with real music, Mute / Solo while playing (any click?).
- **Speed above 100%:** the Editor tops out at 100%, but REQUIREMENTS.md says "speed a song up or slow it down", and "one tempo for the whole mix" (step 2) may need to speed songs up. Keep the requirement, or change it?
- Try the Editor on a Chromebook when one is at hand.
- Open the live page once with a **student login** to confirm test 6.
- GoldWave Infinity trial on the Dell 3120, plus asking GoldWave about education pricing.
- Who manages the web filter; heads-up to the Workspace admin coworker.
- Who is in the pilot group; any district rules for new software; a fun app name.

## Set aside

- Pulling test results automatically (copy-paste for now, the user's pick 2026-11-18).
- Fade shapes; 8-counts, 3/4 and 6/8, fixing the "1": roadmap, Later.

## Not checked yet

- **Anything in the Editor on a Chromebook:** everything since piece 1, the speed tool's processor use while editing especially, and redrawing a long song zoomed far in; the Picker through the web filter at school; test 5 on the Chromebook.
- This session's changes by ear and with real songs (tested only with a made-up drum track in the browser): the click's sound, tap tempo, the grid over a real waveform.
- Zoom with a real mouse wheel and trackpad (tested with made-up wheel events).
- Piece 4 with real music; speed, meters and Mute / Solo by ear.
- A full show at a practice speed on the Dell; 50% and 60% by ear; the cause of the early dropouts; whether a playing tab survives a locked screen.
- Anything on a district Windows PC.
- Crossfades judged by ear.
