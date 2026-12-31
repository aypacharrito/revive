'use strict';
/** Moves a person's own games to their private cloud and back.
 *  A game is read as one long line of bytes and cut into parts named after their contents. A part that is already there is
 *  never sent twice, so stopping, crashing or losing the internet costs only the part that was on its way. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validRelative } = require('./backups.cjs');
const { steadyRename } = require('./steady-rename.cjs');
const MB = 1024 * 1024, MAX_FILES = 100000, AT_ONCE = 3;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const hash = (kind, bytes) => crypto.createHash(kind).update(bytes).digest('hex');
const describe = bytes => ({ sha256: hash('sha256', bytes), md5: hash('md5', bytes), size: bytes.length });
const nameOf = part => `${part.sha256}-${part.size}`;
const partSize = total => total > 32 * 1024 * MB ? 64 * MB : 16 * MB;
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/** A path that came from the cloud may only ever land inside the game's own folder. */
function safeName(name) {
  return validRelative(name) && !name.includes('\\') && !/[<>"|?*\x00-\x1f]/.test(name) && name.split('/').every(step => !RESERVED.test(step) && !/[. ]$/.test(step));
}
function checkIndex(index) {
  if (index?.version !== 1 || !Array.isArray(index.files) || !index.files.length || index.files.length > MAX_FILES || !Array.isArray(index.dirs) || index.dirs.length > MAX_FILES) throw Error('The cloud copy of this game is damaged.');
  const seen = new Set();
  for (const file of index.files) {
    const key = String(file?.path).toLowerCase();
    if (!safeName(file?.path) || seen.has(key) || !Number.isSafeInteger(file.size) || file.size < 0 || !Number.isFinite(file.time)) throw Error('The cloud copy of this game is damaged.');
    seen.add(key);
  }
  if (!index.dirs.every(safeName)) throw Error('The cloud copy of this game is damaged.');
  return index;
}

/** The folder a game lives in, unless it is one that also holds other things. */
function checkRoot(root, exe, shared = []) {
  const real = fs.realpathSync(root);
  if (real === path.parse(real).root || shared.some(folder => folder && samePath(folder, real))) throw Error('This game is loose in a shared folder. Move it into its own folder, then add it again.');
  const entry = path.relative(real, fs.realpathSync(exe));
  if (!entry || entry.startsWith('..') || path.isAbsolute(entry)) throw Error('Choose the folder that has the game in it.');
  return { root: real, entry: entry.split(path.sep).join('/') };
}
function walk(root) {
  const files = [], dirs = [], queue = [''];
  while (queue.length) {
    const at = queue.pop();
    for (const item of fs.readdirSync(path.join(root, at), { withFileTypes: true })) {
      const name = at ? `${at}/${item.name}` : item.name;
      if (item.isSymbolicLink()) throw Error('This game uses linked folders, so it cannot go to the cloud.');
      if (!safeName(name)) throw Error(`This file name cannot go to the cloud: ${name.slice(0, 80)}`);
      if (item.isDirectory()) { queue.push(name); dirs.push(name); }
      else if (item.isFile()) { const stat = fs.statSync(path.join(root, name)); files.push({ path: name, size: stat.size, time: Math.round(stat.mtimeMs) }); }
      if (files.length + dirs.length > MAX_FILES) throw Error('This folder has too many files to be one game.');
    }
  }
  return { files, dirs };
}
/** Everything a game needs: a PC game's folder, or a console game's file and the files it names. */
function contentsOf(game, shared) {
  if (!fs.existsSync(game.exe)) throw Error('This game is not on this PC.');
  let found;
  if (game.kind === 'emulated') {
    const root = path.dirname(game.exe), names = [path.basename(game.exe)], ending = path.extname(game.exe).toLowerCase();
    if (['.m3u', '.gdi', '.ccd', '.mds', '.rpx', '.wux'].includes(ending) || names[0].toLowerCase() === 'eboot.bin') throw Error('This kind of console game cannot go to the cloud yet.');
    if (ending === '.cue') for (const [, quoted, plain] of fs.readFileSync(game.exe, 'utf8').matchAll(/^\s*FILE\s+(?:"([^"]+)"|(\S+))/gim)) names.push(quoted || plain);
    const files = [...new Set(names)].map(name => {
      if (!safeName(name) || name.includes('/')) throw Error('This disc names a file outside its folder.');
      let stat; try { stat = fs.statSync(path.join(root, name)); } catch { throw Error(`A file of this disc is missing: ${name}`); }
      return { path: name, size: stat.size, time: Math.round(stat.mtimeMs) };
    });
    found = { root, entry: names[0], files, dirs: [] };
  } else { const place = checkRoot(game.root, game.exe, shared); found = { ...place, ...walk(place.root) }; }
  found.files.sort((a, b) => a.path < b.path ? -1 : 1); found.dirs.sort();
  found.size = found.files.reduce((sum, file) => sum + file.size, 0);
  if (!found.size) throw Error('This game is empty.');
  return found;
}
/** Where the long line of bytes is cut. Big files start their own part, and small files are cut at names that stay put,
 *  so a changed save or log sends a little again instead of everything after it. */
function cuts(files, limit) {
  const parts = []; let size = 0, start = 0, at = 0;
  const cut = () => { if (size) { parts.push({ start, size }); start = at; size = 0; } };
  for (const file of files) {
    if (file.size >= limit) cut();
    let left = file.size;
    while (left) { const take = Math.min(left, limit - size); size += take; at += take; left -= take; if (size === limit) cut(); }
    if (file.size >= limit || (size >= limit / 8 && parseInt(hash('md5', file.path).slice(0, 2), 16) < 16)) cut();
  }
  cut();
  return parts;
}
/** Which piece of which file a stretch of the long line belongs to. */
function pieces(files, start, size) {
  const found = []; let at = 0;
  for (const file of files) {
    const from = Math.max(start, at), to = Math.min(start + size, at + file.size);
    if (from < to) found.push({ path: file.path, offset: from - at, size: to - from, into: from - start });
    at += file.size;
    if (at >= start + size) break;
  }
  return found;
}
async function readPart(root, files, { start, size }) {
  const bytes = Buffer.allocUnsafe(size);
  for (const piece of pieces(files, start, size)) {
    const handle = await fs.promises.open(path.join(root, piece.path), 'r');
    try { let done = 0; while (done < piece.size) { const { bytesRead } = await handle.read(bytes, piece.into + done, piece.size - done, piece.offset + done); if (!bytesRead) throw Error('This game changed while it was being read. Close it and try again.'); done += bytesRead; } }
    finally { await handle.close(); }
  }
  return bytes;
}
async function writePart(root, files, start, bytes) {
  for (const piece of pieces(files, start, bytes.length)) {
    const handle = await fs.promises.open(path.join(root, piece.path), 'r+');
    try { let done = 0; while (done < piece.size) done += (await handle.write(bytes, piece.into + done, piece.size - done, piece.offset + done)).bytesWritten; } finally { await handle.close(); }
  }
}
async function pool(items, work, signal) {
  let next = 0, broken = null;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, async () => {
    while (next < items.length && !broken) { const at = next++; try { signal?.throwIfAborted(); await work(items[at], at); } catch (error) { broken ??= error; } }
  }));
  if (broken) throw broken;
}
const storageLink = url => { const link = new URL(url); if (link.protocol !== 'https:' || !link.hostname.endsWith('.r2.cloudflarestorage.com') || link.username || link.password) throw Error('The cloud gave an unknown address.'); return link; };

