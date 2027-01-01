'use strict';
/** Keeps a person's games in their own Google Drive, in one folder called Revive.
 *  It answers the same questions as Revive's own cloud server (cloud/lib/my-games.mjs), so my-cloud.cjs works with either.
 *  Files are found by hidden labels, not by name or folder: Drive allows two files with one name, and people move folders.
 *  Nothing is ever written over. A new list or save is a new file, and the old one goes only after the new one is there. */
const API = 'https://www.googleapis.com/drive/v3/files', SEND = 'https://www.googleapis.com/upload/drive/v3/files', ABOUT = 'https://www.googleapis.com/drive/v3/about?fields=storageQuota(limit,usage)';
const FIELDS = 'id,name,size,md5Checksum,createdTime,trashed,appProperties';
const GAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, SAVES_KEPT = 5, MAX_PARTS = 20000, FRESH = 10 * 60000;
const fail = (status, message, more) => Object.assign(Error(message), { status, final: status < 500, ...more });
const nameOf = part => `${part.sha256}-${part.size}`;
const newestFirst = (a, b) => (b.createdTime || '').localeCompare(a.createdTime || '') || b.id.localeCompare(a.id);
const label = (key, value) => `appProperties has { key='${key}' and value='${value}' }`;
function cleanPart(part) {
  if (!/^[0-9a-f]{64}$/.test(part?.sha256 || '') || !/^[0-9a-f]{32}$/.test(part?.md5 || '') || !Number.isSafeInteger(part?.size) || part.size < 1) throw fail(400, 'The cloud copy of this game is damaged.');
  return { sha256: part.sha256, md5: part.md5, size: part.size };
}
const cleanId = id => { const clean = String(id || '').toLowerCase(); if (!GAME.test(clean)) throw fail(400, 'This game cannot go to the cloud.'); return clean; };
/** The key to the Drive is only ever sent to Google. */
const driveLink = url => { const link = new URL(url); if (link.protocol !== 'https:' || link.hostname !== 'www.googleapis.com' || link.port || link.username || link.password) throw Error('The cloud gave an unknown address.'); return link; };

