'use strict';
/** Checks a Game Boy or NES file before anything runs it. The file is data from a stranger: its name is not trusted, its contents are. */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const MB = 1024 * 1024;
const MAX = Object.freeze({ gb: 8 * MB, nes: 8 * MB, gba: 32 * MB });
const GAMES = ['gb', 'gbc', 'gba', 'nes'];
// The cartridge boards the NES engine knows.
const NES_BOARDS = new Set([0, 1, 2, 3, 4, 5, 7, 9, 11, 34, 38, 66, 71, 79, 94, 118, 119, 140, 180, 240, 241]);
const SMALLEST = 512;
class BadGame extends Error {}

/** 'nes', 'gba', 'gbc', 'gb' or null, from the header a real console checks before it starts a game. */
function kindOf(bytes, ending = '') {
  if (bytes.length > 16 && bytes.toString('latin1', 0, 4) === 'NES\x1a') return 'nes';
  if (bytes.length >= 0x150) {
    let sum = 0;
    for (let at = 0x134; at < 0x14d; at++) sum = (sum - bytes[at] - 1) & 0xff;
    // An empty header can have a matching sum too, so the part before it may not be blank.
    if (sum === bytes[0x14d] && bytes.subarray(0x100, 0x134).some(Boolean)) return bytes[0x143] & 0x80 ? 'gbc' : 'gb';
  }
  // Some homemade Advance games leave the header blank, but all of them begin with a jump.
  if (bytes.length >= 0xc0 && (bytes[0xb2] === 0x96 || (ending === 'gba' && bytes[3] === 0xea))) return 'gba';
  return null;
}
const endingOf = name => path.extname(name).slice(1).toLowerCase();
const isZip = bytes => bytes.length > 22 && bytes.readUInt32LE(0) === 0x04034b50;
/** Takes the one game out of a zip, in memory. Nothing is unpacked to disk, so a name inside it can't point anywhere. */
function fromZip(bytes) {
  const broken = () => new BadGame('This zip file is damaged.');
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 65535); at--) if (bytes.readUInt32LE(at) === 0x06054b50) { end = at; break; }
  if (end < 0) throw broken();
  const count = bytes.readUInt16LE(end + 10), found = [];
  let at = bytes.readUInt32LE(end + 16);
  if (count > 2000) throw new BadGame('This zip holds too many files. Take the game out of it first.');
  for (let index = 0; index < count; index++) {
    if (at + 46 > end || bytes.readUInt32LE(at) !== 0x02014b50) throw broken();
    const nameSize = bytes.readUInt16LE(at + 28), name = bytes.toString('utf8', at + 46, at + 46 + nameSize);
    if (GAMES.includes(endingOf(name)) && !/(?:^|[\\/])(?:\._|__MACOSX)/.test(name)) found.push({ name, flags: bytes.readUInt16LE(at + 8), method: bytes.readUInt16LE(at + 10), packed: bytes.readUInt32LE(at + 20), size: bytes.readUInt32LE(at + 24), start: bytes.readUInt32LE(at + 42) });
    at += 46 + nameSize + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  if (found.length !== 1) throw new BadGame(found.length ? 'This zip holds several games. Take out the one you want.' : 'There is no Game Boy or NES game in this zip.');
  const [game] = found;
  if (game.flags & 1) throw new BadGame('This zip has a password. Take the game out of it first.');
  if (game.size > MAX.gba) throw new BadGame('This file is too big to be a Game Boy game.');
  if (game.start + 30 > bytes.length || bytes.readUInt32LE(game.start) !== 0x04034b50) throw broken();
  const from = game.start + 30 + bytes.readUInt16LE(game.start + 26) + bytes.readUInt16LE(game.start + 28), packed = bytes.subarray(from, from + game.packed);
  let out;
  try { out = game.method === 0 ? Buffer.from(packed) : game.method === 8 ? zlib.inflateRawSync(packed, { maxOutputLength: MAX.gba }) : null; } catch { throw broken(); }
  if (!out || out.length !== game.size) throw broken();
  return { bytes: out, ending: endingOf(game.name) };
}
function checkNes(bytes) {
  if (bytes.length > MAX.nes) throw new BadGame('This file is too big to be an NES game.');
  const newer = (bytes[7] & 0x0c) === 0x08, junk = !newer && bytes.subarray(8, 16).some(Boolean);
  const board = (bytes[6] >> 4) | (junk ? 0 : bytes[7] & 0xf0) | (newer ? (bytes[8] & 0x0f) << 8 : 0);
  const code = bytes[4] | (newer ? (bytes[9] & 0x0f) << 8 : 0), art = bytes[5] | (newer ? (bytes[9] >> 4) << 8 : 0);
  if (!code || code >= 0xf00 || art >= 0xf00) throw new BadGame('This file is damaged or is not an NES game.');
  if (bytes.length < 16 + (bytes[6] & 4 ? 512 : 0) + code * 16384 + art * 8192) throw new BadGame('Part of this game file is missing. Copy it again from the original.');
  if (!NES_BOARDS.has(board)) throw new BadGame('REVIVE can not play this NES game yet.');
}
function readGame(file) {
  let handle;
  try { handle = fs.openSync(file, 'r'); } catch { throw new BadGame('This game file is missing. Add it again.'); }
  let bytes;
  try {
    const stat = fs.fstatSync(handle);
    if (!stat.isFile() || stat.size < SMALLEST) throw new BadGame('This file is damaged or is not a game.');
    if (stat.size > MAX.gba) throw new BadGame('This file is too big to be a Game Boy or NES game.');
    bytes = Buffer.alloc(stat.size);
    let done = 0;
    while (done < bytes.length) { const got = fs.readSync(handle, bytes, done, bytes.length - done, done); if (!got) break; done += got; }
    if (done !== bytes.length) throw new BadGame('This game file could not be read to the end.');
  } finally { fs.closeSync(handle); }
  let ending = endingOf(file);
  if (isZip(bytes)) ({ bytes, ending } = fromZip(bytes));
  const kind = kindOf(bytes, ending);
  if (!kind) throw new BadGame('This file is damaged or is not a Game Boy or NES game.');
  if (kind === 'nes') checkNes(bytes);
  else if (kind !== 'gba') {
    if (bytes.length > MAX.gb) throw new BadGame('This file is too big to be a Game Boy game.');
    // A copy that stopped halfway is shorter than its header says and an odd size. A few homemade games are a round size and simply say more.
    const code = bytes[0x148], round = bytes.length >= 0x8000 && (bytes.length & (bytes.length - 1)) === 0;
    if (code <= 8 && bytes.length < (0x8000 << code) && !round) throw new BadGame('Part of this game file is missing. Copy it again from the original.');
  }
  return { bytes, kind, print: crypto.createHash('sha256').update(bytes).digest('hex') };
}
module.exports = { readGame, kindOf, BadGame };
