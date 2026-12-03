# Status

**Updated:** 2026-12-02 · **Deadline:** January 1, 2027 (R1 features), 30 days away

## Where things stand

- **Building the real app.** The [build plan](design/build-plan.md) is approved: step 1 is the one-song Editor with all tools, tried in five pieces. Pieces 1–3 are done. The January 1 line is decided around mid-December.
- **Live at https://chrishudson918.github.io/GPSdance/:** pieces 1–3 and the rounds after them:
  - Trim, split, delete, fades, undo/redo; transport bar, time selection + Loop; Censor.
  - **New: each song's header** has a Volume slider (0–100%), a Speed slider (50–100% in 10% steps, same pitch; click the value to type one; outside 50–100 = 100%), a level meter, and Mute / Solo (listening only). All rules: [design/editor.md](design/editor.md).
  - Speed plays live through the speed tool, like the long-show test.
  - The user looked at it on the desktop: "looks good". Not listened to closely yet.
- **Sign in with the personal Gmail** for now: the Google test project only lets its test users in ([LESSONS.md](LESSONS.md), "Google"). The sign-in screen still says "district Google account".
- Other live pages: `/device-check/`, `/poc/`, `/drive-test/`, `/long-show/`, mockups under `/mockups/` (editor, player, transport, censor, speed-volume, mute-solo).

## Next

1. **Build piece 4: BPM and the grid.** BPM found and fixable by hand; the measure shown in the clock before the time (REAPER's `4.3.00 / 0:07.000`); fix the "1"; 4/4, 3/4, 6/8; grid lines 1/2–1/16; Snap (magnet, off by default). The BPM must follow the song's Speed (120 BPM at 80% = 96 on the timeline). Interview and mockup first.
2. Piece 5: save/reopen `.gpsmix`, export MP3/WAV. Export renders speed offline; mind the speed tool's `stop()` bug ([LESSONS.md](LESSONS.md), "Audio").
3. Mid-December: decide the January 1 line from the pace so far.
4. Full 40-minute long-show run on the Dell at 75% (Quick start on, all 9 song changes, Task Manager peak; pass = tab under 500 MB, no late songs, nothing heard).
5. Work out the Picker key's website restriction before the district's real key is made.

## Waiting on the user (no rush)

- **Listen on the Dell:** a slowed song (80% and 50%), a censored word on a slowed song, the meters with real music, Mute / Solo while playing (any click?).
- **Speed above 100%:** the Editor now tops out at 100%, but REQUIREMENTS.md says "speed a song up or slow it down", and "one tempo for the whole mix" (step 2) may need to speed songs up. Keep the requirement, or change it?
- Try the Editor on a Chromebook when one is at hand.
- Open the live page once with a **student login** to confirm test 6.
- Listen to "BbY WOW" with the click-along: is it 160 or 120 BPM?
- GoldWave Infinity trial on the Dell 3120, plus asking GoldWave about education pricing.
- Who manages the web filter; heads-up to the Workspace admin coworker.
- Who is in the pilot group; any district rules for new software; a fun app name.

## Set aside

- Pulling test results automatically (copy-paste for now, the user's pick 2026-11-18).
- Fade shapes (right-click menu): roadmap, Later.

## Not checked yet

- **Anything in the Editor on a Chromebook:** everything since piece 1, and the speed tool's processor use while editing especially; the Picker through the web filter at school; test 5 on the Chromebook.
- Speed, meters and Mute / Solo by ear (only measured with test tones in the browser).
- A full show at a practice speed on the Dell; 50% and 60% by ear; the cause of the early dropouts; whether a playing tab survives a locked screen.
- Anything on a district Windows PC.
- Crossfades judged by ear.
