'use strict';
/** Games that come with Revive. Each one is here because its licence lets us share it; games.json records the licence and where it was found. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { importConsoleGame } = require('./consoles.cjs');
const ROOT = path.join(__dirname, '../../free-games');
const list = (root = ROOT) => JSON.parse(fs.readFileSync(path.join(root, 'games.json'), 'utf8')).games;
function pictureOf(id, root = ROOT) {
  const item = list(root).find(game => game.id === id);
  try { return item ? `data:image/png;base64,${fs.readFileSync(path.join(root, item.id, 'cover.png')).toString('base64')}` : null; } catch { return null; }
}
const shelf = (library, root = ROOT) => list(root).map(({ id, title, platform, maker, license, source, about }) => ({ id, title, platform, maker, license, source, about, picture: pictureOf(id, root), gameId: library.find(game => game.freeId === id)?.id || null }));
/** Copies a game out of the app and adds it to the library. The copy must match its recorded fingerprint. */
function addFreeGame(id, folder, library, root = ROOT) {
  const item = list(root).find(game => game.id === id);
  if (!item) throw Error('This game is not in the free games.');
  const bytes = fs.readFileSync(path.join(root, item.id, item.file));
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== item.sha256) throw Error('This free game is damaged. Reinstall Revive.');
  const target = path.join(folder, item.id);
  fs.mkdirSync(target, { recursive: true });
  for (const name of [item.file, 'LICENSE.txt', 'cover.png']) {
    const from = path.join(root, item.id, name);
    if (fs.existsSync(from)) fs.writeFileSync(path.join(target, name), fs.readFileSync(from));
  }
  const result = importConsoleGame(path.join(target, item.file), item.platform, library);
  if (result.existed) return result;
  const game = { ...result.game, title: item.title, freeId: item.id };
  return { game, games: result.games.map(entry => entry.id === game.id ? game : entry), existed: false };
}
module.exports = { list, shelf, addFreeGame };
