'use strict';
(() => {
  document.getElementById('year').textContent = new Date().getFullYear();
  const installer = document.getElementById('installer-link');
  const label = document.getElementById('installer-label');
  const status = document.getElementById('release-status');
  // The link already opens the official releases page, so a failed lookup still works.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 10000);
  const loadReleases=async()=>{
    try{const cached=await fetch('/api/installer',{signal:abort.signal});if(cached.ok){const data=await cached.json();if(data.release)return [data.release];}}catch{}
    const response=await fetch('https://api.github.com/repos/aypacharrito/revive/releases?per_page=20',{signal:abort.signal,headers:{Accept:'application/vnd.github+json'}});
    if(!response.ok)throw Error('Could not verify releases');return response.json();
  };
  loadReleases()
    .then(releases => {
      for (const release of releases) {
        if (release.draft) continue;
        const asset = (release.assets || []).find(item => /^REVIVE-Setup-[a-zA-Z0-9._-]+\.exe$/i.test(item.name) && item.browser_download_url && item.size > 1000000);
        if (!asset) continue;
        const url = new URL(asset.browser_download_url);
        if (url.protocol !== 'https:' || url.hostname !== 'github.com' || !url.pathname.startsWith('/aypacharrito/revive/releases/download/')) continue;
        installer.href = url.href;
        installer.setAttribute('download', '');
        label.textContent = 'Download for Windows';
        status.textContent = release.prerelease ? 'Preview version ' + release.tag_name.replace(/^v/, '').replace(/-preview.*/, '') : 'Version ' + release.tag_name.replace(/^v/, '');
        return;
      }
    }).catch(() => {})
    .finally(() => clearTimeout(timer));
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
