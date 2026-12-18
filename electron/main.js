let app = null;
let BrowserWindow = null;
let ipcMain = null;
if (process.versions && process.versions.electron) {
  ({ app, BrowserWindow, ipcMain } = require("electron"));
}
const { spawn, execFile } = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const os = require("os");
const path = require("path");

const WINDOWS_PRINTER_NAME_REGEX = /^[a-zA-Z0-9 _.-]{1,128}$/;
const NETWORK_HOST_REGEX = /^[a-zA-Z0-9.-]{1,253}$/;
const MAX_PAYLOAD_BYTES = 256 * 1024;
const RJ11_DRAWER_KICK_PULSE = Buffer.from([0x1b, 0x40, 0x1b, 0x70, 0x00, 0x19, 0xfa]);

let serverProcess = null;
let mainWindow = null;

function isSafeUpdateFeedUrl(rawUrl) {
  const value = String(rawUrl || "").trim();
  if (!value) return false;
  if (value.includes("example.com") || value.includes("YOUR_")) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function initAutoUpdater() {
  if (!app.isPackaged) return;

  const feedUrl = process.env.MEDCORE_UPDATE_FEED_URL || "";
  if (!isSafeUpdateFeedUrl(feedUrl)) {
    return;
  }

  let autoUpdater;
  try {
    ({ autoUpdater } = require("electron-updater"));
  } catch {
    return;
  }

  if (!autoUpdater || typeof autoUpdater.checkForUpdates !== "function") {
    return;
  }

  try {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.setFeedURL({ provider: "generic", url: feedUrl.trim() });

    autoUpdater.on("error", (err) => {
      console.warn(
        "[MedCore Electron] Auto-update check skipped (offline or unreachable):",
        err && err.message ? err.message : String(err)
      );
    });

    autoUpdater.on("update-available", (info) => {
      const version = info && info.version ? info.version : "latest";
      console.info(`[MedCore Electron] Update available: ${version}`);
    });

    // Defer and never block offline startup (NFR-1)
    setTimeout(() => {
      try {
        Promise.resolve(autoUpdater.checkForUpdates()).catch((err) => {
          console.warn(
            "[MedCore Electron] Auto-update check failed (continuing offline):",
            err && err.message ? err.message : String(err)
          );
        });
      } catch (err) {
        console.warn(
          "[MedCore Electron] Auto-update invocation skipped:",
          err && err.message ? err.message : String(err)
        );
      }
    }, 3000);
  } catch (err) {
    console.warn(
      "[MedCore Electron] Auto-updater initialization skipped:",
      err && err.message ? err.message : String(err)
    );
  }
}

function isValidPrinterHost(host) {
  const clean = String(host || "").trim();
  return Boolean(clean) && !clean.includes("..") && NETWORK_HOST_REGEX.test(clean);
}

function isLikelyNetworkHost(host) {
  const clean = String(host || "").trim();
  if (!clean || clean.includes("..")) return false;
  if (clean.includes(":")) return /^[0-9a-fA-F:]+$/.test(clean); // IPv6 literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return true; // IPv4 literal
  if (clean.toLowerCase() === "localhost") return true;
  // Require a dot so bare Windows share names like "POS80-Printer" never hit TCP 9100
  return clean.includes(".") && NETWORK_HOST_REGEX.test(clean);
}

function isValidWindowsPrinterName(name) {
  const clean = String(name || "").trim();
  return Boolean(clean) && !clean.includes("..") && WINDOWS_PRINTER_NAME_REGEX.test(clean);
}

function isValidPort(port) {
  const n = Number(port);
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => {
        if (addr && typeof addr === "object") resolve(addr.port);
        else reject(new Error("Could not allocate local port."));
      });
    });
    srv.once("error", reject);
  });
}

function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
      req.once("error", () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() > deadline) {
        reject(new Error("Timed out waiting for local pharmacy server."));
        return;
      }
      setTimeout(attempt, 250);
    };

    attempt();
  });
}

function sendRawNetwork(host, port, payload, timeoutMs = 3000) {
  if (!isValidPrinterHost(host)) {
    return Promise.resolve({ ok: false, error: "Invalid LAN printer host." });
  }
  if (!isValidPort(port)) {
    return Promise.resolve({ ok: false, error: "Printer port must be 1-65535." });
  }

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (res) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(res);
    };

    socket.setTimeout(timeoutMs);
    socket.once("timeout", () => finish({ ok: false, error: "Printer connection timed out." }));
    socket.once("error", (err) => finish({ ok: false, error: err.message || "Socket error." }));
    socket.connect(Number(port), host.trim(), () => {
      socket.write(payload, (writeErr) => {
        if (writeErr) return finish({ ok: false, error: writeErr.message });
        socket.end(() => finish({ ok: true }));
      });
    });
  });
}

