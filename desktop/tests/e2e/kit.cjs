'use strict';
/** Drives the real app the way a person does. Set REVIVE_APP to test an installed copy instead of the source. */
const { _electron } = require('playwright-core');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DESKTOP = path.join(__dirname, '../..');
const shots = process.env.REVIVE_SHOTS || path.join(os.tmpdir(), 'revive-shots');
fs.mkdirSync(shots, { recursive: true });
const wait = time => new Promise(done => setTimeout(done, time));
async function until(check, what, limit = 20000) {
  const end = Date.now() + limit;
  for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) throw Error(`Waited too long for: ${what}`); await wait(50); }
}
async function launch(profile, args = [], { opening = false } = {}) {
  const { NODE_OPTIONS, ELECTRON_RUN_AS_NODE, ...env } = process.env;
  const soft = process.platform === 'linux' ? ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
  const app = await _electron.launch({ executablePath: process.env.REVIVE_APP || require('electron'), args: [...(process.env.REVIVE_APP ? [] : [DESKTOP]), `--user-data-dir=${profile}`, ...soft, ...args], env });
  const library = await app.firstWindow();
  if (opening) return { app, library };
  await library.waitForSelector('#content > *');
  await library.waitForSelector('#opening', { state: 'detached' });
  return { app, library };
}
const gameWindow = app => until(() => app.windows().find(page => page.url().startsWith('revive-play:')), 'the game window');
/** What the game shows, one color for each of its own pixels. A window that is one pixel taller than the last time
 *  (Windows does that when it goes full screen) must not look like a different game. */
async function picture(app, name) {
  const shot = await app.evaluate(async ({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().startsWith('revive-play:'));
    const place = await webContents.executeJavaScript(`(() => { const c = document.querySelector('#screen'), r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, wide: innerWidth, columns: c.game.width, rows: c.game.height }; })()`);
    const image = await webContents.capturePage(), { width, height } = image.getSize(), pixels = image.toBitmap(), full = Math.round(Math.sqrt(pixels.length / 4 / width / height)), scale = width * full / place.wide, seen = [];
    for (let row = 0; row < place.rows; row++) for (let column = 0; column < place.columns; column++) {
      const x = Math.floor((place.x + (column + 0.5) * place.w / place.columns) * scale), y = Math.floor((place.y + (row + 0.5) * place.h / place.rows) * scale), at = (y * width * full + x) * 4;
      seen.push(pixels[at], pixels[at + 1], pixels[at + 2]);
    }
    return { png: image.toPNG().toString('base64'), seen: Buffer.from(seen).toString('base64') };
  });
  if (name) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(shot.png, 'base64'));
  return Buffer.from(shot.seen, 'base64');
}
const choose = (app, file) => app.evaluate(({ dialog }, chosen) => { dialog.showOpenDialog = async () => ({ canceled: !chosen, filePaths: chosen ? [chosen] : [] }); }, file);
const profile = () => fs.mkdtempSync(path.join(os.tmpdir(), 'revive-e2e-'));
module.exports = { launch, gameWindow, picture, choose, profile, until, wait, shots, DESKTOP };
