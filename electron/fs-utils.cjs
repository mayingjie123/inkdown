const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');

const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.txt']);
const IGNORED_DIRECTORIES = new Set([
  'node_modules', '.git', '.svn', '.hg', 'dist', 'build', 'out', 'release',
  '.next', '.nuxt', '.cache', '.idea', '.vscode', 'coverage', 'vendor',
]);

function hasMarkdownExtension(filePath) {
  return MARKDOWN_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

async function walkMarkdown(root, directory = root, depth = 0, output = []) {
  if (depth > 10 || output.length >= 4000) return output;
  let entries;
  try {
    entries = await fsp.readdir(directory, { withFileTypes: true });
  } catch {
    return output;
  }
  entries.sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORIES.has(entry.name)) continue;
      await walkMarkdown(root, fullPath, depth + 1, output);
    } else if (entry.isFile() && hasMarkdownExtension(entry.name)) {
      const stat = await fsp.stat(fullPath).catch(() => null);
      if (!stat) continue;
      output.push({
        path: fullPath,
        name: entry.name,
        relativePath: path.relative(root, fullPath).split(path.sep).join('/'),
        mtime: stat.mtimeMs,
        size: stat.size,
      });
    }
  }
  return output;
}

async function atomicWrite(filePath, content) {
  const temporary = `${filePath}.inkdown-${process.pid}-${Date.now()}.tmp`;
  await fsp.writeFile(temporary, content, 'utf8');
  try {
    await fsp.rename(temporary, filePath);
  } catch (error) {
    await fsp.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  const stat = await fsp.stat(filePath);
  return { path: filePath, mtime: stat.mtimeMs, size: stat.size };
}

async function uniquePath(directory, baseName) {
  const parsed = path.parse(baseName);
  let candidate = path.join(directory, baseName);
  let index = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${parsed.name} ${index}${parsed.ext || '.md'}`);
    index += 1;
  }
  return candidate;
}

module.exports = {
  IGNORED_DIRECTORIES,
  MARKDOWN_EXTENSIONS,
  atomicWrite,
  hasMarkdownExtension,
  uniquePath,
  walkMarkdown,
};