function createGoogleDrive({ token, request = (...ask) => fetch(...ask), pause = 1000, now = Date.now }) {
  // Drive's search can be a moment behind. What this copy just made or deleted is remembered until the search has caught up.
  const made = new Map(), gone = new Set(), lists = new Map(), places = new Map();
  let folder = null;
  const note = file => { made.set(file.id, { file, at: now() }); return file; };

  /** What a refusal means: wait and ask again, or a clear "no" in plain words. */
  async function refusal(answer) {
    const body = await answer.json().catch(() => ({})), reason = body?.error?.errors?.[0]?.reason || '';
    if (answer.status === 429 || answer.status >= 500 || /ratelimitexceeded|sharingRateLimitExceeded/i.test(reason)) return Object.assign(Error('Google Drive is busy. Try again in a few minutes.'), { later: true });
    if (/storageQuotaExceeded|teamDriveFileLimitExceeded/i.test(reason)) return fail(413, 'Your Google Drive is full. Make some room in it first.');
    if (/dailyLimitExceeded|uploadLimitExceeded/i.test(reason)) return fail(403, 'Google allows only so much a day. Go on tomorrow.');
    if (answer.status === 401) return fail(401, 'Connect Google Drive again.');
    if (answer.status === 404) return fail(404, 'This is not in your Google Drive any more.');
    return fail(answer.status, 'Google Drive said no. Try again, or connect it again in Settings.');
  }
  async function once(url, options = {}) {
    for (let fresh = false; ; fresh = true) {
      const answer = await request(driveLink(url), { redirect: 'error', signal: AbortSignal.timeout(60000), ...options, headers: { ...options.headers, Authorization: `Bearer ${await token(fresh)}` } });
      if (answer.status !== 401 || fresh) return answer;
      await answer.body?.cancel();
    }
  }
  async function ask(url, options) {
    for (let tries = 1; ; tries++) {
      let trouble;
      try { const answer = await once(url, options); if (answer.ok) return answer; trouble = await refusal(answer); }
      catch (error) { if (error.status) throw error; trouble = Object.assign(Error('Your Google Drive cannot be reached. Check the internet.'), { later: true }); }
      if (!trouble.later || tries >= 5) throw trouble;
      await new Promise(done => setTimeout(done, pause * 2 ** (tries - 1) * (1 + Math.random() / 2)));
    }
  }
  const json = async (url, options) => (await ask(url, options)).json();
  const jsonBody = (method, value) => ({ method, headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(value) });

  /** Every file with these labels, newest first. */
  async function find(query, fits) {
    const found = new Map(); let pageToken;
    do {
      const url = new URL(API);
      for (const [key, value] of Object.entries({ q: `(${query}) and trashed = false`, fields: `nextPageToken,incompleteSearch,files(${FIELDS})`, pageSize: 1000, spaces: 'drive', ...(pageToken ? { pageToken } : {}) })) url.searchParams.set(key, value);
      const page = await json(url);
      // Half an answer must never look like "these games are gone".
      if (page.incompleteSearch) throw Error('Google Drive did not answer fully. Try again.');
      for (const listed of page.files || []) { const file = { ...listed, appProperties: made.get(listed.id)?.file.appProperties || listed.appProperties }; if (!gone.has(file.id) && fits(file.appProperties || {})) found.set(file.id, file); }
      pageToken = page.nextPageToken;
    } while (pageToken);
    for (const [id, { file, at }] of made) {
      if (now() - at > FRESH) made.delete(id);
      else if (!found.has(id) && fits(file.appProperties || {})) try { const real = await json(`${API}/${id}?fields=${FIELDS}`); if (real.trashed) made.delete(id); else found.set(id, real); } catch (error) { if (error.status !== 404) throw error; made.delete(id); }
    }
    return [...found.values()].sort(newestFirst);
  }
  async function erase(files) {
    const left = [...files];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let file; (file = left.pop());) {
        try { await ask(`${API}/${file.id}`, { method: 'DELETE' }); } catch (error) { if (error.status !== 404) throw error; }
        gone.add(file.id); made.delete(file.id); lists.delete(file.id);
      }
    }));
  }
  function home() {
    return folder ??= (async () => {
      const there = await find(label('kind', 'folder'), is => is.kind === 'folder');
      if (there.length) return there.at(-1).id;
      return note(await json(`${API}?fields=${FIELDS}`, jsonBody('POST', { name: 'Revive', mimeType: 'application/vnd.google-apps.folder', description: 'Your games and saves from Revive. Use Revive to change or delete them.', appProperties: { kind: 'folder' } }))).id;
    })().catch(error => { folder = null; throw error; });
  }
  /** Everything of one game, sorted into its list, its saves and its parts. */
  async function shelf(id) {
    const all = await find(label('game', id), is => is.game === id), of = kind => all.filter(file => file.appProperties.kind === kind);
    places.set(id, new Map([...of('part'), ...of('save')].map(file => [file.appProperties.part, file])));
    return { all, lists: of('game'), saves: of('save'), parts: of('part') };
  }
  const fits = (file, part) => file.appProperties.part === nameOf(part) && Number(file.size) === part.size && file.md5Checksum === part.md5;
  const saveOf = file => { const [sha256] = file.appProperties.part.split('-'); return { sha256, md5: file.md5Checksum, size: Number(file.size), at: file.createdTime }; };
  const savesOf = files => { const seen = new Set(); return files.map(saveOf).filter(save => !seen.has(save.sha256) && seen.add(save.sha256)).slice(0, SAVES_KEPT); };
  async function readList(file) {
    if (!lists.has(file.id)) {
      const game = await json(`${API}/${file.id}?alt=media`);
      if (game?.id !== file.appProperties.game || typeof game.title !== 'string' || !Array.isArray(game.parts) || !game.parts.length || game.parts.length > MAX_PARTS) throw fail(409, 'The cloud copy of this game is damaged.');
      lists.set(file.id, { ...game, index: cleanPart(game.index), parts: game.parts.map(cleanPart) });
    }
    return lists.get(file.id);
  }
  const space = async () => { const { storageQuota: all = {} } = await json(ABOUT); return { used: Number(all.usage) || 0, limit: all.limit ? Number(all.limit) : null }; };
  const mediaOf = async (id, part) => {
    const look = () => places.get(id)?.get(nameOf(part));
    if (!look()) await shelf(id);
    if (!look()) throw fail(404, 'A part of this game is missing in your Google Drive.');
    return { url: `${API}/${look().id}?alt=media` };
  };

  const actions = {
    async list() {
      const [files, room] = await Promise.all([find(`${label('kind', 'game')} or ${label('kind', 'save')}`, is => is.kind === 'game' || is.kind === 'save'), space()]);
      const newest = new Map(), saves = new Map();
      for (const file of files) { const { game, kind } = file.appProperties; if (kind === 'game') { if (!newest.has(game)) newest.set(game, file); } else saves.set(game, [...saves.get(game) || [], file]); }
      const games = [];
      // One damaged list must not hide the others.
      for (const [id, file] of newest) try { const game = await readList(file); games.push({ ...game, parts: game.parts.length, saves: savesOf(saves.get(id) || []) }); } catch (error) { if (error.status !== 409 && error.status !== 400 && error.status !== 404 && !(error instanceof SyntaxError)) throw error; }
      return { games, ...room };
    },
    async have({ id }) { return { parts: (await shelf(cleanId(id))).parts.map(file => ({ name: file.appProperties.part, md5: file.md5Checksum })) }; },
    async room({ id, size }) {
      folder = null; // The person may have deleted or restored the folder since the last time.
      const [{ parts }, { used, limit }] = await Promise.all([shelf(cleanId(id)), space()]);
      if (limit !== null && used - parts.reduce((sum, file) => sum + Number(file.size), 0) + size > limit) throw fail(413, 'Your Google Drive is full. Make some room in it first.');
      return { used, limit };
    },
    async upload({ id, part }) {
      const clean = cleanPart(part), game = cleanId(id);
      try {
        const answer = await ask(`${SEND}?uploadType=resumable&fields=${FIELDS}`, { ...jsonBody('POST', { name: `${game.slice(0, 8)}-${nameOf(clean)}`, parents: [await home()], mimeType: 'application/octet-stream', appProperties: { kind: 'part', game, part: nameOf(clean) } }), headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/octet-stream', 'X-Upload-Content-Length': String(clean.size) } });
        await answer.body?.cancel();
        return { url: answer.headers.get('location') };
      } catch (error) { if (error.status === 404) { folder = null; error.final = false; } throw error; }
    },
    /** The game counts as kept only after Drive shows every part with the right size and fingerprint. */
    async finish({ id, game }) {
      const clean = cleanId(id), index = cleanPart(game.index), parts = game.parts.map(cleanPart), there = await shelf(clean);
      if (!parts.length || parts.length > MAX_PARTS) throw fail(400, 'This game is too big for the cloud.');
      const wanted = new Map([index, ...parts].map(part => [nameOf(part), part])), kept = new Map();
      for (const file of there.parts) { const part = wanted.get(file.appProperties.part); if (part && fits(file, part)) kept.set(file.appProperties.part, file.id); }
      if (kept.size < wanted.size) throw fail(409, 'Some of this game did not arrive. Upload it again to finish.');
      const keep = new Set(kept.values());
      const saved = { id: clean, title: String(game.title).slice(0, 100), kind: game.kind === 'emulated' ? 'emulated' : 'pc', platform: game.platform || null, compatibilityId: game.compatibilityId || null, entry: game.entry, files: Number(game.files) || 0, size: parts.reduce((sum, part) => sum + part.size, 0), index, parts };
      const old = there.lists[0] && await readList(there.lists[0]).catch(() => null);
      // Checking a game again before its copy leaves the PC changes nothing, so nothing is written.
      if (old && JSON.stringify(saved) === JSON.stringify({ ...old, updatedAt: undefined })) { await erase([...there.lists.slice(1), ...there.parts.filter(file => !keep.has(file.id))]); return { ...old, parts: parts.length }; }
      saved.updatedAt = new Date(now()).toISOString();
      const edge = 'revive-list', about = { name: `${saved.title} (Revive game)`, parents: [await home()], mimeType: 'application/json', appProperties: { kind: 'game', game: clean } };
      const body = `--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(about)}\r\n--${edge}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(saved)}\r\n--${edge}--`;
      const file = note(await json(`${SEND}?uploadType=multipart&fields=${FIELDS}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body }));
      lists.set(file.id, saved);
      await erase([...there.lists, ...there.parts.filter(item => !keep.has(item.id))]);
      return { ...saved, parts: parts.length };
    },
    async download({ id, save }) {
      const game = cleanId(id);
      if (save) { await shelf(game); const entry = [...places.get(game).entries()].find(([name, file]) => file.appProperties.kind === 'save' && name.startsWith(`${save}-`)); if (!entry) throw fail(404, 'This save is not in your cloud.'); return { url: `${API}/${entry[1].id}?alt=media` }; }
      const there = await shelf(game);
      if (!there.lists.length) throw fail(404, 'This game is not in your cloud.');
      return { game: await readList(there.lists[0]) };
    },
    part: ({ id, part }) => mediaOf(cleanId(id), cleanPart(part)),
    /** A save that arrived whole gets its own label. Each PC adds its own, so neither can write over the other. */
    async save({ id, part }) {
      const game = cleanId(id), clean = cleanPart(part), there = await shelf(game), file = there.parts.find(item => fits(item, clean));
      if (!file) { folder = null; throw fail(409, 'The save did not arrive. It will be sent again.'); }
      const kept = note(await json(`${API}/${file.id}?fields=${FIELDS}`, jsonBody('PATCH', { appProperties: { kind: 'save' } })));
      const all = [kept, ...there.saves.filter(item => item.id !== kept.id)].sort(newestFirst), list = savesOf(all), stay = new Set();
      await erase(all.filter(item => { const name = item.appProperties.part; if (stay.has(name) || stay.size >= SAVES_KEPT) return true; stay.add(name); return false; }));
      return { list: [list.find(item => item.sha256 === clean.sha256), ...list.filter(item => item.sha256 !== clean.sha256)].filter(Boolean) };
    },
    async remove({ id }) {
      const there = await shelf(cleanId(id));
      // The list goes first: if this stops halfway, a half-removed game is never offered.
      await erase(there.lists); await erase(there.all.filter(file => file.appProperties.kind !== 'game'));
      return { removed: true };
    }
  };
  return {
    api: (action, values = {}) => actions[action](values),
    checkLink: driveLink,
    /** Parts go straight to Google and back. */
    async fetcher(url, { method = 'GET', body, signal, redirect } = {}) {
      const answer = await once(url, { method, body, signal, redirect });
      if (!answer.ok) { if (answer.status === 404) places.clear(); const trouble = await refusal(answer); if (answer.status === 404) trouble.final = false; throw trouble; }
      if (method === 'PUT') { note(await answer.json()); return new Response(null, { status: 200 }); }
      return answer;
    },
    /** Another account was connected. Nothing of the last one may be left in memory. */
    forget() { made.clear(); gone.clear(); lists.clear(); places.clear(); folder = null; }
  };
}
module.exports = { createGoogleDrive, driveLink };
