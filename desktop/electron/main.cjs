const { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { atomicWrite, hasMarkdownExtension } = require('./fs-utils.cjs');

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

// `pnpm desktop` runs unpackaged and would otherwise share the production app's
// name and user-data folder; packaged dev builds get their name from electron-builder.
if (process.env.INKDOWN_CHANNEL === 'dev') app.setName('Inkdown Dev');
const isDevChannel = app.name === 'Inkdown Dev';

// Optional CDP endpoint for local smoke tests; never enabled in normal use.
if (process.env.INKDOWN_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.INKDOWN_DEBUG_PORT);
}

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {string[]} */
let pendingOpenPaths = [];

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 360,
    minHeight: 360,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1b20' : '#f4f4f7',
    title: isDevChannel ? 'Inkdown Dev' : 'Inkdown',

    trafficLightPosition: { x: 16, y: 18 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  if (isDev) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(mainWindow, {
      message: '放弃未保存的更改并关闭文档？', buttons: ['取消', '放弃更改'], defaultId: 0, cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Keep external links from replacing the editor with an arbitrary page.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (url === mainWindow.webContents.getURL()) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) void shell.openExternal(url);
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingOpenPaths.length) {
      send('file:open-paths', pendingOpenPaths);
      pendingOpenPaths = [];
    }
  });
}

function registerIpc() {
  ipcMain.handle('dialog:open-files', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '打开 Markdown 文件',
      properties: ['openFile'],
      filters: [
        { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (result.canceled) return [];
    return Promise.all(result.filePaths.map(async (filePath) => ({
      path: filePath,
      name: path.basename(filePath),
      content: await fsp.readFile(filePath, 'utf8'),
      mtime: (await fsp.stat(filePath)).mtimeMs,
    })));
  });

  ipcMain.handle('image:read', async (_event, documentPath, source) => {
    const target = path.resolve(path.dirname(documentPath), decodeURIComponent(source));
    const mime = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp' }[path.extname(target).toLowerCase()];
    if (!mime || (await fsp.stat(target)).size > 32 * 1024 * 1024) throw new Error('不支持的本地图片');
    return 'data:image/' + mime + ';base64,' + await fsp.readFile(target, 'base64');
  });

  ipcMain.handle('fs:read', async (_event, filePath) => {
    if (typeof filePath !== 'string') throw new Error('无效的文件路径');
    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      throw new Error('找不到文件：' + filePath);
    }
    if (!stat.isFile()) throw new Error('目标不是文件');
    if (stat.size > 8 * 1024 * 1024) throw new Error('文件超过 8 MB，无法在编辑器中打开');
    return { path: filePath, name: path.basename(filePath), content: await fsp.readFile(filePath, 'utf8'), mtime: stat.mtimeMs };
  });

  ipcMain.on('fs:write-sync', (event, filePath, content, expected) => {
    try {
      const disk = fs.readFileSync(filePath, 'utf8');
      if (disk !== content) {
        if (disk !== expected) throw new Error('文件已更改');
        const temporary = filePath + '.inkdown-' + require('node:crypto').randomUUID();
        try {
          fs.writeFileSync(temporary, content, { flag: 'wx' });
          fs.renameSync(temporary, filePath);
        } finally {
          fs.rmSync(temporary, { force: true });
        }
      }
      event.returnValue = { mtime: fs.statSync(filePath).mtimeMs };
    } catch {
      event.returnValue = false;
    }
  });

  ipcMain.handle('dialog:save-as', async (_event, options = {}) => {
    const defaultName = typeof options.defaultName === 'string' ? options.defaultName : '未命名.md';
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '保存 Markdown 文件',
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const filePath = path.extname(result.filePath) ? result.filePath : `${result.filePath}.md`;
    const meta = await atomicWrite(filePath, typeof options.content === 'string' ? options.content : '');
    return { path: filePath, name: path.basename(filePath), mtime: meta.mtime };
  });

  ipcMain.handle('shell:show-in-folder', (_event, filePath) => {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('无效的文件路径');
    shell.showItemInFolder(filePath);
  });

  ipcMain.handle('shell:open-external', (_event, url) => {
    if (typeof url !== 'string' || !/^(?:https?:|mailto:)/i.test(url)) throw new Error('不支持的链接类型');
    return shell.openExternal(url);
  });

  ipcMain.handle('shell:open-path', async (_event, filePath) => {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('无效的文件路径');
    const failure = await shell.openPath(filePath);
    if (failure) throw new Error(failure);
  });

  ipcMain.on('window:set-theme', (event, theme) => {
    const next = theme === 'light' ? 'light' : 'dark';
    nativeTheme.themeSource = next;
    const target = BrowserWindow.fromWebContents(event.sender);
    if (target && !target.isDestroyed()) target.setBackgroundColor(next === 'light' ? '#f4f4f7' : '#1b1b20');
  });
}

function sendAction(action) {
  send('menu:action', action);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: '文件',
      submenu: [
        { label: '新建文档', accelerator: 'CmdOrCtrl+N', click: () => sendAction('file:new') },
        { label: '打开文件…', accelerator: 'CmdOrCtrl+O', click: () => sendAction('file:open') },
        { type: 'separator' },
        { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => sendAction('file:save') },
        { label: '另存为…', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendAction('file:save-as') },
        { label: isMac ? '在 Finder 中显示' : '在文件管理器中显示', click: () => sendAction('file:show-in-folder') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { role: 'togglefullscreen', label: '全屏' },
      ],
    },
    { role: 'windowMenu', label: '窗口' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const filePath = argv.find((argument) => hasMarkdownExtension(argument) && fs.existsSync(argument));
    if (filePath) send('file:open-paths', [filePath]);
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (mainWindow) {
      send('file:open-paths', [filePath]);
    } else {
      pendingOpenPaths.push(filePath);
    }
  });

  app.whenReady().then(() => {
    registerIpc();
    buildMenu();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
