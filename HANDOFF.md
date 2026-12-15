# Grudge Ball: Session Handoff

Paste this into a new chat (or point the session at this file) to pick up where the last session left off. Read README.md for full feature and file documentation.

## Project
- Grudge Ball: Mat's team review game for Raven Band classes. It runs full screen on the school ViewBoard with a mini basketball hoop; Mat hosts it.
- Source of truth: GitHub repo artificialfear/grudgeball. Served by GitHub Pages at https://artificialfear.github.io/grudgeball/ from index.html.
- The repo README.md documents every feature and file. Read it first.
- Latest code commit: 7305ec9 "Fix pale, washed-out buttons on older browsers (ViewBoard)".

## Current State
- **Remote key (12/13/2026, privacy audit, Mat):** the remote link/QR now carries a secret key (`gb_remote_key`, saved with the
  room code; "New code" makes both new). A device with only the room code, a wrong key or an old link is refused before it gets
  any state (answers) or can act. Test: `PEERSRV=/tmp/peersrv python3 tests/remote_key_e2e.py` (13 checks). Mat re-scans the QR
  once after this goes live (his old link has no key).
- Everything below is built, tested and pushed. Nothing is half-finished.
- Core game:
  - hearts, attacks, steals, gang-up rule, sudden death
  - a miss costs exactly 1 heart, decided after the steal round: a correct steal moves that heart to the stealer (no attack, no shots, Shield doesn't block); if nobody steals, the team that missed loses it
  - 10 items, final round 🏁, undo, ± hearts
  - fairness rules (rotating shooters, underdog bonus, leader tax)
  - action animations
- Sounds: MP3s in sounds/, leveled to about −15 LUFS. Each file is cache-busted by a content hash (?v=), so replacing a file with the same name just works.
- Music questions are generated fresh each game:
  - Band track, levels 1–4: listening 🎧 and staff 🎼 questions, written in src/music.js with VexFlow 4.2.3.
  - Theory track, Theory 1–4 (Theory 4 = AP Music Theory), in src/theory.js:
    - roughly half ear training
    - an SATB voicer that follows AP voice-leading rules
    - error detection
- Built-in question sets live in questions/*.txt (Level 1–4 and Theory 1–4).
- Remote control (src/remote.js): run the game from an iPad or computer over PeerJS, using a room code, QR code, or a ?remote=CODE link.
  - The controller shows the answer privately and has every host button plus keyboard shortcuts.
  - The board stays usable by touch.
- Class profiles: each class has its own settings and its own game in progress.
- Question report: per-topic breakdown and a reteach list.
- Rules presets: 🐣 Simple and 🔥 Full, side by side.
- Google Sheet question sets (default = Mat's sheet 15Mnj23…dGQA via DEFAULT_SHEET_URL; ?sheet=<link|id> switches a board; Disconnect is remembered): read from a "Game Sets" index tab, cached on the device, with an ↻ Sync button.
- Setup screen: an everyday card on top, everything else in collapsible sections.
- Full screen: ⛶ button in the game top bar and on the setup screen, F key on the board (prefixed APIs for older browsers; hidden where unsupported).
- Older-browser (ViewBoard) support:
  - @supports fallbacks for aspect-ratio
  - longhand top/right/bottom/left instead of inset
  - all 4- and 8-digit hex colors converted to rgba()
  - native button appearance reset, with solid dark and cream color fallbacks on .btn and .topbtn
  - a browser/version line in the ☰ menu

- Remote heartbeat (12/14/2026): controller pings every 4 s; no reply for 12 s = dead link -> reconnect (shows "Reconnected to the board"). Board drops remotes that pinged and then went silent 20 s, and re-checks its own PeerJS link every 5 s. Fixes the MacBook remote going dead ~30 min in while still showing "Connected". Test: tests/remote_silent_drop_e2e.py.

- Connection service outage (12/15/2026): PeerJS's cloud is only needed to ADD a remote. The board used to tear down every connection 6 s after the service hiccuped, and the remote hung up at once. Now both leave a live connection alone and redial in the background. Test: tests/service_outage_e2e.py.
- tests/monkey.py plays random legal moves (2-6 teams, Simple and Full rules, all built-in sets, with undo) and checks hearts stay 0-12, nobody eliminated gets a turn, item limits hold and the game never sticks.

- Winter theme (12/14/2026): setup button toggles Classic/Winter, saved per board in gb_theme. All overrides are `body.winter …` CSS (ViewBoard-safe), art in assets/w_* made by tools/make_winter_art.py, snow is a canvas (#snowfx, z-index 46) that stops when CFG.anims=0 or reduced motion; hit animation uses ❄ and an icy flash; timer ring is ice blue.

- Remote state size (12/14/2026, 2nd report): the board sent the whole game S (incl. S.log of every question) on every update. Past PeerJS's 16,300-byte JSON limit (~45-60 questions, ~30 min) every update was silently dropped and the remote froze while still 'Connected'. Now snapshot() sends slimState(): no log, and only {kind,opened,item,media.type} for boxes other than the current one; send() guards >15.5 KB and logs warnings instead of swallowing. Test: tests/remote_long_game_e2e.py (80 long questions; old code fails).
- Winter is the default theme (gb_theme default 'winter'). Snow canvas now lives inside #game behind the UI (z-index 0, UI z-index 1), ~30 fps, game screen only — moved out from on top of the team cards after a ViewBoard flicker report. Opened boxes keep their dashed 'used' look in winter (.box:not(.opened)).

## Decisions Made
- Single-file build: build.py inlines the art (base64), the libraries (VexFlow, PeerJS, qrcode), src/*.js and the question sets into index.html, so the game works offline.
- Remote uses PeerJS (free signaling service) with no server and no stored data. Mat chose to support both iPad and computer, with the board kept touch-usable.
- Theory track: a separate track from the band levels, ~half ear training, all four AP ear-training types. The AP-level players are advanced 8th graders.
- Theory sets default to 10 listening + 5 staff questions. Band sets default to 3 + 3.
- Mat supplied separate correct.mp3 and make-basket.mp3 files; they are no longer shared.
- ViewBoard rendering bugs came from its older browser not supporting modern CSS (aspect-ratio, inset, alpha hex colors). Fix them with fallbacks, not browser detection.

## Constraints & Conventions
- Edit src/grudgeball.src.html (images are placeholders), src/*.js and questions/*.txt. Then run `python3 build.py` and commit index.html too. Never hand-edit index.html.
- In CSS, avoid 4- and 8-digit hex colors and `inset:`. If you use aspect-ratio, add an @supports fallback. The ViewBoard browser can't handle them.
- Sound changes: upload a new MP3 under the same file name in sounds/.
- Question set format: a `# Set: Name` line, then one `Question | Answer` per line.
- Saved on the device (localStorage):
  - gb_profiles, gb_game::<profile>, gb_sets, gb_sheet
  - gb_sound, gb_music, gb_remote_on, gb_remote_code, gb_theme
- Tests in tests/: listening_audit.js (recomputes every 🎧 answer from the notes actually played, both tracks, all levels), steal_rule.py, music_theory.js, theory_check.js, remote_e2e.py (+ peer-test-server.js), classes_sheet_report.py, button_colors.py. The Python tests use Playwright.
- Commit messages end with Claude's attribution lines.
- Mat's preferences: bullets, fuller explanations, complete code replacements, challenge his framing, confirm only before large tasks.

## Known Issues
- Sounds with no MP3 (always the built-in synth): timer ticks (last 5 s), time's-up buzzer, knockout, Fermata and Modulation item sounds. Add an MP3 + an entry in SOUND_FILES to replace any of them.
- ☰ menu shows a sound check (how many MP3s loaded, which failed) — use it to diagnose a board that plays beeps.
- (Fixed 12/15/2026) classes_sheet_report.py and remote_e2e.py run again from any clone; shared setup is in tests/helper.py (PEER_NODE_MODULES = a node_modules folder with peer@1 + express@4).
- The button fix isn't confirmed on the real ViewBoard yet. Mat needs to hard-refresh there.
  - If buttons are still pale, get the browser line from the ☰ menu. That would point to the browser overriding colors itself (e.g. forced dark mode), which needs a different fix.
- At 1024×768 the Rules section on the setup screen needs scrolling. This is minor and works as is.

## Next Steps
- Confirm the ViewBoard shows dark buttons and the mystery-box board correctly after a refresh.
- After that, nothing is queued. Ask Mat what he wants next.
- Remote redesign (12/14/2026, Mat: "build them all"): primary actions in .rc-act big buttons at the card bottom; bottom bar = Undo / Final round / ☰ More (ui.panel 'more'). Freshness: board snapshot has v (ver++ per sync) + theme; pong carries v; controller marks stale when pong.v > stV, shows #rcFresh + red #rcStale banner, auto-resync after 3 s (hello again, then connect()). Remote follows board theme (body.winter from d.theme; applyTheme calls RemoteHost.sync()). Team panel badges: sudden death, next up, next shooter P#. Pick bar: N LEFT + 🎲 Random (ui:random). Steal order chips. Timer .warn ≤5 s, .out at 0. Toasts small top-right. Portrait ≤899px = team strip on top; phone ≤560px = buttons 2-up. Snow never runs on ?remote pages. Shooter shows numbers only (no roster feature). Test: tests/remote_redesign_e2e.py (18 checks).
