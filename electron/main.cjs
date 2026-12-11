const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');

app.setName('VFX');

let mainWindow;

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The embedded Express server may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('The local VFX server did not become ready in time.');
}

async function createWindow() {
  process.env.NODE_ENV = 'production';
  process.env.PORT = process.env.PORT || '3000';
  // Keep the working directory outside app.asar; packaged assets are resolved via VFX_APP_ROOT.
  process.env.VFX_APP_ROOT = app.getAppPath();
  process.env.VFX_DATA_DIR = path.join(app.getPath('userData'), 'secure-data');

  // Load the TypeScript Express server inside Electron's Node runtime.
  const { register } = await import('tsx/esm/api');
  register();
  await import(pathToFileURL(path.join(app.getAppPath(), 'server.ts')));
  const url = `http://127.0.0.1:${process.env.PORT}`;
  await waitForServer(`${url}/api/health`);

  // CI launches the packaged executable in smoke-test mode to verify the
  // embedded server starts successfully without opening an interactive window.
  if (process.env.VFX_PORTABLE_SMOKE_TEST === '1') {
    app.exit(0);
    return;
  }

  mainWindow = new BrowserWindow({
    title: 'VFX',
    icon: path.join(app.getAppPath(), 'build', 'icon.ico'),
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#09090b',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  await mainWindow.loadURL(url);
  mainWindow.on('closed', () => { mainWindow = null; });
}

const { pathToFileURL } = require('node:url');

app.whenReady().then(createWindow).catch(async (error) => {
  if (process.env.VFX_PORTABLE_SMOKE_TEST === '1') {
    console.error('Portable startup smoke test failed:', error);
    app.exit(1);
    return;
  }
  await dialog.showMessageBox({ type: 'error', title: 'VFX', message: 'Application startup failed', detail: error.message });
  app.quit();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
