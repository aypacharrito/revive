# REVIVE console emulation architecture · October 10, 2026

## Built in since 1.5.0 (December 31, 2026)

Game Boy, Game Boy Color and Game Boy Advance games open inside REVIVE. Nothing is installed or connected.

- **Emulator:** mGBA through `@thenick775/mgba-wasm` 2.7.1, unchanged, MPL-2.0. Credits, licence and exact source are in `desktop/THIRD-PARTY.md`. It carries its own replacement for the console's system file, so none is needed.
- **Window:** `src/player.cjs` opens each game in its own sandboxed window with a private address (`revive-play://`), no internet, no permissions and ten calls of its own. The library's calls refuse it.
- **Files:** `src/core/roms.cjs` checks the header, size and length before anything runs, and takes a game out of a zip in memory.
- **Saves:** `src/core/game-saves.cjs` keeps `game.sav` and the exact spot in the app's `saves` folder, named after the game's contents. It writes a new file and swaps it in. A RetroArch save beside the game or in RetroArch's own folder is copied in the first time.
- **Free games:** `desktop/free-games/games.json` lists maker, licence, source and SHA-256. A game goes in only when its code, art and music all allow it. MeteoRain was left out because its music is non-commercial.
- **Not used:** Snes9x, Genesis Plus GX and PicoDrive have non-commercial licences ([list](https://docs.libretro.com/development/licenses/)).
- **Tests:** `npm test`, then `npm run test:app`, which plays real games in the real app.

## NES, built in since 1.9.0

- **Emulator:** JSNES 3.1.0, unchanged, Apache-2.0. `player/nes.mjs` runs it in the same closed game window as the Game Boy games.
- **Saves:** battery saves and the exact spot, in the same place and form as the Game Boy games.
- **Two players:** the keyboard and the first controller are player one, the second controller is player two.
- **Not every cartridge:** `roms.cjs` lists the boards it can play and says so for the others.
- **Free game:** Falling by xram64 (MIT). DABG was left out because its maker asks not to have it bundled.

## GameCube and Wii, built in since 1.8.0

- **Emulator:** the official Dolphin 2606a for Windows, unchanged, GPL-2.0-or-later. `desktop/scripts/get-emulators.mjs` downloads it when the app is built and checks its SHA-256. It is a separate program inside `resources/engines/dolphin`.
- **Start:** `src/core/dolphin.cjs` opens it straight into the game, full screen, without its own window, questions, statistics or updates. Esc stops the game.
- **Files:** `src/core/discs.cjs` reads the console from the disc itself, so nobody has to choose.
- **Saves:** each game has its own folder in the app's `saves` folder, named after the disc's contents. Only the memory card or Wii save part goes into backups and the cloud.
- **Controls:** player one has the keyboard and the first controller together. Players two to four use controllers. A Wii Remote is not set up yet.
- **Test:** `tests/e2e/dolphin.e2e.cjs` plays the free 240p Test Suite on the real Windows screen, with real key presses.

## PSP, built in since 1.13.0

- **Emulator:** the official PPSSPP 2.0.2 for Windows, unchanged, GPL-2.0-or-later, in `resources/engines/ppsspp`. It needs no files from a console.
- **Start:** `src/core/ppsspp.cjs` gives each game its own memory stick folder. Esc, or Start and Back together on a controller, leaves the game.
- **Files:** iso, cso and pbp say inside that they are PSP games. A chd does not, so that one is added from the Consoles page.
- **Saves:** only the game's `PSP/SAVEDATA` folder goes into backups and the cloud.
- **Test:** `tests/e2e/psp.e2e.cjs` plays our own small game (`tests/psp-test`, CC0), saves in it, closes it and opens it again. `make-iso.py` builds its disc.

## Picture settings, chosen by REVIVE

`src/core/graphics.cjs` reads the graphics card, its memory and the screen's height each time a game starts, and passes the choice to the emulator. Nothing is stored, so another PC gets its own.

| Card | GameCube and Wii, at most | PSP, at most |
| --- | --- | --- |
| Its own card, 6 GB or more | 6 times the console | 10 times |
| Its own card, 3 GB or more, or unknown memory | 4 times | 8 times |
| Inside the processor, or very small | 2 times | 4 times |
| No real card | the console's own size | the console's own size |

It never goes past what the screen can show. With two cards in a PC, REVIVE asks Windows for the strong one through the same per-program setting Windows has, unless the person already chose.
These limits are careful guesses from the cards' classes, not measurements of each game.

The rest of this page is about the consoles that still use an emulator installed on the PC.

## Implemented

- Console import is local and stores only the selected path, platform, title, and launcher metadata. Nothing is uploaded or decrypted.
- Explicit platform and file-extension allowlists; no arbitrary shell command template and no shell execution. Separate binary-picker and RetroArch core-picker are user initiated.
- Launch arguments are assembled from approved adapters and passed as argument arrays to `spawn(..., {shell:false})`.
- One unified REVIVE library for PC and console games, with artwork, favorites, playtime, save directory linking and optional WebDAV backups.
- The Consoles page reflects missing engine/core files; the graphics card's name is shown there.
- 14 systems: 7 built in, 7 through 5 separate emulators that are not bundled.

## Engine mapping (official sources)

| REVIVE system | Engine | Source/documentation | Launch model |
| --- | --- | --- | --- |
| SNES/Genesis/N64 | RetroArch | https://docs.libretro.com/guides/cli-intro/ | retroarch.exe -L core.dll game.ext |
| PS1 | DuckStation | https://github.com/stenzek/duckstation/wiki/Command-Line-Arguments | duckstation.exe -batch -fullscreen -- game.cue |
| PS2 | PCSX2 | https://pcsx2.net/docs/advanced/cli/ | pcsx2-qt.exe -batch -fullscreen -- game.iso |
| PS3 | RPCS3 | https://rpcs3.net/ | rpcs3.exe --no-gui EBOOT.BIN (may require format-specific configuration; test with your game) |
| Original Xbox | xemu | https://xemu.app/docs/cli/ | xemu.exe -full-screen -dvd_path game.iso |
| GameCube/Wii | Dolphin | https://github.com/dolphin-emu/dolphin/blob/master/Readme.md | Dolphin.exe --batch --exec game.iso |

**Emulator prerequisites and caveats:** RetroArch must have the correct core; PS1/PS2 and PS3 often need system firmware configured legally and independently; xemu requires specific system files and configuration, documented at https://xemu.app/docs/required-files/ . Some ISO formats aren't compatible with every emulator. RPCS3 launches and compatibility differ by title; the first adapter is experimental and must be tested on Windows. Users should install official releases and respect third-party licenses; particularly, DuckStation imposes restrictions on modified redistributions, so REVIVE never bundles or modifies it.

## GPU performance

- NVIDIA GeForce/RTX and AMD Radeon use the emulator's Vulkan/Direct3D/OpenGL graphics backends. REVIVE does not render the emulator's game graphics itself and cannot guarantee 0 lag.
- PCSX2 recommends *Automatic* graphics selection when unsure: https://pcsx2.net/docs/configuration/general/ . Vulkan may be excellent on both NVIDIA and AMD, but the correct choice is emulator/game-specific.
- RPCS3 can be CPU intensive. High GPU specifications don't guarantee compatible or high-speed PS3 emulation; see https://rpcs3.net/quickstart .
- Monitor frame pacing, shader compilation stutter, and CPU bottlenecks before changing settings. For users with iGPUs and discrete GPUs, Windows Graphics Settings can select a preferred high-performance GPU per emulator executable.

## Nintendo Switch: not auto-integrated

Yuzu's original development was shut down in March 2024, and Ryujinx development ended in October 2024 after contact from Nintendo. Nothing in REVIVE supports decrypting Switch packages, fetching Nintendo firmware, keys or downloads. Purchasing a physical or digital game does not by itself guarantee you can lawfully transfer and use the game file elsewhere. Do not treat an obsolete emulator binary or unofficial fork as a verified supported integration.

Reference: https://www.theverge.com/2024/10/1/24259791/nintendo-ryujinx-switch-emulator-gdkchan-removed-downloads-github

## Not included

- Game content, BIOS/firmware, keys, emulators for the other consoles, console jailbreaks, backup instructions that circumvent protections.
- Dedicated multiplayer relay / Netplay integration. Launching an emulator is not the same as making a formerly offline game online. RetroArch has optional netplay for certain cores, but cannot apply universally; PS3 and Xbox emulators have their own limitations.
- Automatic emulator installation/configuration, per-game graphics profiling, cross-device save-conflict handling.

## Planned next tests on Windows

1. Double-click RUN_NOW.bat with and without Node.js installed. Confirm first-run install and startup.
2. Configure official RetroArch + mGBA core; import a legal homebrew GB/GBA file; launch, exit, reopen and verify library persistence.
3. Configure PCSX2, DuckStation, Dolphin and xemu, verifying their officially documented flags with legal user-supplied test games.
4. RPCS3 boot path verification and game compatibility checks; no promise of broad support.
5. Benchmark on NVIDIA and AMD systems, comparing emulator Automatic vs Vulkan/D3D with CPU/GPU telemetry.
