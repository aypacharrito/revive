'use strict';
/** GameCube and Wii games play with Dolphin, which comes with REVIVE. It opens straight into the game, without its own window.
 *  Every game has a folder of its own, so its saves can be backed up and moved to the cloud alone. */
const fs = require('node:fs');
const path = require('node:path');
const { discPrint } = require('./discs.cjs');
const pad = (number, line) => `[GCPad${number}]\n${Object.entries(line).map(([name, value]) => `${name} = ${value}`).join('\n')}\n`;
const controller = index => {
  const at = name => `XInput/${index}/Gamepad:${name}`;
  // The first player can use the keyboard or a controller, without choosing. The keys are the same as in the other games.
  const use = (name, key) => index === 0 && key ? `\`${key}\` | \`${at(name)}\`` : `\`${index === 0 ? at(name) : name}\``;
  return {
    Device: index === 0 ? 'DInput/0/Keyboard Mouse' : `XInput/${index}/Gamepad`,
    'Buttons/A': use('Button A', 'X'), 'Buttons/B': use('Button B', 'Z'), 'Buttons/X': use('Button X', 'C'), 'Buttons/Y': use('Button Y', 'S'),
    'Buttons/Z': use('Shoulder R', 'D'), 'Buttons/Start': use('Start', 'RETURN'),
    'Main Stick/Up': use('Left Y+', 'UP'), 'Main Stick/Down': use('Left Y-', 'DOWN'), 'Main Stick/Left': use('Left X-', 'LEFT'), 'Main Stick/Right': use('Left X+', 'RIGHT'),
    'C-Stick/Up': use('Right Y+', 'I'), 'C-Stick/Down': use('Right Y-', 'K'), 'C-Stick/Left': use('Right X-', 'J'), 'C-Stick/Right': use('Right X+', 'L'),
    'Triggers/L': use('Trigger L', 'Q'), 'Triggers/R': use('Trigger R', 'W'), 'Triggers/L-Analog': use('Trigger L', 'Q'), 'Triggers/R-Analog': use('Trigger R', 'W'),
    'D-Pad/Up': use('Pad N', 'T'), 'D-Pad/Down': use('Pad S', 'G'), 'D-Pad/Left': use('Pad W', 'F'), 'D-Pad/Right': use('Pad E', 'H'),
    'Rumble/Motor': index === 0 ? `\`${at('Motor L')}\` | \`${at('Motor R')}\`` : '`Motor L` | `Motor R`',
    ...(index === 0 ? { 'Options/Always Connected': 'True' } : {})
  };
};
const FILES = {
  'Dolphin.ini': '[Core]\nSIDevice0 = 6\nSIDevice1 = 6\nSIDevice2 = 6\nSIDevice3 = 6\n[Display]\nFullscreen = True\n',
  // Used only when the picture for this PC is not known.
  'GFX.ini': '[Settings]\nInternalResolution = 3\n',
  // Back and Start together leave the game, so a controller is enough.
  'Hotkeys.ini': '[Hotkeys]\nDevice = DInput/0/Keyboard Mouse\nGeneral/Stop = `ESCAPE` | (`XInput/0/Gamepad:Back` & `XInput/0/Gamepad:Start`)\n',
  'GCPadNew.ini': [0, 1, 2, 3].map(index => pad(index + 1, controller(index))).join('')
};
const homeOf = (root, game) => path.join(root, `disc-${discPrint(game.exe).slice(0, 32)}`);
const savesOf = (root, game) => path.join(homeOf(root, game), game.platform === 'wii' ? 'Wii' : 'GC');
function programIn(resources, exists = fs.existsSync) { const exe = path.join(resources || '', 'engines', 'dolphin', 'Dolphin.exe'); return resources && exists(exe) ? exe : null; }
/** Writes the first settings once. What a person changes later stays. */
function prepare(root, game) {
  const home = homeOf(root, game), config = path.join(home, 'Config');
  fs.mkdirSync(config, { recursive: true }); fs.mkdirSync(savesOf(root, game), { recursive: true });
  for (const [name, text] of Object.entries(FILES)) if (!fs.existsSync(path.join(config, name))) fs.writeFileSync(path.join(config, name), text);
  return home;
}
/** These hold on every start: no questions about statistics, no updates of its own, no messages over the game. */
const ALWAYS = ['Dolphin.Analytics.PermissionAsked=True', 'Dolphin.Analytics.Enabled=False', 'Dolphin.AutoUpdate.UpdateTrack=', 'Dolphin.Interface.OnScreenDisplayMessages=False', 'Dolphin.Interface.ConfirmStop=False', 'Dolphin.Display.RenderToMain=False'];
/** The picture is passed at each start and not kept, so every PC gets its own. The second one draws new effects without stopping the game. */
const pictureOf = picture => picture ? [`Graphics.Settings.InternalResolution=${picture.scale}`, `Graphics.Settings.ShaderCompilationMode=${picture.smooth ? 2 : 0}`] : [];
const launchWith = (exe, home, game, picture) => ({ command: exe, args: ['--batch', '--user', home, ...[...ALWAYS, ...pictureOf(picture?.dolphin)].flatMap(value => ['--config', value]), '--exec', game.exe], cwd: path.dirname(exe), engine: 'dolphin', own: true });
module.exports = { programIn, prepare, savesOf, homeOf, launchWith, FILES };
