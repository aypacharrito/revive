'use strict';
(() => {
  document.getElementById('year').textContent = new Date().getFullYear();
  const form = document.getElementById('sign-in'), status = document.getElementById('download-status');
  const read = async response => { try { return await response.json(); } catch { return {}; } };
  const problem = (data, otherwise) => String(data.error_description || data.msg || data.message || data.error || otherwise).slice(0, 200);
  async function accounts(route, body) {
    const config = await read(await fetch('/api/client-config'));
    const url = config.social && URL.parse(config.social.url);
    if (!url || url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)) throw Error('Signing in is not ready yet. Try again later.');
    const answer = await fetch(url.origin + route, { method: 'POST', headers: { apikey: config.social.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), data = await read(answer);
    if (!answer.ok) throw Error(problem(data, 'That did not work. Check your email and password.'));
    return data;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const making = event.submitter?.value === 'new', person = { email: form.email.value.trim(), password: form.password.value }, buttons = form.querySelectorAll('button');
    buttons.forEach(button => { button.disabled = true; }); status.textContent = making ? 'Creating your account…' : 'Signing in…';
    try {
      let session = await accounts(making ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', person);
      if (!session.access_token) { status.textContent = 'Open the email we sent you to confirm your account. Then sign in here.'; return; }
      // The sign-in lives only in this moment. Nothing is kept in the browser.
      const answer = await fetch('/api/release/installer', { headers: { Authorization: 'Bearer ' + session.access_token } }), file = await read(answer);
      session = null;
      if (!answer.ok) throw Error(problem(file, 'The download is not available right now. Try again soon.'));
      const url = URL.parse(file.url || '');
      if (!url || url.protocol !== 'https:' || !url.hostname.endsWith('.githubusercontent.com')) throw Error('The download is not available right now. Try again soon.');
      form.password.value = ''; status.textContent = 'Version ' + file.version + ' is downloading.';
      location.assign(url.href);
    } catch (error) { status.textContent = error.message; }
    finally { buttons.forEach(button => { button.disabled = false; }); }
  });
  const donate = document.getElementById('donation-link');
  // The server reads DONATION_URL from Akroven, keeping configuration off the client.
  fetch('/api/donation-config', { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      if (!data || !data.enabled) return;
      const url = new URL(data.url);
      if (url.protocol !== 'https:' || !/^(buy\.stripe\.com|donate\.stripe\.com|paypal\.me|www\.paypal\.com)$/.test(url.hostname)) return;
      donate.href = url.href;
      donate.target = '_blank';
      donate.rel = 'noopener noreferrer';
      document.getElementById('support').hidden = false;
    }).catch(() => {});
})();
