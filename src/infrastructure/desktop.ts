export interface FileContent {
  path: string;
  name: string;
  content: string;
  mtime: number;
}

export interface SaveResult {
  path: string;
  name: string;
  mtime: number;
}

export interface SaveAsOptions {
  defaultName: string;
  content: string;
}

/** The desktop features the single-document editor needs, independent of the shell. */
export interface DesktopBridge {
  readFile(path: string): Promise<FileContent>;
  writeFile(path: string, content: string, expected: string): Promise<{ mtime: number } | false>;
  saveAs(options: SaveAsOptions): Promise<SaveResult | null>;
  openFiles(): Promise<FileContent[]>;
  readImage(path: string, src: string): Promise<string>;
  showInFolder(path: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  openPath(path: string): Promise<void>;
  setTheme(theme: 'light' | 'dark'): void;
  onMenuAction(callback: (action: string) => void): () => void;
  onOpenPaths(callback: (paths: string[]) => void): () => void;
}

/** Tauri 以 `withGlobalTauri` 注入的全局对象，只声明这里用到的部分。 */
interface TauriApi {
  core: {
    invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  };
  event: {
    listen<T>(name: string, handler: (event: { payload: T }) => void): Promise<() => void>;
  };
}

declare global {
  interface Window {
    inkdown?: DesktopBridge;
    __TAURI__?: TauriApi;
  }
}

function createTauriBridge(tauri: TauriApi): DesktopBridge {
  const subscribe = <T>(name: string, callback: (payload: T) => void): (() => void) => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void tauri.event.listen<T>(name, (event) => callback(event.payload)).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  };

  return {
    readFile: (path) => tauri.core.invoke('read_file', { path }),
    writeFile: (path, content, expected) => tauri.core.invoke('write_file', { path, content, expected }),
    saveAs: (options) => tauri.core.invoke('save_as', { options }),
    openFiles: () => tauri.core.invoke('open_files'),
    readImage: (document, src) => tauri.core.invoke('read_image', { document, src }),
    showInFolder: (path) => tauri.core.invoke('show_in_folder', { path }),
    openExternal: (url) => tauri.core.invoke('open_external', { url }),
    openPath: (path) => tauri.core.invoke('open_path', { path }),
    setTheme: (theme) => { void tauri.core.invoke('set_theme', { theme }); },
    onMenuAction: (callback) => subscribe<string>('menu-action', callback),
    onOpenPaths: (callback) => {
      // 启动时双击打开的文件会早于前端就绪，Rust 侧先缓存，挂载后再取一次。
      const stop = subscribe<string[]>('open-paths', callback);
      void tauri.core.invoke<string[]>('take_pending_open_paths').then((paths) => {
        if (paths.length > 0) callback(paths);
      });
      return stop;
    },
  };
}

/** Tauri 优先；同一份前端在 Electron 里也照常工作，方便随时切回旧壳。 */
export const desktop: DesktopBridge | null = typeof window === 'undefined'
  ? null
  : window.__TAURI__?.core
    ? createTauriBridge(window.__TAURI__)
    : window.inkdown ?? null;
