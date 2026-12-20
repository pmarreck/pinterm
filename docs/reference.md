# Player and developer reference

## Build from source

With [Nix](https://nixos.org/) (flakes enabled):

```sh
./build          # optimized build; publishes bin/linux/<arch>/pinterm
./bin/pinterm    # play (builds first if needed)
```

The Roc compiler builds only on Linux, so the macOS and Windows binaries are
cross-compiled there: `./build --target aarch64-macos` writes
`out/aarch64-macos/release/bin/pinterm`, and `--target x86_64-windows` or
`--target aarch64-windows` write `out/<target>/release/bin/pinterm.exe`. Copy
the file to that machine. On Windows, run it in Windows Terminal or any console
with VT support (Windows 10 1809 or later).

## Full browser game

Play at **<https://pmarreck.github.io/pinterm/>**.

`nix build .#web` (or `./build-web`) produces a static site in `result/`
(or `out/web/`). Serve it with any static file server and open
`index.html`. Use `?seed=N` for a repeatable game, `?table=N` to open on a
given table (0 to 4) and `?demo` for a self-playing attract mode.

The [interactive README](https://pmarreck.github.io/pinterm/README.html)
starts on Neon Classic with seed 7. Open **Game seed**, enter a whole
number from 0 to 9007199254740991 and choose **Play seed**. Copy the
resulting URL to share that starting position. **Full screen** carries
the selected table and seed into the full game. The guide never reads or
writes saved scores. Use the native program for file-based replays, sound
capture and the full range of 64-bit seeds.

On phones and tablets, touch and hold the lower-left or lower-right corner
for the flippers, and swipe down anywhere else to pull the plunger; a longer
swipe (about a third of the screen) launches harder. Between games, swipe left
or right to change tables. A firm bump of the device nudges the table; iOS
asks for motion permission after the first touch. In portrait the table
fills the screen with a compact score bar on top.

### Controls

| Key | Action |
|---|---|
| `z` or Left arrow | left flipper |
| `/` or Right arrow | right flipper |
| Space or Down arrow | plunger: hold to pull, release to launch (a tap launches at full power on terminals without release events) |
| `t` or Up arrow | nudge the table (nudge too often and the table tilts) |
| `[` / `]`, or PageUp / PageDown | previous / next table (between games) |
| `p` | pause |
| `m` | mute or unmute |
| `h` or `?` | help |
| `n` | new game |
| `q`, Esc or Ctrl-C | quit |
| Ctrl-Z | suspend (resume with `fg`) |

### Tables

Five tables, each with its own shape, toys, background art, sound palette
and high score. Flipper physics is identical on every table, so skill carries
over. Change tables between games. The old table slides off and the new one
slides in.

| Table | Shape and toys | Look and sound |
|---|---|---|
| Classic | P-I-N lanes, three pop bumpers, T-E-R-M stand-up targets, a center saucer | neon grid, arcade bleeps |
| Orbital | a full orbit loop over the top with a spinner at its crest; no slingshots, wider flippers with a center post; a wormhole from mid-field to the top lanes; I-G-N-I-T-E drop targets guarding a black-hole saucer | starfield and ringed planet, echoing space tones |
| Iron Horse | a train that shuttles across mid-field (every third hit adds a car), two crossing ramps that add cars too, a third flipper on the left wall, and a left-outlane kickback that W-E-S-T relights | winding rail track, steam whistles |
| Graveyard | steeper; three ghost bumpers that fade in and out of the world, a ghost magnet that grabs and flings the ball, R-I-P drop targets, the SOUL ramp and an upper right flipper | moon, tombstones and fog, detuned minor-key sounds |
| Clockwork | an hourglass: the upper chamber (G-E-A-R lanes, a spinning rotor, the saucer) funnels to a waist guarded by a second flipper pair, above a spinner and T-O-C-K targets | brass gears, ticks and chimes |

The alternates are original layouts in the style of classic digital tables:
Orbital after *Ignition* from Pinball Dreams (1992) and *Space Cadet* from
3D Pinball for Windows, Iron Horse after the Old West train table *Steel
Wheel*, and Graveyard after *Nightmare*, both also from Pinball Dreams.
Clockwork is new. The sources found did not document those playfields
exactly, so these borrow themes and features rather than geometry. Press `h`
in game for the current table's rules.

### Rules

You have three balls. Pop bumpers score 100 and slingshots 10, times the
bonus multiplier. Rolling through all of a table's top lanes raises the
multiplier, up to x5. The flippers rotate which lanes are lit. Completing
the table's target bank (stand-up or drop targets), or on Iron Horse
adding four train cars (each ramp, or every third train hit), lights
the lock saucer, and putting a ball into the lit saucer starts two-ball
multiball. A ramp scores 1,000 times the ramp combo (ramps within 4 seconds
of each other count up) and raises the jackpot; during multiball a ramp
also scores a super jackpot of half the jackpot. Spinners score more
the faster the ball passes, the train scores 1,000 per hit, and a magnet
capture scores 500. During multiball, each saucer shot scores a growing
jackpot. Scoring several hits within about 1.5 seconds builds a combo. A
blinking top lane at launch is a skill shot. Each ball gets one ball save
shortly after launch. End-of-ball bonus counts your hits, unless you tilted.

Each table keeps its own top-five score list, shown between games. A score
that makes the list asks for three initials, arcade style: the left flipper
cycles the letter under the cursor (space, A-Z, 0-9, then _ - * ! ?) and the
right flipper moves to the next letter, wrapping after the third. The entry
locks in after 10 seconds without a flipper press, or after three cursor moves
in a row without changing a letter.

### Saved high scores

The terminal build saves the lists to `--scores PATH`, else `$PINTERM_SCORES`,
else `$XDG_DATA_HOME/pinterm/scores.txt` (normally
`~/.local/share/pinterm/scores.txt`). The code also has the macOS location
(`~/Library/Application Support/pinterm/scores.txt`) and the Windows one
(`%APPDATA%\pinterm\scores.txt`), with cross-builds described below.
Headless replays never use a default location, so tests cannot touch
real scores. The full browser game keeps the same file in `localStorage`; the
self-playing demo and interactive README never save.

The file is plain text: a `pinterm scores 1` header line, then one line of
[printable-binary](https://github.com/pmarreck/printable-binary) glyphs. The
glyphs encode a 4-byte nonce and the scores encrypted with TEA (the Tiny
Encryption Algorithm) in counter mode. The scores are a short text list with
the BLAKE3 hash of that list appended as hex. The key is in the source, so
this keeps casual edits out rather than providing secrecy. Saves replace the
file atomically. A file that fails to decode or verify is renamed to
`scores.txt.bad-<unix time>` and kept, and pinterm starts with empty lists.

### Options

```text
--ascii, --simple   plain ASCII glyphs and no color
--no-color          monochrome
--colors MODE       truecolor | 256 | 16 | mono (default: detected from TERM/COLORTERM)
--mute / --sound    sound off / force sound on (sound is off by default over SSH)
--seed N            deterministic randomness
--fps N             frame rate, 20-120 (default 60)
--scores PATH       high-score file (default: see "Saved high scores" above)
--about, --help
```

`PINTERM_MUTE=1` also disables sound. `PINTERM_SCORES=PATH` sets the high-score file
(`--scores` takes precedence). Run `pinterm --help` for the headless
replay options used by the tests.

## Terminal and audio compatibility

- **Keyboard.** Most terminals report key presses but not key releases. In
  that case a flipper stays up for about 0.4 seconds per press, and holding
  the key extends that through autorepeat. Terminals that support the
  [kitty keyboard protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/)
  (kitty, foot, WezTerm, Ghostty and others) report releases, and pinterm then
  follows your fingers exactly.
- **Display.** The table scales to fit the terminal; 80x24 works and larger
  is nicer. Below 36x14 the game asks you to enlarge the window. Color
  falls back from 24-bit to 256 colors, 16 colors, monochrome blocks, or plain
  ASCII. Only changed cells are redrawn, so the game also plays well over SSH.
- **Sound.** Audio is mono 16-bit PCM at 22050 Hz, synthesized in Roc and
  streamed to the first player found: `pw-play` (PipeWire), `paplay`
  (PulseAudio) or `aplay` (ALSA). The Nix package also brings its own
  `paplay` as a last resort, so systems that run a PulseAudio server without
  client tools (such as WSLg on Windows) still get sound. On macOS the host
  plays through CoreAudio instead, and on Windows through waveOut, both
  in-process. With no player and no server,
  the game is silent.
  pinterm never changes system audio settings.
- **Cleanup.** The terminal is restored after a normal quit, Ctrl-C, SIGTERM,
  a crash signal, or suspend.

## Platform support

| Target | Status |
|---|---|
| Web browser (WebAssembly) | built and tested in headless Chromium; identical frames to the terminal build |
| Linux x86_64 | built and tested (static musl binary) |
| Linux aarch64 | build script supports it; not yet verified |
| macOS aarch64 | cross-compiled from Linux with `./build --target aarch64-macos`; CI runs the binary-level tests on an Apple Silicon Mac and requires its replays to match the Linux build byte for byte. Building on a Mac waits on the pinned Roc compiler's Nix package, which is marked broken on Darwin |
| macOS x86_64 | the `x64mac` Roc target links and headless runs work under Rosetta; not built by `./build` or CI |
| Windows x86_64 | cross-compiled from Linux with `./build --target x86_64-windows`; CI runs the binary-level tests under Wine (not the pseudo-terminal sessions) and requires its replays to match the Linux build byte for byte. Interactive play in a real Windows console not yet verified |
| Windows aarch64 | cross-compiled from the same source, and CI builds it on every push; nothing runs it yet |

## How it works

```text
host/pinterm.c        CLI, frame clock, headless replay, score files (portable)
host/platform_*.c     terminal raw mode, input, signals, audio: POSIX and Windows
host/audio_*.c        CoreAudio queue (macOS) and sample ring (Windows waveOut)
   │  ▲  (tick packet: clock, size, flags, raw input bytes)
   ▼  │  (frame bytes, PCM samples, event log lines)
platform/             Roc platform: hosted functions and allocator shim
src/Loop.roc          one pure step per frame: decode -> Game.step -> render -> mix
src/Game.roc          state machine, physics and scoring (fixed 1/480 s substeps)
src/Physics.roc       circle-vs-capsule contact, moving-flipper impulses
src/Table.roc         table geometry shared by physics and rendering
src/Input.roc         byte/escape-sequence/kitty-protocol decoder
src/Render.roc        half-block rasterizer, panel, color fallbacks, diff encoder
src/Audio.roc         chiptune voices and mixer
web/platform/         browser platform: wasm32 host, boxed state, output buffers
web/elm/              browser interface, key and gesture handling, Elm tests
web/site/             WASM bridge, ghostty-web terminal and device adapters
```

Everything above the C host is a pure function. Each frame, `Loop.frame`
takes the previous state and the host's tick packet and returns the next
state, the bytes to draw, the audio samples and log lines. Because of that,
nearly everything is tested without a terminal.

The Roc compiler is pinned to upstream revision `1a4df199` through
`flake.nix`, with a small patch: readonly data that holds pointers is
emitted as an ELF RELRO section, which the native linker requires.

## The browser build

The Roc core is compiled
a second time, for `wasm32`, against a small web platform (`web/platform/`):
a freestanding C host with a free-list allocator and buffers that JavaScript
reads and writes. Elm drives the frame clock, inputs and page state.
The WebAssembly module holds the game state and runs the same `Loop.frame`
the terminal build uses.
[ghostty-web](https://github.com/coder/ghostty-web), Ghostty's terminal
emulator compiled to WebAssembly, displays the ANSI output. The core's PCM
plays through Web Audio. Browsers report real key releases, so the page
sends the same kitty-protocol release sequences a capable terminal would,
and the flippers follow your fingers exactly.

The site is published to GitHub Pages from the `gh-pages` branch by
`./deploy-web`. It builds `.#web` with Nix from a clean checkout whose
`HEAD` is already on `origin/yolo`, records that source commit in the
deploy commit, and does nothing if the site is unchanged.

The test suite replays the same seeded input through the native terminal
host and through the WebAssembly module under Node.js, and requires
identical event logs and identical frame bytes. It also loads the built page
in headless Chromium and plays it with real keyboard events.

## Reproduce the terminal frame

From the repository root after building on Linux, run this in a fresh output directory by choosing unused paths for the two files.

```sh
printf '5 space\n6 release-space\n30 space\n80 release-space\n130 z\n135 release-z\n' > keys.txt
./bin/pinterm --headless --mute --colors truecolor --size 100x40 --frames 350 \
  --seed 7 --script keys.txt --frames-out replay.ansi
```

Feed frames 1 through 178 in order to a 100×40 libghostty terminal with wrapping off, stripping the frame separators. The capture uses Cobalt2, locally installed Berkeley Mono and the block and ball shapes from `web/site/glyphs.js`. The white flash marks the first 100 points.

## Tests

```sh
./test             # everything; rebuilds only if a linked input changed
./test --rebuild   # force the optimized build
```

`./test` runs:

- optimized Elm compilation, formatting, gesture and protocol tests, and elm-review
- the Roc expectations (physics, game flow, input decoding, rendering, audio
  synthesis and the per-frame loop);
- CLI checks;
- headless scripted replays that play to game over and must reproduce the
  same event log from the same seed;
- PCM capture checks;
- real pseudo-terminal sessions confirming that terminal state is restored
  after quit, signals and suspend/resume;
- the browser build: a native-versus-WebAssembly differential replay and a
  headless Chromium session driven by real keyboard events.

Continuous integration runs on Mechatron Prime CI, a self-hosted Nix build
service. For every push it builds the Linux and web packages, runs
`./test --prebuilt` against those packages (`checks.x86_64-linux.test`), and
runs `tests/platform/suite` on a Mac against the cross-compiled macOS binary (`checks.aarch64-darwin.test`) and under Wine
against the Windows x86_64 binary (`checks.x86_64-linux.windows`). That suite
runs every test of the finished binary (the pseudo-terminal sessions only on
the Mac) and a differential that requires each build to reproduce the Linux
build's event log, frames and audio exactly. The Windows arm64 binary is built
on every push but not run.

The tests check that the game works. Whether it is fun to play and the sound
is pleasant still takes a human player.

## License

MIT. See [LICENSE](../LICENSE). The native and web packages also include the
license of Roc (UPL 1.0, for compiler builtins linked into the game), and the
web site includes ghostty-web's MIT license and the Elm package notices.
