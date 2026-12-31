'use strict';
/** Picks the picture settings for the PC the game is opened on, so nobody has to know their graphics card.
 *  Everything is read again at each start and nothing is stored, so another PC, screen or card gets its own choice. */
const { execFile } = require('node:child_process');
const VENDORS = { 0x10de: 'NVIDIA', 0x1002: 'AMD', 0x8086: 'Intel' };
const CLASS = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}';
const CHOICES = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
const GB = 1024 ** 3;
const reg = args => new Promise(resolve => execFile('reg', args, { windowsHide: true, timeout: 4000, maxBuffer: 4 * 1024 * 1024 }, (error, out) => resolve(error ? null : String(out))));
/** The name and memory of each card, from the lines Windows keeps about its drivers. */
function readCards(text) {
  return String(text || '').split(/\r?\n(?=HKEY_)/).map(part => {
    const value = name => part.match(new RegExp(`^\\s+${name.replace('.', '\\.')}\\s+REG_\\w+\\s+(.+?)\\s*$`, 'mi'))?.[1] || '';
    const id = value('MatchingDeviceId').match(/ven_([0-9a-f]{4})&dev_([0-9a-f]{4})/i), memory = value('HardwareInformation.qwMemorySize');
    return id ? { vendorId: parseInt(id[1], 16), deviceId: parseInt(id[2], 16), name: value('DriverDesc').slice(0, 100), memory: /^0x[0-9a-f]+$/i.test(memory) ? Number(memory) : 0 } : null;
  }).filter(Boolean);
}
/** Cards of their own have their own memory. The ones inside a processor share the PC's, and are much lighter. */
function ownCard({ vendorId, name = '' }) {
  if (vendorId === 0x10de) return true;
  if (vendorId === 0x1002) return /\bRX\b|Radeon\s*(?:\(TM\)\s*)?(?:Pro|VII|R9)\b|FirePro/i.test(name) && !/RX Vega (?:3|6|8|10|11)\b/i.test(name);
  if (vendorId === 0x8086) return /Arc.*\b[AB]\d{3}M?\b/i.test(name);
  return false;
}
/** 3 is a strong card, 2 a normal one, 1 a light one, 0 no real card at all. */
function strength(card) {
  if (!card || !VENDORS[card.vendorId]) return 0;
  if (!ownCard(card)) return 1;
  return !card.memory ? 2 : card.memory >= 5.5 * GB ? 3 : card.memory >= 2.5 * GB ? 2 : 1;
}
/** `present` is what is in the PC now. Windows also remembers cards that were taken out, so those only add the name and memory. */
function bestCard(present, known = []) {
  const cards = (present || []).map(({ vendorId, deviceId, deviceString }) => { const match = known.find(card => card.vendorId === vendorId && card.deviceId === deviceId); return { vendorId, deviceId, name: match?.name || deviceString || '', memory: match?.memory || 0 }; });
  return { card: cards.filter(card => VENDORS[card.vendorId]).sort((a, b) => strength(b) - strength(a) || b.memory - a.memory)[0] || null, several: new Set(cards.filter(card => VENDORS[card.vendorId]).map(card => `${card.vendorId}:${card.deviceId}`)).size > 1 };
}
/** As sharp as the screen can show, and never more than the card can carry. `scale` counts in the console's own picture. */
function pictureFor(card, height) {
  const power = strength(card), tall = Number.isFinite(height) && height > 0 ? height : 1080;
  const fit = (lines, most) => Math.max(1, Math.min(Math.ceil(tall / lines), most));
  return { power, dolphin: { scale: fit(480, [1, 2, 4, 6][power]), smooth: power >= 2 }, psp: { scale: fit(272, [1, 4, 8, 10][power]), vulkan: power >= 2 } };
}
/** A driver that does not answer must not keep the game from opening. */
const soon = (answer, limit) => { let timer; return Promise.race([answer, new Promise(done => { timer = setTimeout(done, limit, null); })]).finally(() => clearTimeout(timer)); };
async function look({ gpuInfo, height, windows = process.platform === 'win32', run = reg, limit = 3000 }) {
  const [info, text] = await Promise.all([soon(Promise.resolve().then(gpuInfo).catch(() => null), limit), windows ? run(['query', CLASS, '/s']) : null]);
  const { card, several } = bestCard(info?.gpuDevice, readCards(text));
  return { card, several, ...pictureFor(card, height) };
}
/** On a PC with two cards, Windows may open a game on the light one. This asks for the strong one, unless the person chose already. */
async function useStrongCard(program, { windows = process.platform === 'win32', run = reg } = {}) {
  if (!windows || !program) return false;
  if (await run(['query', CHOICES, '/v', program])) return false;
  return await run(['add', CHOICES, '/v', program, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f']) !== null;
}
const nameOf = card => { if (!card) return ''; const vendor = VENDORS[card.vendorId], name = card.name.replace(/\((?:R|TM)\)/gi, '').replace(/\s+/g, ' ').trim(); return !name ? vendor : name.toLowerCase().includes(vendor.toLowerCase()) ? name : `${vendor} ${name}`; };
module.exports = { look, bestCard, readCards, strength, pictureFor, useStrongCard, nameOf };
