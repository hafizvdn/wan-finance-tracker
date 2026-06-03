import { app, BrowserWindow, Menu } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow = null;
let backendProcess = null;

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
  // Find available port
  PORT = await findAvailablePort();
  console.log(`[Electron] Starting backend on port ${PORT}`);

  // Set environment variable for app data directory
  const appDataPath = app.getPath('userData');
  process.env.APP_USER_DATA = appDataPath;
  process.env.PORT = PORT.toString();

  // Ensure app data directory exists
  if (!fs.existsSync(appDataPath)) {
    fs.mkdirSync(appDataPath, { recursive: true });
  }

  // Start backend process
  const backendPath = path.join(__dirname, '..', 'backend', 'server.js');
  backendProcess = spawn('node', [backendPath], {
    env: {
      ...process.env,
      APP_USER_DATA: appDataPath,
      PORT: PORT.toString(),
    },
    stdio: 'inherit', // Show backend logs in console
  });

  backendProcess.on('error', (err) => {
    console.error('[Electron] Backend process error:', err);
    app.quit();
  });

  backendProcess.on('exit', (code) => {
    console.log(`[Electron] Backend process exited with code ${code}`);
    if (code !== 0 && mainWindow) {
      mainWindow.webContents.send('backend-error', `Backend exited with code ${code}`);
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

  // Open DevTools in development (comment out for production)
  // mainWindow.webContents.openDevTools();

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
    console.error('[Electron] Failed to start app:', err);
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
            console.log('WAN Advertising Finance Tracker v1.0.0');
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};

app.on('ready', createMenu);
