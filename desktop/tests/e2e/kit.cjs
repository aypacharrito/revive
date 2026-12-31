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
async function launch(profile, args = []) {
  const { NODE_OPTIONS, ELECTRON_RUN_AS_NODE, ...env } = process.env;
  const soft = process.platform === 'linux' ? ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
  const app = await _electron.launch({ executablePath: process.env.REVIVE_APP || require('electron'), args: [...(process.env.REVIVE_APP ? [] : [DESKTOP]), `--user-data-dir=${profile}`, ...soft, ...args], env });
  const library = await app.firstWindow();
  await library.waitForSelector('.page-title');
  return { app, library };
}
const gameWindow = app => until(() => app.windows().find(page => page.url().startsWith('revive-play:')), 'the game window');
/** A small fingerprint of what the game shows, read from the window itself. */
async function picture(app, name) {
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows().find(item => item.webContents.getURL().startsWith('revive-play:')).webContents.capturePage()).toPNG().toString('base64'));
  const bytes = Buffer.from(png, 'base64');
  if (name) fs.writeFileSync(path.join(shots, `${name}.png`), bytes);
  return bytes;
}
const choose = (app, file) => app.evaluate(({ dialog }, chosen) => { dialog.showOpenDialog = async () => ({ canceled: !chosen, filePaths: chosen ? [chosen] : [] }); }, file);
const profile = () => fs.mkdtempSync(path.join(os.tmpdir(), 'revive-e2e-'));
module.exports = { launch, gameWindow, picture, choose, profile, until, wait, shots, DESKTOP };
