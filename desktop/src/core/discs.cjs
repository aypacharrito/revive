'use strict';
/** Says if a disc file is for GameCube or Wii by reading its first bytes, so nobody has to choose. The file is a stranger: only fixed places are read. */
const fs = require('node:fs');
const crypto = require('node:crypto');
const ENDINGS = new Set(['iso', 'gcm', 'rvz', 'wia', 'gcz', 'wbfs', 'dol']);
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
function discKind(file) { try { return kindOfDisc(firstBytes(file, 8192)); } catch { return null; } }
/** The same disc gets the same folder for its saves, wherever the file is moved and whatever it is called. */
function discPrint(file) { return crypto.createHash('sha256').update(firstBytes(file, 1024 * 1024)).update(String(fs.statSync(file).size)).digest('hex'); }
module.exports = { discKind, kindOfDisc, discPrint, DISC_ENDINGS: ENDINGS };
