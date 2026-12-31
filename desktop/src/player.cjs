'use strict';
/** Opens a built-in game in a window of its own. That window has no internet, no files and no way to reach the library:
 *  it gets the game and its save, and can only hand a save back. */
const { BrowserWindow, ipcMain, session, protocol } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { readGame } = require('./core/roms.cjs');
const { createSaveStore, oldSavePlaces } = require('./core/game-saves.cjs');
const SCHEME = 'revive-play', HOME = `${SCHEME}://app/`;
const ENGINE_FOLDER = path.dirname(require.resolve('@thenick775/mgba-wasm'));
const ENGINE = `mgba-wasm ${require('@thenick775/mgba-wasm/package.json').version}`;
const NES_FILE = require.resolve('jsnes');
const NES_ENGINE = `jsnes ${JSON.parse(fs.readFileSync(path.join(path.dirname(NES_FILE), '../package.json'), 'utf8')).version}`;
const PAGES = path.join(__dirname, '../player');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.woff2': 'font/woff2' };
// Only these files exist as far as the game window is concerned.
const FILES = new Map([
  ['/', path.join(PAGES, 'index.html')], ['/player.css', path.join(PAGES, 'player.css')], ['/player.mjs', path.join(PAGES, 'player.mjs')], ...['controls.mjs', 'moments.mjs', 'gameboy.mjs', 'nes.mjs', 'nes-sound.mjs'].map(name => [`/${name}`, path.join(PAGES, name)]), ['/engine/jsnes.js', NES_FILE],
  ['/dm-sans.woff2', path.join(__dirname, '../ui/fonts/dm-sans.woff2')],
  ...['mgba.js', 'mgba.wrapper.js', 'mgba.wasm', 'mgba.data'].map(name => [`/engine/${name}`, path.join(ENGINE_FOLDER, name)])
]);
const HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'"
};
/** Must run before the app is ready. */
const registerScheme = () => protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function createPlayerHost({ saveRoot, preferences, onStart, onStop, retroarch = () => null, startLimit = 30000, flushLimit = 3000, saveLimit = 15000 }) {
  // An exact spot only fits the engine that made it, so each engine marks its own.
  const stores = { nes: createSaveStore(saveRoot, NES_ENGINE) }, store = createSaveStore(saveRoot, ENGINE), storeOf = kind => stores[kind] || store, open = new Map();
  let ready = false;
  function prepare() {
    if (ready) return;
    ready = true;
    const own = session.fromPartition('revive-player');
    own.protocol.handle(SCHEME, async request => {
      const url = new URL(request.url), file = url.host === 'app' ? FILES.get(url.pathname) : null;
      if (!file) return new Response('', { status: 404 });
      return new Response(await fs.promises.readFile(file), { headers: { ...HEADERS, 'Content-Type': TYPES[path.extname(file)] } });
    });
    own.webRequest.onBeforeRequest((details, answer) => answer({ cancel: !details.url.startsWith(HOME) }));
    own.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
    own.setPermissionCheckHandler(() => false);
    const from = event => { const play = [...open.values()].find(item => item.contents === event.sender); if (!play) throw Error('Not allowed.'); return play; };
    ipcMain.handle('player:boot', event => {
      const play = from(event), saved = storeOf(play.kind).load(play.print);
      return { title: play.title, kind: play.kind, game: play.bytes, save: saved.save, spot: saved.spot, sound: preferences.read().playerSound !== false, fullscreen: play.window.isFullScreen() };
    });
    ipcMain.handle('player:ready', event => { const play = from(event); store.opened(play.print); play.bytes = null; play.started(); });
    ipcMain.handle('player:failed', event => from(event).failed(Error('This game did not start. Its file may be damaged.')));
    ipcMain.handle('player:save', (event, value) => { const play = from(event); return storeOf(play.kind).store(play.print, value); });
    ipcMain.handle('player:flushing', event => from(event).flushing?.());
    ipcMain.handle('player:flushed', event => from(event).finish());
    ipcMain.handle('player:exit', event => from(event).window.close());
    ipcMain.handle('player:sound', (event, on) => { from(event); preferences.write({ playerSound: !!on }); });
    ipcMain.handle('player:fullscreen', event => { const { window } = from(event), on = !window.isFullScreen(); window.setFullScreen(on); preferences.write({ playerFullscreen: on }); return on; });
  }
  function play(game) {
    prepare();
    const { bytes, kind, print } = readGame(game.exe);
    if (open.has(print)) { const { window } = open.get(print); if (window.isMinimized()) window.restore(); window.focus(); throw Error('This game is already running.'); }
    const folder = store.folderOf(print);
    store.adopt(print, oldSavePlaces(game.exe, retroarch()));
    return new Promise((resolve, reject) => {
      const window = new BrowserWindow({
        width: 1120, height: 780, minWidth: 480, minHeight: 432, title: game.title, backgroundColor: '#000000', autoHideMenuBar: true, fullscreen: preferences.read().playerFullscreen !== false,
        webPreferences: { session: session.fromPartition('revive-player'), preload: path.join(__dirname, 'player-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' }
      });
      window.removeMenu();
      let state = 'opening', closing = null;
      const end = error => {
        if (state === 'ended') return;
        const wasPlaying = state === 'playing';
        state = 'ended'; clearTimeout(limit); clearTimeout(closing); open.delete(print);
        if (!window.isDestroyed()) window.destroy();
        if (wasPlaying) onStop(game, error || null); else reject(error || Error('The game was closed before it started.'));
      };
      const limit = setTimeout(() => end(Error('This game took too long to start. Try again.')), startLimit);
      const item = { window, contents: window.webContents, print, kind, bytes, title: game.title,
        started() { if (state !== 'opening') return; state = 'playing'; clearTimeout(limit); onStart(game, { saveDir: folder }); resolve(true); },
        failed: end, finish: () => end() };
      open.set(print, item);
      window.on('page-title-updated', event => event.preventDefault());
      window.on('close', event => {
        if (state !== 'playing') return end();
        event.preventDefault();
        if (closing) return;
        // The game hands over its last save first. If it does not answer, it closes anyway with the save from a moment ago.
        closing = setTimeout(() => end(), flushLimit);
        // Once it answers, a slow disk gets more time.
        item.flushing = () => { clearTimeout(closing); closing = setTimeout(() => end(), saveLimit); };
        window.webContents.send('player:flush');
      });
      window.webContents.on('render-process-gone', () => end(Error(`${game.title} closed by itself. Your last save is safe.`)));
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      window.webContents.on('will-navigate', event => event.preventDefault());
      window.on('enter-full-screen', () => window.webContents.send('player:screen', true));
      window.on('leave-full-screen', () => window.webContents.send('player:screen', false));
      window.loadURL(HOME).catch(() => end(Error('This game did not start. Try again.')));
    });
  }
  /** Asks every open game to save and close. Resolves once they are gone. */
  async function closeAll() {
    for (const { window } of [...open.values()]) window.close();
    while (open.size) await new Promise(done => setTimeout(done, 25));
  }
  return { play, closeAll, count: () => open.size, saveFolder: print => store.folderOf(print) };
}
module.exports = { createPlayerHost, registerScheme, FILES };
