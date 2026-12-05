// Exposes a narrow, safe surface to the renderer (contextIsolation: true,
// nodeIntegration: false) -- replaces window.pywebview.api from the old
// pywebview build. `call` proxies to the Python backend via main.js's IPC
// handler (which does the actual HTTP call itself, so the renderer never
// needs cross-origin fetch() or any CORS handling at all).
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("bhai", {
  call: (name, args) => ipcRenderer.invoke("bhai:call", name, args),
  minimizeWindow: () => ipcRenderer.send("window:minimize"),
  maximizeWindow: () => ipcRenderer.send("window:maximize"),
  closeWindow: () => ipcRenderer.send("window:close"),
  onNativeGlassStatus: (callback) => {
    ipcRenderer.on("native-glass-status", (_event, value) => callback(value));
  },
  onWindowMaximizedStatus: (callback) => {
    ipcRenderer.on("window-maximized-status", (_event, value) => callback(value));
  },
  setTrayState: (state) => ipcRenderer.send("tray:state", state),
  openExternal: (url) => ipcRenderer.send("open-external", url),
});
