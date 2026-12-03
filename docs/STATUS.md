# Status

**Updated:** 2026-12-02 · **Deadline:** January 1, 2027 (R1 features), 30 days away

## Where things stand

- **Building the real app.** The [build plan](design/build-plan.md) is approved: step 1 is the one-song Editor with all tools, tried in five pieces. The January 1 line is decided around mid-December.
- **Live at https://chrishudson918.github.io/GPSdance/:** pieces 1 and 2, plus two rounds from the user's piece-2 feedback:
  - Transport bar under the timeline (Back to start, hold Rewind / Fast forward, Play/Stop, Loop, clock), Stop returns to where play started, time selection + Loop, REAPER-style fade handles.
  - **Censor:** select time, click Censor (C), that stretch plays backward (built early, ahead of piece 3).
  - Keys: Space, W, ← / →, L, S, C, Esc, Delete, Ctrl+Z / Ctrl+Y. All rules: [design/editor.md](design/editor.md).
  - The user tried it all on their **desktop** (no Chromebook with them): loop clean, fades easy to grab, censor "great".
- **Sign in with the personal Gmail** for now: the Google test project only lets its test users in ([LESSONS.md](LESSONS.md), "Google"). The sign-in screen still says "district Google account".
- Other live pages: `/device-check/`, `/poc/`, `/drive-test/`, `/long-show/`, mockups under `/mockups/` (editor, player, transport, censor).

## Next

1. **Build piece 3: Speed and Volume** (Speed −/+ at the same pitch, played live like the long-show test; Volume −/+). Interview and mockup first. Note: a censor is stored in song seconds, so with Speed the backward slice must be stretched too.
2. Piece 4: BPM, measures shown with the time (the clock too, like REAPER's `4.3.00 / 0:07.000`), the "1", grid lines 1/2–1/16 (buttons or dropdown), Snap (magnet icon, off by default).
3. Piece 5: save/reopen `.gpsmix`, export MP3/WAV.
4. Full 40-minute long-show run on the Dell at 75% (Quick start on, all 9 song changes, Task Manager peak; pass = tab under 500 MB, no late songs, nothing heard).
5. Work out the Picker key's website restriction before the district's real key is made.

## Waiting on the user (no rush)

- Try the Editor on a Chromebook when one is at hand (everything since piece 1).
- Open the live page once with a **student login** to confirm test 6.
- Listen to "BbY WOW" with the click-along: is it 160 or 120 BPM?
- GoldWave Infinity trial on the Dell 3120, plus asking GoldWave about education pricing.
- Who manages the web filter; heads-up to the Workspace admin coworker.
- Who is in the pilot group; any district rules for new software; a fun app name.

## Set aside

- Pulling test results automatically (copy-paste for now, the user's pick 2026-11-18).
- Fade shapes (right-click menu): roadmap, Later.

## Not checked yet

- **Anything in the Editor on a Chromebook:** piece 2, transport, loop, glide, censor (smoothness and memory especially); the Picker through the web filter at school; test 5 on the Chromebook.
- A full show at a practice speed on the Dell; 50% and 60% by ear; the cause of the early dropouts; whether a playing tab survives a locked screen.
- Anything on a district Windows PC.
- Crossfades judged by ear.
