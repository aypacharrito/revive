'use strict';
const { transition, isSafeRestart } = require('./core/update-policy.cjs');

/**
 * Packaged Windows NSIS builds only. The installed application is updated;
 * imported games, ROMs, userData and backup directories are NOT in the installer.
 * Someone who is signed in and on the list gets updates from REVIVE's own site, with their sign-in.
 * Until that site answers, the public GitHub Releases in desktop/package.json are used, as before.
 */
const PUBLIC_FEED = Object.freeze({ provider: 'github', owner: 'aypacharrito', repo: 'revive', releaseType: 'release' });
function createUpdateService({ app, emit, sessions, injectedUpdater = null, signedInFeed = async () => null, platform = process.platform }) {
  const enabled = platform === 'win32' && app.isPackaged;
  const autoUpdater = enabled ? (injectedUpdater || require('electron-updater').autoUpdater) : null;
  let state = { phase: enabled ? 'checking' : 'development', version: app.getVersion(), enabled, progress: null, message: '', updatedAt: Date.now() };
  let checking = null;
  let timer;
  let started = false;
  let own = false;
  /** `{ url, token }` when the site gives this account its updates. The token is only ever sent to that address: electron-updater drops it when the site points to another host. */
  async function chooseFeed() {
    const feed = await signedInFeed().catch(() => null);
    if (feed) { autoUpdater.requestHeaders = { Authorization: `Bearer ${feed.token}` }; autoUpdater.setFeedURL({ provider: 'generic', url: feed.url }); own = true; }
    else if (own) { autoUpdater.requestHeaders = null; autoUpdater.setFeedURL(PUBLIC_FEED); own = false; }
  }
  function publish(phase, payload = {}) { state = transition(state, phase, payload); emit({ ...state }); }
  // Once the downloads are private, a copy that is not signed in finds nothing.
  const safeError = error => { const text = String(error?.message || error || 'Unknown update error'); return !own && /\b404\b/.test(text) ? 'Sign in on the Community page to get updates.' : text.slice(0, 220); };
  if (enabled) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    // Don't enable unrestricted update headers or user-provided update URLs.
    autoUpdater.on('checking-for-update', () => publish('checking'));
    autoUpdater.on('update-available', info => publish('available', info));
    autoUpdater.on('update-not-available', () => publish('current'));
    autoUpdater.on('download-progress', progress => publish('downloading', progress));
    autoUpdater.on('update-downloaded', info => publish('ready', info));
    autoUpdater.on('error', error => publish('error', { message: safeError(error) }));
  }
  async function check() {
    if (!enabled) return { ...state };
    if (state.phase === 'ready' || state.phase === 'downloading') return { ...state };
    if (checking) return checking;
    checking = (async () => {
      try { await chooseFeed(); await autoUpdater.checkForUpdates(); }
      catch (error) { publish('error', { message: safeError(error) }); }
      finally { checking = null; }
      return { ...state };
    })();
    return checking;
  }
  function start() {
    if (started || !enabled) return;
    started = true;
    // Never block app startup or prevent offline gaming.
    const immediate = setTimeout(() => void check(), 4200);
    immediate.unref?.();
    timer = setInterval(() => void check(), 4 * 60 * 60 * 1000);
    timer.unref?.();
  }
  function installNow() {
    if (!enabled || !isSafeRestart(sessions.size, state.phase)) {
      throw new Error(sessions.size ? 'Close your running games before restarting REVIVE.' : 'No fully downloaded update is ready.');
    }
    // Explicit action only; ordinary automatic updates install on app exit.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return true;
  }
  function stop() { if (timer) clearInterval(timer); }
  return { status: () => ({ ...state }), start, check, installNow, stop };
}
module.exports = { createUpdateService };
