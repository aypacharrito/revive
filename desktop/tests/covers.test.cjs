'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createCoverFinder, createCoverService, namesFor, sameName, needsCover } = require('../src/core/covers.cjs');
const { artworkData } = require('../src/core/artwork.cjs');
const picture = Buffer.concat([Buffer.from('ffd8ffe000104a46494600', 'hex'), Buffer.alloc(3000, 7)]);
const reply = (status, body) => ({ ok: status === 200, status, headers: new Headers(), json: async () => body, arrayBuffer: async () => body });
const web = routes => { const calls = []; return { calls, fetchImpl: async url => { calls.push(String(url)); for (const [part, value] of routes) if (String(url).includes(part)) return typeof value === 'function' ? value(url) : value; return reply(404); } }; };
const game = (title, extra = {}) => ({ id: 'game-' + title.replace(/\W/g, ''), title, exe: path.join(os.tmpdir(), 'none', 'x.exe'), root: path.join(os.tmpdir(), 'none'), ...extra });

test('names come from the title, or the folder when the program is called Game.exe', () => {
  assert.deepEqual(namesFor({ title: 'SunsetOverdrive-Win64-Shipping', root: 'C:\\Games\\Sunset Overdrive\\bin' }), ['Sunset Overdrive']);
  assert.deepEqual(namesFor({ title: 'Game', root: 'C:\\Games\\Hollow Knight\\Binaries\\Win64' }), ['Hollow Knight']);
  assert.deepEqual(namesFor({ title: 'Metroid Fusion (USA)', root: 'D:\\ROMs' })[0], 'Metroid Fusion');
});
test('console folders are ignored unless the file has no name, and general folders never count', () => {
  assert.deepEqual(namesFor({ kind: 'emulated', title: 'Halo 2', root: 'D:\\Blur' }), ['Halo 2']);
  assert.deepEqual(namesFor({ kind: 'emulated', title: 'EBOOT', root: 'D:\\Demons Souls\\PS3_GAME\\USRDIR' }), ['Demons Souls']);
  assert.deepEqual(namesFor({ title: 'Game', root: 'D:\\Library\\Test' }), []);
});
test('a source that cannot be asked means looking again later, not giving up', async () => {
  const busy = web([['wikipedia', reply(429)]]);
  await assert.rejects(createCoverFinder(busy).find(game('Blur')), /429/);
  const found = web([['wikipedia', reply(429)], ['Halo%202%20(USA).png', reply(200, picture)]]);
  assert.equal((await createCoverFinder(found).find(game('Halo 2', { kind: 'emulated', platform: 'xbox' }))).source, 'Libretro');
});
test('a missing console picture falls back to the next region', async () => {
  const tree = ['Mario (USA) (Rev 1)', 'Mario (Japan)'].map(name => ({ path: `Named_Boxarts/${name}.png` }));
  const net = web([['api.github.com', reply(200, { tree })], ['Mario%20(Japan).png', reply(200, picture)]]);
  assert.equal((await createCoverFinder(net).find(game('Mario', { kind: 'emulated', platform: 'n64' }))).source, 'Libretro');
});
test('only the same game counts as a match', () => {
  for (const [a, b] of [['Blur', 'Blur (video game)'], ['The Witcher 3 Wild Hunt', 'The Witcher® 3: Wild Hunt'], ['Final Fantasy VII', 'FINAL FANTASY 7'], ['Batman Arkham City', 'Batman: Arkham City GOTY'], ['Legend of Zelda, The', 'The Legend of Zelda']]) assert.ok(sameName(a, b), a);
  for (const [a, b] of [['Blur', 'Blurred Lines'], ['Portal', 'Portal 2'], ['Doom', 'Doom Eternal'], ['', '']]) assert.ok(!sameName(a, b), a);
});
test('Steam cover is used, and near misses are not', async () => {
  const net = web([['storesearch', reply(200, { items: [{ id: 620, name: 'Portal 2' }, { id: 400, name: 'Portal' }] })], ['/apps/400/library_600x900_2x.jpg', reply(200, picture)]]);
  const found = await createCoverFinder(net).find(game('Portal'));
  assert.equal(found.source, 'Steam'); assert.ok(!net.calls.some(url => url.includes('/620/')));
});
test('falls through to GOG and Wikipedia, and returns nothing when no source has it', async () => {
  const wiki = web([['wikipedia', reply(200, { query: { pages: [{ title: 'Blur', index: 1, description: 'English rock band', thumbnail: { source: 'https://upload.wikimedia.org/band.jpg' } }, { title: 'Blur (video game)', index: 2, description: '2010 racing video game', thumbnail: { source: 'https://upload.wikimedia.org/box.jpg' } }] } })], ['box.jpg', reply(200, picture)]]);
  assert.equal((await createCoverFinder(wiki).find(game('Blur'))).source, 'Wikipedia');
  const gog = web([['catalog.gog', reply(200, { products: [{ title: 'Fez', coverVertical: 'https://images.gog-statics.com/fez.jpg' }] })], ['fez.jpg', reply(200, picture)]]);
  assert.equal((await createCoverFinder(gog).find(game('FEZ'))).source, 'GOG');
  assert.equal(await createCoverFinder(web([])).find(game('Nobody Knows This')), null);
});
test('console games use the box art made for that console', async () => {
  const net = web([['Metroid%20Fusion%20(USA).png', reply(200, picture)]]);
  const found = await createCoverFinder(net).find(game('Metroid Fusion', { kind: 'emulated', platform: 'gba', exe: '/roms/Metroid Fusion (USA).gba' }));
  assert.equal(found.source, 'Libretro');
});
test('a console game file without its region is matched against the full box art list', async () => {
  const tree = ['Halo (USA)', 'Halo 2 (Japan)', 'Halo 2 (USA, Europe) (En,Fr)', 'Halo 2 (Beta) (USA)'].map(name => ({ path: `Named_Boxarts/${name}.png` }));
  const net = web([['api.github.com', reply(200, { tree })], ['(En%2CFr).png', reply(200, picture)]]);
  const finder = createCoverFinder(net), halo = game('Halo 2', { kind: 'emulated', platform: 'xbox', exe: '/x/halo2.iso' });
  assert.equal((await finder.find(halo)).source, 'Libretro'); await finder.find(halo);
  assert.equal(net.calls.filter(url => url.includes('api.github.com')).length, 1);
});
test('pictures from other hosts and files that are not pictures are refused', async () => {
  const other = web([['catalog.gog', reply(200, { products: [{ title: 'Fez', coverVertical: 'https://evil.example/fez.jpg' }] })], ['evil', reply(200, picture)]]);
  assert.equal(await createCoverFinder(other).find(game('Fez')), null); assert.ok(!other.calls.some(url => url.includes('evil')));
  const page = web([['catalog.gog', reply(200, { products: [{ title: 'Fez', coverVertical: 'https://images.gog-statics.com/fez.jpg' }] })], ['fez.jpg', reply(200, Buffer.alloc(5000, 60))]]);
  assert.equal(await createCoverFinder(page).find(game('Fez')), null);
});
test('the service saves covers, remembers misses, keeps chosen pictures and retries after going offline', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'covers-'));
  let games = [game('Fez'), game('Unknown'), game('Mine', { art: 'chosen.png' })], mode = 'offline', asked = 0;
  const finder = { find: async g => { asked++; if (mode === 'offline') throw Error('offline'); return g.title === 'Fez' ? { image: picture, source: 'GOG' } : null; } };
  const changed = [];
  const service = createCoverService({ list: () => games, update: (id, value) => { games = games.map(g => g.id === id ? { ...g, ...value } : g); }, root: () => root, finder, changed: id => changed.push(id) });
  await service.run(); assert.equal(asked, 2); assert.ok(!games[0].art && !games[0].coverSearch);
  mode = 'online'; await service.run();
  assert.match(artworkData(games[0].art, root), /^data:image\/jpeg/); assert.deepEqual(changed, [games[0].id]);
  assert.equal(games[2].art, 'chosen.png'); assert.equal(asked, 4);
  await service.run(); assert.equal(asked, 4, 'a miss is not searched again at once');
  assert.ok(needsCover({ ...games[1], title: 'New name' })); assert.ok(needsCover(games[1], Date.now() + 8 * 864e5));
});
test('a game without a cover is grey, with no invented picture', async () => {
  const { art } = await import('../ui/modules/shared.mjs');
  assert.match(art({ title: 'X' }), /art-empty/); assert.doesNotMatch(art({ title: 'X' }, 'card', 'data:image/png;base64,AAAA'), /art-empty/);
});
