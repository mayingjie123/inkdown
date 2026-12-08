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

/** The subset of the Electron preload bridge used by the single-document editor. */
export interface DesktopBridge {
  readFile(path: string): Promise<FileContent>;
  writeFileSync(path: string, content: string, expected: string): { mtime: number } | false;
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

declare global {
  interface Window {
    inkdown?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | null = typeof window !== 'undefined' ? window.inkdown ?? null : null;
