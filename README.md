# pinterm

[![Mechatron Prime CI](https://img.shields.io/endpoint?url=https%3A%2F%2Fthelio-nixos.tail66c90.ts.net%2Fbadges%2Fpinterm.json&style=for-the-badge)](https://thelio-nixos.tail66c90.ts.net/mechatron-prime/)

Play five pinball tables in your terminal or browser. Build a freight train, thread a wormhole or light the lock for two-ball multiball. Each table has its own synthesized sound effects. Hit the center bumper on Neon Classic for your first 100 points.

[Play in the interactive README](https://pmarreck.github.io/pinterm/README.html) · [Play full screen](https://pmarreck.github.io/pinterm/) · [Watch a seeded game](https://pmarreck.github.io/pinterm/?demo&seed=7)

[![A ball rebounds from the flashing center bumper on Neon Classic. The terminal shows 100 points on ball one of three.](docs/terminal.png)](https://pmarreck.github.io/pinterm/)

## Play in a terminal

On Linux with [Nix](https://nixos.org/) and flakes enabled, run

```sh
nix run github:pmarreck/pinterm
```

Choose a table with `[` or `]`. Press Space to start, then hold Space and release to launch. Flip with `Z` and `/` or the left and right arrows. Press `T` to nudge, `P` to pause, `M` to mute, `H` for rules and `Q` to quit.

Try an 80×24 terminal or larger. Add `-- --mute` for silent play or `-- --ascii` for a plain text table. See the [player and developer reference](docs/reference.md) for cross-builds, touch gestures, scoring, saved scores and terminal support.

## Build and test

```sh
nix build
nix build .#web
./test
```

The [Roc](https://www.roc-lang.org/) core handles physics, scoring, rendering and audio. The [replay test](tests/web/web_test) compares native and WebAssembly frame bytes and events across all five tables. The browser displays the same ANSI output through [ghostty-web](https://github.com/coder/ghostty-web).

[MIT license](LICENSE)
