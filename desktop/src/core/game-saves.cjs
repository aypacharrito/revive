'use strict';
/** Keeps what a person did in a built-in game. A new save is written beside the old one and then swapped in,
 *  so closing, crashing or losing power halfway leaves the old one whole.
 *  The folder is named after the game's contents, so moving, renaming or adding the file again finds the same save. */
const TR=(...a)=>{try{require('node:fs').appendFileSync(process.env.REVIVE_TRACE,`TRACE ${new Date().toISOString().slice(14,23)} ${process.pid} ${a.join(' ')}\n`);}catch{}};
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { steadyRename } = require('./steady-rename.cjs');
const SAVE = 'game.sav', SPOT = 'resume.json', TRYING = 'resume.trying';
const MAX_SAVE = 1024 * 1024, MAX_SPOT = 4 * 1024 * 1024;
const print = bytes => crypto.createHash('sha256').update(bytes || Buffer.alloc(0)).digest('hex');

function swapIn(file, data) {
  const next = `${file}.new`;
  const handle = fs.openSync(next, 'w', 0o600);
  try { fs.writeFileSync(handle, data); fs.fsyncSync(handle); } finally { fs.closeSync(handle); }
  steadyRename(next, file);
}
function readIf(file, limit) {
  try { return fs.statSync(file).size <= limit ? fs.readFileSync(file) : null; } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
const bytesOf = value => value instanceof Uint8Array ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : null;

function createSaveStore(root, engine) {
  const folderOf = gamePrint => {
    if (!/^[0-9a-f]{64}$/.test(gamePrint)) throw Error('Unknown game.');
    return path.join(root, gamePrint.slice(0, 32));
  };
  /** Copies in a save another program left for this game. The original stays where it is. */
  function adopt(gamePrint, candidates) {
    const folder = folderOf(gamePrint), target = path.join(folder, SAVE);
    fs.mkdirSync(folder, { recursive: true });
    if (fs.existsSync(target)) return null;
    for (const file of candidates) {
      try {
        const found = readIf(file, MAX_SAVE);
        if (found?.length >= 512) { swapIn(target, found); return file; }
      } catch { /* an unreadable old save is left alone */ }
    }
    return null;
  }
  function load(gamePrint) {
    const folder = folderOf(gamePrint);
    fs.mkdirSync(folder, { recursive: true });
    const save = readIf(path.join(folder, SAVE), MAX_SAVE);
    let spot = null;
    // The exact spot is used only with the save it was made with, by the same version, and never after it failed to open.
    if (!fs.existsSync(path.join(folder, TRYING))) {
      try {
        const saved = JSON.parse(readIf(path.join(folder, SPOT), MAX_SPOT * 1.4)?.toString('utf8') || 'null');
        if (saved?.engine === engine && saved.save === print(save) && typeof saved.spot === 'string') spot = Buffer.from(saved.spot, 'base64');
      } catch { /* a damaged spot is skipped; the game's own save still loads */ }
    }
    TR('load','save',save?.length,'spot',spot?.length,'trying',fs.existsSync(path.join(folder,TRYING)),'files',fs.readdirSync(folder).join());
    if (spot) fs.writeFileSync(path.join(folder, TRYING), '');
    return { folder, save, spot };
  }
  const opened = gamePrint => fs.rmSync(path.join(folderOf(gamePrint), TRYING), { force: true });
  function store(gamePrint, value) {
    const folder = folderOf(gamePrint), save = bytesOf(value?.save), spot = bytesOf(value?.spot);
    if ((save && save.length > MAX_SAVE) || (spot && spot.length > MAX_SPOT)) throw Error('This save is too big.');
    const t0=Date.now();fs.mkdirSync(folder, { recursive: true });
    if (save?.length) {
      const target = path.join(folder, SAVE), old = readIf(target, MAX_SAVE);
      if (!old || !old.equals(save)) swapIn(target, save);
    }
    if (spot?.length) swapIn(path.join(folder, SPOT), JSON.stringify({ engine, save: print(readIf(path.join(folder, SAVE), MAX_SAVE)), spot: spot.toString('base64') }));
    TR('store',Date.now()-t0,'ms spot',spot?.length,print(spot||Buffer.alloc(0)).slice(0,6),'save',print(save||Buffer.alloc(0)).slice(0,6));return true;
  }
  return { folderOf, adopt, load, opened, store };
}
/** Where RetroArch keeps the save of a game, for people who played it there before. */
function oldSavePlaces(gameFile, retroarchExe) {
  const name = path.basename(gameFile, path.extname(gameFile)), beside = path.dirname(gameFile), places = [];
  for (const folder of [beside, ...(retroarchExe ? [path.join(path.dirname(retroarchExe), 'saves')] : [])]) {
    places.push(path.join(folder, `${name}.srm`), path.join(folder, `${name}.sav`));
    if (folder !== beside) for (const core of ['mGBA', 'Gambatte', 'VBA-M', 'VBA Next', 'gpSP', 'SameBoy', 'TGB Dual']) places.push(path.join(folder, core, `${name}.srm`));
  }
  return places;
}
module.exports = { createSaveStore, oldSavePlaces };
