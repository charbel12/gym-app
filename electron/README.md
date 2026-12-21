# Electron shell

`main.cjs` opens the Spring Club UI in a native window and starts the local Next.js + SQLite server.

On Windows installers it launches a bundled `node.exe` so `better-sqlite3` matches the Node build from `npm install`.

## Cloud env on a packaged desk

The desk process inherits `process.env`, then fills missing cloud keys from `cloud.env`:

1. `%APPDATA%\spring-club\cloud.env` (or the Electron `userData` folder)
2. The `data/cloud.env` file under that same userData directory
3. In unpackaged Electron, `data/cloud.env` in the repo

Copy `electron/cloud.env.example`. Set `SPRING_CLUB_CLOUD_URL` to the hosted app and `SPRING_CLUB_SESSION_SECRET` to the same value the hosted app uses. Do not put real tokens in the repository.

If `cloud.env` is missing and no URL is set, cloud mode still runs against the local hosted SQLite mock.
