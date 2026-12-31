'use strict';
/** PSP games play with PPSSPP, which comes with REVIVE. It opens straight into the game, and leaving the game comes straight back.
 *  Every game has a memory stick of its own, so its saves can be backed up and moved to the cloud alone. */
const fs = require('node:fs');
const path = require('node:path');
const { discPrint } = require('./discs.cjs');
const key = code => `1-${code}`, pad = code => `20-${code}`, axis = (number, down) => pad(4000 + number * 2 + (down ? 1 : 0));
// The keys are the same as in the other games: X and Z, the arrows, Enter and Backspace.
const CONTROLS = {
  Up: [key(19), pad(19)], Down: [key(20), pad(20)], Left: [key(21), pad(21)], Right: [key(22), pad(22)],
  Cross: [key(52), pad(96)], Circle: [key(54), pad(97)], Square: [key(29), pad(99)], Triangle: [key(47), pad(100)],
  L: [key(45), pad(102)], R: [key(51), pad(103)], Start: [key(66), pad(108)], Select: [key(67), pad(109)],
  'An.Up': [key(37), axis(1)], 'An.Down': [key(39), axis(1, true)], 'An.Left': [key(38), axis(0, true)], 'An.Right': [key(40), axis(0)],
  // Start and Select together leave the game, so a controller is enough. One button alone would do it by accident.
  Pause: [key(111), `${pad(108)}:${pad(109)}`]
};
const controls = () => `[ControlMapping]\n${Object.entries(CONTROLS).map(([name, uses]) => `${name} = ${uses.join(',')}`).join('\n')}\n`;
/** These hold on every start: no first questions, no updates of its own, nothing shown online. */
const settingsFor = picture => ({
  General: { FirstRun: 'False', CheckForNewVersion: 'False', AutoRun: 'True', DiscordRichPresence: 'False', ShowMenuBar: 'False' },
  Graphics: { FullScreen: 'True', LowLatencyPresent: 'True',
    // PPSSPP would try Vulkan first and stop with a question where a card has none. Direct3D 11 works on every PC.
    GraphicsBackend: picture?.vulkan ? '3 (VULKAN)' : '2 (DIRECT3D11)', InternalResolution: String(picture?.scale || 0) }
});
/** PPSSPP rewrites its whole settings file when it closes. Only the lines above are changed, the rest stays. */
function patch(text, wanted) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const [section, values] of Object.entries(wanted)) {
    let from = lines.findIndex(line => line.trim() === `[${section}]`);
    if (from < 0) from = lines.push(`[${section}]`) - 1;
    for (const [name, value] of Object.entries(values)) {
      let end = lines.findIndex((line, at) => at > from && /^\s*\[/.test(line)); if (end < 0) end = lines.length;
      const at = lines.findIndex((line, index) => index > from && index < end && line.split('=')[0].trim() === name && line.includes('='));
      if (at < 0) lines.splice(from + 1, 0, `${name} = ${value}`); else lines[at] = `${name} = ${value}`;
    }
  }
  return `${lines.join('\n').trim()}\n`;
}
const homeOf = (root, game) => path.join(root, `disc-${discPrint(game.exe).slice(0, 32)}`);
const savesOf = (root, game) => path.join(homeOf(root, game), 'PSP', 'SAVEDATA');
function programIn(resources, exists = fs.existsSync) { const exe = path.join(resources || '', 'engines', 'ppsspp', 'PPSSPPWindows64.exe'); return resources && exists(exe) ? exe : null; }
function prepare(root, game, picture) {
  const home = homeOf(root, game), system = path.join(home, 'PSP', 'SYSTEM'), ini = path.join(system, 'ppsspp.ini'), keys = path.join(system, 'controls.ini');
  fs.mkdirSync(system, { recursive: true }); fs.mkdirSync(savesOf(root, game), { recursive: true });
  fs.writeFileSync(ini, patch(fs.existsSync(ini) ? fs.readFileSync(ini, 'utf8') : '', settingsFor(picture?.psp)));
  if (!fs.existsSync(keys)) fs.writeFileSync(keys, controls());
  return home;
}
const launchWith = (exe, home, game) => ({ command: exe, args: [`--memstick=${home}`, '--fullscreen', '--escape-exit', '--pause-menu-exit', game.exe], cwd: path.dirname(exe), engine: 'ppsspp', own: true });
module.exports = { programIn, prepare, savesOf, homeOf, launchWith, patch, CONTROLS };
