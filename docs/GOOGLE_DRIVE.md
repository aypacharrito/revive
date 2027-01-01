# Google Drive as your cloud

Press **Connect Google Drive**, pick your account, press Allow. Games and saves then live in a folder called Revive in your own Drive. There is nothing to pay beyond the Drive storage you already have.

- **What Revive can touch:** only files it made (`drive.file`). Google enforces this. Revive never sees your password.
- **The key:** a refresh token, encrypted by Windows on this PC. Google wants a client secret too; it stays on Revive's server, which adds it at `/api/google-token` and keeps nothing.
- **Big games:** cut into parts of 16 MB (64 MB over 32 GB). A stopped upload or download goes on where it was.
- **When a game counts as uploaded:** after Drive shows every part with the right size and checksum. The same check runs again before a game leaves the PC.
- **Saves:** each one is its own new file, so two PCs cannot write over each other. The last five stay. A save replaced on a PC is backed up there first, and a save played since is never replaced.
- **Google's limits:** 750 GB of uploads a day. If Google says it is busy, Revive waits and tries again.
- **Disconnect:** this PC forgets the key. Files stay. To cut off every PC, remove Revive at https://myaccount.google.com/connections.

Files are found by hidden labels (`appProperties`): `kind` (folder, game, save, part), `game` and `part`. Names and folders are only for people.

## Setting up the key (once, by the owner)

1. In https://console.cloud.google.com make a project called Revive.
2. Open **Google Drive API** and press Enable.
3. Open **Google Auth Platform**, press Get started. App name Revive, audience **External**.
4. Under Audience press **Publish app**. In testing mode Google ends every connection after 7 days.
5. Under Data access add only `https://www.googleapis.com/auth/drive.file`.
6. Under Clients make a client of type **Desktop app**.
7. Put its ID and secret in the server's settings as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then deploy.

Never put the secret in this repository or in the app.

Tests: `desktop/tests/google-drive.test.cjs`, `desktop/tests/e2e/cloud.e2e.cjs` and `cloud/tests/google-token.test.mjs`. They use a pretend Drive (`desktop/tests/e2e/pretend-drive.cjs`), never a real one.
