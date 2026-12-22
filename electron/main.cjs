const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");

const PORT = Number(process.env.SPRING_CLUB_PORT || 43127);
const HOST = "127.0.0.1";
const DEV_URL = process.env.SPRING_CLUB_DEV_URL || `http://${HOST}:${PORT}`;

/** @type {import('node:child_process').ChildProcess | null} */
let serverProcess = null;
/** @type {BrowserWindow | null} */
let mainWindow = null;

function getStandaloneDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "standalone");
  }
  return path.join(__dirname, "..", ".next", "standalone");
}

function getDataDir() {
  const dir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const CLOUD_ENV_KEYS = [
  "SPRING_CLUB_CLOUD_URL",
  "SPRING_CLUB_MODE",
  "TURSO_DATABASE_URL",
  "TURSO_AUTH_TOKEN",
];

function parseEnvFile(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  /** @type {Record<string, string>} */
  const values = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

/**
 * Packaged desks rarely have shell env. Load cloud settings from cloud.env
 * next to the app data. Existing process env wins so installers/CI can override.
 */
function applyCloudEnvFile() {
  const candidates = [
    path.join(app.getPath("userData"), "cloud.env"),
    path.join(getDataDir(), "cloud.env"),
  ];
  if (!app.isPackaged) {
    candidates.push(path.join(__dirname, "..", "data", "cloud.env"));
  }
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const parsed = parseEnvFile(filePath);
    for (const key of CLOUD_ENV_KEYS) {
      if (parsed[key] && !process.env[key]) {
        process.env[key] = parsed[key];
      }
    }
    return filePath;
  }
  return null;
}

/**
 * Prefer a bundled Node.exe on Windows installers so better-sqlite3 matches
 * the Node ABI from `npm install`. Fall back to Electron-as-Node for local preview.
 */
function resolveNodeRunner() {
  if (app.isPackaged && process.platform === "win32") {
    const bundled = path.join(process.resourcesPath, "runtime", "node.exe");
    if (fs.existsSync(bundled)) {
      return { command: bundled, electronAsNode: false };
    }
  }
  return { command: process.execPath, electronAsNode: true };
}

function waitForServer(url, attempts = 80) {
  return new Promise((resolve, reject) => {
    let left = attempts;
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        left -= 1;
        if (left <= 0) {
          reject(new Error(`Server did not start at ${url}`));
          return;
        }
        setTimeout(tick, 250);
      });
    };
    tick();
  });
}

function startLocalServer() {
  if (process.env.SPRING_CLUB_ELECTRON_DEV === "1") {
    // Dev: Next is already running via `npm run electron:dev`.
    return Promise.resolve();
  }

  const standaloneDir = getStandaloneDir();
  const serverJs = path.join(standaloneDir, "server.js");
  if (!fs.existsSync(serverJs)) {
    return Promise.reject(
      new Error(
        `Missing Next standalone build at ${serverJs}. Run npm run desktop:build first.`,
      ),
    );
  }

  const dataDir = getDataDir();
  applyCloudEnvFile();
  const { command, electronAsNode } = resolveNodeRunner();
  // Packaged builds rename node_modules → nodejs_modules (electron-builder quirk).
  const modulePath = [
    path.join(standaloneDir, "nodejs_modules"),
    path.join(standaloneDir, "node_modules"),
    process.env.NODE_PATH,
  ]
    .filter(Boolean)
    .join(path.delimiter);

  const env = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(PORT),
    HOSTNAME: HOST,
    NODE_PATH: modulePath,
    SPRING_CLUB_DATA_DIR: dataDir,
    SPRING_CLUB_DESKTOP: "1",
  };
  if (electronAsNode) {
    env.ELECTRON_RUN_AS_NODE = "1";
  }

  serverProcess = spawn(command, [serverJs], {
    cwd: standaloneDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  serverProcess.stdout?.on("data", (chunk) => {
    process.stdout.write(`[server] ${chunk}`);
  });
  serverProcess.stderr?.on("data", (chunk) => {
    process.stderr.write(`[server] ${chunk}`);
  });
  serverProcess.on("exit", (code, signal) => {
    serverProcess = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox(
        "Spring Club Admin",
        `Local server stopped (code ${code ?? "n/a"}, signal ${signal ?? "n/a"}).`,
      );
    }
  });

  return waitForServer(`http://${HOST}:${PORT}/login`);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "Spring Club Admin",
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Never hand file: or custom-protocol links to the operating system.
    if (url.startsWith("https:")) shell.openExternal(url);
    return { action: "deny" };
  });

  const url =
    process.env.SPRING_CLUB_ELECTRON_DEV === "1"
      ? DEV_URL
      : `http://${HOST}:${PORT}`;

  mainWindow.loadURL(url);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

async function boot() {
  try {
    await startLocalServer();
    createWindow();
  } catch (error) {
    dialog.showErrorBox(
      "Spring Club Admin",
      error instanceof Error ? error.message : String(error),
    );
    app.quit();
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(boot);

  app.on("window-all-closed", () => {
    if (serverProcess && !serverProcess.killed) {
      serverProcess.kill();
    }
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    if (serverProcess && !serverProcess.killed) {
      serverProcess.kill();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      boot();
    }
  });
}
