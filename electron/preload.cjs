const { contextBridge, ipcRenderer, webUtils } = require('electron');

const subscribe = (channel, callback) => {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('inkdown', {
  isDesktop: true,
  platform: process.platform,
  info: () => ipcRenderer.invoke('app:info'),
  openFiles: () => ipcRenderer.invoke('dialog:open-files'),
  openFolder: () => ipcRenderer.invoke('dialog:open-folder'),
  listWorkspace: (folder) => ipcRenderer.invoke('workspace:list', folder),
  saveImage: (path, bytes) => ipcRenderer.invoke('image:save', path, bytes),
  readImage: (path, src) => ipcRenderer.invoke('image:read', path, src),
  readFile: (filePath) => ipcRenderer.invoke('fs:read', filePath),
  writeFile: (filePath, content) => ipcRenderer.invoke('fs:write', filePath, content),
  writeFileSync: (filePath, content, expected) => ipcRenderer.sendSync('fs:write-sync', filePath, content, expected),
  saveAs: (options) => ipcRenderer.invoke('dialog:save-as', options),
  createFile: (folder, name, content) => ipcRenderer.invoke('fs:create', folder, name, content),
  renameFile: (filePath, nextName) => ipcRenderer.invoke('fs:rename', filePath, nextName),
  deleteFile: (filePath) => ipcRenderer.invoke('fs:delete', filePath),
  exists: (filePath) => ipcRenderer.invoke('fs:exists', filePath),
  reveal: (filePath) => ipcRenderer.invoke('shell:reveal', filePath),
  watch: (directories) => ipcRenderer.invoke('watch:set', directories),
  recents: () => ipcRenderer.invoke('recents:list'),
  addRecent: (folder) => ipcRenderer.invoke('recents:add', folder),
  confirm: (options) => ipcRenderer.invoke('dialog:confirm', options),
  setEdited: (edited) => ipcRenderer.send('window:set-edited', edited),
  setTitle: (title) => ipcRenderer.send('window:set-title', title),
  setTheme: (theme) => ipcRenderer.send('window:set-theme', theme),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  onFileChanged: (callback) => subscribe('fs:changed', callback),
  onMenuAction: (callback) => subscribe('menu:action', callback),
  onOpenPaths: (callback) => subscribe('file:open-paths', callback),
});