/** `api(action, values)` asks Revive's server. Files go straight to storage with links that work for an hour. */
function createMyCloud({ api, checkLink = storageLink, fetcher = (...ask) => fetch(...ask), shared = [], pause = 1500, limit = partSize }) {
  /** Tries again after a dropped connection or an expired link, but not after a clear "no". */
  async function steady(work, signal) {
    for (let tries = 1; ; tries++) {
      try { signal?.throwIfAborted(); return await work(); }
      catch (error) { if (signal?.aborted || error.final || tries >= 5) throw error; await new Promise(done => setTimeout(done, pause * tries)); }
    }
  }
  const signals = (signal, time) => AbortSignal.any([AbortSignal.timeout(time), ...(signal ? [signal] : [])]);
  const send = (id, part, bytes, signal) => steady(async () => {
    const { url } = await api('upload', { id, part });
    const answer = await fetcher(checkLink(url), { method: 'PUT', body: bytes, headers: { 'Content-MD5': Buffer.from(part.md5, 'hex').toString('base64') }, redirect: 'error', signal: signals(signal, 15 * 60000) });
    await answer.body?.cancel();
    if (!answer.ok) throw Error('The cloud did not take a part of this game.');
  }, signal);
  const fetchPart = (ask, part, signal) => steady(async () => {
    const { url } = await ask();
    const answer = await fetcher(checkLink(url), { redirect: 'error', signal: signals(signal, 15 * 60000) });
    if (!answer.ok) throw Error('The cloud did not send a part of this game.');
    if (Number(answer.headers.get('content-length')) > part.size) throw Error('The cloud sent the wrong part.');
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (bytes.length !== part.size || hash('sha256', bytes) !== part.sha256) throw Error('A part of this game arrived damaged.');
    return bytes;
  }, signal);
  const unchanged = (game, before) => { const now = contentsOf(game, shared); return JSON.stringify([now.files, now.dirs]) === JSON.stringify([before.files, before.dirs]); };

  async function upload(game, { signal, onProgress = () => {} } = {}) {
    const found = contentsOf(game, shared), parts = cuts(found.files, limit(found.size));
    await api('room', { id: game.id, size: found.size });
    const have = new Map((await api('have', { id: game.id })).parts.map(item => [item.name, item.md5]));
    const there = part => have.get(nameOf(part)) === part.md5;
    const sent = Array(parts.length); let bytes = 0;
    onProgress({ bytes, total: found.size });
    await pool(parts, async (cut, at) => {
      const data = await readPart(found.root, found.files, cut), part = describe(data);
      if (!there(part)) { await send(game.id, part, data, signal); have.set(nameOf(part), part.md5); }
      sent[at] = part; bytes += part.size; onProgress({ bytes, total: found.size });
    }, signal);
    const list = Buffer.from(JSON.stringify({ version: 1, files: found.files, dirs: found.dirs })), index = describe(list);
    if (!there(index)) await send(game.id, index, list, signal);
    if (!unchanged(game, found)) throw Error('This game changed while it was uploading. Close it and upload again.');
    signal?.throwIfAborted();
    // The server says yes only after it has compared every part with what we sent.
    const saved = await api('finish', { id: game.id, game: { title: game.title, kind: game.kind, platform: game.platform, compatibilityId: game.compatibilityId, entry: found.entry, files: found.files.length, index, parts: sent } });
    return { index: index.sha256, size: found.size, updatedAt: saved.updatedAt };
  }

  async function copyOf(id, signal) {
    const { game } = await api('download', { id });
    const raw = await fetchPart(() => api('part', { id, part: game.index }), game.index, signal);
    const index = checkIndex(JSON.parse(raw.toString('utf8')));
    if (index.files.reduce((sum, file) => sum + file.size, 0) !== game.parts.reduce((sum, part) => sum + part.size, 0) || !index.files.some(file => file.path === game.entry)) throw Error('The cloud copy of this game is damaged.');
    return { game, index };
  }
  /** Brings a game back into `target`, a folder that does not exist yet. */
  async function download(id, target, { signal, onProgress = () => {} } = {}) {
    if (fs.existsSync(target)) throw Error('There is already a folder with this name. Move it, then try again.');
    const { game, index } = await copyOf(id, signal);
    const staging = `${target}.revive-part`, notes = `${staging}.json`;
    let done = new Set();
    try { const old = JSON.parse(fs.readFileSync(notes, 'utf8')); if (old.index === game.index.sha256) done = new Set(old.done); } catch { /* starts from the beginning */ }
    if (!done.size || !fs.existsSync(staging)) { done = new Set(); fs.rmSync(staging, { recursive: true, force: true }); }
    const starts = []; let at = 0; for (const part of game.parts) { starts.push(at); at += part.size; }
    fs.mkdirSync(staging, { recursive: true });
    let left = 0; for (const [n, part] of game.parts.entries()) if (!done.has(n)) left += part.size;
    const disk = fs.statfsSync(staging);
    if (disk.bavail * disk.bsize < left + 200 * MB) throw Error('There is not enough free space on this PC for this game.');
    for (const dir of index.dirs) fs.mkdirSync(path.join(staging, dir), { recursive: true });
    for (const file of index.files) { const place = path.join(staging, file.path); fs.mkdirSync(path.dirname(place), { recursive: true }); fs.closeSync(fs.openSync(place, 'a')); }
    let bytes = at - left; onProgress({ bytes, total: at });
    const bring = async n => { await writePart(staging, index.files, starts[n], await fetchPart(() => api('part', { id, part: game.parts[n] }), game.parts[n], signal)); done.add(n); fs.writeFileSync(notes, JSON.stringify({ index: game.index.sha256, done: [...done] })); };
    await pool([...game.parts.keys()].filter(n => !done.has(n)), async n => { await bring(n); bytes += game.parts[n].size; onProgress({ bytes, total: at }); }, signal);
    // Read everything back from the disk once. A part that did not survive a crash is fetched again.
    const good = async n => { try { return hash('sha256', await readPart(staging, index.files, { start: starts[n], size: game.parts[n].size })) === game.parts[n].sha256; } catch { return false; } };
    await pool([...game.parts.keys()], async n => { if (!await good(n)) { await bring(n); if (!await good(n)) throw Error('This game could not be written to this PC. Check the disk.'); } }, signal);
    for (const file of index.files) { const place = path.join(staging, file.path); if (fs.statSync(place).size !== file.size) throw Error('This game could not be written to this PC. Check the disk.'); fs.utimesSync(place, new Date(file.time), new Date(file.time)); }
    steadyRename(staging, target); fs.rmSync(notes, { force: true });
    return { exe: path.join(target, ...game.entry.split('/')), index: game.index.sha256, size: at, updatedAt: game.updatedAt };
  }

  /** Clears the copy on this PC, and only when the cloud has these exact files. */
  async function free(game) {
    const found = contentsOf(game, shared), { game: saved, index } = await copyOf(game.id);
    if (JSON.stringify([found.files, found.dirs]) !== JSON.stringify([index.files, index.dirs])) throw Error('This game changed since you uploaded it. Upload it again first.');
    await api('finish', { id: game.id, game: { ...saved, files: index.files.length } });
    const blocked = error => { if (['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY'].includes(error.code)) throw Error('Windows protects this game’s folder, or the game is still open. Uninstall it from Windows instead; your cloud copy stays.'); throw error; };
    if (game.kind === 'emulated') { for (const file of found.files) try { fs.rmSync(path.join(found.root, file.path)); } catch (error) { blocked(error); } }
    else {
      // Moving the folder first proves Windows lets go of all of it. Nothing is half deleted.
      const away = `${found.root}.revive-clearing`;
      try { steadyRename(found.root, away); } catch (error) { blocked(error); }
      fs.rmSync(away, { recursive: true, force: true, maxRetries: 3 });
    }
    return found.size;
  }
  async function sendSave(id, bytes) { const part = describe(bytes); if (part.size > 64 * MB) throw Error('This save is too big for the cloud.'); await send(id, part, bytes); return (await api('save', { id, part })).list[0]; }
  const readSave = (id, save) => fetchPart(() => api('download', { id, save: save.sha256 }), save);
  return { upload, download, free, sendSave, readSave, list: () => api('list'), remove: id => api('remove', { id }) };
}
/** Asks Revive's server as the signed-in person. A clear "no" from the server is final; anything else may be tried again. */
const createAsk = ({ origin, token }) => async (action, values = {}) => {
  const answer = await fetch(`${origin()}/api/my-games`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ action, ...values }), redirect: 'error', signal: AbortSignal.timeout(60000) })
    .catch(() => { throw Error('Your cloud cannot be reached. Check the internet.'); });
  const body = await answer.json().catch(() => ({}));
  if (!answer.ok) throw Object.assign(Error(answer.status === 404 && !body.error ? 'Your cloud is not set up yet.' : String(body.error || 'Your cloud did not answer. Try again.').slice(0, 200)), { status: answer.status, final: answer.status < 500 });
  return body;
};
module.exports = { createMyCloud, createAsk, contentsOf, cuts, checkIndex, safeName, storageLink };
