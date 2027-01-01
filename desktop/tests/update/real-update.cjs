'use strict';
/** Windows only. Installs an older REVIVE, offers it a newer one, touches nothing, and checks that the newer one is there.
 *  Then the same again to a third version: the second one's own uninstaller works only then, so a mistake in it shows only then.
 *  Run: node tests/update/real-update.cjs <older setup exe> <folder with latest.yml and the newer setup exe> <the same for the newest> */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const [, , older, newerFolder, newestFolder] = process.argv;
const installed = path.join(process.env.LOCALAPPDATA, 'Programs', 'revive-desktop'), exe = path.join(installed, 'REVIVE.exe');
process.env.REVIVE_APP = exe;
const { launch, profile, until, wait, gameWindow } = require('../e2e/kit.cjs');
const say = text => console.log(`ok - ${text}`);
const versionOf = () => spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).stdout.trim();

(async () => {
  const read = from => { const text = fs.readFileSync(path.join(from, 'latest.yml'), 'utf8'); return { text, version: /^version: (.+)$/m.exec(text)[1].trim() }; };
  let folder = newerFolder, feed = read(folder).text; const wanted = read(folder).version, newest = read(newestFolder).version;
  let damaged = true, asked = 0;
  const TOKEN = 'A'.repeat(30), ME = '12345678-1234-4123-8123-123456789abc';
  const server = http.createServer((request, response) => {
    const place = decodeURIComponent(new URL(request.url, 'http://x').pathname), signedIn = request.headers.authorization === `Bearer ${TOKEN}`;
    const json = value => { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(value)); };
    // Stand-ins for the sign-in and for REVIVE's site, which sends a signed-in person on to another host.
    if (place === '/revive.akroven.app/api/client-config') return json({ network: 'REVIVE', version: 1, social: { url: 'https://sample.supabase.co', anonKey: 'sb_publishable_' + 'T'.repeat(30) } });
    // The app starts before it is pointed here, so it may already know the address of the real sign-in. No request goes there.
    if (/^\/[a-z0-9-]+\.supabase\.co\/auth\/v1\/token$/.test(place)) return json({ access_token: TOKEN, refresh_token: 'R'.repeat(30), expires_in: 3600, user: { id: ME, email: 'player@example.com' } });
    if (place.startsWith('/revive.akroven.app/api/release/')) {
      if (!signedIn) { response.statusCode = 401; return response.end(); }
      asked++; response.statusCode = 302; response.setHeader('Location', `http://localhost:${server.address().port}/${path.basename(place)}`); return response.end();
    }
    if (/^\/(?:revive\.akroven\.app|[a-z0-9-]+\.supabase\.co)\//.test(place)) return json([]);
    if (request.headers.authorization) { response.statusCode = 400; return response.end(); }
    const name = place.slice(1);
    if (name === 'latest.yml') return response.end(damaged ? feed.replace(/sha512: .{8}/g, 'sha512: AAAAAAAA') : feed);
    const file = path.join(folder, path.basename(name));
    if (!fs.existsSync(file)) { response.statusCode = 404; return response.end(); }
    response.setHeader('Content-Length', fs.statSync(file).size);
    fs.createReadStream(file).pipe(response);
  }).listen(0);
  await new Promise(done => server.once('listening', done));
  try {
    assert.equal(spawnSync(older, ['/S'], { timeout: 120000 }).status, 0, 'the older version did not install');
    await until(() => fs.existsSync(path.join(installed, 'resources', 'app-update.yml')), 'the older version', 60000);
    const before = versionOf(); assert.ok(before && !before.startsWith(wanted));
    const askHere = () => fs.writeFileSync(path.join(installed, 'resources', 'app-update.yml'), `provider: generic\nurl: http://127.0.0.1:${server.address().port}/\nupdaterCacheDirName: revive-desktop-updater\n`);
    askHere();

    const home = profile();
    let run = await launch(home);
    const phase = () => run.library.evaluate(() => window.revive.updateStatus().then(state => state.phase));
    await until(async () => (await phase()) === 'error', 'the damaged download to be refused', 90000);
    say('a file that does not match its fingerprint is refused');
    damaged = false;
    await run.app.evaluate((_electron, port) => {
      const local = address => { const to = new URL(address); return `http://127.0.0.1:${port}/${to.host}${to.pathname}${to.search}`; }, real = globalThis.fetch;
      globalThis.fetch = (address, options) => real(local(address), options);
      const { autoUpdater } = process.mainModule.require('electron-updater'), set = autoUpdater.setFeedURL.bind(autoUpdater);
      autoUpdater.setFeedURL = feed => set({ ...feed, url: local(feed.url) });
    }, server.address().port);
    // Signing in looks for updates by itself.
    await run.library.evaluate(() => window.revive.socialSignIn('player@example.com', 'made-up-password'));
    await until(async () => (await phase()) === 'ready', 'the update to download', 90000);
    assert.ok(asked >= 3, `the site was asked ${asked} times`);
    say('after signing in, it finds and downloads the new version from the site by itself');

    const game = await run.library.evaluate(() => window.revive.addFreeGame('2048'));
    const opening = gameWindow(run.app);
    await run.library.evaluate(id => { window.revive.launchGame(id); }, game.id);
    const page = await opening; await page.waitForSelector('#screen:not([hidden])'); await wait(1500);
    await assert.rejects(run.library.evaluate(() => window.revive.installUpdate()), /Close your running games/);
    say('it never restarts during a game');

    await run.app.close();
    await until(() => versionOf().startsWith(wanted), 'the new version to install', 120000); await wait(3000);
    run = await launch(home);
    try {
      assert.equal((await run.library.evaluate(() => window.revive.appInfo())).version, wanted);
      const [kept] = await run.library.evaluate(() => window.revive.listGames());
      assert.equal(kept.title, '2048'); assert.ok(fs.existsSync(path.join(kept.saveDir, 'resume.json')));
      say(`closing it put ${wanted} in place of ${before}, with the library and the save still there`);
    } finally { await run.app.close(); }

    folder = newestFolder; feed = read(folder).text; askHere();
    run = await launch(home);
    await until(async () => (await phase()) === 'ready', 'the second update to download', 120000);
    await run.app.close();
    await until(() => versionOf().startsWith(newest), 'the second update to install', 120000); await wait(3000);
    run = await launch(home);
    try {
      assert.equal((await run.library.evaluate(() => window.revive.appInfo())).version, newest);
      const [kept] = await run.library.evaluate(() => window.revive.listGames());
      assert.equal(kept.title, '2048'); assert.ok(fs.existsSync(path.join(kept.saveDir, 'resume.json')));
      say(`a second update in a row works too: ${wanted} became ${newest}, with the library and the save still there`);
    } finally { await run.app.close(); }
  } finally { server.close(); }
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
