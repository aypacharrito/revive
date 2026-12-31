# The shared installer

One window in the app's own look. No questions: it installs, then the app opens. Made for any app built with electron-builder's `nsis` target on Windows.

## Give an app its installer

1. Copy this `base` folder into the app, and make a folder beside it for the app (see `../revive`).
2. Fill in `brand.json`: name, colors for dark and light, the logo as SVG paths, and three lines of words. A logo part with `"progress": true` fills up while it installs: `"sweep"` goes around, `"rise"` goes up.
3. `python3 base/make-fonts.py <title.woff2> 600 <text.woff2> 400 600 <folder>` cuts the app's fonts down to about 25 KB each.
4. `node base/make-brand.mjs <folder>` writes `brand.txt`. It stops if any words are too faint to read.
5. In package.json, under `build.nsis`: `"include": "installer/<folder>/setup.nsh"`, `"oneClick": true`, `"perMachine": false`.

Nothing else changes: same file name, app id, folder, `latest.yml` and update switches.

## What it does

| Step | What happens |
|---|---|
| Open | Our window, on the screen where the pointer is. If the app is open, it asks before closing it. |
| Check | Enough room for the new version? If not, it says how much to free, and Try again. |
| Unpack | Into `<app folder>.new`, on every processor core. Every file is checked. Cancel works until this is done. |
| Swap | The old folder steps aside and the new one takes its place. If that fails, the old one goes back. |
| Finish | electron-builder writes shortcuts and the uninstaller. The app opens, our window closes, the old version is deleted. |

A silent update (`/S`) does the same without a window. If the package can't be read by our unpacker, it uses electron-builder's ordinary way.

## Files

- `setup.nsh`, `hooks-early.nsh`, `hooks-late.nsh`: where it plugs into electron-builder.
- `src/`: the window (`window.cpp`), the unpacker (`unpack.cpp`), what NSIS calls (`plugin.cpp`), and the public domain LZMA code from 7-Zip 23.01.
- `plugin/AppSetup.dll`: built by `src/build.sh`. The check on GitHub fails if it isn't exactly what the source makes.
- `tests/`: run by `.github/workflows/installer-check.yml` on real Windows.

## Moving to a newer electron-builder

`hooks-*.nsh` replace five of electron-builder's macros: `LogSetMacro`, `quitSuccess`, `uninstallOldVersion`, `compute_files_for_current_arch`, `decompress`. If one is renamed, the build stops with a message. After any upgrade, compare those macros in `node_modules/app-builder-lib/templates/nsis` with ours and run the Installer check. Made with 26.15.3.

## Signing and scripts

The installer, a silent update and the uninstaller start no PowerShell or command window. electron-builder's ordinary installer starts hidden PowerShell to see whether the app is open; `customCheckAppRunning` replaces that with direct Windows calls, so keep it. Once an app is signed and `publisherName` is set, electron-updater itself starts hidden PowerShell to check each download. Give it our own check through `verifyUpdateCodeSignature` before the first signed release.

## Kinds of files

7-Zip rearranges some files before packing them: programs by processor, `.wav` sound by delta. Our unpacker knows x86, ARM, ARM64 and delta. Any other kind makes the whole package go the ordinary, slower way, where Cancel and a power cut are less safe. So run the Installer check whenever an app starts to ship new kinds of files. `tests/unpack.cpp` unpacks one package, to compare with `diff`.
