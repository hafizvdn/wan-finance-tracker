const { app, BrowserWindow, Menu, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');

let mainWindow = null;
let backendProcess = null;

// Log to userData (always writable, works in packaged app)
function getLogPath() {
  try { return path.join(app.getPath('userData'), 'electron-debug.log'); }
  catch { return null; }
}
function log(msg) {
  const fullMsg = `[${new Date().toISOString()}] ${msg}\n`;
  console.log(fullMsg.trim());
  try {
    const p = getLogPath();
    if (p) fs.appendFileSync(p, fullMsg);
  } catch {}
}

// Find node executable — packaged apps don't inherit full terminal PATH
function findNodeExecutable() {
  const candidates = [
    process.env.NODE_PATH && path.join(process.env.NODE_PATH, 'node.exe'),
    'node', // system PATH (works in dev)
    'C:\\Program Files\\nodejs\\node.exe',
    'C:\\Program Files (x86)\\nodejs\\node.exe',
    path.join(process.env.APPDATA || '', '..', 'Local', 'Programs', 'nodejs', 'node.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node.exe'),
    // nvm-windows paths
    path.join(process.env.APPDATA || '', 'nvm', 'current', 'node.exe'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (candidate === 'node') return 'node'; // will fail at spawn if not in PATH
      if (fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return 'node'; // fallback
}

// Port configuration
let PORT = 3000;
const MAX_PORT_TRIES = 10;

// Helper to check if port is available
function isPortAvailable(port) {
  return new Promise((resolve) => {
    const net = require('net');
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close();
      resolve(true);
    });
    server.listen(port);
  });
}

async function findAvailablePort() {
  let currentPort = PORT;
  for (let i = 0; i < MAX_PORT_TRIES; i++) {
    const available = await isPortAvailable(currentPort);
    if (available) {
      return currentPort;
    }
    currentPort++;
  }
  throw new Error(`No available ports found after trying ${MAX_PORT_TRIES} ports`);
}

async function startBackend() {
  PORT = await findAvailablePort();
  log(`[Electron] Starting backend on port ${PORT}`);

  const appDataPath = app.getPath('userData');
  process.env.APP_USER_DATA = appDataPath;
  process.env.PORT = PORT.toString();

  if (!fs.existsSync(appDataPath)) {
    fs.mkdirSync(appDataPath, { recursive: true });
  }

  // Correctly resolve backend path for both packaged and dev mode
  // extraResources copies backend/ to resources/backend/ (not inside asar)
  let backendDir;
  if (app.isPackaged) {
    backendDir = path.join(process.resourcesPath, 'backend');
  } else {
    backendDir = path.join(__dirname, '..', 'backend');
  }

  const backendPath = path.join(backendDir, 'server.js');
  const nodeModulesPath = path.join(backendDir, 'node_modules');

  log(`[Electron] isPackaged: ${app.isPackaged}`);
  log(`[Electron] backendDir: ${backendDir}`);
  log(`[Electron] backendPath: ${backendPath}`);
  log(`[Electron] backend exists: ${fs.existsSync(backendPath)}`);
  log(`[Electron] node_modules exists: ${fs.existsSync(nodeModulesPath)}`);
  log(`[Electron] better-sqlite3 exists: ${fs.existsSync(path.join(nodeModulesPath, 'better-sqlite3'))}`);

  const nodeExe = findNodeExecutable();
  log(`[Electron] Using node: ${nodeExe}`);

  backendProcess = spawn(nodeExe, [backendPath], {
    cwd: backendDir,
    env: {
      ...process.env,
      APP_USER_DATA: appDataPath,
      PORT: PORT.toString(),
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  backendProcess.stdout.on('data', (data) => log('[Backend] ' + data.toString().trim()));
  backendProcess.stderr.on('data', (data) => log('[Backend ERROR] ' + data.toString().trim()));

  backendProcess.on('error', (err) => {
    log('[Electron] Backend spawn error: ' + err.message);
    dialog.showErrorBox(
      'Backend Failed to Start',
      `Could not start the backend server.\n\nError: ${err.message}\n\nNode path: ${nodeExe}\n\nCheck log: ${getLogPath()}`
    );
  });

  backendProcess.on('exit', (code, signal) => {
    log(`[Electron] Backend exited: code=${code} signal=${signal}`);
    if (code !== 0 && mainWindow) {
      log('[Electron] Backend crashed — showing error page');
      mainWindow.loadURL(`data:text/html,<h2>Backend crashed (code ${code})</h2><p>Check log: ${getLogPath()}</p>`);
    }
  });

  return PORT;
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    icon: path.join(__dirname, 'assets', 'icon.png'),
  });

  const url = `http://localhost:${PORT}`;
  console.log(`[Electron] Loading URL: ${url}`);
  mainWindow.loadURL(url);

  // Open DevTools to see console output
  mainWindow.webContents.openDevTools();

  mainWindow.on('closed', () => {
    mainWindow = null;
    // Kill backend when window closes
    if (backendProcess) {
      backendProcess.kill();
    }
  });
}

app.on('ready', async () => {
  try {
    await startBackend();

    // Wait a bit for backend to start listening
    await new Promise((resolve) => setTimeout(resolve, 2000));

    await createWindow();
  } catch (err) {
    log('[Electron] Failed to start app: ' + err);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  // Kill backend process
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill();
  }
  // On macOS, apps typically stay active until quit explicitly
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', async () => {
  if (mainWindow === null) {
    await createWindow();
  }
});

// Create application menu
const createMenu = () => {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Exit',
          accelerator: 'CmdOrCtrl+Q',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.reload(),
        },
        {
          label: 'Toggle Developer Tools',
          accelerator: 'F12',
          click: () => mainWindow?.webContents.toggleDevTools(),
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About',
          click: () => {
            log('WAN Advertising Finance Tracker v1.0.0');
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};

app.on('ready', createMenu);
