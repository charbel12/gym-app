const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");

const PREFERRED_PORT = Number(process.env.SPRING_CLUB_PORT || 43127);
const HOST = "127.0.0.1";
const DEV_URL =
  process.env.SPRING_CLUB_DEV_URL || `http://${HOST}:${PREFERRED_PORT}`;
/** Chosen at start: another program may hold the preferred one. */
let port = PREFERRED_PORT;
const MAX_LOG_BYTES = 5 * 1024 * 1024;
/** A server that stops this often within the window is not restarted again. */
const MAX_RESTARTS = 3;
const RESTART_WINDOW_MS = 10 * 60 * 1000;
let restarts = [];
let quitting = false;
let reloads = [];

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

const getLogDir = () => path.join(app.getPath("userData"), "logs");

/** Kept so that a problem can be looked into later; two files at most. */
function log(chunk) {
  try {
    const dir = getLogDir();
    const file = path.join(dir, "app.log");
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_LOG_BYTES) {
      fs.renameSync(file, path.join(dir, "app.old.log"));
    }
    const text = String(chunk);
    const end = text.endsWith("\n") ? "" : "\n";
    fs.appendFileSync(file, `${new Date().toISOString()} ${text}${end}`);
  } catch {
    // A full disk must not take the app down with it.
  }
}

/** Tell the person at the desk, and give them the way to the details. */
function reportFailure(message) {
  log(`FAILURE ${message}`);
  const choice = dialog.showMessageBoxSync({
    type: "error",
    title: "Spring Club Admin",
    message,
    detail: `Details were saved in ${getLogDir()}`,
    buttons: ["Open logs folder", "Close"],
    defaultId: 0,
    cancelId: 1,
  });
  if (choice === 0) shell.openPath(getLogDir());
}

/** A full disk or locked folder, said plainly instead of failing later. */
function checkDataFolder(dir) {
  const probe = path.join(dir, ".write-test");
  try {
    fs.writeFileSync(probe, "x".repeat(1024 * 1024));
    fs.rmSync(probe);
  } catch (error) {
    throw new Error(
      `Spring Club cannot save to ${dir}. Check that the disk is not full and ` +
        `that antivirus is not blocking the folder. (${error.code ?? error.message})`,
    );
  }
}

function portIsFree(candidate) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(0));
    probe.listen(candidate, HOST, () => {
      const chosen = probe.address().port;
      probe.close(() => resolve(chosen));
    });
  });
}

/**
 * Waits as long as the server is running: the first start after an update can
 * spend minutes upgrading years of records.
 */
function waitForServer(url, child, attempts = 1200) {
  return new Promise((resolve, reject) => {
    let left = attempts;
    const tick = () => {
      if (child.exitCode !== null || child.signalCode !== null) {
        reject(new Error("The local server stopped while starting"));
        return;
      }
      const req = http.get(url, (res) => {
        res.resume();
        // The sign-in page reads the database, so this catches a damaged one.
        if (res.statusCode >= 500) {
          reject(
            new Error(
              "Spring Club started but could not open its data. Backups are in " +
                path.join(getDataDir(), "backups"),
            ),
          );
          return;
        }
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

async function startLocalServer() {
  if (process.env.SPRING_CLUB_ELECTRON_DEV === "1") {
    // Dev: Next is already running via `npm run electron:dev`.
    return;
  }

  const standaloneDir = getStandaloneDir();
  const serverJs = path.join(standaloneDir, "server.js");
  if (!fs.existsSync(serverJs)) {
    throw new Error(
      app.isPackaged
        ? "Some app files are missing. Run the installer again; if it repeats, check the antivirus quarantine."
        : `Missing Next standalone build at ${serverJs}. Run npm run desktop:build first.`,
    );
  }
  port = (await portIsFree(PREFERRED_PORT)) || (await portIsFree(0));

  const dataDir = getDataDir();
  checkDataFolder(dataDir);
  applyCloudEnvFile();
  const { command, electronAsNode } = resolveNodeRunner();
  const env = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: HOST,
    SPRING_CLUB_DATA_DIR: dataDir,
    SPRING_CLUB_DESKTOP: "1",
    SPRING_CLUB_LOG_DIR: getLogDir(),
  };
  if (electronAsNode) {
    env.ELECTRON_RUN_AS_NODE = "1";
  }

  const child = spawn(command, [serverJs], {
    cwd: standaloneDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  serverProcess = child;
  // Without a listener, a blocked or missing runtime would crash the app.
  child.on("error", (error) => log(`Could not run the server: ${error.stack}`));

  child.stdout?.on("data", (chunk) => {
    process.stdout.write(`[server] ${chunk}`);
    log(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    process.stderr.write(`[server] ${chunk}`);
    log(chunk);
  });
  let started = false;
  child.on("exit", (code, signal) => {
    if (serverProcess === child) serverProcess = null;
    log(`Server stopped (code ${code}, signal ${signal})`);
    // A failed start is reported by `boot`.
    if (started && !quitting && mainWindow) restartServer();
  });

  await waitForServer(`http://${HOST}:${port}/login`, child);
  started = true;
}

/** Bring a crashed server back without the desk having to do anything. */
async function restartServer() {
  const now = Date.now();
  restarts = restarts.filter((t) => now - t < RESTART_WINDOW_MS);
  try {
    if (restarts.length >= MAX_RESTARTS) {
      throw new Error("The local server keeps stopping.");
    }
    restarts.push(now);
    await startLocalServer();
    mainWindow?.loadURL(`http://${HOST}:${port}`);
  } catch (error) {
    reportFailure(error.message);
  }
}

/** Screen errors and crashes of the window itself, which the server never sees. */
function watchWindow(contents) {
  contents.on("console-message", (details) => {
    if (details.level === "error") {
      log(`Screen error: ${details.message} (${details.sourceId}:${details.lineNumber})`);
    }
  });
  contents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    // -3 is a load replaced by another one.
    if (isMainFrame && code !== -3) log(`Page failed to load: ${description} ${url}`);
  });
  contents.on("unresponsive", () => log("Window stopped responding"));
  contents.on("render-process-gone", (_event, details) => {
    log(`Window crashed: ${details.reason} (code ${details.exitCode})`);
    const now = Date.now();
    reloads = reloads.filter((t) => now - t < RESTART_WINDOW_MS);
    if (quitting || details.reason === "clean-exit") return;
    if (reloads.length >= MAX_RESTARTS) {
      reportFailure("The window keeps crashing.");
      return;
    }
    reloads.push(now);
    contents.reload();
  });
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
      : `http://${HOST}:${port}`;

  watchWindow(mainWindow.webContents);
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
    log(error instanceof Error ? error.stack : String(error));
    reportFailure(error instanceof Error ? error.message : String(error));
    app.quit();
  }
}

process.on("uncaughtException", (error) => {
  log(`Crash: ${error.stack ?? error}`);
  reportFailure("Spring Club ran into a problem and has to close.");
  app.exit(1);
});
process.on("unhandledRejection", (error) => {
  log(`Unhandled error: ${error?.stack ?? error}`);
});
app.on("child-process-gone", (_event, details) => {
  log(`${details.type} process gone: ${details.reason} (code ${details.exitCode})`);
});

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

  log(
    `Started ${app.getVersion()} on Windows ${os.release()}, Electron ${process.versions.electron}`,
  );
  app.whenReady().then(boot);

  app.on("window-all-closed", () => {
    log("Window closed");
    quitting = process.platform !== "darwin";
    if (serverProcess && !serverProcess.killed) {
      serverProcess.kill();
    }
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    quitting = true;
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
