# Electron shell

`main.cjs` opens the Spring Club UI in a native window and starts the local Next.js + SQLite server.

On Windows installers it launches a bundled `node.exe` so `better-sqlite3` matches the Node build from `npm install`.
