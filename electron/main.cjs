const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const {
  atomicWrite, hasMarkdownExtension, uniquePath, walkMarkdown,
} = require('./fs-utils.cjs');

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

// Optional CDP endpoint for local smoke tests; never enabled in normal use.
if (process.env.INKDOWN_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.INKDOWN_DEBUG_PORT);
}

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Map<string, fs.FSWatcher>} */
const watchers = new Map();
/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const watchTimers = new Map();
/** @type {string[]} */
let pendingOpenPaths = [];


function recentsFile() {
  return path.join(app.getPath('userData'), 'recent-folders.json');
}

async function readRecents() {
  try {
    const parsed = JSON.parse(await fsp.readFile(recentsFile(), 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

async function rememberFolder(folder) {
  const recent = await readRecents();
  const next = [folder, ...recent.filter((item) => item !== folder)].slice(0, 12);
  try {
    await fsp.mkdir(path.dirname(recentsFile()), { recursive: true });
    await fsp.writeFile(recentsFile(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    /* A failed recent list must never block opening a folder. */
  }
  return next;
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function watchDirectory(directory) {
  if (watchers.has(directory)) return;
  try {
    const watcher = fs.watch(directory, { recursive: true }, (_event, filename) => {
      const key = `${directory}:${filename ?? ''}`;
      const existing = watchTimers.get(key);
      if (existing) clearTimeout(existing);
      watchTimers.set(key, setTimeout(() => {
        watchTimers.delete(key);
        send('fs:changed', { directory, filename: filename ?? '' });
      }, 180));
    });
    watcher.on('error', () => {
      watcher.close();
      watchers.delete(directory);
    });
    watchers.set(directory, watcher);
  } catch {
    /* Watching is a convenience; editing must still work without it. */
  }
}

async function setWatchedDirectories(directories) {
  const wanted = new Set(
    (Array.isArray(directories) ? directories : [])
      .filter((item) => typeof item === 'string' && item)
      .map((item) => path.resolve(item)),
  );
  for (const [directory, watcher] of watchers) {
    if (!wanted.has(directory)) {
      watcher.close();
      watchers.delete(directory);
    }
  }
  for (const directory of wanted) {
    const stat = await fsp.stat(directory).catch(() => null);
    if (stat?.isDirectory()) watchDirectory(directory);
  }
  return Array.from(watchers.keys());
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#f4f4f7',
    title: 'Inkdown',
    titleBarStyle: 'hiddenInset',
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
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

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

async function chooseFolder() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '打开 Markdown 文件夹',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const folder = result.filePaths[0];
  const files = await walkMarkdown(folder);
  await rememberFolder(folder);
  await setWatchedDirectories([folder]);
  return { path: folder, name: path.basename(folder), files, recents: await readRecents() };
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    platform: process.platform,
    version: app.getVersion(),
    name: app.getName(),
    home: app.getPath('home'),
    documents: app.getPath('documents'),
  }));

  ipcMain.handle('dialog:open-files', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '打开 Markdown 文件',
      properties: ['openFile', 'multiSelections'],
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

  ipcMain.handle('dialog:open-folder', async () => chooseFolder());

  ipcMain.handle('workspace:list', async (_event, folder) => {
    if (typeof folder !== 'string') throw new Error('无效的文件夹');
    const stat = await fsp.stat(folder).catch(() => null);
    if (!stat?.isDirectory()) throw new Error('文件夹不存在或不可访问');
    const files = await walkMarkdown(folder);
    await rememberFolder(folder);
    await setWatchedDirectories([folder]);
    return { path: folder, name: path.basename(folder), files, recents: await readRecents() };
  });

  ipcMain.handle('image:save', async (_event, documentPath, bytes) => {
    if (!hasMarkdownExtension(documentPath) || !(bytes instanceof Uint8Array) || bytes.length > 20 * 1024 * 1024) throw new Error('图片无效或过大');
    const image = require('electron').nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) throw new Error('无法读取图片');
    const directory = path.join(path.dirname(documentPath), 'images');
    await fsp.mkdir(directory, { recursive: true });
    const name = require('node:crypto').randomUUID() + '.png';
    await fsp.writeFile(path.join(directory, name), image.toPNG(), { flag: 'wx' });
    return 'images/' + name;
  });

  ipcMain.handle('image:read', async (_event, documentPath, source) => {
    const target = path.resolve(path.dirname(documentPath), decodeURIComponent(source));
    const mime = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp' }[path.extname(target).toLowerCase()];
    if (!mime || (await fsp.stat(target)).size > 32 * 1024 * 1024) throw new Error('不支持的本地图片');
    return 'data:image/' + mime + ';base64,' + await fsp.readFile(target, 'base64');
  });

  ipcMain.handle('fs:read', async (_event, filePath) => {
    if (typeof filePath !== 'string') throw new Error('无效的文件路径');
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('目标不是文件');
    if (stat.size > 8 * 1024 * 1024) throw new Error('文件超过 8 MB，无法在编辑器中打开');
    return { path: filePath, name: path.basename(filePath), content: await fsp.readFile(filePath, 'utf8'), mtime: stat.mtimeMs };
  });

  ipcMain.handle('fs:write', async (_event, filePath, content) => {
    if (typeof filePath !== 'string' || typeof content !== 'string') throw new Error('无效的保存参数');
    return atomicWrite(filePath, content);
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
    const extension = options.extension === 'html' ? 'html' : 'md';
    const defaultName = typeof options.defaultName === 'string' ? options.defaultName : `未命名.${extension}`;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: extension === 'html' ? '导出 HTML 网页' : '保存 Markdown 文件',
      defaultPath: options.defaultPath || path.join(app.getPath('documents'), defaultName),
      filters: extension === 'html'
        ? [{ name: 'HTML', extensions: ['html'] }]
        : [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const filePath = path.extname(result.filePath) ? result.filePath : `${result.filePath}.${extension}`;
    const meta = await atomicWrite(filePath, typeof options.content === 'string' ? options.content : '');
    return { path: filePath, name: path.basename(filePath), mtime: meta.mtime };
  });

  ipcMain.handle('fs:create', async (_event, folder, name, content) => {
    if (typeof folder !== 'string') throw new Error('无效的文件夹');
    const stat = await fsp.stat(folder).catch(() => null);
    if (!stat?.isDirectory()) throw new Error('请先打开一个文件夹');
    const safeName = (typeof name === 'string' && name.trim() ? name.trim() : '未命名').replace(/[\\/:*?"<>|]/g, '-');
    const filePath = await uniquePath(folder, safeName.endsWith('.md') ? safeName : `${safeName}.md`);
    await atomicWrite(filePath, typeof content === 'string' ? content : '# 新的一页\n\n从这里开始写作…\n');
    return { path: filePath, name: path.basename(filePath), mtime: (await fsp.stat(filePath)).mtimeMs };
  });

  ipcMain.handle('fs:rename', async (_event, filePath, nextName) => {
    if (typeof filePath !== 'string' || typeof nextName !== 'string') throw new Error('无效的重命名参数');
    const directory = path.dirname(filePath);
    const extension = path.extname(filePath) || '.md';
    const base = nextName.trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\.(md|markdown|txt)$/i, '');
    if (!base) throw new Error('文件名不能为空');
    const target = path.join(directory, `${base}${extension}`);
    if (target === filePath) return { path: filePath, name: path.basename(filePath) };
    if (fs.existsSync(target)) throw new Error('同名文件已存在');
    await fsp.rename(filePath, target);
    return { path: target, name: path.basename(target) };
  });

  ipcMain.handle('fs:delete', async (_event, filePath) => {
    if (typeof filePath !== 'string') throw new Error('无效的文件路径');
    await shell.trashItem(filePath);
    return true;
  });

  ipcMain.handle('fs:exists', async (_event, filePath) => {
    if (typeof filePath !== 'string') return false;
    return fs.existsSync(filePath);
  });

  ipcMain.handle('shell:reveal', async (_event, filePath) => {
    if (typeof filePath === 'string') shell.showItemInFolder(filePath);
  });

  ipcMain.handle('watch:set', async (_event, directories) => setWatchedDirectories(directories));

  ipcMain.handle('recents:list', () => readRecents());

  ipcMain.handle('recents:add', async (_event, folder) => {
    if (typeof folder !== 'string') return readRecents();
    return rememberFolder(folder);
  });

  ipcMain.handle('dialog:confirm', async (_event, options = {}) => {
    const result = await dialog.showMessageBox(mainWindow, {
      type: options.type === 'warning' ? 'warning' : 'question',
      title: options.title || 'Inkdown',
      message: options.message || '确认操作',
      detail: options.detail || '',
      buttons: [options.confirmLabel || '确定', options.cancelLabel || '取消'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    return result.response === 0;
  });

  ipcMain.on('window:set-edited', (_event, edited) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setDocumentEdited(Boolean(edited));
  });

  ipcMain.on('window:set-title', (_event, title) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle(typeof title === 'string' ? title : 'Inkdown');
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
        { label: '打开文件夹…', accelerator: 'CmdOrCtrl+Shift+O', click: () => sendAction('workspace:open') },
        { type: 'separator' },
        { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => sendAction('file:save') },
        { label: '另存为…', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendAction('file:save-as') },
        { type: 'separator' },
        { label: '在 Finder 中显示', accelerator: 'CmdOrCtrl+Shift+R', click: () => sendAction('file:reveal') },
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
        { type: 'separator' },
        { label: '在文档中查找', accelerator: 'CmdOrCtrl+F', click: () => sendAction('edit:find') },
        { label: '搜索文件', accelerator: 'CmdOrCtrl+Shift+F', click: () => sendAction('edit:search-files') },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '编辑模式', accelerator: 'CmdOrCtrl+1', click: () => sendAction('view:mode-edit') },
        { label: '分栏模式', accelerator: 'CmdOrCtrl+2', click: () => sendAction('view:mode-split') },
        { label: '预览模式', accelerator: 'CmdOrCtrl+3', click: () => sendAction('view:mode-preview') },
        { type: 'separator' },
        { label: '切换侧栏', accelerator: 'CmdOrCtrl+\\', click: () => sendAction('view:sidebar') },
        { label: '切换深色模式', accelerator: 'CmdOrCtrl+Shift+D', click: () => sendAction('view:theme') },
        { type: 'separator' },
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
    {
      role: 'help',
      label: '帮助',
      submenu: [
        { label: '键盘快捷键', accelerator: 'CmdOrCtrl+/', click: () => sendAction('help:shortcuts') },
        { label: '了解 Inkdown', click: () => sendAction('help:about') },
      ],
    },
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
    for (const watcher of watchers.values()) watcher.close();
    watchers.clear();
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    for (const watcher of watchers.values()) watcher.close();
    watchers.clear();
  });
}
