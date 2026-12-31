'use strict';
/** Windows only. Installs an older REVIVE, offers it a newer one, touches nothing, and checks that the newer one is there.
 *  Run: node tests/update/real-update.cjs <older setup exe> <folder with latest.yml and the newer setup exe> */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const [, , older, newerFolder] = process.argv;
const installed = path.join(process.env.LOCALAPPDATA, 'Programs', 'revive-desktop'), exe = path.join(installed, 'REVIVE.exe');
process.env.REVIVE_APP = exe;
const { launch, profile, until, wait, gameWindow } = require('../e2e/kit.cjs');
const say = text => console.log(`ok - ${text}`);
const versionOf = () => spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).stdout.trim();

(async () => {
  const feed = fs.readFileSync(path.join(newerFolder, 'latest.yml'), 'utf8'), wanted = /^version: (.+)$/m.exec(feed)[1].trim();
  let damaged = true;
  const server = http.createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url, 'http://x').pathname).slice(1);
    if (name === 'latest.yml') return response.end(damaged ? feed.replace(/sha512: .{8}/g, 'sha512: AAAAAAAA') : feed);
    const file = path.join(newerFolder, path.basename(name));
    if (!fs.existsSync(file)) { response.statusCode = 404; return response.end(); }
    response.setHeader('Content-Length', fs.statSync(file).size);
    fs.createReadStream(file).pipe(response);
  }).listen(0, '127.0.0.1');
  await new Promise(done => server.once('listening', done));
  try {
    assert.equal(spawnSync(older, ['/S'], { timeout: 120000 }).status, 0, 'the older version did not install');
    await until(() => fs.existsSync(path.join(installed, 'resources', 'app-update.yml')), 'the older version', 60000);
    const before = versionOf(); assert.ok(before && !before.startsWith(wanted));
    fs.writeFileSync(path.join(installed, 'resources', 'app-update.yml'), `provider: generic\nurl: http://127.0.0.1:${server.address().port}/\nupdaterCacheDirName: revive-desktop-updater\n`);

    const home = profile();
    let run = await launch(home);
    const phase = () => run.library.evaluate(() => window.revive.updateStatus().then(state => state.phase));
    await until(async () => (await phase()) === 'error', 'the damaged download to be refused', 90000);
    say('a file that does not match its fingerprint is refused');
    damaged = false;
    await run.library.evaluate(() => window.revive.checkUpdates());
    await until(async () => (await phase()) === 'ready', 'the update to download', 90000);
    say('it finds and downloads the new version by itself');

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
  } finally { server.close(); }
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
