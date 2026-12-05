// Electron main process. Owns the window, the system tray, and the Python
// backend (server.py) child process, which it talks to over local HTTP and
// proxies to the renderer via IPC -- the renderer itself never does
// cross-origin fetch() to avoid CORS entirely.
"use strict";

const { app, BrowserWindow, ipcMain, Tray, Menu, dialog, nativeTheme, shell } = require("electron");
const path = require("path");
const os = require("os");
const { spawn, execFile } = require("child_process");

const PORT = 57621;
const REPO_ROOT = path.join(__dirname, "..");
const TRAY_ICONS = {
  idle: path.join(__dirname, "assets", "tray-idle.png"),
  rec: path.join(__dirname, "assets", "tray-rec.png"),
  paused: path.join(__dirname, "assets", "tray-paused.png"),
};

let pyProcess = null;
let mainWindow = null;
let tray = null;
let isQuitting = false;
let sessionRunning = false;

// ---------- single instance ----------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ---------- Python backend lifecycle ----------

function getPythonPath() {
  if (app.isPackaged) {
    // Placeholder for a future frozen/bundled backend -- packaging itself
    // is deferred, but this branch means main.js won't need restructuring
    // when it happens.
    return path.join(process.resourcesPath, "python", "python.exe");
  }
  return path.join(REPO_ROOT, "venv", "Scripts", "python.exe");
}

function startPythonServer() {
  const pythonPath = getPythonPath();
  pyProcess = spawn(pythonPath, ["-u", "server.py", "--port", String(PORT)], {
    cwd: REPO_ROOT,
  });
  pyProcess.stdout.on("data", (d) => process.stdout.write(`[server.py] ${d}`));
  pyProcess.stderr.on("data", (d) => process.stderr.write(`[server.py] ${d}`));
  pyProcess.on("exit", (code) => console.log(`server.py exited with code ${code}`));
}

async function waitForServerReady(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (res.ok) return true;
    } catch (err) {
      // backend not listening yet -- keep polling
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

function killPythonServerTree() {
  if (!pyProcess || pyProcess.pid == null) return;
  // Windows doesn't propagate a plain kill() through a process tree the
  // way POSIX does -- taskkill /T does a real tree-kill.
  execFile("taskkill", ["/pid", String(pyProcess.pid), "/T", "/F"], () => {});
  pyProcess = null;
}

async function callPython(name, args) {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args || {}),
  });
  return res.json();
}

// ---------- native glass (Mica/Acrylic) availability ----------
// backgroundMaterial itself requires Windows 11 22H2+ (build 22621+); no
// ctypes/DWM calls of our own are needed anymore -- Electron owns this.

function isNativeGlassSupported() {
  if (process.platform !== "win32") return false;
  const release = os.release(); // e.g. "10.0.26300"
  const build = parseInt(release.split(".")[2] || "0", 10);
  return build >= 22621;
}

// ---------- window ----------

function createWindow() {
  const nativeGlass = isNativeGlassSupported();

  mainWindow = new BrowserWindow({
    width: 980,
    height: 660,
    minWidth: 760,
    minHeight: 520,
    frame: false,
    show: false,
    backgroundMaterial: nativeGlass ? "acrylic" : "none",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());

  mainWindow.webContents.on("did-finish-load", () => {
    mainWindow.webContents.send("native-glass-status", nativeGlass);
    mainWindow.webContents.send("window-maximized-status", mainWindow.isMaximized());
  });

  // Covers every way the maximized state can change -- the titlebar
  // button, double-clicking the drag region, Windows Snap, Win+Up/Down --
  // so the button's icon never falls out of sync with the real state.
  mainWindow.on("maximize", () => mainWindow.webContents.send("window-maximized-status", true));
  mainWindow.on("unmaximize", () => mainWindow.webContents.send("window-maximized-status", false));

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.loadFile(path.join(REPO_ROOT, "ui", "web", "index.html"));
}

// ---------- tray ----------

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: "Show",
      click: () => {
        mainWindow.show();
        mainWindow.focus();
      },
    },
    {
      label: sessionRunning ? "Stop Session" : "Start Session",
      click: async () => {
        await callPython(sessionRunning ? "stop_session" : "start_session");
        sessionRunning = !sessionRunning;
        refreshTrayMenu();
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(buildTrayMenu());
}

function createTray() {
  tray = new Tray(TRAY_ICONS.idle);
  tray.setToolTip("BH-AI");
  tray.setContextMenu(buildTrayMenu());
  tray.on("click", () => {
    mainWindow.show();
    mainWindow.focus();
  });
}

// ---------- IPC ----------

ipcMain.handle("bhai:call", async (_event, name, args) => {
  const result = await callPython(name, args);
  if (name === "start_session" || name === "stop_session") {
    sessionRunning = name === "start_session";
    refreshTrayMenu();
  }
  return result;
});

ipcMain.on("window:minimize", () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on("window:maximize", () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});

ipcMain.on("window:close", () => {
  if (mainWindow) mainWindow.hide();
});

// Renderer owns the real session-state logic (start/stop/pause/resume,
// privacy pause) -- it just tells us which of the three tray icons to
// show whenever that state actually changes (4.4).
ipcMain.on("tray:state", (_event, state) => {
  if (tray && TRAY_ICONS[state]) tray.setImage(TRAY_ICONS[state]);
});

// Renderer has no network/shell access at all (CSP + sandboxed preload) --
// this is the one narrow, validated exception, for the Home panel's
// "View on GitHub" link. Only ever opens this project's own repo, never an
// arbitrary URL the renderer hands us.
const ALLOWED_EXTERNAL_URL = "https://github.com/SirMagnum/Project_BH-AI";
ipcMain.on("open-external", (_event, url) => {
  if (url === ALLOWED_EXTERNAL_URL) shell.openExternal(url);
});

// ---------- app lifecycle ----------

if (gotLock) {
  app.whenReady().then(async () => {
    // Red noir is a dark-first identity -- native-drawn surfaces (the
    // tray's own context menu) should follow that by default even though
    // the in-app content has its own light/dark toggle.
    nativeTheme.themeSource = "dark";
    startPythonServer();
    const ready = await waitForServerReady();
    if (!ready) {
      dialog.showErrorBox(
        "BH-AI",
        "The local backend didn't start in time. Try restarting the app."
      );
    }
    createWindow();
    createTray();
  });

  app.on("window-all-closed", () => {
    // Intentionally a no-op: closing the window hides it to the tray
    // (see the "close" handler above); only the tray's Quit, or
    // before-quit, actually exits.
  });

  app.on("before-quit", () => {
    isQuitting = true;
    killPythonServerTree();
  });
}
