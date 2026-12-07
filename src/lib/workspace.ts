import type { WorkspaceFile } from './desktop';

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  children: FileTreeNode[];
  file?: WorkspaceFile;
}

function splitPath(relativePath: string): string[] {
  return relativePath.split(/[\\/]+/).filter(Boolean);
}

export function buildFileTree(files: WorkspaceFile[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];
  const folders = new Map<string, FileTreeNode>();

  const ensureFolder = (segments: string[], fullPath: string): FileTreeNode[] => {
    let children = root;
    let currentPath = '';
    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      let folder = folders.get(currentPath);
      if (!folder) {
        folder = { name: segment, path: fullPath ? `${fullPath}/${currentPath}` : currentPath, type: 'folder', children: [] };
        folders.set(currentPath, folder);
        children.push(folder);
      }
      children = folder.children;
    }
    return children;
  };

  for (const file of files) {
    const segments = splitPath(file.relativePath);
    const fileName = segments.pop() ?? file.name;
    const children = ensureFolder(segments, '');
    children.push({ name: fileName, path: file.path, type: 'file', children: [], file });
  }

  const sortNodes = (nodes: FileTreeNode[]): void => {
    nodes.sort((left, right) => {
      if (left.type !== right.type) return left.type === 'folder' ? -1 : 1;
      return left.name.localeCompare(right.name, 'zh-CN', { numeric: true });
    });
    for (const node of nodes) sortNodes(node.children);
  };
  sortNodes(root);
  return root;
}

export function titleFromPath(filePath: string): string {
  const name = filePath.split(/[\\/]/).pop() ?? filePath;
  return name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '') || name;
}

export function safeFilename(title: string): string {
  return title.trim().replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) || '未命名文档';
}

export function relativeDisplayPath(workspacePath: string | null, filePath: string | null): string {
  if (!filePath) return '未保存的草稿';
  if (!workspacePath) return filePath;
  const normalizedRoot = workspacePath.replace(/[\\/]+$/, '');
  if (filePath.startsWith(`${normalizedRoot}/`) || filePath.startsWith(`${normalizedRoot}\\`)) {
    return filePath.slice(normalizedRoot.length + 1);
  }
  return filePath;
}

export function isInsideWorkspace(workspacePath: string | null, filePath: string | null): boolean {
  if (!workspacePath || !filePath) return false;
  const normalizedRoot = workspacePath.replace(/[\\/]+$/, '');
  return filePath.startsWith(`${normalizedRoot}/`) || filePath.startsWith(`${normalizedRoot}\\`);
}

export function formatRelativeTime(timestamp: number): string {
  const difference = Date.now() - timestamp;
  if (difference < 60_000) return '刚刚';
  if (difference < 3_600_000) return `${Math.floor(difference / 60_000)} 分钟前`;
  if (difference < 86_400_000) return `${Math.floor(difference / 3_600_000)} 小时前`;
  if (difference < 172_800_000) return '昨天';
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(timestamp);
}

export function parentDirectory(filePath: string): string {
  return filePath.replace(/[\\/][^\\/]*$/, '') || '/';
}
