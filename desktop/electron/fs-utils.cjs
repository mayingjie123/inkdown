const path = require('node:path');
const fsp = require('node:fs/promises');

const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.txt']);

function hasMarkdownExtension(filePath) {
  return MARKDOWN_EXTENSIONS.has(path.extname(filePath).toLowerCase());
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

module.exports = {
  MARKDOWN_EXTENSIONS,
  atomicWrite,
  hasMarkdownExtension,
};
