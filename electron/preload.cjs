const { contextBridge, ipcRenderer } = require('electron');

const subscribe = (channel, callback) => {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('inkdown', {
  readFile: (filePath) => ipcRenderer.invoke('fs:read', filePath),
  writeFile: async (filePath, content, expected) => ipcRenderer.sendSync('fs:write-sync', filePath, content, expected),
  saveAs: (options) => ipcRenderer.invoke('dialog:save-as', options),
  openFiles: () => ipcRenderer.invoke('dialog:open-files'),
  readImage: (path, src) => ipcRenderer.invoke('image:read', path, src),
  showInFolder: (filePath) => ipcRenderer.invoke('shell:show-in-folder', filePath),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  openPath: (filePath) => ipcRenderer.invoke('shell:open-path', filePath),
  setTheme: (theme) => ipcRenderer.send('window:set-theme', theme),
  onMenuAction: (callback) => subscribe('menu:action', callback),
  onOpenPaths: (callback) => subscribe('file:open-paths', callback),
});