function sendRawWindowsShare(printerName, payload) {
  const cleanName = String(printerName || "").trim();
  if (!isValidWindowsPrinterName(cleanName)) {
    return Promise.resolve({ ok: false, error: "Invalid Windows printer share name." });
  }
  if (process.platform !== "win32") {
    return Promise.resolve({
      ok: false,
      error: "Windows shared printer spooling is only supported on Windows.",
    });
  }

  const tmpFile = path.join(os.tmpdir(), `medcore-ipc-${Date.now()}-${process.pid}.bin`);
  try {
    fs.writeFileSync(tmpFile, payload);
    const uncTarget = `\\\\127.0.0.1\\${cleanName}`;
    return new Promise((resolve) => {
      execFile(
        "cmd.exe",
        ["/c", "copy", "/b", tmpFile, uncTarget],
        { timeout: 5000, windowsHide: true },
        (err) => {
          try {
            if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
          } catch {
            // ignore cleanup errors
          }
          if (err) resolve({ ok: false, error: err.message });
          else resolve({ ok: true });
        }
      );
    });
  } catch (err) {
    return Promise.resolve({ ok: false, error: err.message || "Failed to spool ESC/POS payload." });
  }
}

async function dispatchEscPosPayload(options, deps = {}) {
  const mode = options && options.mode;
  const host = options && options.host;
  const port = options && options.port ? Number(options.port) : 9100;
  const base64 = options && typeof options.base64 === "string" ? options.base64 : "";
  const networkSender = deps.sendRawNetwork || sendRawNetwork;
  const windowsSender = deps.sendRawWindowsShare || sendRawWindowsShare;

  const payload = base64 ? Buffer.from(base64, "base64") : RJ11_DRAWER_KICK_PULSE;
  if (payload.length === 0 || payload.length > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: "ESC/POS payload size out of allowed bounds." };
  }

  if (mode === "escpos_windows_share") {
    return windowsSender(host, payload);
  }
  if (mode === "escpos_network") {
    return networkSender(host, port, payload, 3000);
  }
  if (!mode && isLikelyNetworkHost(host)) {
    return networkSender(host, port, payload, 3000);
  }
  if (!mode && isValidWindowsPrinterName(host)) {
    return windowsSender(host, payload);
  }
  return { ok: false, error: "Unsupported printer bridge mode." };
}

function registerIpcHandlers() {
  ipcMain.handle("medcore:isDesktopApp", () => true);

  ipcMain.handle("medcore:printEscPos", async (_event, payload) => {
    return dispatchEscPosPayload(payload || {});
  });

  ipcMain.handle("medcore:openCashDrawer", async (_event, options) => {
    const opts = options || {};
    return dispatchEscPosPayload({
      mode: opts.mode,
      host: opts.host,
      port: opts.port,
      base64: RJ11_DRAWER_KICK_PULSE.toString("base64"),
    });
  });
}

function resolveServerEntry() {
  if (process.env.MEDCORE_SERVER_ENTRY && fs.existsSync(process.env.MEDCORE_SERVER_ENTRY)) {
    return process.env.MEDCORE_SERVER_ENTRY;
  }
  const packagedEntry = path.join(process.resourcesPath, "standalone", "server.js");
  if (fs.existsSync(packagedEntry)) return packagedEntry;
  const localStandalone = path.join(__dirname, "..", ".next", "standalone", "server.js");
  if (fs.existsSync(localStandalone)) return localStandalone;
  return null;
}

async function startEmbeddedServer(port) {
  const userDataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(userDataDir, { recursive: true });
  const dbPath = path.join(userDataDir, "pharmacy.db");

  const serverEntry = resolveServerEntry();
  if (!serverEntry) {
    throw new Error(
      "Next.js standalone server.js not found. Run 'npm run build' before launching Electron."
    );
  }

  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: path.dirname(serverEntry),
    env: {
      ...process.env,
      NODE_ENV: "production",
      ELECTRON_RUN_AS_NODE: "1",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      DATA_DIR: userDataDir,
      DATABASE_URL: dbPath,
    },
    stdio: "pipe",
  });

  serverProcess.on("exit", (code) => {
    if (code !== null && code !== 0) {
      console.error(`[MedCore Electron] Local server exited with code ${code}`);
    }
    serverProcess = null;
  });

  const targetUrl = `http://127.0.0.1:${port}`;
  await waitForServer(targetUrl, 30000);
  return targetUrl;
}

function stopEmbeddedServer() {
  if (!serverProcess) return;
  try {
    serverProcess.kill("SIGTERM");
  } catch {
    // ignore shutdown error
  }
  serverProcess = null;
}

async function createMainWindow() {
  const port = process.env.MEDCORE_PORT ? Number(process.env.MEDCORE_PORT) : await findFreePort();
  const appUrl =
    process.env.MEDCORE_DEV_URL || (await startEmbeddedServer(port));

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 640,
    title: "MedCore Pharmacy POS",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Block untrusted external popup navigation inside Electron shell
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  await mainWindow.loadURL(appUrl);
  initAutoUpdater();
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

if (app && typeof app.whenReady === "function") {
  app.whenReady().then(async () => {
    registerIpcHandlers();
    try {
      await createMainWindow();
    } catch (err) {
      console.error("[MedCore Electron] Startup failed:", err);
      app.quit();
    }

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on("before-quit", () => {
    stopEmbeddedServer();
  });

  app.on("window-all-closed", () => {
    stopEmbeddedServer();
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}

module.exports = {
  dispatchEscPosPayload,
  isLikelyNetworkHost,
  isValidPrinterHost,
  isValidWindowsPrinterName,
};
