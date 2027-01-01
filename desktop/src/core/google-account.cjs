'use strict';
/** Connects one Google account, in the person's own browser. Revive never sees their Google password.
 *  It asks only for the files Revive makes itself, so the rest of the Drive stays out of reach. */
const http = require('node:http');
const crypto = require('node:crypto');
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ABOUT = 'https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress)';
const again = message => Object.assign(Error(message), { status: 401, final: true });
const page = (title, text) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Revive</title><style>body{font:18px system-ui;background:#0b0e14;color:#eef2f8;display:grid;place-content:center;height:90vh;text-align:center}</style><h1>${title}</h1><p>${text}</p></html>`;

/** `load` and `save` keep { id, email, refresh } safely. `exchange(body)` asks Revive's server to speak to Google. */
function createGoogleAccount({ clientId, exchange, load, save, openBrowser, request = (...ask) => fetch(...ask), patience = 5 * 60000, now = Date.now }) {
  let access = null, asking = null, waiting = null;
  const remember = got => { access = { token: got.access_token, until: now() + (Number(got.expires_in) || 3600) * 1000 - 60000 }; return access.token; };

  /** Opens a door on this PC only, for the one answer that carries our own secret word. */
  function answerFrom(state) {
    let close = () => {};
    const ready = new Promise((opened, failed) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1'), code = url.searchParams.get('code'), refused = url.searchParams.get('error');
        const reply = (status, html) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', Connection: 'close' }); res.end(html); };
        if (req.method !== 'GET' || url.pathname !== '/' || url.searchParams.get('state') !== state || !(code || refused)) return reply(404, page('Nothing here', 'Go back to Revive.'));
        if (refused) { reply(200, page('Not connected', 'You can close this tab.')); return finish(Error('Google Drive was not connected.')); }
        reply(200, page('Almost done', 'You can close this tab and go back to Revive.')); finish(null, code);
      });
      let finish; const answer = new Promise((done, fail) => { finish = (error, code) => { clearTimeout(timer); server.close(); server.closeIdleConnections?.(); error ? fail(error) : done(code); }; });
      answer.catch(() => {});
      const timer = setTimeout(() => finish(Error('Connecting took too long. Try again.')), patience);
      close = message => finish(Object.assign(Error(message), { stopped: true }));
      server.once('error', error => { finish(error); failed(Error('Revive could not wait for Google on this PC. Try again.')); });
      server.listen(0, '127.0.0.1', () => opened({ address: `http://127.0.0.1:${server.address().port}`, answer }));
    });
    return { ready, close: message => close(message) };
  }
  async function connect() {
    waiting?.close('You started again.');
    const id = await clientId();
    if (!id) throw Error('Google Drive is not set up yet.');
    const state = crypto.randomBytes(24).toString('base64url'), verifier = crypto.randomBytes(48).toString('base64url'), door = waiting = answerFrom(state);
    try {
      const { address, answer } = await door.ready;
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      for (const [key, value] of Object.entries({ client_id: id, redirect_uri: address, response_type: 'code', scope: SCOPE, state, access_type: 'offline', prompt: 'consent select_account', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })) url.searchParams.set(key, value);
      await openBrowser(url.href);
      const got = await exchange({ code: await answer, code_verifier: verifier, redirect_uri: address });
      // Google lets a person untick things. Without this one Revive cannot keep anything.
      if (!String(got.scope).split(' ').includes(SCOPE)) throw Error('Revive needs the Google Drive box ticked. Try again and tick it.');
      if (!got.refresh_token) throw Error('Google did not finish connecting. Try again.');
      const about = await request(ABOUT, { headers: { Authorization: `Bearer ${got.access_token}` }, redirect: 'error', signal: AbortSignal.timeout(15000) });
      const { user } = about.ok ? await about.json() : {};
      if (!/^[\w-]{5,80}$/.test(user?.permissionId || '')) throw Error('Google Drive did not answer. Try again.');
      const account = { id: `drive:${user.permissionId}`, email: String(user.emailAddress || '').slice(0, 200), refresh: got.refresh_token };
      save(account); remember(got);
      return { id: account.id, email: account.email };
    } finally { door.close('Stopped.'); if (waiting === door) waiting = null; }
  }
  /** A key that works for an hour. Many parts may ask at once; Google is asked only once. */
  async function token(fresh = false) {
    const account = load();
    if (!account?.refresh) throw again('Connect Google Drive first.');
    if (!fresh && access && now() < access.until) return access.token;
    asking ??= exchange({ refresh_token: account.refresh }).then(got => {
      if (load()?.refresh !== account.refresh) throw again('Connect Google Drive first.');
      return remember(got);
    }).finally(() => { asking = null; });
    return asking;
  }
  return {
    connect, token,
    cancel: () => waiting?.close('Stopped.'),
    account: () => { const account = load(); return account ? { id: account.id, email: account.email } : null; },
    // Google would also cut off the person's other PCs if the key were handed back, so this PC just forgets it.
    disconnect: () => { access = null; save(null); }
  };
}
/** Revive's server holds the secret that Google wants. See cloud/lib/google-token.mjs. */
const createExchange = ({ origin, request = (...ask) => fetch(...ask) }) => async body => {
  const answer = await request(`${origin}/api/google-token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(20000) })
    .catch(() => { throw Error('Your Google Drive cannot be reached. Check the internet.'); });
  const got = await answer.json().catch(() => ({}));
  if (!answer.ok) throw answer.status === 401 ? again('Connect Google Drive again.') : Error(String(got.error || 'Google did not answer. Try again soon.').slice(0, 200));
  return got;
};
module.exports = { createGoogleAccount, createExchange, SCOPE };
