# Your private game cloud

A game goes from the PC straight to REVIVE's own Cloudflare R2 bucket and comes back with one click.

- **Who can see it:** only the account that uploaded it. The server checks the sign-in on every request, and links work for one hour. There is no sharing. Someone with full access to the Cloudflare account could still open the bucket.
- **Who may use it:** only accounts named in `PRIVATE_CLOUD_ACCOUNTS`.
- **How it is stored:** a game is cut into parts named after their contents (16 MB, or 64 MB for games over 32 GB). Parts that are already there are never sent again, so a stopped upload or download goes on where it was.
- **When a game counts as uploaded:** after the server has compared the size and checksum of every part.
- **Freeing space:** REVIVE compares the files on the PC with the cloud copy and asks the server to check every part again. If anything differs, nothing is deleted.
- **Saves:** go up after each play when the game's save folder is known. The last five are kept. A save played on this PC is never replaced by a cloud save.
- **Not yet:** disc sets that use `.m3u`, `.gdi` or folders of files (Wii U, PlayStation 3). Games in a folder that Windows protects, such as Program Files, can be uploaded but not cleared by REVIVE.

Tests: `desktop/tests/my-cloud.test.cjs`, `desktop/tests/cloud-library.test.cjs`, `desktop/tests/e2e/cloud.e2e.cjs` and the private cloud part of `cloud/tests/worker.test.mjs`. They use the real server code with storage kept in memory.
