export interface WorkspaceFile {
  path: string;
  name: string;
  relativePath: string;
  mtime: number;
  size: number;
}

export interface WorkspaceInfo {
  path: string;
  name: string;
  files: WorkspaceFile[];
  recents: string[];
}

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

export interface ConfirmOptions {
  title?: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  type?: 'question' | 'warning';
}

export interface SaveAsOptions {
  defaultName: string;
  defaultPath?: string;
  content: string;
  extension?: 'md' | 'html';
}

export interface DesktopBridge {
  isDesktop: true;
  platform: string;
  info(): Promise<{ platform: string; version: string; name: string; home: string; documents: string }>;
  openFiles(): Promise<FileContent[]>;
  openFolder(): Promise<WorkspaceInfo | null>;
  listWorkspace(folder: string): Promise<WorkspaceInfo>;
  saveImage(path: string, bytes: Uint8Array): Promise<string>;
  readImage(path: string, src: string): Promise<string>;
  readFile(path: string): Promise<FileContent>;
  writeFile(path: string, content: string): Promise<{ path: string; mtime: number; size: number }>;
  writeFileSync(path: string, content: string, expected: string): { mtime: number } | false;
  saveAs(options: SaveAsOptions): Promise<SaveResult | null>;
  createFile(folder: string, name: string, content: string): Promise<SaveResult>;
  renameFile(path: string, nextName: string): Promise<SaveResult>;
  deleteFile(path: string): Promise<boolean>;
  exists(path: string): Promise<boolean>;
  reveal(path: string): Promise<void>;
  watch(directories: string[]): Promise<string[]>;
  recents(): Promise<string[]>;
  addRecent(folder: string): Promise<string[]>;
  confirm(options: ConfirmOptions): Promise<boolean>;
  setEdited(edited: boolean): void;
  setTitle(title: string): void;
  setTheme(theme: 'light' | 'dark'): void;
  getPathForFile(file: File): string;
  onFileChanged(callback: (payload: { directory: string; filename: string }) => void): () => void;
  onMenuAction(callback: (action: string) => void): () => void;
  onOpenPaths(callback: (paths: string[]) => void): () => void;
}

declare global {
  interface Window {
    inkdown?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | null = typeof window !== 'undefined' ? window.inkdown ?? null : null;

export const isDesktop = Boolean(desktop);
