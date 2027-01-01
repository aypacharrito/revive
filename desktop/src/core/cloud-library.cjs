'use strict';
/** Joins the private cloud to the library: what is up there, what is moving, and where each save belongs.
 *  One game moves at a time. A stopped one keeps its place and goes on from there. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { packSaveDirectory, unpackSaveDirectory, createSnapshot } = require('./backups.cjs');
const { SYSTEMS } = require('./consoles.cjs');
const { contentsOf } = require('./my-cloud.cjs');
const inside = (folder, file) => { const way = path.relative(folder, file); return !!way && !way.startsWith('..') && !path.isAbsolute(way); };
const folderName = title => title.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Game';

function createCloudLibrary({ cloud, account, games, write, gamesFolder, backups, saveDirOf = game => game.saveDir, running = () => false, shared = [], emit = () => {}, changed = () => {}, now = Date.now }) {
  const jobs = new Map(); let overview = { state: 'unknown', used: 0, limit: 0, message: '' }, queue = Promise.resolve();
  const find = id => { const game = games().find(item => item.id === id); if (!game) throw Error('This game is not in your library.'); return game; };
  const set = (id, change) => { write(games().map(game => game.id === id ? { ...game, ...change } : game)); changed(); };
  const status = () => ({ ...overview, jobs: [...jobs.values()].map(({ stop, ...job }) => job) });
  const tell = () => emit(status());
  const mine = game => !!game.cloud && game.cloud.account === account();
  const still = id => { if (running(id)) throw Error('Close the game first.'); if (jobs.has(id)) throw Error('This game is still moving. Wait or pause it first.'); };

  function readSaves(game) {
    const dir = saveDirOf(game);
    if (!dir || !fs.existsSync(dir)) return null;
    const packed = packSaveDirectory(dir), { files } = JSON.parse(zlib.gunzipSync(packed).toString('utf8'));
    if (!files.length) return null;
    files.sort((a, b) => a.path < b.path ? -1 : 1);
    return { dir, packed, print: crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex') };
  }
  async function pushSave(id) {
    const game = find(id);
    if (!mine(game)) return;
    const local = readSaves(game);
    if (!local || local.print === game.cloud.savePrint) return;
    const kept = await cloud.sendSave(id, local.packed);
    set(id, { cloud: { ...find(id).cloud, savePrint: local.print, saveSha: kept.sha256 } });
  }
  /** Brings a newer save down. A save played on this PC since is never replaced; it goes up instead. */
  async function pullSave(id, saves) {
    const game = find(id), newest = saves?.[0];
    if (running(id)) return;
    if (!newest || newest.sha256 === game.cloud.saveSha) return pushSave(id);
    const local = readSaves(game), dir = saveDirOf(game);
    if (local && local.print !== game.cloud.savePrint) return pushSave(id);
    if (!dir) return;
    const packed = await cloud.readSave(id, newest);
    if (running(id)) return;
    if (local) createSnapshot({ ...game, saveDir: dir }, backups);
    fs.mkdirSync(dir, { recursive: true });
    unpackSaveDirectory(packed, dir);
    set(id, { cloud: { ...find(id).cloud, savePrint: readSaves(find(id))?.print || null, saveSha: newest.sha256 } });
  }
  function entry(item, who) {
    const known = item.kind === 'emulated' ? Object.hasOwn(SYSTEMS, item.platform || '') : true;
    if (!known || !/^[0-9a-f-]{36}$/.test(item.id) || typeof item.title !== 'string') return null;
    return { id: item.id, title: item.title.slice(0, 100), ...(item.kind === 'emulated' ? { kind: 'emulated', platform: item.platform, emulatorId: SYSTEMS[item.platform].engine } : { compatibilityId: item.compatibilityId || null }), exe: '', root: '', saveDir: null, addedAt: item.updatedAt, minutes: 0, away: true, cloud: { account: who, index: item.index.sha256, size: item.size, updatedAt: item.updatedAt } };
  }
  async function refresh() {
    const who = account();
    if (!who) { overview = { state: 'signed-out', used: 0, limit: 0, message: '' }; tell(); return status(); }
    let answer;
    try { answer = await cloud.list(); } catch (error) { overview = { ...overview, state: error.status === 401 ? 'signed-out' : error.status ? 'off' : 'offline', message: error.message }; tell(); return status(); }
    if (account() !== who) return status();
    overview = { state: 'ready', used: answer.used, limit: answer.limit, message: '' };
    const up = new Map(answer.games.map(item => [item.id, item])), list = games();
    // A game taken out of the cloud on another PC: keep it if it is here, drop it if nothing is left of it.
    let next = list.filter(game => !(game.away && game.cloud?.account === who && !up.has(game.id) && !jobs.has(game.id)))
      .map(game => game.cloud?.account === who && !up.has(game.id) && !jobs.has(game.id) ? { ...game, cloud: null } : game)
      .map(game => { const item = up.get(game.id); return item && game.cloud?.updatedAt !== item.updatedAt ? { ...game, cloud: { ...(game.cloud?.account === who ? game.cloud : {}), account: who, index: item.index.sha256, size: item.size, updatedAt: item.updatedAt } } : game; });
    const have = new Set(next.map(game => game.id));
    next = [...next, ...answer.games.filter(item => !have.has(item.id)).map(item => entry(item, who)).filter(Boolean)];
    if (JSON.stringify(next) !== JSON.stringify(list)) { write(next); changed(); }
    tell();
    for (const game of games()) if (mine(game) && !game.away && !jobs.has(game.id)) await pullSave(game.id, up.get(game.id)?.saves).catch(() => {});
    return status();
  }
  function targetFor(game) {
    if (game.cloudTarget && !fs.existsSync(game.cloudTarget)) return game.cloudTarget;
    if (game.kind !== 'emulated' && game.root && !fs.existsSync(game.root) && fs.existsSync(path.dirname(game.root))) {
      try { fs.mkdirSync(`${game.root}.revive-part`, { recursive: true }); return game.root; } catch { /* Windows keeps this place for installers */ }
    }
    const base = path.join(gamesFolder, folderName(game.title));
    for (let n = 1; ; n++) { const place = n === 1 ? base : `${base} (${n})`; if (!fs.existsSync(place)) return place; }
  }
  const work = {
    async upload(game, options) {
      const who = account(), done = await cloud.upload(game, options);
      set(game.id, { cloud: { ...(game.cloud?.account === who ? game.cloud : {}), account: who, ...done } });
      await pushSave(game.id).catch(() => {});
    },
    async download(game, options) {
      const target = targetFor(game); set(game.id, { cloudTarget: target }); fs.mkdirSync(path.dirname(target), { recursive: true });
      const back = await cloud.download(game.id, target, options);
      set(game.id, { exe: back.exe, root: path.dirname(back.exe) === target || game.kind === 'emulated' ? path.dirname(back.exe) : target, away: false, cloudTarget: null, cloud: { ...find(game.id).cloud, index: back.index, size: back.size, updatedAt: back.updatedAt } });
      const saves = (await cloud.list().catch(() => null))?.games.find(item => item.id === game.id)?.saves;
      await pullSave(game.id, saves).catch(() => {});
    }
  };
  function start(kind, id) {
    const game = find(id);
    if (jobs.has(id)) throw Error('This game is already moving.');
    if (running(id)) throw Error('Close the game first.');
    if (!account()) throw Error('Connect Google Drive first.');
    if (kind === 'upload') look(id); else if (game.away && !mine(game)) throw Error('This game is in a different Google Drive. Connect that one in Settings.'); else if (!game.away) throw Error('This game is already on this PC.');
    const stop = new AbortController(), job = { id, kind, status: 'waiting', bytes: 0, total: game.cloud?.size || 0, speed: 0, stop };
    jobs.set(id, job); set(id, { cloudStopped: null }); tell();
    let mark = now(), from = null;
    const onProgress = ({ bytes, total }) => {
      from ??= bytes; const time = now();
      job.bytes = bytes; job.total = total; job.speed = Math.round((bytes - from) / Math.max(.5, (time - mark) / 1000)); tell();
    };
    const run = queue.then(async () => {
      try { stop.signal.throwIfAborted(); job.status = 'working'; mark = now(); tell(); await work[kind](find(id), { signal: stop.signal, onProgress }); }
      catch (error) { if (games().some(item => item.id === id)) set(id, { cloudStopped: { kind, message: stop.signal.aborted ? '' : String(error.message || error).slice(0, 200) } }); }
      finally { jobs.delete(id); tell(); }
      await refresh().catch(() => {});
    });
    queue = run.catch(() => {});
    return run;
  }
  /** What would go up, shown before anything is sent. */
  function look(id) {
    const game = find(id), found = contentsOf(game, shared);
    if (game.kind !== 'emulated') { const other = games().find(item => item.id !== id && item.exe && !item.away && inside(found.root, item.exe)); if (other) throw Error(`${other.title} is in the same folder. Move each game into its own folder first.`); }
    return { title: game.title, folder: found.root, files: found.files.length, size: found.size };
  }
  return {
    status, refresh, look, start,
    pause: id => { const job = jobs.get(id); if (!job) return false; job.status = 'pausing'; tell(); job.stop.abort(); return true; },
    chooseFolder(id, root) { const game = find(id); still(id); contentsOf({ ...game, root }, shared); set(id, { root: fs.realpathSync(root) }); return look(id); },
    async free(id) {
      const game = find(id); still(id);
      if (!mine(game)) throw Error('Upload this game first.');
      await pushSave(id);
      const size = await cloud.free(game);
      set(id, { away: true }); tell();
      return size;
    },
    async remove(id) {
      const game = find(id); still(id);
      if (!mine(game)) throw Error('This game is not in your cloud.');
      await cloud.remove(id);
      if (game.away) { write(games().filter(item => item.id !== id)); changed(); } else set(id, { cloud: null, cloudStopped: null });
      await refresh();
    },
    played: id => pushSave(id).catch(() => {}),
    async stopAll() { for (const job of jobs.values()) job.stop.abort(); await queue; },
    busy: id => jobs.has(id)
  };
}
module.exports = { createCloudLibrary, folderName };
