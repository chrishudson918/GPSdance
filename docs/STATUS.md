# Status

**Updated:** 2026-12-02 · **Deadline:** January 1, 2027 (R1 features), 30 days away

## Where things stand

- **Building the real app.** The [build plan](design/build-plan.md) is approved: step 1 is the one-song Editor with all tools, tried in five pieces. Pieces 1–4 are done. The January 1 line is decided around mid-December.
- **Live at https://chrishudson918.github.io/GPSdance/:** pieces 1–4 and the rounds after them:
  - Trim, split, delete, fades, undo/redo; transport bar, time selection + Loop; Censor.
  - Each song's header: Volume, Speed (50–100%), a level meter, Mute / Solo.
  - **New (piece 4):** the BPM is found when a song opens and becomes the project's grid (measure 1 at 0:00, 4/4, following Speed). A BPM chip under Speed (click to type a fix); measures in the ruler and clock (`2.2.10 0:02.6`); Snap (magnet) with 1/2–1/16 grid buttons; a click track (metronome + volume by the clock, off when the app opens). The user lines the song up by trimming its start to the "1". Rules: [design/editor.md](design/editor.md).
  - The first piece-4 plan (8-counts, 3/4 and 6/8, fixing the "1", a per-song grid) was set aside by the user as too confusing: roadmap, Later.
- **Sign in with the personal Gmail** for now: the Google test project only lets its test users in ([LESSONS.md](LESSONS.md), "Google"). The sign-in screen still says "district Google account".
- Other live pages: `/device-check/`, `/poc/`, `/drive-test/`, `/long-show/`, mockups under `/mockups/` (editor, player, transport, censor, speed-volume, mute-solo, bpm-grid).

## Next

1. **Build piece 5: save / reopen `.gpsmix`, export MP3/WAV.** Interview first. Export renders speed offline; mind the speed tool's `stop()` bug ([LESSONS.md](LESSONS.md), "Audio"). The project now also stores `Project.bpm` and `Song.bpm`.
2. Mid-December: decide the January 1 line from the pace so far.
3. Full 40-minute long-show run on the Dell at 75% (Quick start on, all 9 song changes, Task Manager peak; pass = tab under 500 MB, no late songs, nothing heard).
4. Work out the Picker key's website restriction before the district's real key is made.

## Waiting on the user (no rush)

- **Try piece 4 with real songs:** is the found BPM right (try "BbY WOW": 160 or 120?), do the clicks sit on the beat after trimming to the "1", is the click sound OK, would grid lines over the waveform help line up the "1"?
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

- **Anything in the Editor on a Chromebook:** everything since piece 1, the speed tool's processor use while editing especially; the Picker through the web filter at school; test 5 on the Chromebook.
- Piece 4 with real music (only a made-up drum track in the browser); speed, meters and Mute / Solo by ear.
- A full show at a practice speed on the Dell; 50% and 60% by ear; the cause of the early dropouts; whether a playing tab survives a locked screen.
- Anything on a district Windows PC.
- Crossfades judged by ear.
