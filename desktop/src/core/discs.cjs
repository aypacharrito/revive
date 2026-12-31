'use strict';
/** Says if a disc file is for GameCube, Wii or PSP by reading a few places in it, so nobody has to choose. The file is a stranger: every place is checked first. */
const fs = require('node:fs');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const ENDINGS = new Set(['iso', 'gcm', 'rvz', 'wia', 'gcz', 'wbfs', 'dol', 'cso', 'pbp']);
function firstBytes(file, count) {
  const handle = fs.openSync(file, 'r');
  try { const bytes = Buffer.alloc(count); return bytes.subarray(0, fs.readSync(handle, bytes, 0, count, 0)); } finally { fs.closeSync(handle); }
}
/** 'gamecube', 'wii' or null, from bytes that every such disc has. */
function kindOfDisc(bytes) {
  const disc = at => bytes.length < at + 0x20 ? null : bytes.readUInt32BE(at + 0x18) === 0x5d1c9ea3 ? 'wii' : bytes.readUInt32BE(at + 0x1c) === 0xc2339f3d ? 'gamecube' : null;
  if (bytes.length < 0x60) return null;
  const mark = bytes.toString('latin1', 0, 4);
  if (mark === 'RVZ\x01' || mark === 'WIA\x01') return { 1: 'gamecube', 2: 'wii' }[bytes.readUInt32BE(0x48)] || null;
  if (mark === 'WBFS') return bytes[8] >= 9 && bytes[8] <= 12 ? disc(2 ** bytes[8]) || 'wii' : null;
  if (bytes.readUInt32LE(0) === 0xb10bc001) return ['gamecube', 'wii'][bytes.readUInt32LE(4)] || null;
  return disc(0);
}
/** Sony discs name their console in the first line of their contents list. */
const isPsp = list => list.length >= 40 && list.toString('latin1', 1, 6) === 'CD001' && list.toString('latin1', 8, 40).trim() === 'PSP GAME';
/** A CSO is the same disc in small packed blocks. Only the block with the contents list is opened. */
function cisoList(read) {
  const head = read(0, 24); if (head.length < 24 || head.toString('latin1', 0, 4) !== 'CISO' || head[20] > 1) return Buffer.alloc(0);
  const block = head.readUInt32LE(16); if (block < 2048 || block > 1024 * 1024) return Buffer.alloc(0);
  const number = Math.floor(0x8000 / block), index = read(24 + number * 4, 8); if (index.length < 8) return Buffer.alloc(0);
  const place = at => (index.readUInt32LE(at) & 0x7fffffff) * 2 ** Math.min(head[21], 16), from = place(0), size = place(4) - from;
  if (size <= 0 || size > block * 2 + 65536) return Buffer.alloc(0);
  const packed = read(from, size), plain = index.readUInt32LE(0) >>> 31 ? packed : zlib.inflateRawSync(packed, { maxOutputLength: block, finishFlush: zlib.constants.Z_SYNC_FLUSH });
  return plain.subarray(0x8000 % block);
}
/** A PBP is a downloaded game. Its card says if it is for PSP or an older PlayStation game. */
function pbpKind(read) {
  const head = read(0, 40); if (head.length < 40) return null;
  const from = head.readUInt32LE(8), size = head.readUInt32LE(12) - from; if (size < 20 || size > 65536) return null;
  const card = read(from, size); if (card.length < 20 || card.toString('latin1', 0, 4) !== '\0PSF') return null;
  const names = card.readUInt32LE(8), values = card.readUInt32LE(12), count = Math.min(card.readUInt32LE(16), 64);
  for (let at = 20; at < 20 + count * 16 && at + 16 <= card.length; at += 16) {
    const name = names + card.readUInt16LE(at), value = values + card.readUInt32LE(at + 12);
    if (card.toString('latin1', name, name + 9) === 'CATEGORY\0') return card.toString('latin1', value, value + 2) === 'ME' ? 'ps1' : 'psp';
  }
  return null;
}
function kindIn(read) {
  const first = read(0, 8192), old = kindOfDisc(first); if (old) return old;
  if (first.toString('latin1', 0, 4) === '\0PBP') return pbpKind(read);
  return isPsp(first.toString('latin1', 0, 4) === 'CISO' ? cisoList(read) : read(0x8000, 2048)) ? 'psp' : null;
}
function discKind(file) {
  let handle;
  try { handle = fs.openSync(file, 'r'); return kindIn((at, count) => { const bytes = Buffer.alloc(count); return bytes.subarray(0, fs.readSync(handle, bytes, 0, count, at)); }); }
  catch { return null; } finally { if (handle !== undefined) fs.closeSync(handle); }
}
/** The same disc gets the same folder for its saves, wherever the file is moved and whatever it is called. */
function discPrint(file) { return crypto.createHash('sha256').update(firstBytes(file, 1024 * 1024)).update(String(fs.statSync(file).size)).digest('hex'); }
module.exports = { discKind, kindIn, kindOfDisc, discPrint, DISC_ENDINGS: ENDINGS };
