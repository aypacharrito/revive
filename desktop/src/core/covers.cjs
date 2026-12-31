'use strict';
/** Finds a cover for a game: first beside the game, then on Steam, GOG, Libretro and Wikipedia.
 *  A cover is used only when the result carries the same name as the game, so a wrong picture is never shown. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { MAX_ART_BYTES } = require('./artwork.cjs');

const LIBRETRO = Object.freeze({
  gb: 'Nintendo - Game Boy', gbc: 'Nintendo - Game Boy Color', gba: 'Nintendo - Game Boy Advance',
  nes: 'Nintendo - Nintendo Entertainment System', snes: 'Nintendo - Super Nintendo Entertainment System',
  genesis: 'Sega - Mega Drive - Genesis', n64: 'Nintendo - Nintendo 64', ps1: 'Sony - PlayStation',
  ps2: 'Sony - PlayStation 2', ps3: 'Sony - PlayStation 3', xbox: 'Microsoft - Xbox',
  gamecube: 'Nintendo - GameCube', wii: 'Nintendo - Wii', psp: 'Sony - PlayStation Portable'
});
const REGIONS = ['(USA)', '(USA, Europe)', '(World)'];
const IMAGE_HOSTS = /(?:^|\.)(?:steamstatic\.com|gog-statics\.com|gog\.com|libretro\.com|wikimedia\.org)$/i;
const GENERIC = /^(?:game|games|app|application|main|start|play|launch|launcher|client|bin|bin32|bin64|binaries|binary|win|win32|win64|windows|x64|x86|build|release|retail|shipping|system|data|content|files|common|steamapps|program files.*|downloads?|desktop|documents|lib|library|test|tests|tools|roms?|isos?|emulators?|my games|users?|public|eboot|usrdir|ps3 game|disc ?\d*|cd ?\d*|dvd ?\d*|[a-z]:?|)$/i;
const NOISE = /\b(?:win(?:dows)?[ -]?(?:32|64)?|x(?:64|86)|shipping|dx(?:9|10|11|12)|vulkan|final|retail|launcher|repack|portable|goty|build ?\d+|v?\d+(?:\.\d+)+)\b/gi;
const EDITION = /\b(?:the )?(?:complete|definitive|deluxe|ultimate|enhanced|remastered|gold|standard|digital|game of the year|goty|anniversary|legacy)(?: edition)?\b|\bedition\b/g;
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16' };

const clean = text => String(text || '')
  .replace(/\.(?:exe|iso|chd|cue|zip|7z|bin|rvz|wbfs|cso|pbp)$/i, '').replace(/[([{][^)\]}]*[)\]}]/g, ' ')
  .replace(/[_.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(NOISE, ' ')
  .replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '');
const key = (text, loose = false) => {
  let value = String(text || '').normalize('NFKD').replace(/[\u0300-\u036f™®©]/g, '').toLowerCase()
    .replace(/\([^)]*\)/g, ' ').replace(/&/g, ' and ').replace(/['’]/g, '');
  value = value.replace(/^(.*), (the|a|an)\b/, '$2 $1');
  if (loose) value = value.replace(EDITION, ' ');
  return value.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ')
    .map((word, at) => at && ROMAN[word] ? ROMAN[word] : word).filter(word => word !== 'the').join('');
};
function sameName(wanted, found) {
  const a = key(wanted), b = key(found);
  if (!a || !b) return false;
  return a === b || (key(wanted, true).length > 2 && key(wanted, true) === key(found, true));
}
/** The names worth asking for, best first. A program called Game.exe is looked up by its folder. */
function namesFor(game) {
  const folders = String(game.root || '').split(/[\\/]+/).filter(Boolean).reverse().slice(0, 3);
  const names = [];
  for (const raw of [game.title, game.compatibilityId, ...folders]) {
    // Console games usually share one folder, so its name only counts when the file has none of its own.
    if (names.length && game.kind === 'emulated' && folders.includes(raw)) break;
    const name = clean(raw);
    if (name.length < 2 || GENERIC.test(name) || /^[A-Z]{4}\d{5}$/.test(name)) continue;
    if (!names.some(known => key(known) === key(name))) names.push(name);
    if (names.length === 3) break;
  }
  return names;
}
function extensionOf(buffer) {
  const start = buffer.subarray(0, 12);
  if (start.toString('hex').startsWith('89504e470d0a1a0a')) return '.png';
  if (start.toString('hex').startsWith('ffd8ff')) return '.jpg';
  if (start.subarray(0, 4).toString() === 'RIFF' && start.subarray(8, 12).toString() === 'WEBP') return '.webp';
  return null;
}
function besideGame(game) {
  let entries = [];
  try { entries = fs.readdirSync(game.root, { withFileTypes: true }); } catch { return null; }
  const stem = path.basename(game.exe || '', path.extname(game.exe || '')).toLowerCase();
  const wanted = ['library_600x900', 'cover', 'boxart', 'box', 'folder', 'poster', stem];
  const hit = entries.filter(item => item.isFile() && /\.(?:png|jpe?g|webp)$/i.test(item.name))
    .map(item => ({ name: item.name, rank: wanted.indexOf(path.basename(item.name, path.extname(item.name)).toLowerCase()) }))
    .filter(item => item.rank >= 0).sort((a, b) => a.rank - b.rank)[0];
  if (!hit) return null;
  const file = path.join(game.root, hit.name);
  if (fs.statSync(file).size > MAX_ART_BYTES) return null;
  const image = fs.readFileSync(file);
  return extensionOf(image) ? { image, source: 'Game folder' } : null;
}
function createCoverFinder({ fetchImpl = fetch, timeout = 9000 } = {}) {
  const headers = { 'User-Agent': 'REVIVE game library (cover lookup)' };
  async function json(url) {
    const response = await fetchImpl(url, { headers: { ...headers, Accept: 'application/json' }, signal: AbortSignal.timeout(timeout) });
    if (response.status === 404) return null;
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    return response.json();
  }
  async function picture(url) {
    const allowed = value => { const parsed = new URL(value); return parsed.protocol === 'https:' && IMAGE_HOSTS.test(parsed.hostname); };
    if (!allowed(url)) return null;
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeout * 2) });
    if (response.status === 404 || response.status === 403) return null;
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    if (response.url && !allowed(response.url)) return null;
    if (Number(response.headers?.get?.('content-length') || 0) > MAX_ART_BYTES) return null;
    const image = Buffer.from(await response.arrayBuffer());
    return image.length > 1500 && image.length <= MAX_ART_BYTES && extensionOf(image) ? image : null;
  }
  async function steam(name) {
    const body = await json('https://store.steampowered.com/api/storesearch/?' + new URLSearchParams({ term: name, l: 'english', cc: 'US' }));
    const hit = (body?.items || []).find(item => sameName(name, item.name));
    if (!hit || !Number.isInteger(hit.id)) return null;
    for (const file of ['library_600x900_2x.jpg', 'library_600x900.jpg']) {
      const image = await picture(`https://shared.steamstatic.com/store_item_assets/steam/apps/${hit.id}/${file}`);
      if (image) return image;
    }
    // Newer games keep their cover at an address that only the store itself knows.
    const input = JSON.stringify({ ids: [{ appid: hit.id }], context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true } });
    const details = await json('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?' + new URLSearchParams({ input_json: input }));
    const assets = details?.response?.store_items?.[0]?.assets, file = assets?.library_capsule_2x || assets?.library_capsule;
    return file && /\$\{FILENAME\}/.test(assets.asset_url_format || '')
      ? picture('https://shared.steamstatic.com/store_item_assets/' + assets.asset_url_format.replace('${FILENAME}', file)) : null;
  }
  async function gog(name) {
    const body = await json('https://catalog.gog.com/v1/catalog?' + new URLSearchParams({ query: 'like:' + name, limit: '10', productType: 'in:game,pack', countryCode: 'US', locale: 'en-US', currencyCode: 'USD' }));
    const hit = (body?.products || []).find(item => sameName(name, item.title));
    return hit?.coverVertical ? picture(hit.coverVertical) : null;
  }
  const indexes = new Map();
  /** Every box art name for a console, read once per run, so a game file without a region in its name still matches. */
  function boxArtNames(system) {
    if (!indexes.has(system)) indexes.set(system, json(`https://api.github.com/repos/libretro-thumbnails/${system.replaceAll(' ', '_')}/git/trees/master?recursive=1`)
      .then(body => (body?.tree || []).map(item => /^Named_Boxarts\/(.+)\.png$/.exec(item.path || '')?.[1]).filter(Boolean))
      .catch(() => { indexes.delete(system); return []; }));
    return indexes.get(system);
  }
  async function libretro(name, game) {
    const system = LIBRETRO[game.platform];
    if (!system) return null;
    const file = path.basename(game.exe || '', path.extname(game.exe || ''));
    const safe = value => value.replace(/[&*/:`<>?\\|"]/g, '_');
    for (const label of [...new Set([/\(/.test(file) ? file : null, ...REGIONS.map(region => `${name} ${region}`)].filter(Boolean))]) {
      const image = await picture(`https://thumbnails.libretro.com/${encodeURIComponent(system)}/Named_Boxarts/${encodeURIComponent(safe(label))}.png`);
      if (image) return image;
    }
    const region = label => { const at = ['(USA', '(World', '(Europe', '(Japan'].findIndex(part => label.includes(part)); return (at < 0 ? 9 : at) + (/\((?:Beta|Demo|Proto|Sample|Disc [2-9])/i.test(label) ? 20 : 0); };
    const hits = (await boxArtNames(system)).filter(label => sameName(name, label)).sort((a, b) => region(a) - region(b) || a.length - b.length);
    for (const hit of hits.slice(0, 4)) {
      const image = await picture(`https://thumbnails.libretro.com/${encodeURIComponent(system)}/Named_Boxarts/${encodeURIComponent(hit)}.png`);
      if (image) return image;
    }
    return null;
  }
  async function wikipedia(name) {
    const body = await json('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: `${name} video game`, gsrlimit: '8', prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '600', pilicense: 'any', pilimit: '8' }));
    const hit = (body?.query?.pages || []).filter(page => page.thumbnail?.source && /game/i.test(`${page.title} ${page.description || ''}`) && !/series|franchise|company|developer|console|film|soundtrack/i.test(page.description || '') && sameName(name, page.title))
      .sort((a, b) => a.index - b.index)[0];
    return hit ? picture(hit.thumbnail.source) : null;
  }
  const STORES = [['Steam', steam], ['GOG', gog], ['Wikipedia', wikipedia]];
  /** Returns {image, source}, null when no source has the game, or throws when one could not be asked, so the game is looked up again. */
  async function find(game) {
    const local = besideGame(game);
    if (local) return local;
    const names = namesFor(game), emulated = game.kind === 'emulated';
    const sources = emulated ? [['Wikipedia', wikipedia], ['Libretro', libretro], ['Steam', steam], ['GOG', gog]] : STORES;
    // Wikipedia goes first for consoles: its pictures are reviewed, while the box art archive has a few wrong ones.
    let failure = null;
    for (const name of names) for (const [source, look] of sources) {
      try { const image = await look(name, game); if (image) return { image, source }; }
      catch (error) { failure = error; }
    }
    if (failure) throw failure;
    return null;
  }
  return { find };
}
function saveCover(image, gameId, artworkRoot) {
  if (!/^[a-zA-Z0-9-]{3,80}$/.test(gameId)) throw Error('Invalid game identifier');
  const extension = extensionOf(image);
  if (!extension || image.length > MAX_ART_BYTES) throw Error('The cover is not a usable picture.');
  fs.mkdirSync(artworkRoot, { recursive: true });
  const name = `${gameId}-${crypto.randomBytes(6).toString('hex')}${extension}`;
  fs.writeFileSync(path.join(artworkRoot, name), image, { flag: 'wx' });
  return name;
}
const DAY = 24 * 60 * 60 * 1000;
/** Whether a game still needs a look: no picture, and not already searched under this name in the last week. */
function needsCover(game, now = Date.now()) {
  if (game.art) return false;
  const last = game.coverSearch;
  return !last || last.title !== game.title || now - Date.parse(last.at) > 7 * DAY;
}
/** Looks one game at a time, in the background, and never replaces a picture the owner chose. */
function createCoverService({ list, update, root, finder = createCoverFinder(), changed = () => {}, now = Date.now }) {
  let running = null, again = false;
  async function pass() {
    for (const { id } of list().filter(game => needsCover(game, now()))) {
      const game = list().find(item => item.id === id);
      if (!game || !needsCover(game, now())) continue;
      let result;
      try { result = await finder.find(game); } catch { continue; } // Offline: try again at the next start.
      const current = list().find(item => item.id === id);
      if (!current || current.art) continue;
      if (current.title !== game.title) { again = true; continue; }
      const search = { title: game.title, at: new Date(now()).toISOString(), source: result?.source || null };
      update(id, result ? { art: saveCover(result.image, id, root()), coverSearch: search } : { coverSearch: search });
      if (result) changed(id);
    }
  }
  function run() {
    if (running) { again = true; return running; }
    running = (async () => { do { again = false; await pass(); } while (again); })().finally(() => { running = null; });
    return running;
  }
  return { run };
}
module.exports = { createCoverFinder, createCoverService, needsCover, namesFor, sameName, saveCover, besideGame };
